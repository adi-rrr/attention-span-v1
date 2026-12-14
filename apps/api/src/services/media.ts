import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { query } from "../db.js";
import { canonicalInstagram, resolveInstagramShareLink } from "./instagramLinks.js";

/**
 * Post images for the sorting card. When an Instagram post is saved we read
 * its embed page (the same page Instagram serves for embedding a post on
 * other sites), take the cover image, or every slide of a carousel, and keep
 * the bytes: Instagram's image links expire within days.
 *
 * The app loads them from /media/:saveId/:idx with a signature in the link,
 * so an <Image> can show them without sending sign-in headers.
 */

const UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";

/** Carousels can have 20 slides; ten is plenty to decide on. */
const MAX_SLIDES = 10;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export type MediaKind = "image" | "video" | "carousel" | "none";

type Found = { kind: MediaKind; items: { url: string; isVideo: boolean }[] };

function shortcodeOf(url: string): string | null {
  return url.match(/instagram\.com\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/)?.[1] ?? null;
}

async function getText(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "text/html" },
      signal: AbortSignal.timeout(8000),
    });
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

type ShortcodeMedia = {
  is_video?: boolean;
  display_url?: string;
  edge_sidecar_to_children?: {
    edges?: { node?: { display_url?: string; is_video?: boolean } }[];
  };
};

/** The post's data, which the embed page carries as JSON inside the page. */
function mediaFromEmbed(html: string): ShortcodeMedia | null {
  const raw = html.match(/"contextJSON":"((?:[^"\\]|\\.)*)"/)?.[1];
  if (!raw) return null;
  try {
    const parsed = JSON.parse(JSON.parse(`"${raw}"`)) as {
      gql_data?: { shortcode_media?: ShortcodeMedia };
    };
    return parsed.gql_data?.shortcode_media ?? null;
  } catch {
    return null;
  }
}

function decodeEntities(s: string): string {
  return s.replace(/&amp;/g, "&").replace(/&#x2F;/gi, "/").replace(/&quot;/g, '"');
}

/** What images a post has: every carousel slide, or just the cover. */
export async function findInstagramMedia(sourceUrl: string): Promise<Found> {
  const code = shortcodeOf(sourceUrl);
  if (!code) return { kind: "none", items: [] };

  const embed = await getText(`https://www.instagram.com/p/${code}/embed/captioned/`);
  const media = embed ? mediaFromEmbed(embed) : null;
  if (media) {
    const slides = media.edge_sidecar_to_children?.edges
      ?.map((e) => e.node)
      .filter((n): n is { display_url: string; is_video?: boolean } => Boolean(n?.display_url));
    if (slides && slides.length > 1) {
      return {
        kind: "carousel",
        items: slides.slice(0, MAX_SLIDES).map((n) => ({ url: n.display_url, isVideo: Boolean(n.is_video) })),
      };
    }
    if (media.display_url) {
      return {
        kind: media.is_video ? "video" : "image",
        items: [{ url: media.display_url, isVideo: Boolean(media.is_video) }],
      };
    }
  }

  // Some posts (private accounts, some reels) give no data on the embed page;
  // the post page's preview image is the fallback cover.
  const page = await getText(`https://www.instagram.com/p/${code}/`);
  const og =
    page?.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] ??
    page?.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)?.[1];
  if (og) {
    const isReel = /\/(reel|reels|tv)\//.test(sourceUrl);
    return { kind: isReel ? "video" : "image", items: [{ url: decodeEntities(og), isVideo: isReel }] };
  }
  return { kind: "none", items: [] };
}

export async function download(url: string): Promise<{ mime: string; data: Buffer } | null> {
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    const mime = res.headers.get("content-type")?.split(";")[0] ?? "image/jpeg";
    if (!mime.startsWith("image/")) return null;
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length === 0 || data.length > MAX_IMAGE_BYTES) return null;
    return { mime, data };
  } catch {
    return null;
  }
}

