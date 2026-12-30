import { mutation } from "./_generated/server";
import { requireUser } from "./lib/auth";
import { todayUtc } from "./lib/dates";

const SAMPLE_NEIGHBORS = [
  {
    clerkId: "seed:lucia",
    displayName: "Lucía",
    email: "lucia.seed@example.invalid",
    isTrustedLender: true,
  },
  {
    clerkId: "seed:martin",
    displayName: "Martín",
    email: "martin.seed@example.invalid",
    isTrustedLender: false,
  },
  {
    clerkId: "seed:sofia",
    displayName: "Sofía",
    email: "sofia.seed@example.invalid",
    isTrustedLender: true,
  },
] as const;

const SAMPLE_TOOLS = [
  {
    ownerClerkId: "seed:lucia",
    name: "Cordless drill",
    category: "power_tools" as const,
    condition: "good" as const,
    description: "18V drill with two batteries and a bit set. Fine for shelves and curtain rods.",
  },
  {
    ownerClerkId: "seed:martin",
    name: "Hedge trimmer",
    category: "garden" as const,
    condition: "fair" as const,
    description: "Corded trimmer, recently sharpened. Please return with the blade cover on.",
  },
  {
    ownerClerkId: "seed:sofia",
    name: "Stand mixer",
    category: "kitchen" as const,
    condition: "excellent" as const,
    description: "Bowl-lift mixer with dough hook and whisk. Great for weekend baking.",
  },
  {
    ownerClerkId: "seed:lucia",
    name: "Two-person tent",
    category: "camping" as const,
    condition: "good" as const,
    description: "Lightweight tent with footprint. Poles and stakes are in the side pocket.",
  },
  {
    ownerClerkId: "seed:martin",
    name: "Carpet cleaner",
    category: "cleaning" as const,
    condition: "good" as const,
    description: "Upright extractor. Please empty the dirty tank before bringing it back.",
  },
  {
    ownerClerkId: "seed:sofia",
    name: "Pressure washer",
    category: "garden" as const,
    condition: "excellent" as const,
    description: "Electric washer with patio attachment. Useful for bikes, bins, and the front step.",
  },
];

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export const loadSampleNeighborhood = mutation({
  args: {},
  handler: async (ctx) => {
    const currentUser = await requireUser(ctx);
    const neighborIds = new Map<string, (typeof currentUser)["_id"]>();

    for (const neighbor of SAMPLE_NEIGHBORS) {
      const existing = await ctx.db
        .query("users")
        .withIndex("by_clerkId", (q) => q.eq("clerkId", neighbor.clerkId))
        .unique();
      if (existing) {
        neighborIds.set(neighbor.clerkId, existing._id);
        continue;
      }
      const id = await ctx.db.insert("users", {
        clerkId: neighbor.clerkId,
        email: neighbor.email,
        displayName: neighbor.displayName,
        role: "user",
        isTrustedLender: neighbor.isTrustedLender,
        isSeed: true,
      });
      neighborIds.set(neighbor.clerkId, id);
    }

    for (const sample of SAMPLE_TOOLS) {
      const ownerId = neighborIds.get(sample.ownerClerkId);
      if (!ownerId) {
        continue;
      }
      const owned = await ctx.db
        .query("tools")
        .withIndex("by_owner", (q) => q.eq("ownerId", ownerId))
        .take(50);
      if (owned.some((tool) => tool.name === sample.name && tool.status !== "removed")) {
        continue;
      }
      await ctx.db.insert("tools", {
        ownerId,
        name: sample.name,
        category: sample.category,
        condition: sample.condition,
        description: sample.description,
        status: "available",
        updatedAt: Date.now(),
      });
    }

    const myTools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", currentUser._id))
      .take(50);
    let demoTool = myTools.find((tool) => tool.status !== "removed");
    if (!demoTool) {
      const toolId = await ctx.db.insert("tools", {
        ownerId: currentUser._id,
        name: "Extension ladder",
        category: "other",
        condition: "good",
        description: "Aluminum 3-section ladder. Please use a second person to carry it.",
        status: "requested",
        updatedAt: Date.now(),
      });
      demoTool = (await ctx.db.get("tools", toolId))!;
    }

    const luciaId = neighborIds.get("seed:lucia");
    if (luciaId && demoTool) {
      const incoming = await ctx.db
        .query("borrowRequests")
        .withIndex("by_tool", (q) => q.eq("toolId", demoTool!._id))
        .take(50);
      if (!incoming.some((request) => request.borrowerId === luciaId)) {
        const today = todayUtc();
        await ctx.db.insert("borrowRequests", {
          toolId: demoTool._id,
          borrowerId: luciaId,
          lenderId: currentUser._id,
          startDate: addDays(today, 2),
          endDate: addDays(today, 4),
          note: "Need it to clean the gutters this weekend.",
          status: "pending",
          updatedAt: Date.now(),
        });
        if (demoTool.status === "available") {
          await ctx.db.patch("tools", demoTool._id, {
            status: "requested",
            updatedAt: Date.now(),
          });
        }
      }
    }

    return { ok: true };
  },
});
