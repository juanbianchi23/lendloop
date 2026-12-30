export function friendlyError(error: unknown, fallback: string): string {
  const raw = error instanceof Error ? error.message : fallback;
  const uncaught = raw.match(/Uncaught Error: ([^\n]+)/);
  const message = (uncaught?.[1] ?? raw)
    .replace(/\[CONVEX[^\]]*\]\s*/g, "")
    .replace(/\[Request ID:[^\]]*\]\s*/g, "")
    .replace(/Server Error\s*/g, "")
    .trim();
  if (!message || message.includes(" at handler") || message.includes("../convex/")) {
    return fallback;
  }
  return message;
}
