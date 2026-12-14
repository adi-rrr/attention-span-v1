import { randomInt } from "node:crypto";
import { query } from "../db.js";
import { getLifecycleSettings, logSaveEvent } from "./lifecycle.js";
import { quickShortTitle } from "./titles.js";
import { download, storeSaveMedia } from "./media.js";

/**
 * The Instagram DM route. People DM a post, reel or ad to the Intent page and
 * it becomes an inbox save, the same as a phone share. Two kinds of message
 * matter:
 *  - text holding a link code: ties that Instagram account to an Intent user;
 *  - a shared post or reel (`ig_post` / `ig_reel` attachment): saved for the
 *    linked user.
 */

export type InboundAttachment = {
  type: string;
  title: string | null;
  url: string | null;
};

export type InboundMessage = {
  mid: string;
  senderId: string;
  /** The page's own id; messages it sent itself (echoes) are skipped. */
  recipientId: string;
  text: string | null;
  attachments: InboundAttachment[];
};

/** Pulls the messages out of one webhook payload. Ignores everything else. */
export function parseMessages(payload: unknown): InboundMessage[] {
  const out: InboundMessage[] = [];
  const entries = (payload as { entry?: unknown[] } | null)?.entry;
  if (!Array.isArray(entries)) return out;
  for (const entry of entries) {
    const events = (entry as { messaging?: unknown[] } | null)?.messaging;
    if (!Array.isArray(events)) continue;
    for (const ev of events) {
      const e = ev as {
        sender?: { id?: string };
        recipient?: { id?: string };
        message?: {
          mid?: string;
          text?: string;
          is_echo?: boolean;
          attachments?: { type?: string; payload?: { title?: string; url?: string } }[];
        };
      };
      const m = e.message;
      if (!m?.mid || m.is_echo || !e.sender?.id) continue;
      out.push({
        mid: m.mid,
        senderId: e.sender.id,
        recipientId: e.recipient?.id ?? "",
        text: typeof m.text === "string" ? m.text : null,
        attachments: (m.attachments ?? []).map((a) => ({
          type: a.type ?? "",
          title: typeof a.payload?.title === "string" ? a.payload.title : null,
          url: typeof a.payload?.url === "string" ? a.payload.url : null,
        })),
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Link codes

/** No 0/O/1/I/L, so a code survives being read off a phone screen. */
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_TTL_MINUTES = 15;

export async function createLinkCode(userId: string): Promise<{ code: string; expires_at: string }> {
  await query(`DELETE FROM instagram_link_codes WHERE user_id = $1`, [userId]);
  for (let attempt = 0; attempt < 5; attempt++) {
    let tail = "";
    for (let i = 0; i < 6; i++) tail += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    const code = `INTENT-${tail}`;
    const { rows } = await query<{ expires_at: string }>(
      `INSERT INTO instagram_link_codes (code, user_id, expires_at)
       VALUES ($1, $2, now() + make_interval(mins => $3))
       ON CONFLICT (code) DO NOTHING
       RETURNING expires_at`,
      [code, userId, CODE_TTL_MINUTES],
    );
    if (rows[0]) return { code, expires_at: rows[0].expires_at };
  }
  throw new Error("Could not create a link code");
}

/** The code in a DM, if it contains one: "INTENT-ABC123", any case, any spacing. */
export function findCode(text: string): string | null {
  const m = text.toUpperCase().match(/INTENT[\s-]*([A-Z0-9]{6})\b/);
  return m ? `INTENT-${m[1]}` : null;
}

/** Ties this Instagram sender to the code's user. Returns the user id, or null. */
async function redeemCode(code: string, senderId: string): Promise<string | null> {
  const { rows } = await query<{ user_id: string }>(
    `DELETE FROM instagram_link_codes
     WHERE code = $1 AND expires_at > now()
     RETURNING user_id`,
    [code],
  );
  const userId = rows[0]?.user_id;
  if (!userId) return null;
  await query(
    `INSERT INTO instagram_links (igsid, user_id) VALUES ($1, $2)
     ON CONFLICT (igsid) DO UPDATE SET user_id = EXCLUDED.user_id`,
    [senderId, userId],
  );
  return userId;
}

export async function linkStatus(userId: string): Promise<{ linked: boolean }> {
  const { rows } = await query(`SELECT 1 FROM instagram_links WHERE user_id = $1 LIMIT 1`, [userId]);
  return { linked: rows.length > 0 };
}

export async function unlink(userId: string): Promise<void> {
  await query(`DELETE FROM instagram_links WHERE user_id = $1`, [userId]);
  await query(`DELETE FROM instagram_link_codes WHERE user_id = $1`, [userId]);
}

// ---------------------------------------------------------------------------
// Saving

/** Instagram permalink for a reel/post, without tracking parameters. */
function cleanPermalink(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (!/(^|\.)instagram\.com$/i.test(u.hostname)) return null;
    return `${u.origin}${u.pathname}`;
  } catch {
    return null;
  }
}

const SHARED_TYPES = new Set(["ig_post", "ig_reel"]);

async function saveShared(userId: string, att: InboundAttachment): Promise<string> {
  // Reels come with a permalink; posts and ads usually don't (the image link
  // is a short-lived Meta CDN address, not a page).
  const sourceUrl = cleanPermalink(att.url);
  const title = (att.title ?? "").trim().slice(0, 2000);
  const { lifespanDays } = await getLifecycleSettings(userId);

  const { rows } = await query<{ id: string }>(
    `INSERT INTO saves (
       user_id, platform, source_url, title, status, expires_at,
       short_title, title_source
     ) VALUES ($1, 'instagram', $2, $3, 'inbox', now() + make_interval(days => $4), $5, $6)
     RETURNING id`,
    [
      userId,
      sourceUrl,
      title,
      lifespanDays,
      title ? quickShortTitle(title) : "Instagram post",
      "quick",
    ],
  );
  const saveId = rows[0]!.id;
  await logSaveEvent(userId, "saved", "instagram");

  if (sourceUrl) {
    // A permalink: reuse the embed-page image fetch.
    await storeSaveMedia(saveId, sourceUrl);
  } else if (att.url) {
    // No permalink: keep the image Meta handed over before the link expires.
    const file = await download(att.url);
    if (file) {
      await query(
        `INSERT INTO save_media (save_id, idx, mime, data, is_video) VALUES ($1, 0, $2, $3, false)`,
        [saveId, file.mime, file.data],
      );
    }
    await query(
      `UPDATE saves SET media_kind = $2, media_count = $3, media_checked_at = now() WHERE id = $1`,
      [saveId, file ? "image" : "none", file ? 1 : 0],
    );
  }
  // Short title and category are filled in by GET /inbox, as for any save.
  return saveId;
}

/** Handles one message. Never throws for bad input; returns what it did. */
export async function handleMessage(
  msg: InboundMessage,
): Promise<"linked" | "saved" | "duplicate" | "unlinked" | "ignored"> {
  // Meta retries on slow replies; a message id is only ever handled once.
  const { rows: fresh } = await query(
    `INSERT INTO instagram_inbound (mid, igsid) VALUES ($1, $2)
     ON CONFLICT (mid) DO NOTHING RETURNING mid`,
    [msg.mid, msg.senderId],
  );
  if (fresh.length === 0) return "duplicate";

  const shared = msg.attachments.filter((a) => SHARED_TYPES.has(a.type));

  if (shared.length === 0) {
    const code = msg.text ? findCode(msg.text) : null;
    if (code && (await redeemCode(code, msg.senderId))) return "linked";
    return "ignored";
  }

  const { rows } = await query<{ user_id: string }>(
    `SELECT user_id FROM instagram_links WHERE igsid = $1`,
    [msg.senderId],
  );
  const userId = rows[0]?.user_id;
  if (!userId) return "unlinked";

  for (const att of shared) {
    const saveId = await saveShared(userId, att);
    await query(`UPDATE instagram_inbound SET save_id = $2 WHERE mid = $1`, [msg.mid, saveId]);
  }
  return "saved";
}
