import { v } from "convex/values";
import { internal } from "./_generated/api";
import {
  env,
  internalAction,
  internalMutation,
  internalQuery,
  query,
} from "./_generated/server";
import { actorFromUser, requireUser } from "./lib/auth";
import { canViewLoan, canViewRequest } from "./lib/authz";
import {
  EVENT_ID_HEADER,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  reminderIdempotencyKey,
  requestEventIdempotencyKey,
  signBody,
} from "./lib/hmac";
import { daysOverdue, todayUtc } from "./lib/dates";

const MAX_ATTEMPTS = 3;

export const getRequestNotificationPayload = internalQuery({
  args: {
    requestId: v.id("borrowRequests"),
    eventType: v.union(
      v.literal("request.created"),
      v.literal("request.status_changed"),
    ),
  },
  handler: async (ctx, args) => {
    const request = await ctx.db.get("borrowRequests", args.requestId);
    if (!request) {
      return null;
    }
    const tool = await ctx.db.get("tools", request.toolId);
    const borrower = await ctx.db.get("users", request.borrowerId);
    const lender = await ctx.db.get("users", request.lenderId);
    if (!tool || !borrower || !lender) {
      return null;
    }

    const recipient =
      args.eventType === "request.created" || request.status === "cancelled"
        ? lender
        : borrower;

    return {
      eventType: args.eventType,
      requestId: request._id,
      status: request.status,
      toolName: tool.name,
      startDate: request.startDate,
      endDate: request.endDate,
      recipientRole:
        recipient._id === lender._id ? ("lender" as const) : ("borrower" as const),
      recipientDisplayName: recipient.displayName,
      recipientEmail: recipient.email ?? null,
      updatedAt: request.updatedAt,
    };
  },
});

export const recordEvent = internalMutation({
  args: {
    kind: v.union(
      v.literal("request_created"),
      v.literal("request_status_changed"),
      v.literal("webhook_delivered"),
      v.literal("webhook_failed"),
      v.literal("webhook_skipped"),
      v.literal("reminder_sent"),
      v.literal("reminder_failed"),
    ),
    status: v.union(
      v.literal("pending"),
      v.literal("sent"),
      v.literal("failed"),
      v.literal("skipped"),
    ),
    idempotencyKey: v.string(),
    summary: v.string(),
    requestId: v.optional(v.id("borrowRequests")),
    loanId: v.optional(v.id("loans")),
    toolId: v.optional(v.id("tools")),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotencyKey", (q) =>
        q.eq("idempotencyKey", args.idempotencyKey),
      )
      .unique();
    if (existing) {
      await ctx.db.patch("automationEvents", existing._id, {
        status: args.status,
        summary: args.summary,
        error: args.error,
      });
      return existing._id;
    }
    return await ctx.db.insert("automationEvents", {
      ...args,
      createdAt: Date.now(),
    });
  },
});

export const dispatchRequestEvent = internalAction({
  args: {
    requestId: v.id("borrowRequests"),
    eventType: v.union(
      v.literal("request.created"),
      v.literal("request.status_changed"),
    ),
  },
  handler: async (ctx, args) => {
    const payload = await ctx.runQuery(
      internal.automation.getRequestNotificationPayload,
      args,
    );
    if (!payload) {
      return { ok: false, reason: "missing_request" };
    }

    const idempotencyKey = requestEventIdempotencyKey(
      payload.requestId,
      payload.eventType,
      payload.status,
      payload.updatedAt,
    );
    const kind =
      payload.eventType === "request.created"
        ? "request_created"
        : "request_status_changed";

    const webhookUrl = env.N8N_REQUEST_WEBHOOK_URL;
    const secret = env.LENDLOOP_WEBHOOK_SECRET;
    if (!webhookUrl || !secret) {
      await ctx.runMutation(internal.automation.recordEvent, {
        kind: "webhook_skipped",
        status: "skipped",
        idempotencyKey,
        summary: "n8n is not configured; notification was not sent.",
        requestId: args.requestId,
        error: "Missing N8N_REQUEST_WEBHOOK_URL or LENDLOOP_WEBHOOK_SECRET.",
      });
      return { ok: false, reason: "not_configured" };
    }

    const body = JSON.stringify({
      eventId: idempotencyKey,
      eventType: payload.eventType,
      occurredAt: new Date().toISOString(),
      requestId: payload.requestId,
      status: payload.status,
      toolName: payload.toolName,
      startDate: payload.startDate,
      endDate: payload.endDate,
      recipientRole: payload.recipientRole,
      recipientDisplayName: payload.recipientDisplayName,
      recipientEmail: payload.recipientEmail,
    });

    let lastError = "unknown_error";
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      try {
        const timestamp = Math.floor(Date.now() / 1000).toString();
        const signature = await signBody(secret, timestamp, body);
        const response = await fetch(webhookUrl, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            [TIMESTAMP_HEADER]: timestamp,
            [SIGNATURE_HEADER]: signature,
            [EVENT_ID_HEADER]: idempotencyKey,
          },
          body,
        });
        if (!response.ok) {
          throw new Error(`n8n responded with ${response.status}`);
        }
        await ctx.runMutation(internal.automation.recordEvent, {
          kind: "webhook_delivered",
          status: "sent",
          idempotencyKey,
          summary:
            payload.eventType === "request.created"
              ? `Notified ${payload.recipientDisplayName} about a new request for ${payload.toolName}.`
              : `Notified ${payload.recipientDisplayName} that the ${payload.toolName} request is ${payload.status}.`,
          requestId: args.requestId,
        });
        return { ok: true, attempts: attempt };
      } catch (error) {
        lastError = error instanceof Error ? error.message : "webhook_failed";
        if (attempt < MAX_ATTEMPTS) {
          await new Promise((resolve) => setTimeout(resolve, 400 * attempt));
        }
      }
    }

    await ctx.runMutation(internal.automation.recordEvent, {
      kind: "webhook_failed",
      status: "failed",
      idempotencyKey,
      summary: `Could not notify n8n about ${payload.toolName}.`,
      requestId: args.requestId,
      error: lastError,
    });
    await ctx.runMutation(internal.automation.recordEvent, {
      kind,
      status: "failed",
      idempotencyKey: `${idempotencyKey}:source`,
      summary: `Request event recorded, but delivery failed.`,
      requestId: args.requestId,
      error: lastError,
    });
    return { ok: false, reason: lastError };
  },
});

