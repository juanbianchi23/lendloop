import { v } from "convex/values";

export const CATEGORIES = [
  "power_tools",
  "garden",
  "kitchen",
  "camping",
  "cleaning",
  "other",
] as const;

export const CONDITIONS = ["excellent", "good", "fair"] as const;

export const categoryValidator = v.union(
  v.literal("power_tools"),
  v.literal("garden"),
  v.literal("kitchen"),
  v.literal("camping"),
  v.literal("cleaning"),
  v.literal("other"),
);

export const conditionValidator = v.union(
  v.literal("excellent"),
  v.literal("good"),
  v.literal("fair"),
);

export const roleValidator = v.union(v.literal("user"), v.literal("admin"));

export const toolStatusValidator = v.union(
  v.literal("available"),
  v.literal("requested"),
  v.literal("on_loan"),
  v.literal("removed"),
);

export const requestStatusValidator = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
);

export const loanStatusValidator = v.union(
  v.literal("active"),
  v.literal("overdue"),
  v.literal("returned"),
);

export const automationKindValidator = v.union(
  v.literal("request_created"),
  v.literal("request_status_changed"),
  v.literal("webhook_delivered"),
  v.literal("webhook_failed"),
  v.literal("webhook_skipped"),
  v.literal("reminder_sent"),
  v.literal("reminder_failed"),
);

export const automationStatusValidator = v.union(
  v.literal("pending"),
  v.literal("sent"),
  v.literal("failed"),
  v.literal("skipped"),
);

export type Category = (typeof CATEGORIES)[number];
export type Condition = (typeof CONDITIONS)[number];
export type Role = "user" | "admin";
