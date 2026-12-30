import { describe, expect, it } from "vitest";
import {
  hmacSha256Hex,
  isFreshTimestamp,
  reminderIdempotencyKey,
  signBody,
  signedPayload,
  timingSafeEqual,
  verifySignature,
} from "../convex/lib/hmac";

const SECRET = "test-lendloop-secret";

describe("HMAC signing", () => {
  it("signs timestamp and raw body with a sha256 prefix", async () => {
    const signature = await signBody(SECRET, "1700000000", '{"ok":true}');
    expect(signature.startsWith("sha256=")).toBe(true);
    expect(signature).toHaveLength("sha256=".length + 64);
  });

  it("verifies a matching signature", async () => {
    const timestamp = "1700000000";
    const rawBody = '{"eventId":"abc"}';
    const signature = await signBody(SECRET, timestamp, rawBody);
    await expect(
      verifySignature({
        secret: SECRET,
        timestamp,
        signature,
        rawBody,
        nowSeconds: 1700000000,
      }),
    ).resolves.toEqual({ ok: true });
  });

  it("rejects a tampered body", async () => {
    const timestamp = "1700000000";
    const signature = await signBody(SECRET, timestamp, '{"eventId":"abc"}');
    await expect(
      verifySignature({
        secret: SECRET,
        timestamp,
        signature,
        rawBody: '{"eventId":"changed"}',
        nowSeconds: 1700000000,
      }),
    ).resolves.toEqual({ ok: false, reason: "invalid_signature" });
  });

  it("rejects a stale timestamp", async () => {
    const timestamp = "1700000000";
    const rawBody = "{}";
    const signature = await signBody(SECRET, timestamp, rawBody);
    await expect(
      verifySignature({
        secret: SECRET,
        timestamp,
        signature,
        rawBody,
        nowSeconds: 1700000000 + 301,
      }),
    ).resolves.toEqual({ ok: false, reason: "stale_timestamp" });
  });

  it("rejects missing headers", async () => {
    await expect(
      verifySignature({
        secret: SECRET,
        timestamp: null,
        signature: null,
        rawBody: "{}",
      }),
    ).resolves.toEqual({ ok: false, reason: "missing_signature" });
  });

  it("uses a stable signed payload format", () => {
    expect(signedPayload("12", '{"a":1}')).toBe('12.{"a":1}');
  });

  it("compares signatures in length-safe fashion", () => {
    expect(timingSafeEqual("abcd", "abcd")).toBe(true);
    expect(timingSafeEqual("abcd", "abce")).toBe(false);
    expect(timingSafeEqual("abcd", "abc")).toBe(false);
  });

  it("accepts timestamps inside the skew window", () => {
    expect(isFreshTimestamp("1000", 1000)).toBe(true);
    expect(isFreshTimestamp("1000", 1300)).toBe(true);
    expect(isFreshTimestamp("1000", 1301)).toBe(false);
    expect(isFreshTimestamp("nope", 1000)).toBe(false);
  });

  it("builds a daily reminder idempotency key", () => {
    expect(reminderIdempotencyKey("loan_123", "2026-12-30")).toBe(
      "reminder:loan_123:2026-12-30",
    );
  });

  it("produces a deterministic digest", async () => {
    const first = await hmacSha256Hex(SECRET, "payload");
    const second = await hmacSha256Hex(SECRET, "payload");
    expect(first).toBe(second);
  });
});
