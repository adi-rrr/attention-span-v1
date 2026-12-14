import { createHmac, timingSafeEqual } from "node:crypto";
import type { FastifyPluginAsync } from "fastify";
import { httpError } from "../httpError.js";
import { query } from "../db.js";
import { handleMessage, parseMessages } from "../services/instagramInbound.js";

/**
 * Instagram messaging webhook. LOG-ONLY for now: it proves the connection and
 * shows what Instagram sends when someone shares a post, reel or ad to the
 * Intent page. It saves nothing.
 *
 * Meta calls it twice over:
 *  - GET  once, when the callback URL is saved in the dashboard: it must echo
 *    `hub.challenge` back if `hub.verify_token` is ours.
 *  - POST for every event, signed in `X-Hub-Signature-256` (HMAC-SHA256 of the
 *    raw body, keyed with the app secret).
 *
 * Neither call has a signed-in user, so app.ts lists this path as open; the
 * verify token and the signature are the checks instead.
 */

/**
 * Instagram Login apps show their own "Instagram app secret" next to the
 * Meta app secret, and it isn't obvious which one signs the webhooks. Accept
 * either; at least one must be set.
 */
const SECRET_NAMES = ["INSTAGRAM_APP_SECRET", "META_APP_SECRET"] as const;

/** Never log more than this many characters of one payload. */
const MAX_LOGGED_CHARS = 20_000;

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function hasAnySecret(): boolean {
  return SECRET_NAMES.some((name) => Boolean(process.env[name]?.trim()));
}

/** Which configured secret produced this signature, or null if none did. */
function matchingSecret(raw: string, header: string): string | null {
  for (const name of SECRET_NAMES) {
    const secret = process.env[name]?.trim();
    if (!secret) continue;
    const expected = `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;
    if (safeEqual(expected, header)) return name;
  }
  return null;
}

export const instagramWebhookRoutes: FastifyPluginAsync = async (app) => {
  // The signature covers the exact bytes Meta sent, so keep the body as text.
  app.addContentTypeParser(
    "application/json",
    { parseAs: "string" },
    (_req, body, done) => done(null, body),
  );

  app.get("/webhooks/instagram", async (req, reply) => {
    const verifyToken = process.env.META_VERIFY_TOKEN?.trim();
    if (!verifyToken) throw httpError(503, "Webhook is not configured");

    const q = req.query as Record<string, string | undefined>;
    const challenge = q["hub.challenge"];
    if (
      q["hub.mode"] === "subscribe" &&
      challenge &&
      typeof q["hub.verify_token"] === "string" &&
      safeEqual(q["hub.verify_token"], verifyToken)
    ) {
      return reply.type("text/plain").send(challenge);
    }
    throw httpError(403, "Verification failed");
  });

  app.post("/webhooks/instagram", async (req, reply) => {
    if (!hasAnySecret()) throw httpError(503, "Webhook is not configured");

    const raw = typeof req.body === "string" ? req.body : "";
    const header = req.headers["x-hub-signature-256"];
    const matched = typeof header === "string" ? matchingSecret(raw, header) : null;
    if (!matched) {
      // Never log the body here: it isn't proven to come from Meta.
      req.log.warn(
        { hasSignature: typeof header === "string", bytes: raw.length },
        "[ig-webhook] rejected: signature did not match",
      );
      throw httpError(401, "Invalid signature");
    }

    // One line so it is easy to find in the Vercel runtime logs.
    console.log(
      `[ig-webhook] verified (${matched}) ${raw.slice(0, MAX_LOGGED_CHARS)}`,
    );

    // Save what was shared. Done before replying: a serverless function may
    // be frozen once it has answered. One bad message must not fail the rest
    // or the 200, or Meta would retry the whole batch.
    let payload: unknown = null;
    try {
      payload = JSON.parse(raw);
    } catch {
      /* not JSON: nothing to do */
    }
    for (const msg of parseMessages(payload)) {
      try {
        const result = await handleMessage(msg);
        console.log(`[ig-webhook] message ${msg.mid.slice(-8)}: ${result}`);
      } catch (err) {
        console.error("[ig-webhook] failed to handle message", err);
        // Forget it, so Meta's retry gets another go.
        await query(`DELETE FROM instagram_inbound WHERE mid = $1`, [msg.mid]).catch(() => {});
        throw httpError(500, "Could not handle message");
      }
    }
    // Meta retries unless it gets a quick 200.
    return reply.code(200).send({ received: true });
  });
};
