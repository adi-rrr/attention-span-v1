import type { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { query } from "../db.js";
import { httpError } from "../httpError.js";
import { verifyMediaSignature } from "../services/media.js";

/**
 * A save's stored image (cover or carousel slide). No sign-in: the link's
 * signature is the permission, so a plain <Image> can load it.
 */
export const mediaRoutes: FastifyPluginAsync = async (app) => {
  app.get("/media/:saveId/:idx", async (req, reply) => {
    const { saveId, idx } = z
      .object({ saveId: z.string().uuid(), idx: z.coerce.number().int().min(0).max(50) })
      .parse(req.params);
    const { s } = z.object({ s: z.string().min(1) }).parse(req.query);
    if (!verifyMediaSignature(saveId, idx, s)) throw httpError(404, "Not found");

    const { rows } = await query<{ mime: string; data: Buffer }>(
      `SELECT m.mime, m.data FROM save_media m
       JOIN saves s ON s.id = m.save_id AND s.deleted_at IS NULL
       WHERE m.save_id = $1 AND m.idx = $2`,
      [saveId, idx],
    );
    if (!rows[0]) throw httpError(404, "Not found");
    return reply
      .type(rows[0].mime)
      .header("Cache-Control", "private, max-age=604800, immutable")
      .send(rows[0].data);
  });
};
