-- Lock down every table in the public schema.
--
-- Supabase exposes public tables through its data API to anyone holding the
-- public (anon) key, which ships inside the app. With row level security on
-- and no policies, that API can neither read nor write these tables. The
-- app's server connects directly as the database owner, which bypasses RLS,
-- so nothing changes for it. Already applied to the hosted database.
--
-- New tables created later need this too (or turn on "Automatically enable
-- RLS" in the Supabase dashboard).

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.tablename);
  END LOOP;
END $$;
