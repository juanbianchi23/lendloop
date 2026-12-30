const SIGNATURE_PREFIX = "sha256=";
const MAX_SKEW_SECONDS = 300;

export const SIGNATURE_HEADER = "x-lendloop-signature";
export const TIMESTAMP_HEADER = "x-lendloop-timestamp";
export const EVENT_ID_HEADER = "x-lendloop-event-id";

function bytesToHex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function timingSafeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) {
    return false;
  }
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

export function signedPayload(timestamp: string, rawBody: string): string {
  return `${timestamp}.${rawBody}`;
}

export async function hmacSha256Hex(
  secret: string,
  message: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(message),
  );
  return bytesToHex(signature);
}

export async function signBody(
  secret: string,
  timestamp: string,
  rawBody: string,
): Promise<string> {
  const digest = await hmacSha256Hex(secret, signedPayload(timestamp, rawBody));
  return `${SIGNATURE_PREFIX}${digest}`;
}

export function isFreshTimestamp(
  timestamp: string,
  nowSeconds = Math.floor(Date.now() / 1000),
  maxSkewSeconds = MAX_SKEW_SECONDS,
): boolean {
  if (!/^[0-9]{1,12}$/.test(timestamp)) {
    return false;
  }
  const parsed = Number(timestamp);
  return Math.abs(nowSeconds - parsed) <= maxSkewSeconds;
}

export async function verifySignature(options: {
  secret: string;
  timestamp: string | null;
  signature: string | null;
  rawBody: string;
  nowSeconds?: number;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  const { secret, timestamp, signature, rawBody, nowSeconds } = options;
  if (!timestamp || !signature) {
    return { ok: false, reason: "missing_signature" };
  }
  if (!isFreshTimestamp(timestamp, nowSeconds)) {
    return { ok: false, reason: "stale_timestamp" };
  }
  const expected = await signBody(secret, timestamp, rawBody);
  const received = signature.trim().toLowerCase();
  if (!timingSafeEqual(expected, received)) {
    return { ok: false, reason: "invalid_signature" };
  }
  return { ok: true };
}

export function reminderIdempotencyKey(loanId: string, day: string): string {
  return `reminder:${loanId}:${day}`;
}

export function requestEventIdempotencyKey(
  requestId: string,
  eventType: string,
  status: string,
  updatedAt: number,
): string {
  return `request:${requestId}:${eventType}:${status}:${updatedAt}`;
}
