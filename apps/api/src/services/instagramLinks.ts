/**
 * One link per Instagram post. Every share adds its own tracking code
 * (?igsh=…, ?psln=…), so the same post would otherwise save twice. Returns
 * the post's shortcode and a clean link, e.g. https://www.instagram.com/reel/ABC/.
 */
export function canonicalInstagram(url: string): { code: string | null; url: string } {
  try {
    const u = new URL(url);
    const m = u.pathname.match(/^\/(?:[^/]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
    if (!m) return { code: null, url: `${u.origin}${u.pathname}` };
    const kind = m[1] === "reels" ? "reel" : m[1];
    return { code: m[2], url: `https://www.instagram.com/${kind}/${m[2]}/` };
  } catch {
    return { code: null, url };
  }
}

/**
 * Instagram's share sheet now hands out short links
 * (instagram.com/share/AbC123) that name no post. Following their redirect
 * gives the real /p/… or /reel/… link, which the viewer and the image
 * fetcher need. Any failure keeps the link as it was.
 */
export async function resolveInstagramShareLink(url: string): Promise<string> {
  let current = url;
  for (let hop = 0; hop < 3; hop++) {
    let u: URL;
    try {
      u = new URL(current);
    } catch {
      return current;
    }
    if (!/(^|\.)instagram\.com$/.test(u.hostname) || !u.pathname.startsWith("/share/")) {
      return current;
    }
    try {
      const res = await fetch(u, {
        redirect: "manual",
        headers: { "User-Agent": "IntentApp/1.0" },
        signal: AbortSignal.timeout(6000),
      });
      const next = res.headers.get("location");
      if (!next) return current;
      current = new URL(next, u).toString();
    } catch {
      return current;
    }
  }
  return current;
}
