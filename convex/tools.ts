import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { actorFromUser, getCurrentUser, requireUser } from "./lib/auth";
import { canDeleteListing, canEditListing } from "./lib/authz";
import {
  categoryValidator,
  conditionValidator,
} from "./lib/validators";

const MAX_NAME = 80;
const MAX_DESCRIPTION = 400;

function assertListingFields(name: string, description: string) {
  const trimmedName = name.trim();
  const trimmedDescription = description.trim();
  if (trimmedName.length < 2 || trimmedName.length > MAX_NAME) {
    throw new Error("Tool name must be between 2 and 80 characters.");
  }
  if (trimmedDescription.length < 8 || trimmedDescription.length > MAX_DESCRIPTION) {
    throw new Error("Description must be between 8 and 400 characters.");
  }
  return { name: trimmedName, description: trimmedDescription };
}

export const listAvailablePublic = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_status", (q) => q.eq("status", "available"))
      .take(100);
    return tools
      .map((tool) => ({
        _id: tool._id,
        name: tool.name,
        category: tool.category,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const listBoard = query({
  args: {
    category: v.optional(categoryValidator),
  },
  handler: async (ctx, args) => {
    await requireUser(ctx);
    const tools = args.category
      ? await ctx.db
          .query("tools")
          .withIndex("by_category", (q) => q.eq("category", args.category!))
          .take(100)
      : await ctx.db.query("tools").take(100);

    const visible = tools.filter((tool) => tool.status !== "removed");
    const owners = new Map(
      await Promise.all(
        [...new Set(visible.map((tool) => tool.ownerId))].map(async (ownerId) => {
          const owner = await ctx.db.get("users", ownerId);
          return [ownerId, owner] as const;
        }),
      ),
    );

    return visible
      .map((tool) => {
        const owner = owners.get(tool.ownerId);
        return {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          status: tool.status,
          ownerId: tool.ownerId,
          ownerDisplayName: owner?.displayName ?? "Neighbor",
          ownerIsTrusted: owner?.isTrustedLender ?? false,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .take(100);
    return tools
      .filter((tool) => tool.status !== "removed")
      .sort((a, b) => b.updatedAt - a.updatedAt);
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const fields = assertListingFields(args.name, args.description);
    return await ctx.db.insert("tools", {
      ownerId: user._id,
      name: fields.name,
      category: args.category,
      condition: args.condition,
      description: fields.description,
      status: "available",
      updatedAt: Date.now(),
    });
  },
});

export const update = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get("tools", args.toolId);
    if (!tool || tool.status === "removed") {
      throw new Error("Listing not found.");
    }
    if (!canEditListing(actorFromUser(user), tool.ownerId)) {
      throw new Error("You can only edit your own listings.");
    }
    if (tool.status === "on_loan") {
      throw new Error("Return the tool before editing this listing.");
    }
    const fields = assertListingFields(args.name, args.description);
    await ctx.db.patch("tools", tool._id, {
      name: fields.name,
      category: args.category,
      condition: args.condition,
      description: fields.description,
      updatedAt: Date.now(),
    });
  },
});

export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get("tools", args.toolId);
    if (!tool || tool.status === "removed") {
      throw new Error("Listing not found.");
    }
    if (!canDeleteListing(actorFromUser(user), tool.ownerId)) {
      throw new Error("You can only remove your own listings.");
    }
    if (tool.status === "on_loan") {
      throw new Error("This tool is currently on loan.");
    }

    const pending = await ctx.db
      .query("borrowRequests")
      .withIndex("by_tool_and_status", (q) =>
        q.eq("toolId", tool._id).eq("status", "pending"),
      )
      .take(50);
    for (const request of pending) {
      await ctx.db.patch("borrowRequests", request._id, {
        status: "cancelled",
        updatedAt: Date.now(),
      });
    }

    await ctx.db.patch("tools", tool._id, {
      status: "removed",
      updatedAt: Date.now(),
    });
  },
});

export const viewer = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    return user
      ? { userId: user._id, role: user.role, displayName: user.displayName }
      : null;
  },
});
