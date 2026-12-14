import type { QueryFn } from "../db.js";
import { query, withTransaction } from "../db.js";
import { httpError } from "../httpError.js";
import { openAiChatJson, parseLooseJson } from "./llm.js";
import { cancelReminder, upsertReminder } from "./reminders.js";
import type { CategoryKey } from "./categories.js";
import { minutesFor, sortSecondsByCategory } from "./estimates.js";

/**
 * Save lifecycle. A shared post lands in the inbox and expires after the
 * user's lifespan (7 days by default). Before then the user acts on it
 * (done), keeps it as a plan or a distilled takeaway, or lets it go.
 * Untouched saves are hard-deleted at expiry ("faded").
 */

export type EventKind =
  | "saved"
  | "done"
  | "planned"
  | "distilled"
  | "let_go"
  | "faded";

export type LifecycleSettings = {
  lifespanDays: number;
  shelfLimit: number;
  digestHour: number;
};

export async function getLifecycleSettings(
  userId: string,
  q: QueryFn = query,
): Promise<LifecycleSettings> {
  const { rows } = await q<{
    save_lifespan_days: number;
    shelf_limit: number;
    digest_hour: number;
  }>(
    `SELECT save_lifespan_days, shelf_limit, digest_hour
     FROM user_settings WHERE user_id = $1`,
    [userId],
  );
  return {
    lifespanDays: rows[0]?.save_lifespan_days ?? 7,
    shelfLimit: rows[0]?.shelf_limit ?? 20,
    digestHour: rows[0]?.digest_hour ?? 19,
  };
}

export async function logSaveEvent(
  userId: string,
  kind: EventKind,
  platform: string | null,
  q: QueryFn = query,
): Promise<void> {
  await q(
    `INSERT INTO save_events (user_id, kind, platform) VALUES ($1, $2, $3)`,
    [userId, kind, platform],
  );
}

// ---------------------------------------------------------------------------
// Expiry. There is no always-on worker on Vercel, so expired saves are
// deleted lazily whenever the user's data is read (throttled per user).

const lastSweepAt = new Map<string, number>();
const SWEEP_EVERY_MS = 30_000;

export async function sweepExpiredSaves(
  userId: string,
  opts: { force?: boolean } = {},
): Promise<number> {
  const now = Date.now();
  if (!opts.force && now - (lastSweepAt.get(userId) ?? 0) < SWEEP_EVERY_MS) {
    return 0;
  }
  lastSweepAt.set(userId, now);
  const { rowCount } = await query(
    `WITH gone AS (
       DELETE FROM saves
       WHERE user_id = $1 AND status = 'inbox'
         AND expires_at IS NOT NULL AND expires_at <= now()
       RETURNING platform
     )
     INSERT INTO save_events (user_id, kind, platform)
     SELECT $1, 'faded', platform FROM gone`,
    [userId],
  );
  return rowCount ?? 0;
}

// ---------------------------------------------------------------------------
// Decisions

type DecidableSave = {
  id: string;
  platform: string;
  status: string;
  title: string;
  source_url: string | null;
  category: string | null;
};

async function loadSave(
  userId: string,
  saveId: string,
  q: QueryFn = query,
  lock = false,
): Promise<DecidableSave> {
  const { rows } = await q<DecidableSave>(
    `SELECT id, platform::text AS platform, status::text AS status, title,
            source_url, category
     FROM saves
     WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
     ${lock ? "FOR UPDATE" : ""}`,
    [saveId, userId],
  );
  if (!rows[0]) throw httpError(404, "This save is gone — it may have expired.");
  return rows[0];
}

/** Longest decision we count: anything over this was the phone left lying. */
const MAX_DECISION_MS = 2 * 60 * 1000;

/** How long one sorting decision took, for the "about N min" estimate. */
async function recordDecisionTime(
  userId: string,
  category: string | null,
  ms: number | undefined,
  q: QueryFn,
) {
  if (!ms || ms < 300) return;
  await q(
    `INSERT INTO decision_times (user_id, category, ms) VALUES ($1, $2, $3)`,
    [userId, category ?? "other", Math.min(Math.round(ms), MAX_DECISION_MS)],
  );
}

