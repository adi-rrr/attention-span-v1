-- Action loop, part 1: long content (podcasts, long videos, articles, books)
-- and memories. Design in docs/action-loop.md.
--
-- save_transcripts  the words of a save, from whichever route could get them
--                   (see apps/api/src/services/transcripts/). One per save.
-- study_sessions    the save split into ~20-minute sittings, in order.
-- recall_items      2-3 questions per session, asked after it and again at
--                   1 day, 1 week and 1 month (spaced retrieval practice).
-- memories          proof that something was done: a line of text, a photo
--                   or a voice memo (transcribed), shown later as throwbacks.

CREATE TABLE IF NOT EXISTS save_transcripts (
  save_id      uuid PRIMARY KEY REFERENCES saves(id) ON DELETE CASCADE,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- Which route produced it: 'article' | 'caption' | 'user_text' |
  -- 'user_audio' | 'provider:<name>' (the third-party tool, once chosen).
  source       text NOT NULL,
  language     text,
  text         text NOT NULL,
  -- Timed pieces for audio/video: [{ "start": 12.5, "end": 18.0, "text": "..." }]
  segments     jsonb,
  -- Length of the media in seconds (audio/video) or null for text.
  duration_s   int,
  word_count   int NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS study_sessions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  save_id       uuid NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
  idx           int NOT NULL CHECK (idx >= 0),
  title         text NOT NULL DEFAULT '',
  summary       text NOT NULL DEFAULT '',
  -- Where this sitting starts and ends: seconds for media, characters for text.
  start_s       int,
  end_s         int,
  start_char    int,
  end_char      int,
  minutes       int NOT NULL DEFAULT 20,
  scheduled_at  timestamptz,
  done_at       timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (save_id, idx)
);

CREATE INDEX IF NOT EXISTS study_sessions_user_sched_idx
  ON study_sessions (user_id, scheduled_at) WHERE done_at IS NULL;

CREATE TABLE IF NOT EXISTS recall_items (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  save_id       uuid NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
  session_id    uuid NOT NULL REFERENCES study_sessions(id) ON DELETE CASCADE,
  question      text NOT NULL,
  answer        text NOT NULL,          -- the model answer, shown after trying
  user_answer   text,                   -- the user's latest attempt
  -- 0 = not asked yet, 1 = next at +1 day, 2 = +1 week, 3 = +1 month, 4 = learnt
  step          int NOT NULL DEFAULT 0,
  due_at        timestamptz,            -- null until its session is done
  last_result   text CHECK (last_result IN ('got_it', 'fuzzy', 'missed')),
  last_asked_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS recall_items_user_due_idx
  ON recall_items (user_id, due_at) WHERE due_at IS NOT NULL AND step < 4;

CREATE TABLE IF NOT EXISTS memories (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- Kept when the save is let go later: the memory is the user's, not the post's.
  save_id     uuid REFERENCES saves(id) ON DELETE SET NULL,
  session_id  uuid REFERENCES study_sessions(id) ON DELETE SET NULL,
  kind        text NOT NULL CHECK (kind IN ('text', 'photo', 'voice')),
  text        text,                     -- the line, the caption, or the voice transcript
  save_title  text,                     -- what it was about, kept if the save goes
  mime        text,
  data        bytea,                    -- the photo or the audio
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS memories_user_time_idx ON memories (user_id, created_at DESC);

-- Same lock-down as 012: the server connects as owner; the public API sees nothing.
ALTER TABLE save_transcripts ENABLE ROW LEVEL SECURITY;
ALTER TABLE study_sessions   ENABLE ROW LEVEL SECURITY;
ALTER TABLE recall_items     ENABLE ROW LEVEL SECURITY;
ALTER TABLE memories         ENABLE ROW LEVEL SECURITY;
