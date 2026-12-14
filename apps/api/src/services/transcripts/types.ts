/** The save fields a transcript route needs to decide and fetch. */
export type SaveSource = {
  id: string;
  platform: string;
  source_url: string | null;
  title: string;
  user_note: string | null;
};

export type Segment = { start: number; end: number; text: string };

export type Transcript = {
  /** 'article' | 'caption' | 'user_text' | 'user_audio' | 'provider:<name>' */
  source: string;
  text: string;
  language?: string | null;
  /** Timed pieces, for audio and video. */
  segments?: Segment[] | null;
  /** Media length in seconds; null for text. */
  duration_s?: number | null;
};

/**
 * One way of getting the words of a save. Routes are tried in order; the
 * first that returns a transcript wins. Returning null means "not mine" or
 * "couldn't", and the next route is tried.
 */
export type TranscriptRoute = {
  name: string;
  fetch(save: SaveSource): Promise<Transcript | null>;
};
