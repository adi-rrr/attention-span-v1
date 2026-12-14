// One-off: saves made from Instagram's short share links
// (instagram.com/share/…) point at no post, so no image or viewer. Follow
// each link to the real /p/ or /reel/ link and clear the media check so the
// inbox fetches the images again. Usage: DATABASE_URL=… node scripts/fix-instagram-share-links.mjs
import pg from "pg";

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes("localhost") ? undefined : { rejectUnauthorized: false },
});

async function resolve(url) {
  let current = url;
  for (let hop = 0; hop < 3 && new URL(current).pathname.startsWith("/share/"); hop++) {
    const res = await fetch(current, { redirect: "manual", headers: { "User-Agent": "IntentApp/1.0" } });
    const next = res.headers.get("location");
    if (!next) break;
    current = new URL(next, current).toString();
  }
  const m = new URL(current).pathname.match(/^\/(?:[^/]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
  if (!m) return null;
  return `https://www.instagram.com/${m[1] === "reels" ? "reel" : m[1]}/${m[2]}/`;
}

const { rows } = await pool.query(
  `SELECT id, user_id, source_url FROM saves
   WHERE deleted_at IS NULL AND source_url ~ 'instagram\\.com/share/'`,
);
for (const r of rows) {
  const url = await resolve(r.source_url).catch(() => null);
  if (!url) {
    console.log("skip (no post found):", r.source_url);
    continue;
  }
  const { rows: dup } = await pool.query(
    `SELECT 1 FROM saves WHERE user_id = $1 AND source_url = $2 AND deleted_at IS NULL AND id <> $3`,
    [r.user_id, url, r.id],
  );
  if (dup.length) {
    console.log("skip (already saved):", url);
    continue;
  }
  await pool.query(
    `UPDATE saves SET source_url = $2, media_kind = NULL, media_count = 0,
       media_checked_at = NULL, updated_at = now() WHERE id = $1`,
    [r.id, url],
  );
  console.log("fixed:", r.source_url, "->", url);
}
await pool.end();