export const listOverdueForIntegration = internalQuery({
  args: {},
  handler: async (ctx) => {
    const today = todayUtc();
    const active = await ctx.db
      .query("loans")
      .withIndex("by_status", (q) => q.eq("status", "active"))
      .take(200);
    const overdueMarked = await ctx.db
      .query("loans")
      .withIndex("by_status", (q) => q.eq("status", "overdue"))
      .take(200);
    const loans = [...active, ...overdueMarked].filter(
      (loan) => loan.endDate < today,
    );

    const results = [];
    for (const loan of loans) {
      const tool = await ctx.db.get("tools", loan.toolId);
      const borrower = await ctx.db.get("users", loan.borrowerId);
      if (!tool || !borrower) {
        continue;
      }
      results.push({
        loanId: loan._id,
        toolName: tool.name,
        dueDate: loan.endDate,
        daysOverdue: daysOverdue(loan.endDate, today),
        borrowerDisplayName: borrower.displayName,
        borrowerEmail: borrower.email ?? null,
        reminderCount: loan.reminderCount,
      });
    }
    return results;
  },
});

export const recordReminder = internalMutation({
  args: {
    loanId: v.id("loans"),
    idempotencyKey: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const expectedPrefix = `reminder:${args.loanId}:`;
    if (!args.idempotencyKey.startsWith(expectedPrefix)) {
      throw new Error("Invalid reminder idempotency key.");
    }

    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotencyKey", (q) =>
        q.eq("idempotencyKey", args.idempotencyKey),
      )
      .unique();
    if (existing) {
      return { duplicate: true, eventId: existing._id };
    }

    const loan = await ctx.db.get("loans", args.loanId);
    if (!loan) {
      throw new Error("Loan not found.");
    }
    if (loan.status === "returned") {
      return { duplicate: false, ignored: true };
    }

    const eventId = await ctx.db.insert("automationEvents", {
      kind: args.status === "sent" ? "reminder_sent" : "reminder_failed",
      status: args.status,
      idempotencyKey: args.idempotencyKey,
      summary:
        args.status === "sent"
          ? "Overdue reminder sent to the borrower."
          : "Overdue reminder failed.",
      loanId: loan._id,
      toolId: loan.toolId,
      requestId: loan.requestId,
      error: args.error,
      createdAt: Date.now(),
    });

    if (args.status === "sent") {
      await ctx.db.patch("loans", loan._id, {
        lastReminderAt: Date.now(),
        reminderCount: loan.reminderCount + 1,
        status: loan.endDate < todayUtc() ? "overdue" : loan.status,
      });
    }

    return { duplicate: false, eventId };
  },
});

export const reminderKeyForToday = internalQuery({
  args: { loanId: v.id("loans") },
  handler: async (_ctx, args) => {
    return reminderIdempotencyKey(args.loanId, todayUtc());
  },
});

export const listRecent = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const events = await ctx.db
      .query("automationEvents")
      .withIndex("by_createdAt")
      .order("desc")
      .take(80);
    const visible = [];
    for (const event of events) {
      if (event.loanId) {
        const loan = await ctx.db.get("loans", event.loanId);
        if (
          loan &&
          canViewLoan(actorFromUser(user), loan.borrowerId, loan.lenderId)
        ) {
          visible.push(event);
        }
        continue;
      }
      if (event.requestId) {
        const request = await ctx.db.get("borrowRequests", event.requestId);
        if (
          request &&
          canViewRequest(
            actorFromUser(user),
            request.borrowerId,
            request.lenderId,
          )
        ) {
          visible.push(event);
        }
      }
    }
    return visible
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 20)
      .map((event) => ({
        _id: event._id,
        kind: event.kind,
        status: event.status,
        summary: event.summary,
        createdAt: event.createdAt,
      }));
  },
});
