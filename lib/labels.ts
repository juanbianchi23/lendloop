export const CATEGORY_LABELS = {
  power_tools: "Power tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  cleaning: "Cleaning",
  other: "Other",
} as const;

export const CONDITION_LABELS = {
  excellent: "Excellent",
  good: "Good",
  fair: "Fair",
} as const;

export const STATUS_LABELS = {
  available: "Available",
  requested: "Requested",
  on_loan: "On loan",
  removed: "Removed",
  pending: "Pending",
  approved: "Approved",
  declined: "Declined",
  cancelled: "Cancelled",
  active: "Active",
  overdue: "Overdue",
  returned: "Returned",
} as const;

export type Category = keyof typeof CATEGORY_LABELS;
export type Condition = keyof typeof CONDITION_LABELS;

export const CATEGORIES = Object.keys(CATEGORY_LABELS) as Category[];
export const CONDITIONS = Object.keys(CONDITION_LABELS) as Condition[];
