import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { requireUserId } from "../auth.js";
import { httpError } from "../httpError.js";
import {
  answerRecall,
  buildStudyPlan,
  dueRecall,
  finishSession,
  getSession,
  scheduleStudy,
  studyPlan,
  upcomingSessions,
} from "../services/study.js";
import {
  MAX_AUDIO_BYTES,
  findTranscript,
  saveTranscript,
  storedTranscript,
  transcribeAudio,
} from "../services/transcripts/index.js";
import { addMemory, deleteMemory, listMemories, memoryMedia, throwbacks } from "../services/memories.js";

const id = z.object({ id: z.string().uuid() });

/** Action loop, part 1: transcripts, long-content sessions, recall, memories. */
export const actionLoopRoutes: FastifyPluginAsync = async (app) => {
  // --- Transcripts ---------------------------------------------------------

  /** The stored words of a save; `?fetch=1` also tries the automatic routes. */
  app.get("/saves/:id/transcript", async (req) => {
    const userId = requireUserId(req);
    const { id: saveId } = id.parse(req.params);
    const { fetch } = z.object({ fetch: z.string().optional() }).parse(req.query);
    const t = fetch ? await findTranscript(userId, saveId) : await storedTranscript(userId, saveId);
    return { transcript: t };
  });

  /** The user's own route: paste the text (an article, show notes, a transcript). */
  app.put("/saves/:id/transcript", { bodyLimit: 2 * 1024 * 1024 }, async (req) => {
    const userId = requireUserId(req);
    const { id: saveId } = id.parse(req.params);
    const { text } = z.object({ text: z.string().min(1).max(1_500_000) }).parse(req.body);
    if (text.trim().split(/\s+/).length < 30) throw httpError(400, "That's too short to learn from.");
    return { transcript: await saveTranscript(userId, saveId, { source: "user_text", text }) };
  });

  /**
   * The user's other route: share the audio or video file into Intent. It is
   * transcribed with timestamps so sittings can start at the right second.
   */
  app.post(
    "/saves/:id/transcript/audio",
    { bodyLimit: Math.ceil(MAX_AUDIO_BYTES * 1.4) },
    async (req) => {
      const userId = requireUserId(req);
      const { id: saveId } = id.parse(req.params);
      const { media, filename } = z
        .object({ media: z.string().startsWith("data:"), filename: z.string().max(200).optional() })
        .parse(req.body);
      const mime = media.slice(5, media.indexOf(";"));
      if (!/^(audio|video)\//.test(mime)) throw httpError(400, "Share an audio or video file.");
      const bytes = Buffer.from(media.slice(media.indexOf(",") + 1), "base64");
      const t = await transcribeAudio(bytes, mime, { timed: true, filename });
      if (!t.text) throw httpError(422, "No speech was found in that file.");
      return { transcript: await saveTranscript(userId, saveId, { ...t, source: "user_audio" }) };
    },
  );

  // --- Sessions ------------------------------------------------------------

  app.get("/saves/:id/study", async (req) => {
    const userId = requireUserId(req);
    return studyPlan(userId, id.parse(req.params).id);
  });

  app.post("/saves/:id/study/build", async (req) => {
    const userId = requireUserId(req);
    const { rebuild } = z.object({ rebuild: z.boolean().optional() }).parse(req.body ?? {});
    return buildStudyPlan(userId, id.parse(req.params).id, { rebuild });
  });

  app.post("/saves/:id/study/schedule", async (req) => {
    const userId = requireUserId(req);
    const body = z
      .object({
        start_at: z.string().datetime({ offset: true }),
        every_days: z.number().int().min(1).max(14).default(1),
        timezone: z.string().optional(),
      })
      .parse(req.body);
    return scheduleStudy(userId, id.parse(req.params).id, body);
  });

  app.get("/sessions/upcoming", async (req) => {
    const userId = requireUserId(req);
    const { days } = z.object({ days: z.coerce.number().int().min(1).max(60).default(7) }).parse(req.query);
    return upcomingSessions(userId, days);
  });

  app.get("/sessions/:id", async (req) => {
    const userId = requireUserId(req);
    return getSession(userId, id.parse(req.params).id);
  });

  app.post("/sessions/:id/done", async (req) => {
    const userId = requireUserId(req);
    const { timezone } = z.object({ timezone: z.string().optional() }).parse(req.body ?? {});
    return finishSession(userId, id.parse(req.params).id, timezone);
  });

  // --- Recall --------------------------------------------------------------

  app.get("/recall/due", async (req) => {
    const userId = requireUserId(req);
    return dueRecall(userId);
  });

  app.post("/recall/:id", async (req) => {
    const userId = requireUserId(req);
    const body = z
      .object({
        result: z.enum(["got_it", "fuzzy", "missed"]),
        user_answer: z.string().max(2000).optional(),
      })
      .parse(req.body);
    return answerRecall(userId, id.parse(req.params).id, body);
  });

  // --- Memories ------------------------------------------------------------

  app.get("/memories", async (req) => {
    const userId = requireUserId(req);
    const q = z
      .object({ save_id: z.string().uuid().optional(), limit: z.coerce.number().int().optional() })
      .parse(req.query);
    return listMemories(userId, q);
  });

  app.get("/memories/throwbacks", async (req) => throwbacks(requireUserId(req)));

  app.post("/memories", { bodyLimit: 15 * 1024 * 1024 }, async (req, reply) => {
    const userId = requireUserId(req);
    const body = z
      .object({
        kind: z.enum(["text", "photo", "voice"]),
        text: z.string().max(2000).optional(),
        save_id: z.string().uuid().nullable().optional(),
        session_id: z.string().uuid().nullable().optional(),
        media: z.string().optional(),
      })
      .parse(req.body);
    return reply.code(201).send(await addMemory(userId, body));
  });

  app.get("/memories/:id/media", async (req, reply) => {
    const userId = requireUserId(req);
    const m = await memoryMedia(userId, id.parse(req.params).id);
    return reply.header("Content-Type", m.mime).header("Cache-Control", "private, max-age=86400").send(m.data);
  });

  app.delete("/memories/:id", async (req, reply) => {
    await deleteMemory(requireUserId(req), id.parse(req.params).id);
    return reply.code(204).send();
  });
};
