import { query, withTransaction } from "../db.js";
import { httpError } from "../httpError.js";
import { openAiChatJson, parseLooseJson } from "./llm.js";
import { keepSave, markDone } from "./lifecycle.js";
import { upsertReminder } from "./reminders.js";
import { findTranscript, storedTranscript, type Segment } from "./transcripts/index.js";

/**
 * Long content as sessions (docs/action-loop.md, type 1). A podcast, long
 * video, article or book is split into ~20-minute sittings. Each sitting ends
 * with 2-3 recall questions, asked straight away and again at 1 day, 1 week
 * and 1 month. Finishing the last sitting marks the save done, which is what
 * the Mirror counts.
 */

const SESSION_MINUTES = 20;
/** Reading speed for text, words per minute. */
const READ_WPM = 230;
/** A last sitting shorter than this is folded into the one before. */
const MIN_TAIL_MINUTES = 6;

/** Days until the next recall, by step: asked now, then +1 day, +1 week, +1 month. */
const RECALL_GAPS_DAYS = [0, 1, 7, 30];
const LEARNT_STEP = 4;

type Chunk = {
  text: string;
  minutes: number;
  start_s?: number;
  end_s?: number;
  start_char?: number;
  end_char?: number;
};

/** Split timed segments into sittings of about 20 minutes. */
function chunkSegments(segments: Segment[]): Chunk[] {
  const out: Chunk[] = [];
  let cur: Segment[] = [];
  for (const s of segments) {
    cur.push(s);
    if (s.end - cur[0]!.start >= SESSION_MINUTES * 60) {
      out.push(segChunk(cur));
      cur = [];
    }
  }
  if (cur.length) {
    const tail = segChunk(cur);
    const prev = out[out.length - 1];
    if (prev && tail.minutes < MIN_TAIL_MINUTES) {
      out[out.length - 1] = segChunk([...segmentsOf(prev), ...cur]);
    } else out.push(tail);
  }
  return out;

  function segChunk(list: Segment[]): Chunk & { _segs: Segment[] } {
    const start = list[0]!.start;
    const end = list[list.length - 1]!.end;
    return {
      text: list.map((x) => x.text).join(" "),
      minutes: Math.max(1, Math.round((end - start) / 60)),
      start_s: Math.floor(start),
      end_s: Math.ceil(end),
      _segs: list,
    };
  }
  function segmentsOf(c: Chunk): Segment[] {
    return (c as Chunk & { _segs: Segment[] })._segs;
  }
}

/** Split plain text into sittings of about 20 minutes of reading, at paragraph breaks. */
function chunkText(text: string): Chunk[] {
  const perSession = SESSION_MINUTES * READ_WPM;
  const paras = text.split(/\n\s*\n/);
  const out: Chunk[] = [];
  let buf: string[] = [];
  let words = 0;
  let pos = 0;
  let startChar = 0;

  const flush = () => {
    if (!buf.length) return;
    const t = buf.join("\n\n");
    out.push({
      text: t,
      minutes: Math.max(1, Math.round(words / READ_WPM)),
      start_char: startChar,
      end_char: pos,
    });
    buf = [];
    words = 0;
    startChar = pos;
  };

  for (const p of paras) {
    const w = p.split(/\s+/).filter(Boolean).length;
    if (words > 0 && words + w > perSession * 1.15) flush();
    buf.push(p);
    words += w;
    pos += p.length + 2;
  }
  // Fold a short last piece into the previous sitting.
  if (out.length && words / READ_WPM < MIN_TAIL_MINUTES) {
    const prev = out.pop()!;
    buf = [prev.text, ...buf];
    words += prev.minutes * READ_WPM;
    startChar = prev.start_char ?? 0;
  }
  flush();
  return out;
}

