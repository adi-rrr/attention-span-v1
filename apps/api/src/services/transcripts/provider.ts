import type { SaveSource, Transcript, TranscriptRoute } from "./types.js";

/**
 * THE SLOT FOR THE THIRD-PARTY TRANSCRIPT TOOL (not chosen yet).
 *
 * Reels and YouTube videos have no official transcript route for videos the
 * user doesn't own, so this is where a paid tool plugs in once it has been
 * picked and cleared legally (see docs/action-loop.md, "Transcript routes").
 *
 * To plug one in: set TRANSCRIPT_PROVIDER to its name, add its key to
 * .env, and fill in `fetchFromProvider` below so it returns the text and,
 * if the tool gives them, timed segments in seconds. Nothing else changes:
 * sessions, recall and memories already read from save_transcripts.
 *
 * Until then this route returns null and the app falls back to the user's
 * own routes (paste the text, or share the audio/video file).
 */
export const providerRoute: TranscriptRoute = {
  name: "provider",
  async fetch(save: SaveSource): Promise<Transcript | null> {
    const name = process.env.TRANSCRIPT_PROVIDER?.trim();
    if (!name || !save.source_url) return null;
    const result = await fetchFromProvider(name, save.source_url).catch((e) => {
      console.error(`[transcripts] provider ${name} failed`, e);
      return null;
    });
    return result ? { ...result, source: `provider:${name}` } : null;
  },
};

async function fetchFromProvider(
  name: string,
  _url: string,
): Promise<Omit<Transcript, "source"> | null> {
  switch (name) {
    // case "<tool>": return fetchFromTool(_url);
    default:
      console.warn(`[transcripts] TRANSCRIPT_PROVIDER=${name} is not wired up yet`);
      return null;
  }
}
