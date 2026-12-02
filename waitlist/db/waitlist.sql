-- The waitlist table. Matches what is already in the hosted Supabase database
-- (created earlier by db/migrations/010_waitlist.sql in the main app).
-- Safe to run again.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS waitlist (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email       text NOT NULL,
  name        text,
  saves_most  text,                       -- no longer asked on the page
  source      text,                       -- utm_source / referrer, if any
  created_at  timestamptz NOT NULL DEFAULT now(),
  invited_at  timestamptz                 -- set when the invite email goes out
);

CREATE UNIQUE INDEX IF NOT EXISTS waitlist_email_key ON waitlist (lower(email));
CREATE INDEX IF NOT EXISTS waitlist_waiting_idx ON waitlist (created_at) WHERE invited_at IS NULL;

-- Keep the emails private. With row level security on and no policies, the
-- public Supabase API (anon key) can't read or write this table. The waitlist
-- function connects directly with its own connection string, which still can.
ALTER TABLE waitlist ENABLE ROW LEVEL SECURITY;

-- The waitlist function connects as an insert-only login (created once, with a
-- generated password that is NOT stored in this repo). It can add a row and do
-- nothing else: no reading emails, no update, no delete, no other table.
--
--   CREATE ROLE waitlist_writer LOGIN NOINHERIT CONNECTION LIMIT 5 PASSWORD '...';
--   GRANT USAGE ON SCHEMA public TO waitlist_writer;
--   GRANT INSERT ON public.waitlist TO waitlist_writer;
--   CREATE POLICY waitlist_insert_only ON public.waitlist
--     FOR INSERT TO waitlist_writer WITH CHECK (true);
--
-- Its connection string (user "waitlist_writer.<project-ref>", same pooler host
-- as the main database) goes in WAITLIST_DATABASE_URL.
