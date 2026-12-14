import { query } from "../db.js";
import { httpError } from "../httpError.js";
import { transcribeAudio } from "./transcripts/index.js";

/**
 * Memories: proof that something was done, kept as a moment rather than a
 * checkbox (docs/action-loop.md). A line of text, a photo, or a voice memo
 * that is transcribed so it can be read and searched later. They outlive the
 * save: letting the post go keeps the memory.
 */

export type MemoryKind = "text" | "photo" | "voice";

export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
export const MAX_VOICE_BYTES = 10 * 1024 * 1024;

const LIST_FIELDS = `m.id, m.kind, m.text, m.save_id, m.session_id, m.save_title, m.mime,
  m.created_at, (m.data IS NOT NULL) AS has_media`;

export async function addMemory(
  userId: string,
  input: {
    kind: MemoryKind;
    text?: string;
    save_id?: string | null;
    session_id?: string | null;
    /** data: URL for a photo or voice memo. */
    media?: string;
  },
) {
  let mime: string | null = null;
  let data: Buffer | null = null;
  let text = input.text?.trim() || null;

  if (input.kind !== "text") {
    if (!input.media?.startsWith("data:")) throw httpError(400, "Attach the photo or voice memo.");
    mime = input.media.slice(5, input.media.indexOf(";"));
    data = Buffer.from(input.media.slice(input.media.indexOf(",") + 1), "base64");
    const max = input.kind === "photo" ? MAX_PHOTO_BYTES : MAX_VOICE_BYTES;
    if (!data.length || data.length > max) throw httpError(413, "That file is too large.");
    if (input.kind === "photo" && !mime.startsWith("image/")) throw httpError(400, "That isn't a photo.");
    if (input.kind === "voice" && !/^(audio|video)\//.test(mime)) throw httpError(400, "That isn't audio.");
  } else if (!text) {
    throw httpError(400, "Write a line about it.");
  }

  // A voice memo is read back as text in the timeline and in throwbacks.
  if (input.kind === "voice" && data && mime && !text) {
    text = (await transcribeAudio(data, mime)).text || null;
  }

  let saveTitle: string | null = null;
  if (input.save_id) {
    const { rows } = await query<{ t: string }>(
      `SELECT COALESCE(NULLIF(short_title, ''), title) AS t FROM saves
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
      [input.save_id, userId],
    );
    if (!rows[0]) throw httpError(404, "Save not found");
    saveTitle = rows[0].t.slice(0, 200);
  }

  const { rows } = await query(
    `INSERT INTO memories (user_id, save_id, session_id, kind, text, save_title, mime, data)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     RETURNING id, kind, text, save_id, session_id, save_title, mime, created_at,
               (data IS NOT NULL) AS has_media`,
    [userId, input.save_id ?? null, input.session_id ?? null, input.kind, text, saveTitle, mime, data],
  );
  return rows[0];
}

export async function listMemories(userId: string, opts: { save_id?: string; limit?: number } = {}) {
  const { rows } = await query(
    `SELECT ${LIST_FIELDS} FROM memories m
     WHERE m.user_id = $1 AND ($2::uuid IS NULL OR m.save_id = $2)
     ORDER BY m.created_at DESC LIMIT $3`,
    [userId, opts.save_id ?? null, Math.min(opts.limit ?? 50, 200)],
  );
  return { items: rows };
}

/**
 * Throwbacks: memories from about a week, a month, three months or a year
 * ago today (a day either side), newest window first.
 */
export async function throwbacks(userId: string) {
  const { rows } = await query(
    `SELECT ${LIST_FIELDS}, w.days AS days_ago FROM memories m
     JOIN (VALUES (7), (30), (90), (365)) AS w(days)
       ON m.created_at BETWEEN now() - make_interval(days => w.days + 1)
                           AND now() - make_interval(days => w.days - 1)
     WHERE m.user_id = $1
     ORDER BY w.days ASC, m.created_at DESC LIMIT 10`,
    [userId],
  );
  return { items: rows };
}

export async function memoryMedia(userId: string, id: string) {
  const { rows } = await query<{ mime: string; data: Buffer }>(
    `SELECT mime, data FROM memories WHERE id = $1 AND user_id = $2 AND data IS NOT NULL`,
    [id, userId],
  );
  if (!rows[0]) throw httpError(404, "Not found");
  return rows[0];
}

export async function deleteMemory(userId: string, id: string) {
  await query(`DELETE FROM memories WHERE id = $1 AND user_id = $2`, [id, userId]);
}
