import type { FastifyPluginAsync } from "fastify";
import { requireUserId } from "../auth.js";
import { createLinkCode, linkStatus, unlink } from "../services/instagramInbound.js";

/**
 * Links a person's Instagram account to their Intent account, so posts they
 * DM to the Intent page land in their inbox. The app asks for a code, shows
 * it, and the person sends it to the page once.
 */
export const instagramLinkRoutes: FastifyPluginAsync = async (app) => {
  app.get("/instagram/link", async (req) => {
    return linkStatus(requireUserId(req));
  });

  app.post("/instagram/link-code", async (req, reply) => {
    const userId = requireUserId(req);
    return reply.code(201).send({
      ...(await createLinkCode(userId)),
      page: process.env.INSTAGRAM_PAGE_HANDLE?.trim() || "intentmaxxing",
    });
  });

  app.delete("/instagram/link", async (req, reply) => {
    await unlink(requireUserId(req));
    return reply.code(204).send();
  });
};
