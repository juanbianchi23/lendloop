import { env, mutation, query } from "./_generated/server";
import { getCurrentUser, requireAdmin } from "./lib/auth";

function displayNameFromIdentity(identity: {
  name?: string | null;
  givenName?: string | null;
  email?: string | null;
}): string {
  const given = identity.givenName?.trim();
  if (given) {
    return given;
  }
  const name = identity.name?.trim();
  if (name) {
    return name.split(" ")[0] ?? name;
  }
  const email = identity.email?.trim();
  if (email) {
    return email.split("@")[0] ?? "Neighbor";
  }
  return "Neighbor";
}

export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) {
      return null;
    }
    return {
      _id: user._id,
      displayName: user.displayName,
      role: user.role,
      isTrustedLender: user.isTrustedLender,
    };
  },
});

export const ensureCurrentUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error("Sign in required.");
    }

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();

    const email = identity.email?.trim().toLowerCase();
    const displayName = displayNameFromIdentity(identity);
    const bootstrapEmail = env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
    const shouldBootstrapAdmin = Boolean(
      bootstrapEmail && email && bootstrapEmail === email,
    );

    if (existing) {
      const patch: {
        displayName?: string;
        email?: string;
        role?: "admin";
      } = {};
      if (existing.displayName !== displayName) {
        patch.displayName = displayName;
      }
      if (email && existing.email !== email) {
        patch.email = email;
      }
      if (shouldBootstrapAdmin && existing.role !== "admin") {
        patch.role = "admin";
      }
      if (Object.keys(patch).length > 0) {
        await ctx.db.patch("users", existing._id, patch);
      }
      return existing._id;
    }

    const adminExists = await ctx.db
      .query("users")
      .withIndex("by_role", (q) => q.eq("role", "admin"))
      .first();

    return await ctx.db.insert("users", {
      clerkId: identity.subject,
      email,
      displayName,
      role: shouldBootstrapAdmin || !adminExists ? "admin" : "user",
      isTrustedLender: false,
      isSeed: false,
    });
  },
});

export const listNeighbors = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const users = await ctx.db.query("users").take(200);
    return users.map((user) => ({
      _id: user._id,
      displayName: user.displayName,
      role: user.role,
      isTrustedLender: user.isTrustedLender,
      isSeed: user.isSeed,
    }));
  },
});
