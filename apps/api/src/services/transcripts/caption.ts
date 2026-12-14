import { wordCount } from "./article.js";
import type { SaveSource, Transcript, TranscriptRoute } from "./types.js";

/**
 * The post's own caption and the user's note, when they are long enough to
 * learn from (long Instagram captions often carry the whole idea). Uses only
 * what the save already holds, so there is no risk at all.
 */
export const captionRoute: TranscriptRoute = {
  name: "caption",
  async fetch(save: SaveSource): Promise<Transcript | null> {
    const text = [save.title, save.user_note].filter(Boolean).join("\n\n").trim();
    if (wordCount(text) < 120) return null;
    return { source: "caption", text };
  },
};
