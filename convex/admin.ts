import { v } from "convex/values";
import { mutation } from "./_generated/server";
import { actorFromUser, requireAdmin } from "./lib/auth";
import { canManageTrustedLender } from "./lib/authz";

export const setTrustedLender = mutation({
  args: {
    userId: v.id("users"),
    isTrustedLender: v.boolean(),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx);
    if (!canManageTrustedLender(actorFromUser(admin))) {
      throw new Error("Admin access required.");
    }
    const user = await ctx.db.get("users", args.userId);
    if (!user) {
      throw new Error("Neighbor not found.");
    }
    await ctx.db.patch("users", user._id, { isTrustedLender: args.isTrustedLender });
  },
});
