-- Instagram DM route: people share a post, reel or ad to the Intent page by
-- direct message and it lands in their inbox.
--
-- instagram_link_codes: a short-lived code the app shows; the user DMs it to
--   the page once, which ties their Instagram account to their Intent account.
-- instagram_links: Instagram-scoped sender id -> Intent user.
-- instagram_inbound: one row per message handled, so Meta's retries never
--   create a second save.

CREATE TABLE IF NOT EXISTS instagram_link_codes (
  code        text PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS instagram_link_codes_user_idx
  ON instagram_link_codes (user_id);

CREATE TABLE IF NOT EXISTS instagram_links (
  igsid       text PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS instagram_links_user_idx ON instagram_links (user_id);

CREATE TABLE IF NOT EXISTS instagram_inbound (
  mid         text PRIMARY KEY,
  igsid       text NOT NULL,
  save_id     uuid REFERENCES saves(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Same lock-down as migration 012: the public data API can't touch these.
ALTER TABLE instagram_link_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE instagram_links      ENABLE ROW LEVEL SECURITY;
ALTER TABLE instagram_inbound    ENABLE ROW LEVEL SECURITY;
