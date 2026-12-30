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
