import type { SaveSource, Transcript, TranscriptRoute } from "./types.js";

/** Hosts whose pages are app shells, not readable text. */
const NOT_ARTICLES = /(^|\.)(instagram\.com|youtube\.com|youtu\.be|tiktok\.com|facebook\.com|x\.com|twitter\.com|spotify\.com)$/i;

/**
 * Article text from the open web (blogs, Substack, news). Reads the page the
 * same way a browser's reader mode does: the <article> (or <main>) element if
 * there is one, else every paragraph. Low risk: it's the public page the user
 * saved, fetched once.
 */
export const articleRoute: TranscriptRoute = {
  name: "article",
  async fetch(save: SaveSource): Promise<Transcript | null> {
    if (!save.source_url) return null;
    let url: URL;
    try {
      url = new URL(save.source_url);
    } catch {
      return null;
    }
    if (!/^https?:$/.test(url.protocol) || NOT_ARTICLES.test(url.hostname)) return null;

    let html: string;
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; IntentReader/1.0)" },
        signal: AbortSignal.timeout(10000),
        redirect: "follow",
      });
      if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html")) return null;
      html = (await res.text()).slice(0, 3_000_000);
    } catch {
      return null;
    }

    const text = readableText(html);
    if (wordCount(text) < 150) return null;
    const lang = /<html[^>]*\blang="([a-zA-Z-]+)"/i.exec(html)?.[1] ?? null;
    return { source: "article", text, language: lang };
  },
};

export function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/** Reader-mode text: the article body as paragraphs, tags and scripts stripped. */
export function readableText(html: string): string {
  let body = html
    .replace(/<(script|style|noscript|svg|nav|footer|header|aside|form)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ");
  const scoped =
    /<article[\s\S]*?<\/article>/i.exec(body)?.[0] ?? /<main[\s\S]*?<\/main>/i.exec(body)?.[0];
  if (scoped) body = scoped;

  const blocks: string[] = [];
  const re = /<(p|h[1-4]|li|blockquote)[^>]*>([\s\S]*?)<\/\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    const t = decode(m[2]!.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    if (t.length > 1) blocks.push(t);
  }
  const joined = blocks.join("\n\n");
  if (wordCount(joined) >= 150) return joined;

  // Older hand-made pages (no <p>, just <br><br>): take all the body text,
  // with double line breaks as paragraph breaks.
  return decode(
    body
      .replace(/(<br\s*\/?>\s*){2,}/gi, "\n\n")
      .replace(/<\/(div|td|tr|table)>/gi, "\n\n")
      .replace(/<[^>]+>/g, " "),
  )
    .split(/\n\s*\n/)
    .map((t) => t.replace(/\s+/g, " ").trim())
    .filter((t) => t.length > 1)
    .join("\n\n");
}

function decode(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)));
}
