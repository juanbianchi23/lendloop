import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { Id } from "./_generated/dataModel";
import { env, httpAction } from "./_generated/server";
import {
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  reminderIdempotencyKey,
  verifySignature,
} from "./lib/hmac";
import { todayUtc } from "./lib/dates";

const http = httpRouter();

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function readVerifiedBody(request: Request): Promise<
  | { ok: true; rawBody: string }
  | { ok: false; response: Response }
> {
  const secret = env.LENDLOOP_WEBHOOK_SECRET;
  if (!secret) {
    return {
      ok: false,
      response: json(503, { error: "integration_not_configured" }),
    };
  }
  const rawBody = await request.text();
  const verdict = await verifySignature({
    secret,
    timestamp: request.headers.get(TIMESTAMP_HEADER),
    signature: request.headers.get(SIGNATURE_HEADER),
    rawBody,
  });
  if (!verdict.ok) {
    return { ok: false, response: json(401, { error: "unauthorized" }) };
  }
  return { ok: true, rawBody };
}

http.route({
  path: "/integrations/n8n/overdue-loans",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const verified = await readVerifiedBody(request);
    if (!verified.ok) {
      return verified.response;
    }
    await ctx.runMutation(internal.loans.markOverdue, {});
    const loans = await ctx.runQuery(
      internal.automation.listOverdueForIntegration,
      {},
    );
    return json(200, {
      generatedAt: new Date().toISOString(),
      day: todayUtc(),
      loans,
    });
  }),
});

http.route({
  path: "/integrations/n8n/reminders",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const verified = await readVerifiedBody(request);
    if (!verified.ok) {
      return verified.response;
    }

    let parsed: {
      loanId?: string;
      idempotencyKey?: string;
      status?: "sent" | "failed";
      error?: string;
    };
    try {
      parsed = JSON.parse(verified.rawBody) as typeof parsed;
    } catch {
      return json(400, { error: "invalid_json" });
    }

    if (!parsed.loanId || (parsed.status !== "sent" && parsed.status !== "failed")) {
      return json(400, { error: "invalid_payload" });
    }

    const idempotencyKey =
      parsed.idempotencyKey ?? reminderIdempotencyKey(parsed.loanId, todayUtc());

    try {
      const result = await ctx.runMutation(internal.automation.recordReminder, {
        loanId: parsed.loanId as Id<"loans">,
        idempotencyKey,
        status: parsed.status,
        error: parsed.error,
      });
      return json(200, result);
    } catch (error) {
      const message = error instanceof Error ? error.message : "write_failed";
      return json(400, { error: message });
    }
  }),
});

http.route({
  path: "/integrations/n8n/health",
  method: "GET",
  handler: httpAction(async () => {
    return json(200, { ok: true, service: "lendloop" });
  }),
});

export default http;
