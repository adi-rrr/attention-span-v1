# Intent waitlist

A standalone landing page plus one tiny API route. It is **not** part of the
app (`apps/api`, `apps/mobile`) and shares no code with it.

```
waitlist/
  public/             the page (index.html, all styles and script inline) and img/
  api/waitlist.js     POST /api/waitlist: inserts an email into the waitlist table
  db/waitlist.sql     the table (already in the hosted Supabase database)
  vercel.json, package.json
```

## Deploy (its own Vercel project)
1. In Vercel, add a project from this repo and set **Root Directory** to `waitlist`.
   Framework Preset: Other. Leave Build Command and Output Directory empty
   (vercel.json already says: no build, serve `public/`).
3. Add one environment variable: `WAITLIST_DATABASE_URL`: the Postgres connection
   string of the insert-only login `waitlist_writer` (it can only add a signup;
   see `db/waitlist.sql`). The same Supabase project as the app holds the table,
   with row level security on. For a local copy, `waitlist/.env.local` holds the
   value and is git-ignored. In Vercel use Settings, Environment Variables,
   Import .env.
4. Deploy. Nothing else in the repo is involved.

## Run locally
```bash
cd waitlist
npm install
WAITLIST_DATABASE_URL="postgres://..." npx vercel dev
```

## Seeing and inviting people
In the Supabase dashboard (project `attention-span`) open the `waitlist` table in
the Table Editor, or run:

```sql
select count(*) as total, count(invited_at) as invited from waitlist;
select email, created_at from waitlist where invited_at is null order by created_at;
```

To invite someone: add their email to `ALLOWED_EMAILS` for the app, send the
invite, then set `invited_at = now()` on their row.
