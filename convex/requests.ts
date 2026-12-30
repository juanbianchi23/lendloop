import { v } from "convex/values";
import { internal } from "./_generated/api";
import { Doc } from "./_generated/dataModel";
import { MutationCtx, QueryCtx, mutation, query } from "./_generated/server";
import { actorFromUser, requireUser } from "./lib/auth";
import {
  canBorrowOwnTool,
  canCancelRequest,
  canDecideRequest,
  canViewRequest,
} from "./lib/authz";
import { assertDateRange, rangesOverlap } from "./lib/dates";

async function decorateRequest(
  ctx: QueryCtx | MutationCtx,
  request: Doc<"borrowRequests">,
) {
  const tool = await ctx.db.get("tools", request.toolId);
  const borrower = await ctx.db.get("users", request.borrowerId);
  const lender = await ctx.db.get("users", request.lenderId);
  return {
    _id: request._id,
    toolId: request.toolId,
    borrowerId: request.borrowerId,
    lenderId: request.lenderId,
    startDate: request.startDate,
    endDate: request.endDate,
    note: request.note,
    status: request.status,
    updatedAt: request.updatedAt,
    toolName: tool?.name ?? "Removed tool",
    toolCategory: tool?.category ?? "other",
    borrowerDisplayName: borrower?.displayName ?? "Neighbor",
    lenderDisplayName: lender?.displayName ?? "Neighbor",
  };
}

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const requests = await ctx.db
      .query("borrowRequests")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
      .take(100);
    const decorated = await Promise.all(
      requests.map((request) => decorateRequest(ctx, request)),
    );
    return decorated.sort((a, b) => b.updatedAt - a.updatedAt);
  },
});

export const listIncoming = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const requests = await ctx.db
      .query("borrowRequests")
      .withIndex("by_lender", (q) => q.eq("lenderId", user._id))
      .take(100);
    const decorated = await Promise.all(
      requests.map((request) => decorateRequest(ctx, request)),
    );
    return decorated.sort((a, b) => b.updatedAt - a.updatedAt);
  },
});

export const create = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    assertDateRange(args.startDate, args.endDate);
    const tool = await ctx.db.get("tools", args.toolId);
    if (!tool || tool.status === "removed") {
      throw new Error("That tool is no longer listed.");
    }
    if (!canBorrowOwnTool(user._id, tool.ownerId)) {
      throw new Error("You cannot borrow your own tool.");
    }
    if (tool.status === "on_loan") {
      throw new Error("That tool is currently on loan.");
    }

    const existing = await ctx.db
      .query("borrowRequests")
      .withIndex("by_tool", (q) => q.eq("toolId", tool._id))
      .take(50);
    const duplicate = existing.find(
      (request) =>
        request.borrowerId === user._id &&
        request.status === "pending" &&
        rangesOverlap(
          request.startDate,
          request.endDate,
          args.startDate,
          args.endDate,
        ),
    );
    if (duplicate) {
      throw new Error("You already have a pending request for those dates.");
    }

    const note = args.note?.trim();
    if (note && note.length > 240) {
      throw new Error("Notes must be 240 characters or fewer.");
    }

    const requestId = await ctx.db.insert("borrowRequests", {
      toolId: tool._id,
      borrowerId: user._id,
      lenderId: tool.ownerId,
      startDate: args.startDate,
      endDate: args.endDate,
      note: note || undefined,
      status: "pending",
      updatedAt: Date.now(),
    });

    if (tool.status === "available") {
      await ctx.db.patch("tools", tool._id, {
        status: "requested",
        updatedAt: Date.now(),
      });
    }

    await ctx.scheduler.runAfter(0, internal.automation.dispatchRequestEvent, {
      requestId,
      eventType: "request.created",
    });

    return requestId;
  },
});