/** Fetch and keep one save's images. Never throws; marks the save checked either way. */
export async function storeSaveMedia(saveId: string, sourceUrl: string): Promise<void> {
  try {
    // A short share link names no post; follow it first and keep the real link.
    if (!shortcodeOf(sourceUrl)) {
      const resolved = canonicalInstagram(await resolveInstagramShareLink(sourceUrl)).url;
      if (resolved !== sourceUrl && shortcodeOf(resolved)) {
        sourceUrl = resolved;
        await query(`UPDATE saves SET source_url = $2, updated_at = now() WHERE id = $1`, [
          saveId,
          resolved,
        ]).catch((e) => console.error("[media] couldn't keep the resolved link", saveId, e));
      }
    }
    const found = await findInstagramMedia(sourceUrl);
    const files = await Promise.all(found.items.map((i) => download(i.url)));
    let stored = 0;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      if (!f) continue;
      await query(
        `INSERT INTO save_media (save_id, idx, mime, data, is_video)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (save_id, idx) DO UPDATE SET mime = $3, data = $4, is_video = $5`,
        [saveId, stored, f.mime, f.data, found.items[i]!.isVideo],
      );
      stored++;
    }
    const kind: MediaKind = stored === 0 ? "none" : found.kind === "carousel" && stored === 1 ? "image" : found.kind;
    await query(
      `UPDATE saves SET media_kind = $2, media_count = $3, media_checked_at = now(),
         media_attempts = media_attempts + CASE WHEN $3 = 0 THEN 1 ELSE 0 END
       WHERE id = $1`,
      [saveId, kind, stored],
    );
  } catch (err) {
    console.error("[media] failed", saveId, err);
    await query(
      `UPDATE saves SET media_kind = 'none', media_checked_at = now(),
         media_attempts = media_attempts + 1 WHERE id = $1`,
      [saveId],
    ).catch(() => {});
  }
}

/** Lookups that find nothing before a post is left without images. */
const MAX_MEDIA_ATTEMPTS = 3;

/**
 * Give inbox saves that were never looked at their images, a few at a time
 * within a time budget (older saves, or ones saved while offline).
 */
export async function fillMedia(
  userId: string,
  opts: { limit?: number; budgetMs?: number } = {},
): Promise<void> {
  const { rows } = await query<{ id: string; source_url: string }>(
    `SELECT id, source_url FROM saves
     WHERE user_id = $1 AND deleted_at IS NULL AND status = 'inbox'
       AND platform = 'instagram' AND source_url IS NOT NULL
       AND (media_checked_at IS NULL
            -- Nothing found last time: try again after 1 minute, then 10, then stop.
            OR (media_kind = 'none' AND media_attempts < ${MAX_MEDIA_ATTEMPTS}
                AND media_checked_at < now() - CASE WHEN media_attempts <= 1
                  THEN interval '1 minute' ELSE interval '10 minutes' END))
     ORDER BY media_checked_at ASC NULLS FIRST, expires_at ASC NULLS LAST
     LIMIT $2`,
    [userId, opts.limit ?? 4],
  );
  if (rows.length === 0) return;
  await Promise.race([
    Promise.all(rows.map((r) => storeSaveMedia(r.id, r.source_url))),
    new Promise((resolve) => setTimeout(resolve, opts.budgetMs ?? 3000)),
  ]);
}

// ---------------------------------------------------------------------------
// Signed links

function secret(): string {
  return (
    process.env.MEDIA_SECRET?.trim() ||
    createHash("sha256").update(`intent-media:${process.env.DATABASE_URL ?? ""}`).digest("hex")
  );
}

function sign(saveId: string, idx: number): string {
  return createHmac("sha256", secret()).update(`${saveId}:${idx}`).digest("base64url").slice(0, 22);
}

export function verifyMediaSignature(saveId: string, idx: number, sig: string): boolean {
  const want = Buffer.from(sign(saveId, idx));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

/** API paths for a save's images, in slide order. */
export function mediaPaths(saveId: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => `/media/${saveId}/${i}?s=${sign(saveId, i)}`);
}

/** Adds `media` (image paths) to rows that carry id and media_count. */
export function withMedia<T extends { id: string; media_count?: number | null }>(
  rows: T[],
): (T & { media: string[] })[] {
  return rows.map((r) => ({ ...r, media: mediaPaths(r.id, r.media_count ?? 0) }));
}
