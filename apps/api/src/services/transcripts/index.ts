import { query } from "../../db.js";
import { httpError } from "../../httpError.js";
import { articleRoute, wordCount } from "./article.js";
import { captionRoute } from "./caption.js";
import { providerRoute } from "./provider.js";
import type { SaveSource, Transcript, TranscriptRoute } from "./types.js";

export type { Transcript, Segment } from "./types.js";
export { transcribeAudio, MAX_AUDIO_BYTES } from "./audio.js";

/**
 * Automatic routes, safest first. The third-party provider sits last so a
 * paid call is only made when the free, low-risk routes found nothing. The
 * user's own routes (pasted text, shared audio) are explicit actions, see
 * saveTranscript().
 */
const ROUTES: TranscriptRoute[] = [articleRoute, providerRoute, captionRoute];

export type StoredTranscript = Transcript & { word_count: number; updated_at: string };

export async function storedTranscript(
  userId: string,
  saveId: string,
): Promise<StoredTranscript | null> {
  const { rows } = await query<StoredTranscript>(
    `SELECT source, language, text, segments, duration_s, word_count, updated_at
     FROM save_transcripts WHERE save_id = $1 AND user_id = $2`,
    [saveId, userId],
  );
  return rows[0] ?? null;
}

/** The stored transcript, or try each automatic route once and keep the first hit. */
export async function findTranscript(
  userId: string,
  saveId: string,
): Promise<StoredTranscript | null> {
  const have = await storedTranscript(userId, saveId);
  if (have) return have;

  const { rows } = await query<SaveSource>(
    `SELECT id, platform, source_url, title, user_note
     FROM saves WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
    [saveId, userId],
  );
  const save = rows[0];
  if (!save) throw httpError(404, "Save not found");

  for (const route of ROUTES) {
    const t = await route.fetch(save).catch((e) => {
      console.error(`[transcripts] ${route.name} failed`, e);
      return null;
    });
    if (t && t.text.trim()) return saveTranscript(userId, saveId, t);
  }
  return null;
}

/** Store (or replace) the words of a save. */
export async function saveTranscript(
  userId: string,
  saveId: string,
  t: Transcript,
): Promise<StoredTranscript> {
  const { rows } = await query<StoredTranscript>(
    `INSERT INTO save_transcripts
       (save_id, user_id, source, language, text, segments, duration_s, word_count)
     SELECT s.id, s.user_id, $3, $4, $5, $6, $7, $8
     FROM saves s WHERE s.id = $1 AND s.user_id = $2 AND s.deleted_at IS NULL
     ON CONFLICT (save_id) DO UPDATE SET
       source = EXCLUDED.source, language = EXCLUDED.language, text = EXCLUDED.text,
       segments = EXCLUDED.segments, duration_s = EXCLUDED.duration_s,
       word_count = EXCLUDED.word_count, updated_at = now()
     RETURNING source, language, text, segments, duration_s, word_count, updated_at`,
    [
      saveId,
      userId,
      t.source,
      t.language ?? null,
      t.text.trim(),
      t.segments ? JSON.stringify(t.segments) : null,
      t.duration_s ?? null,
      wordCount(t.text),
    ],
  );
  if (!rows[0]) throw httpError(404, "Save not found");
  return rows[0];
}