// Deciding on a save confirms the category it was sorted under.
const CONFIRM_CATEGORY = `category_source = CASE WHEN category IS NULL THEN category_source ELSE 'user' END`;

export async function markDone(userId: string, saveId: string, decisionMs?: number) {
  return withTransaction(async (q) => {
    const save = await loadSave(userId, saveId, q, true);
    if (save.status === "done") return { id: save.id, status: "done" };
    await q(
      `UPDATE saves
       SET status = 'done', expires_at = NULL, decided_at = now(), updated_at = now(),
           ${CONFIRM_CATEGORY}
       WHERE id = $1`,
      [saveId],
    );
    await cancelReminder(saveId, userId, q);
    await logSaveEvent(userId, "done", save.platform, q);
    await recordDecisionTime(userId, save.category, decisionMs, q);
    return { id: save.id, status: "done" };
  });
}

/** Let go = deliberate, permanent delete. Works from the inbox or the shelf. */
export async function letGo(userId: string, saveId: string, decisionMs?: number) {
  await withTransaction(async (q) => {
    const save = await loadSave(userId, saveId, q, true);
    await q(`DELETE FROM saves WHERE id = $1 AND user_id = $2`, [saveId, userId]);
    await logSaveEvent(userId, "let_go", save.platform, q);
    // Timed only from the inbox: letting go of a kept plan isn't sorting.
    if (save.status === "inbox") {
      await recordDecisionTime(userId, save.category, decisionMs, q);
    }
  });
}

const PLAN_SYSTEM = `You help a person turn one saved post into a concrete PLAN.
You get the save (platform, title, url) and the current time.
Return JSON: {"question": string, "draft": string, "suggested_at": string|null}
- question: one short, friendly question about the concrete next step and when (max 80 chars).
- draft: a concrete next step in the user's voice, starting with a verb, max 80 chars, e.g. "Cook the 15-minute miso ramen".
- suggested_at: an ISO 8601 datetime in the future that fits the step (e.g. a weekend morning for cooking), or null.
Never invent facts the title doesn't support. Return ONLY JSON.`;

export type KeepMode = "plan" | "distill";

/** AI starting point for a plan. Takeaways are never drafted: the user distills them. */
export async function draftPlan(userId: string, saveId: string, timezone: string) {
  const save = await loadSave(userId, saveId);
  const content = await openAiChatJson(
    PLAN_SYSTEM,
    JSON.stringify({
      now: new Date().toISOString(),
      user_timezone: timezone,
      save: {
        platform: save.platform,
        title: save.title || null,
        source_url: save.source_url,
      },
    }),
    { label: "planDraft", temperature: 0.5 },
  );
  const parsed = parseLooseJson<{
    question?: string;
    draft?: string;
    suggested_at?: string | null;
  }>(content);

  const suggested = parsed?.suggested_at ? new Date(parsed.suggested_at) : null;
  return {
    mode: "plan" as const,
    question: parsed?.question?.trim() || "What's the next step, and when?",
    draft: parsed?.draft?.trim() ?? "",
    suggested_at:
      suggested && suggested.getTime() > Date.now() ? suggested.toISOString() : null,
  };
}

export type KeepInput = {
  mode: KeepMode;
  plan_text?: string;
  plan_at?: string;
  takeaway?: string;
  folder_id?: string | null;
  timezone?: string;
  /** Distill only: false drops the post's link and title, keeping just the takeaway. */
  keep_link?: boolean;
  /** How long the user took to decide, for the sorting-time estimate. */
  decision_ms?: number;
};

