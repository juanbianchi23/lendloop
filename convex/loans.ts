import { v } from "convex/values";
import { Doc } from "./_generated/dataModel";
import {
  MutationCtx,
  QueryCtx,
  internalMutation,
  mutation,
  query,
} from "./_generated/server";
import { actorFromUser, requireUser } from "./lib/auth";
import { canMarkReturned, canViewAllLoans, canViewLoan } from "./lib/authz";
import { todayUtc } from "./lib/dates";

async function decorateLoan(ctx: QueryCtx | MutationCtx, loan: Doc<"loans">) {
  const tool = await ctx.db.get("tools", loan.toolId);
  const borrower = await ctx.db.get("users", loan.borrowerId);
  const lender = await ctx.db.get("users", loan.lenderId);
  const events = await ctx.db
    .query("automationEvents")
    .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
    .take(20);
  const requestEvents = await ctx.db
    .query("automationEvents")
    .withIndex("by_request", (q) => q.eq("requestId", loan.requestId))
    .take(20);
  const activity = [...events, ...requestEvents]
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 5)
    .map((event) => ({
      _id: event._id,
      kind: event.kind,
      status: event.status,
      summary: event.summary,
      createdAt: event.createdAt,
    }));

  return {
    _id: loan._id,
    requestId: loan.requestId,
    toolId: loan.toolId,
    borrowerId: loan.borrowerId,
    lenderId: loan.lenderId,
    startDate: loan.startDate,
    endDate: loan.endDate,
    status: loan.status,
    returnedAt: loan.returnedAt,
    lastReminderAt: loan.lastReminderAt ?? null,
    reminderCount: loan.reminderCount,
    toolName: tool?.name ?? "Removed tool",
    toolCategory: tool?.category ?? "other",
    borrowerDisplayName: borrower?.displayName ?? "Neighbor",
    lenderDisplayName: lender?.displayName ?? "Neighbor",
    activity,
  };
}

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const borrowed = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
      .take(100);
    const lent = await ctx.db
      .query("loans")
      .withIndex("by_lender", (q) => q.eq("lenderId", user._id))
      .take(100);
    const unique = new Map(
      [...borrowed, ...lent].map((loan) => [loan._id, loan]),
    );
    const decorated = await Promise.all(
      [...unique.values()].map((loan) => decorateLoan(ctx, loan)),
    );
    return decorated.sort((a, b) => b.endDate.localeCompare(a.endDate));
  },
});

export const listAll = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    if (!canViewAllLoans(actorFromUser(user))) {
      throw new Error("Admin access required.");
    }
    const loans = await ctx.db.query("loans").take(200);
    const decorated = await Promise.all(
      loans.map((loan) => decorateLoan(ctx, loan)),
    );
    return decorated.sort((a, b) => b.endDate.localeCompare(a.endDate));
  },
});

export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const loan = await ctx.db.get("loans", args.loanId);
    if (!loan) {
      throw new Error("Loan not found.");
    }
    if (!canMarkReturned(actorFromUser(user), loan.lenderId)) {
      throw new Error("Only the lender or an admin can mark a loan returned.");
    }
    if (!canViewLoan(actorFromUser(user), loan.borrowerId, loan.lenderId)) {
      throw new Error("You cannot update that loan.");
    }
    if (loan.status === "returned") {
      return;
    }

    await ctx.db.patch("loans", loan._id, {
      status: "returned",
      returnedAt: Date.now(),
    });

    const tool = await ctx.db.get("tools", loan.toolId);
    if (tool && tool.status !== "removed") {
      const stillPending = await ctx.db
        .query("borrowRequests")
        .withIndex("by_tool_and_status", (q) =>
          q.eq("toolId", tool._id).eq("status", "pending"),
        )
        .first();
      await ctx.db.patch("tools", tool._id, {
        status: stillPending ? "requested" : "available",
        updatedAt: Date.now(),
      });
    }
  },
});

export const markOverdue = internalMutation({
  args: {},
  handler: async (ctx) => {
    const today = todayUtc();
    const active = await ctx.db
      .query("loans")
      .withIndex("by_status", (q) => q.eq("status", "active"))
      .take(200);
    let updated = 0;
    for (const loan of active) {
      if (loan.endDate < today) {
        await ctx.db.patch("loans", loan._id, { status: "overdue" });
        updated += 1;
      }
    }
    return { updated };
  },
});
