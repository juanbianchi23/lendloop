import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.daily(
  "mark overdue loans",
  { hourUTC: 11, minuteUTC: 0 },
  internal.loans.markOverdue,
);

export default crons;