export const decide = mutation({
  args: {
    requestId: v.id("borrowRequests"),
    decision: v.union(v.literal("approved"), v.literal("declined")),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const request = await ctx.db.get("borrowRequests", args.requestId);
    if (!request) {
      throw new Error("Request not found.");
    }
    if (!canDecideRequest(actorFromUser(user), request.lenderId)) {
      throw new Error("You can only decide requests for your own tools.");
    }
    if (request.status !== "pending") {
      throw new Error("That request has already been handled.");
    }

    const tool = await ctx.db.get("tools", request.toolId);
    if (!tool || tool.status === "removed") {
      throw new Error("That listing is no longer available.");
    }

    if (args.decision === "approved") {
      if (tool.status === "on_loan") {
        throw new Error("This tool is already on loan.");
      }
      const overlappingLoan = (
        await ctx.db
          .query("loans")
          .withIndex("by_tool", (q) => q.eq("toolId", tool._id))
          .take(50)
      ).find(
        (loan) =>
          loan.status !== "returned" &&
          rangesOverlap(
            loan.startDate,
            loan.endDate,
            request.startDate,
            request.endDate,
          ),
      );
      if (overlappingLoan) {
        throw new Error("Those dates overlap an existing loan.");
      }

      await ctx.db.insert("loans", {
        requestId: request._id,
        toolId: tool._id,
        borrowerId: request.borrowerId,
        lenderId: request.lenderId,
        startDate: request.startDate,
        endDate: request.endDate,
        status: "active",
        reminderCount: 0,
      });
      await ctx.db.patch("tools", tool._id, {
        status: "on_loan",
        updatedAt: Date.now(),
      });

      const otherPending = await ctx.db
        .query("borrowRequests")
        .withIndex("by_tool_and_status", (q) =>
          q.eq("toolId", tool._id).eq("status", "pending"),
        )
        .take(50);
      for (const other of otherPending) {
        if (other._id !== request._id) {
          await ctx.db.patch("borrowRequests", other._id, {
            status: "declined",
            updatedAt: Date.now(),
          });
          await ctx.scheduler.runAfter(
            0,
            internal.automation.dispatchRequestEvent,
            {
              requestId: other._id,
              eventType: "request.status_changed",
            },
          );
        }
      }
    } else {
      const remainingPending = (
        await ctx.db
          .query("borrowRequests")
          .withIndex("by_tool_and_status", (q) =>
            q.eq("toolId", tool._id).eq("status", "pending"),
          )
          .take(50)
      ).filter((item) => item._id !== request._id);
      if (tool.status === "requested" && remainingPending.length === 0) {
        await ctx.db.patch("tools", tool._id, {
          status: "available",
          updatedAt: Date.now(),
        });
      }
    }

    await ctx.db.patch("borrowRequests", request._id, {
      status: args.decision,
      updatedAt: Date.now(),
    });

    await ctx.scheduler.runAfter(0, internal.automation.dispatchRequestEvent, {
      requestId: request._id,
      eventType: "request.status_changed",
    });
  },
});

export const cancel = mutation({
  args: { requestId: v.id("borrowRequests") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const request = await ctx.db.get("borrowRequests", args.requestId);
    if (!request) {
      throw new Error("Request not found.");
    }
    if (!canCancelRequest(actorFromUser(user), request.borrowerId)) {
      throw new Error("You can only cancel your own requests.");
    }
    if (request.status !== "pending") {
      throw new Error("Only pending requests can be cancelled.");
    }
    await ctx.db.patch("borrowRequests", request._id, {
      status: "cancelled",
      updatedAt: Date.now(),
    });

    const tool = await ctx.db.get("tools", request.toolId);
    if (tool && tool.status === "requested") {
      const remainingPending = (
        await ctx.db
          .query("borrowRequests")
          .withIndex("by_tool_and_status", (q) =>
            q.eq("toolId", tool._id).eq("status", "pending"),
          )
          .take(50)
      ).filter((item) => item._id !== request._id);
      if (remainingPending.length === 0) {
        await ctx.db.patch("tools", tool._id, {
          status: "available",
          updatedAt: Date.now(),
        });
      }
    }

    await ctx.scheduler.runAfter(0, internal.automation.dispatchRequestEvent, {
      requestId: request._id,
      eventType: "request.status_changed",
    });
  },
});

export const getForViewer = query({
  args: { requestId: v.id("borrowRequests") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const request = await ctx.db.get("borrowRequests", args.requestId);
    if (!request) {
      return null;
    }
    if (
      !canViewRequest(actorFromUser(user), request.borrowerId, request.lenderId)
    ) {
      throw new Error("You cannot view that request.");
    }
    return await decorateRequest(ctx, request);
  },
});