export async function keepSave(userId: string, saveId: string, input: KeepInput) {
  const settings = await getLifecycleSettings(userId);

  const kept = await withTransaction(async (q) => {
    const save = await loadSave(userId, saveId, q, true);
    if (save.status !== "inbox") {
      throw httpError(409, "This save has already been decided.");
    }

    const { rows: shelf } = await q<{ n: number }>(
      `SELECT count(*)::int AS n FROM saves
       WHERE user_id = $1 AND deleted_at IS NULL
         AND status IN ('planned', 'distilled')`,
      [userId],
    );
    if ((shelf[0]?.n ?? 0) >= settings.shelfLimit) {
      const err = httpError(
        409,
        `Your shelf is full (${settings.shelfLimit}). Let one go to keep this.`,
      ) as Error & { statusCode: number; code: string };
      err.code = "SHELF_FULL";
      throw err;
    }

    let folderPath = "";
    if (input.folder_id) {
      const { rows } = await q<{ path: string }>(
        `SELECT path FROM folders
         WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
        [input.folder_id, userId],
      );
      if (!rows[0]) throw httpError(400, "Folder not found");
      folderPath = rows[0].path;
    }

    const isPlan = input.mode === "plan";
    const planText = isPlan ? input.plan_text?.trim() : null;
    const takeaway = isPlan ? null : input.takeaway?.trim();
    if (isPlan && !planText) throw httpError(400, "Add a next step to plan it.");
    if (isPlan && !input.plan_at) throw httpError(400, "Pick when you'll do it.");
    if (!isPlan && !takeaway) throw httpError(400, "Write the one thing to remember.");
    const dropLink = !isPlan && input.keep_link === false;

    const { rows } = await q(
      `UPDATE saves SET
         status = $3::save_status,
         expires_at = NULL,
         decided_at = now(),
         plan_text = $4,
         plan_at = $5,
         takeaway = $6,
         folder_id = $7,
         folder_path = $8,
         understand_text = $9,
         source_url = CASE WHEN $10::boolean THEN NULL ELSE source_url END,
         title = CASE WHEN $10::boolean THEN '' ELSE title END,
         updated_at = now(),
         ${CONFIRM_CATEGORY}
       WHERE id = $1 AND user_id = $2
       RETURNING id, status, source_url, title, plan_text, plan_at, takeaway,
                 folder_id, folder_path`,
      [
        saveId,
        userId,
        isPlan ? "planned" : "distilled",
        planText,
        isPlan ? input.plan_at : null,
        takeaway,
        input.folder_id ?? null,
        folderPath,
        (planText ?? takeaway ?? "").slice(0, 2000),
        dropLink,
      ],
    );

    if (isPlan) {
      await upsertReminder(
        {
          saveId,
          userId,
          fireAt: input.plan_at!,
          timezone: input.timezone,
          createdFrom: "manual",
        },
        q,
      );
    }
    await logSaveEvent(userId, isPlan ? "planned" : "distilled", save.platform, q);
    await recordDecisionTime(userId, save.category, input.decision_ms, q);
    return rows[0];
  });

  return kept;
}

// ---------------------------------------------------------------------------
// Reads

export const INBOX_FIELDS = `id, platform, status, source_url, title, short_title,
  category, category_source, event_at, place_name, place_country,
  media_kind, media_count, created_at, expires_at,
  -- Images still being fetched (never looked up yet): the app reloads soon.
  (media_checked_at IS NULL AND platform = 'instagram' AND source_url IS NOT NULL)
    AS media_pending`;

export async function inboxSummary(userId: string) {
  const settings = await getLifecycleSettings(userId);
  const [{ rows }, { rows: byCategory }, { rows: decisions }, seconds] = await Promise.all([
    query<{ total: number; fading_24h: number }>(
      `SELECT count(*)::int AS total,
              count(*) FILTER (WHERE expires_at <= now() + interval '24 hours')::int
                AS fading_24h
       FROM saves
       WHERE user_id = $1 AND status = 'inbox' AND deleted_at IS NULL`,
      [userId],
    ),
    query<{ category: string | null; n: number }>(
      `SELECT category, count(*)::int AS n FROM saves
       WHERE user_id = $1 AND status = 'inbox' AND deleted_at IS NULL
       GROUP BY category`,
      [userId],
    ),
    // Any decision ever (not just this month) makes the user "established".
    query<{ n: number }>(
      `SELECT count(*)::int AS n FROM save_events
       WHERE user_id = $1 AND kind IN ('done', 'planned', 'distilled', 'let_go')`,
      [userId],
    ),
    sortSecondsByCategory(userId),
  ]);
  const sortSeconds = byCategory.reduce(
    (sum, r) => sum + r.n * (seconds[(r.category as CategoryKey) ?? "other"] ?? seconds.other),
    0,
  );
  return {
    total: rows[0]?.total ?? 0,
    fading_24h: rows[0]?.fading_24h ?? 0,
    lifespan_days: settings.lifespanDays,
    digest_hour: settings.digestHour,
    decisions_total: decisions[0]?.n ?? 0,
    sort_seconds: sortSeconds,
    sort_minutes: sortSeconds > 0 ? minutesFor(sortSeconds) : 0,
  };
}

/** Valid IANA zone or UTC, so a bad header can't break the query. */
export function safeTimezone(tz: string | undefined): string {
  if (!tz) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return "UTC";
  }
}

/**
 * This month in the user's timezone: totals by outcome, plus one entry per
 * day that had activity (acted = done, faded = expired). Planning or keeping a
 * takeaway isn't acting on it: a save only counts once it's marked done.
 */
export async function mirror(userId: string, timezone?: string) {
  const tz = safeTimezone(timezone);
  const settings = await getLifecycleSettings(userId);

  const monthFilter = `user_id = $1
     AND created_at >= (date_trunc('month', now() AT TIME ZONE $2) AT TIME ZONE $2)`;

  const { rows: counts } = await query<{ kind: EventKind; n: number }>(
    `SELECT kind, count(*)::int AS n FROM save_events
     WHERE ${monthFilter}
     GROUP BY kind`,
    [userId, tz],
  );
  const byKind = Object.fromEntries(counts.map((c) => [c.kind, c.n])) as Partial<
    Record<EventKind, number>
  >;

  // Per day: whether anything was acted on or faded (the dot's colour), and
  // the count of each kind (the number in the dot and the tap-for-detail split).
  const { rows: days } = await query<{
    day: string;
    acted: boolean;
    faded: boolean;
    saved: number;
    done: number;
    planned: number;
    distilled: number;
    let_go: number;
    faded_n: number;
  }>(
    `SELECT to_char((created_at AT TIME ZONE $2)::date, 'YYYY-MM-DD') AS day,
            bool_or(kind = 'done') AS acted,
            bool_or(kind = 'faded') AS faded,
            count(*) FILTER (WHERE kind = 'saved')::int AS saved,
            count(*) FILTER (WHERE kind = 'done')::int AS done,
            count(*) FILTER (WHERE kind = 'planned')::int AS planned,
            count(*) FILTER (WHERE kind = 'distilled')::int AS distilled,
            count(*) FILTER (WHERE kind = 'let_go')::int AS let_go,
            count(*) FILTER (WHERE kind = 'faded')::int AS faded_n
     FROM save_events
     WHERE ${monthFilter}
     GROUP BY 1
     ORDER BY 1`,
    [userId, tz],
  );

  const { rows: month } = await query<{ month_start: string; today: string }>(
    `SELECT to_char(date_trunc('month', now() AT TIME ZONE $1), 'YYYY-MM-DD') AS month_start,
            to_char((now() AT TIME ZONE $1)::date, 'YYYY-MM-DD') AS today`,
    [tz],
  );

  const { rows: shelf } = await query<{ n: number }>(
    `SELECT count(*)::int AS n FROM saves
     WHERE user_id = $1 AND deleted_at IS NULL
       AND status IN ('planned', 'distilled')`,
    [userId],
  );

  // The next few plans, from the start of today, for the Mirror's reminder card.
  const { rows: upcoming } = await query(
    `SELECT id, platform, source_url, title, short_title, plan_text, plan_at, category
     FROM saves
     WHERE user_id = $1 AND deleted_at IS NULL AND status = 'planned'
       AND plan_at >= (date_trunc('day', now() AT TIME ZONE $2) AT TIME ZONE $2)
     ORDER BY plan_at ASC
     LIMIT 3`,
    [userId, tz],
  );

  const done = byKind.done ?? 0;
  const planned = byKind.planned ?? 0;
  const distilled = byKind.distilled ?? 0;
  return {
    timezone: tz,
    month_start: month[0]!.month_start,
    today: month[0]!.today,
    saved: byKind.saved ?? 0,
    acted: done,
    done,
    planned,
    distilled,
    let_go: byKind.let_go ?? 0,
    faded: byKind.faded ?? 0,
    days,
    shelf_used: shelf[0]?.n ?? 0,
    shelf_limit: settings.shelfLimit,
    upcoming,
    inbox: await inboxSummary(userId),
  };
}
