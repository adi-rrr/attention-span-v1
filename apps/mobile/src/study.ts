import { api } from "./api";
import { posthog } from "./posthog";

/** Long content as ~20-minute sittings with recall (docs/action-loop.md). */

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

export type StudyPlan = {
  transcript: {
    source: string;
    word_count: number;
    duration_s: number | null;
    timed: boolean;
  } | null;
  sessions: StudySession[];
};

export type SessionDetail = StudySession & {
  save_id: string;
  save_title: string;
  total: number;
  text: string;
  open_url: string | null;
};

export type RecallItem = {
  id: string;
  question: string;
  answer: string;
  step?: number;
  save_title?: string;
  session_title?: string;
};

export type RecallResult = "got_it" | "fuzzy" | "missed";

export type Memory = {
  id: string;
  kind: "text" | "photo" | "voice";
  text: string | null;
  save_id: string | null;
  save_title: string | null;
  has_media: boolean;
  created_at: string;
  days_ago?: number;
};

const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export const fetchStudy = (saveId: string) => api<StudyPlan>(`/saves/${saveId}/study`);

export const buildStudy = async (saveId: string) => {
  const plan = await api<StudyPlan>(`/saves/${saveId}/study/build`, { method: "POST", body: "{}" });
  posthog?.capture("study_sessions_built", {
    session_count: plan.sessions.length,
    word_count: plan.transcript?.word_count ?? null,
  });
  return plan;
};

export const pasteText = (saveId: string, text: string) =>
  api(`/saves/${saveId}/transcript`, { method: "PUT", body: JSON.stringify({ text }) });

export const scheduleStudy = (saveId: string, start: Date, everyDays: number) =>
  api<StudyPlan>(`/saves/${saveId}/study/schedule`, {
    method: "POST",
    body: JSON.stringify({ start_at: start.toISOString(), every_days: everyDays, timezone: tz() }),
  });

export const fetchSession = (id: string) => api<SessionDetail>(`/sessions/${id}`);

export const finishSession = async (id: string) => {
  const res = await api<{ all_done: boolean; recall: RecallItem[] }>(`/sessions/${id}/done`, {
    method: "POST",
    body: JSON.stringify({ timezone: tz() }),
  });
  posthog?.capture("study_session_completed", {
    all_done: res.all_done,
    recall_count: res.recall.length,
  });
  return res;
};

export const fetchDueRecall = () => api<{ items: RecallItem[]; due: number }>(`/recall/due`);

export const answerRecall = async (id: string, result: RecallResult, userAnswer?: string) => {
  const res = await api(`/recall/${id}`, {
    method: "POST",
    body: JSON.stringify({ result, user_answer: userAnswer || undefined }),
  });
  posthog?.capture("recall_answered", { result });
  return res;
};

export const fetchMemories = () => api<{ items: Memory[] }>(`/memories`);
export const fetchThrowbacks = () => api<{ items: Memory[] }>(`/memories/throwbacks`);

export const addTextMemory = (text: string, saveId?: string | null, sessionId?: string | null) =>
  api<Memory>(`/memories`, {
    method: "POST",
    body: JSON.stringify({ kind: "text", text, save_id: saveId ?? null, session_id: sessionId ?? null }),
  });

/** Categories that are long content: they get "Make it sessions". */
export const STUDY_CATEGORIES = new Set(["read", "learn", "watch"]);

/** "12:30" or "1:02:05" for a start time in seconds. */
export function clock(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
