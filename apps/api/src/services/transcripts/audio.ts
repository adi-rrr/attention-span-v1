import { llmError } from "../llm.js";
import type { Segment, Transcript } from "./types.js";

/** OpenAI's transcription endpoint takes files up to 25 MB. */
export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

/**
 * Speech to text for a file the user handed us themselves: a voice memo, or
 * the audio/video of something they saved, shared into Intent from their
 * phone. The user supplies the file, so no platform is scraped.
 */
export async function transcribeAudio(
  bytes: Buffer,
  mime: string,
  opts: { timed?: boolean; filename?: string } = {},
): Promise<Omit<Transcript, "source">> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) throw llmError("OPENAI_API_KEY is required for transcription");
  if (bytes.length > MAX_AUDIO_BYTES) {
    const e = new Error("That file is over 25 MB. Share a shorter clip.") as Error & {
      statusCode: number;
    };
    e.statusCode = 413;
    throw e;
  }

  const base = process.env.OPENAI_BASE_URL?.replace(/\/$/, "") ?? "https://api.openai.com/v1";
  // whisper-1 is the model that returns timestamps; the newer one is cheaper
  // and better for a short voice memo where timing doesn't matter.
  const model = opts.timed
    ? "whisper-1"
    : (process.env.OPENAI_TRANSCRIBE_MODEL ?? "gpt-4o-mini-transcribe");

  const form = new FormData();
  const ext = mime.split("/")[1]?.split(";")[0] ?? "m4a";
  form.append(
    "file",
    new Blob([new Uint8Array(bytes)], { type: mime }),
    opts.filename ?? `audio.${ext}`,
  );
  form.append("model", model);
  form.append("response_format", opts.timed ? "verbose_json" : "json");
  if (opts.timed) form.append("timestamp_granularities[]", "segment");

  const res = await fetch(`${base}/audio/transcriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
    signal: AbortSignal.timeout(120000),
  }).catch((e) => {
    console.error("[transcribe] fetch failed", e);
    throw llmError("Transcription failed or timed out");
  });
  if (!res.ok) {
    console.error("[transcribe]", res.status, (await res.text().catch(() => "")).slice(0, 300));
    throw llmError(`Transcription error (${res.status})`);
  }
  const body = (await res.json()) as {
    text?: string;
    language?: string;
    duration?: number;
    segments?: { start: number; end: number; text: string }[];
  };
  const segments: Segment[] | null = body.segments
    ? body.segments.map((s) => ({ start: s.start, end: s.end, text: s.text.trim() }))
    : null;
  return {
    text: (body.text ?? "").trim(),
    language: body.language ?? null,
    segments,
    duration_s: body.duration ? Math.round(body.duration) : null,
  };
}