const SESSION_SYSTEM = `You prepare one sitting of a longer piece (podcast, video, article or book) for active recall.
You get the piece's title, which sitting this is, and the text of this sitting.
Return JSON: {"title": string, "summary": string, "questions": [{"q": string, "a": string}]}
- title: what this sitting covers, max 50 chars, no numbering.
- summary: the 2 main points as 2 plain sentences. State the points themselves; never write "this sitting", "this section" or "the author discusses".
- questions: 2 or 3. Ask about the ideas that matter and how to use them, not trivia like names or numbers. Each "q" max 120 chars; each "a" a model answer in 1-2 sentences, taken only from the text.
Write in the language of the text. Return ONLY JSON.`;

type Prepared = { title: string; summary: string; questions: { q: string; a: string }[] };

async function prepareChunk(saveTitle: string, i: number, n: number, text: string): Promise<Prepared> {
  const raw = await openAiChatJson(
    SESSION_SYSTEM,
    JSON.stringify({
      piece_title: saveTitle || null,
      sitting: `${i + 1} of ${n}`,
      text: text.slice(0, 24000),
    }),
    { label: "studySession", temperature: 0.3, timeoutMs: 45000 },
  );
  const p = parseLooseJson<Partial<Prepared>>(raw);
  const questions = (p?.questions ?? [])
    .filter((x) => x && typeof x.q === "string" && typeof x.a === "string" && x.q.trim())
    .slice(0, 3)
    .map((x) => ({ q: x.q.trim().slice(0, 200), a: x.a.trim().slice(0, 600) }));
  return {
    title: (p?.title ?? "").trim().slice(0, 80) || `Part ${i + 1}`,
    summary: (p?.summary ?? "").trim().slice(0, 600),
    questions,
  };
}

/** Run at most `limit` promises at once, keeping order. */
async function mapLimited<T, R>(items: T[], limit: number, fn: (t: T, i: number) => Promise<R>) {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]!, i);
      }
    }),
  );
  return out;
}

export type StudySession = {
  id: string;
  idx: number;
  title: string;
  summary: string;
  minutes: number;
  start_s: number | null;
  end_s: number | null;
  scheduled_at: string | null;
  done_at: string | null;
  questions: number;
};

const SESSION_FIELDS = `ss.id, ss.idx, ss.title, ss.summary, ss.minutes, ss.start_s, ss.end_s,
  ss.scheduled_at, ss.done_at,
  (SELECT count(*)::int FROM recall_items r WHERE r.session_id = ss.id) AS questions`;

/** What the save's study plan looks like right now. */
export async function studyPlan(userId: string, saveId: string) {
  const [t, { rows }] = await Promise.all([
    storedTranscript(userId, saveId),
    query<StudySession>(
      `SELECT ${SESSION_FIELDS} FROM study_sessions ss
       WHERE ss.save_id = $1 AND ss.user_id = $2 ORDER BY ss.idx`,
      [saveId, userId],
    ),
  ]);
  return {
    transcript: t
      ? { source: t.source, word_count: t.word_count, duration_s: t.duration_s, timed: Boolean(t.segments) }
      : null,
    sessions: rows,
  };
}

/**
 * Turn a save into sittings with recall questions. Needs its words first:
 * from a stored transcript, or one of the automatic routes. Without any, it
 * answers 422 NO_TRANSCRIPT so the app can offer the user's own routes.
 */
