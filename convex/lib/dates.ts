const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

export function todayUtc(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function assertDateRange(startDate: string, endDate: string): void {
  if (!isIsoDate(startDate) || !isIsoDate(endDate)) {
    throw new Error("Dates must use YYYY-MM-DD.");
  }
  if (endDate < startDate) {
    throw new Error("The return date must be on or after the start date.");
  }
}

export function rangesOverlap(
  startA: string,
  endA: string,
  startB: string,
  endB: string,
): boolean {
  return startA <= endB && startB <= endA;
}

export function daysOverdue(endDate: string, today = todayUtc()): number {
  if (endDate >= today) {
    return 0;
  }
  const end = Date.parse(`${endDate}T00:00:00.000Z`);
  const current = Date.parse(`${today}T00:00:00.000Z`);
  return Math.round((current - end) / 86_400_000);
}

export function formatRelativeTime(fromMs: number, nowMs = Date.now()): string {
  const deltaSeconds = Math.max(0, Math.round((nowMs - fromMs) / 1000));
  if (deltaSeconds < 60) {
    return "just now";
  }
  const minutes = Math.round(deltaSeconds / 60);
  if (minutes < 60) {
    return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 48) {
    return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  }
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}
