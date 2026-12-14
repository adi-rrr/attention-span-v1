-- Post images for the sorting card: the cover of a post or reel, or every
-- slide of a carousel. Instagram's own image links expire within days, so
-- the bytes are kept here, one row per slide (idx 0 is the cover).
--
-- saves.media_kind: 'image' | 'video' | 'carousel' | 'none' (nothing found).
-- media_checked_at is set once a save has been looked at, found or not, so
-- each post is fetched at most once.

CREATE TABLE IF NOT EXISTS save_media (
  save_id     uuid NOT NULL REFERENCES saves(id) ON DELETE CASCADE,
  idx         int NOT NULL CHECK (idx >= 0),
  mime        text NOT NULL,
  data        bytea NOT NULL,
  is_video    boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (save_id, idx)
);

ALTER TABLE saves
  ADD COLUMN IF NOT EXISTS media_kind        text,
  ADD COLUMN IF NOT EXISTS media_count       int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS media_checked_at  timestamptz;