export async function buildStudyPlan(userId: string, saveId: string, opts: { rebuild?: boolean } = {}) {
  const existing = await studyPlan(userId, saveId);
  if (existing.sessions.length && !opts.rebuild) return existing;
  if (existing.sessions.some((s) => s.done_at)) {
    throw httpError(409, "You've started these sessions already, so they can't be rebuilt.");
  }

  const t = await findTranscript(userId, saveId);
  if (!t) {
    const e = httpError(
      422,
      "Intent couldn't get the words of this one yet. Paste the text, or share the audio or video file.",
    ) as Error & { statusCode: number; code: string };
    e.code = "NO_TRANSCRIPT";
    throw e;
  }

  const { rows: saveRows } = await query<{ title: string; short_title: string | null }>(
    `SELECT title, short_title FROM saves WHERE id = $1 AND user_id = $2`,
    [saveId, userId],
  );
  const saveTitle = saveRows[0]?.short_title || saveRows[0]?.title || "";

  const chunks =
    t.segments && t.segments.length ? chunkSegments(t.segments) : chunkText(t.text);
  if (!chunks.length) throw httpError(422, "There's nothing to split into sessions.");

  const prepared = await mapLimited(chunks, 4, (c, i) =>
    prepareChunk(saveTitle, i, chunks.length, c.text),
  );

  await withTransaction(async (q) => {
    await q(`DELETE FROM study_sessions WHERE save_id = $1 AND user_id = $2`, [saveId, userId]);
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i]!;
      const p = prepared[i]!;
      const { rows } = await q<{ id: string }>(
        `INSERT INTO study_sessions
           (user_id, save_id, idx, title, summary, start_s, end_s, start_char, end_char, minutes)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [userId, saveId, i, p.title, p.summary, c.start_s ?? null, c.end_s ?? null,
          c.start_char ?? null, c.end_char ?? null, c.minutes],
      );
      for (const qa of p.questions) {
        await q(
          `INSERT INTO recall_items (user_id, save_id, session_id, question, answer)
           VALUES ($1,$2,$3,$4,$5)`,
          [userId, saveId, rows[0]!.id, qa.q, qa.a],
        );
      }
    }
  });
  return studyPlan(userId, saveId);
}

/**
 * Put the sittings in the calendar: the first at `start_at`, then one every
 * `every_days`. A save still in the inbox is kept as a plan; the reminder
 * points at the next sitting.
 */
export async function scheduleStudy(
  userId: string,
  saveId: string,
  input: { start_at: string; every_days: number; timezone?: string },
) {
  const plan = await studyPlan(userId, saveId);
  const open = plan.sessions.filter((s) => !s.done_at);
  if (!open.length) throw httpError(409, "There are no sessions left to schedule.");

  const start = new Date(input.start_at).getTime();
  const gapMs = input.every_days * 86_400_000;
  await withTransaction(async (q) => {
    for (let i = 0; i < open.length; i++) {
      await q(`UPDATE study_sessions SET scheduled_at = $2 WHERE id = $1`, [
        open[i]!.id,
        new Date(start + i * gapMs).toISOString(),
      ]);
    }
  });
  await pointSaveAtNextSession(userId, saveId, input.timezone);
  return studyPlan(userId, saveId);
}

/** Keep the save's plan text, date and reminder on the next open sitting. */
async function pointSaveAtNextSession(userId: string, saveId: string, timezone?: string) {
  const { rows } = await query<{ status: string; total: number; next_idx: number | null; next_title: string | null; next_at: string | null }>(
    `SELECT s.status::text AS status,
            (SELECT count(*)::int FROM study_sessions WHERE save_id = s.id) AS total,
            n.idx AS next_idx, n.title AS next_title, n.scheduled_at AS next_at
     FROM saves s
     LEFT JOIN LATERAL (
       SELECT idx, title, scheduled_at FROM study_sessions
       WHERE save_id = s.id AND done_at IS NULL ORDER BY idx LIMIT 1
     ) n ON true
     WHERE s.id = $1 AND s.user_id = $2 AND s.deleted_at IS NULL`,
    [saveId, userId],
  );
  const r = rows[0];
  if (!r || r.next_idx == null || !r.next_at) return;
  const planText = `Session ${r.next_idx + 1} of ${r.total}: ${r.next_title ?? ""}`.slice(0, 200);

  if (r.status === "inbox") {
    if (new Date(r.next_at).getTime() <= Date.now()) {
      throw httpError(400, "Pick a start time in the future.");
    }
    await keepSave(userId, saveId, { mode: "plan", plan_text: planText, plan_at: r.next_at, timezone });
    return;
  }
  await query(
    `UPDATE saves SET plan_text = $3, plan_at = $4,
       status = CASE WHEN status = 'distilled' THEN status ELSE 'planned'::save_status END,
       updated_at = now()
     WHERE id = $1 AND user_id = $2`,
    [saveId, userId, planText, r.next_at],
  );
  // An overdue sitting keeps its date; only a future one gets a reminder.
  if (new Date(r.next_at).getTime() > Date.now()) {
    await upsertReminder({ saveId, userId, fireAt: r.next_at, timezone, createdFrom: "manual" });
  }
}

/** One sitting, with its text for the in-app reader and a link that opens at the right moment. */
export async function getSession(userId: string, sessionId: string) {
  const { rows } = await query<StudySession & {
    save_id: string;
    start_char: number | null;
    end_char: number | null;
    source_url: string | null;
    save_title: string;
    total: number;
  }>(
    `SELECT ${SESSION_FIELDS}, ss.save_id, ss.start_char, ss.end_char,
            s.source_url, COALESCE(NULLIF(s.short_title, ''), s.title) AS save_title,
            (SELECT count(*)::int FROM study_sessions x WHERE x.save_id = ss.save_id) AS total
     FROM study_sessions ss JOIN saves s ON s.id = ss.save_id
     WHERE ss.id = $1 AND ss.user_id = $2`,
    [sessionId, userId],
  );
  const s = rows[0];
  if (!s) throw httpError(404, "Session not found");

  const t = await storedTranscript(userId, s.save_id);
  let text = "";
  if (t?.segments && s.start_s != null && s.end_s != null) {
    text = t.segments
      .filter((g) => g.start >= s.start_s! - 0.5 && g.end <= s.end_s! + 0.5)
      .map((g) => g.text)
      .join(" ");
  } else if (t && s.start_char != null && s.end_char != null) {
    text = t.text.slice(s.start_char, s.end_char);
  }

  return {
    ...s,
    text,
    open_url: openAt(s.source_url, s.start_s),
  };
}

/** A link that starts the video or episode where this sitting begins, if the platform allows it. */
function openAt(url: string | null, startS: number | null): string | null {
  if (!url) return null;
  if (startS == null || startS <= 0) return url;
  try {
    const u = new URL(url);
    if (/(^|\.)youtube\.com$|(^|\.)youtu\.be$/.test(u.hostname)) {
      u.searchParams.set("t", `${startS}s`);
      return u.toString();
    }
    if (/(^|\.)spotify\.com$/.test(u.hostname)) {
      const m = Math.floor(startS / 60);
      const sec = String(startS % 60).padStart(2, "0");
      u.searchParams.set("t", `${m}:${sec}`);
      return u.toString();
    }
  } catch {
    /* fall through */
  }
  return url;
}

/**
 * Finish a sitting. Its questions become due now; the save moves on to the
 * next sitting, or is marked done when this was the last.
 */
export async function finishSession(userId: string, sessionId: string, timezone?: string) {
  const { rows } = await query<{ save_id: string; done_at: string | null }>(
    `UPDATE study_sessions SET done_at = COALESCE(done_at, now())
     WHERE id = $1 AND user_id = $2 RETURNING save_id, done_at`,
    [sessionId, userId],
  );
  const s = rows[0];
  if (!s) throw httpError(404, "Session not found");
  await query(
    `UPDATE recall_items SET due_at = now() WHERE session_id = $1 AND due_at IS NULL`,
    [sessionId],
  );

  const { rows: left } = await query<{ n: number }>(
    `SELECT count(*)::int AS n FROM study_sessions WHERE save_id = $1 AND done_at IS NULL`,
    [s.save_id],
  );
  const allDone = (left[0]?.n ?? 0) === 0;
  if (allDone) await markDone(userId, s.save_id);
  else await pointSaveAtNextSession(userId, s.save_id, timezone);

  const recall = await query(
    `SELECT id, question, answer FROM recall_items WHERE session_id = $1 ORDER BY created_at`,
    [sessionId],
  );
  return { all_done: allDone, recall: recall.rows };
}

// ---------------------------------------------------------------------------
// Recall (spaced retrieval practice)

export type RecallResult = "got_it" | "fuzzy" | "missed";

/** Questions due now, oldest first. */
export async function dueRecall(userId: string, limit = 20) {
  const { rows } = await query(
    `SELECT r.id, r.question, r.answer, r.step, r.due_at, r.last_result,
            r.save_id, ss.title AS session_title, ss.idx AS session_idx,
            COALESCE(NULLIF(s.short_title, ''), s.title) AS save_title
     FROM recall_items r
     JOIN study_sessions ss ON ss.id = r.session_id
     JOIN saves s ON s.id = r.save_id
     WHERE r.user_id = $1 AND r.due_at IS NOT NULL AND r.due_at <= now()
       AND r.step < ${LEARNT_STEP} AND s.deleted_at IS NULL
     ORDER BY r.due_at ASC LIMIT $2`,
    [userId, limit],
  );
  const { rows: count } = await query<{ n: number }>(
    `SELECT count(*)::int AS n FROM recall_items r JOIN saves s ON s.id = r.save_id
     WHERE r.user_id = $1 AND r.due_at IS NOT NULL AND r.due_at <= now()
       AND r.step < ${LEARNT_STEP} AND s.deleted_at IS NULL`,
    [userId],
  );
  return { items: rows, due: count[0]?.n ?? 0 };
}

/**
 * Record one attempt. Got it moves to the next, longer gap; fuzzy repeats the
 * same gap; missed starts again from tomorrow.
 */
export async function answerRecall(
  userId: string,
  itemId: string,
  input: { result: RecallResult; user_answer?: string },
) {
  const { rows } = await query<{ step: number }>(
    `SELECT step FROM recall_items WHERE id = $1 AND user_id = $2`,
    [itemId, userId],
  );
  if (!rows[0]) throw httpError(404, "Question not found");
  const step = rows[0].step;
  const next =
    input.result === "got_it" ? step + 1 : input.result === "missed" ? 1 : Math.max(1, step);
  const gapDays = next >= LEARNT_STEP ? null : RECALL_GAPS_DAYS[next]!;

  const { rows: out } = await query(
    `UPDATE recall_items SET
       step = $3, last_result = $4, last_asked_at = now(),
       user_answer = COALESCE($5, user_answer),
       due_at = CASE WHEN $6::int IS NULL THEN NULL ELSE now() + make_interval(days => $6::int) END
     WHERE id = $1 AND user_id = $2
     RETURNING id, step, due_at, last_result`,
    [itemId, userId, next, input.result, input.user_answer?.trim() || null, gapDays],
  );
  return out[0];
}

/** Sittings coming up in the next `days` days, for the Mirror and the agent later. */
export async function upcomingSessions(userId: string, days = 7) {
  const { rows } = await query(
    `SELECT ss.id, ss.idx, ss.title, ss.minutes, ss.scheduled_at, ss.save_id,
            COALESCE(NULLIF(s.short_title, ''), s.title) AS save_title,
            (SELECT count(*)::int FROM study_sessions x WHERE x.save_id = ss.save_id) AS total
     FROM study_sessions ss JOIN saves s ON s.id = ss.save_id
     WHERE ss.user_id = $1 AND ss.done_at IS NULL AND s.deleted_at IS NULL
       AND ss.scheduled_at IS NOT NULL
       AND ss.scheduled_at < now() + make_interval(days => $2::int)
     ORDER BY ss.scheduled_at ASC LIMIT 20`,
    [userId, days],
  );
  return { items: rows };
}
