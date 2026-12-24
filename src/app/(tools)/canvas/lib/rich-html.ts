import { sanitizeRichHtml } from "@/lib/utils/safe-html";
import { textSide } from "@/lib/whiteboard/text-side";

/**
 * A board's rich text, sanitised once per string.
 *
 * Every sticky and text box drawn from rich text runs DOMPurify on it
 * (lib/utils/safe-html: a peer's patch may carry anything), and the
 * emptiness check used to run it a second time. A board draws the same
 * strings again and again (a pan that brings notes back into view, the
 * fit of a sticky's text measuring it, an undo), so the result is kept per
 * source string: the most recent CACHE_MAX of them, oldest out first. A
 * string the sanitiser has seen gives the same answer every time, so
 * nothing here is ever stale.
 */

const CACHE_MAX = 500;
/** Longer text is sanitised each time rather than held: the cache stays small. */
const CACHE_MAX_CHARS = 10_000;

const cache = new Map<string, string>();

/** Visible text left once tags and non-breaking spaces go (isRichHtmlEmpty's test). */
function showsText(clean: string): boolean {
  return (
    clean
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, "")
      .trim().length > 0
  );
}

/**
 * `html` sanitised for `dangerouslySetInnerHTML`, or "" when it shows
 * nothing (only tags and spaces, or nothing safe), so the caller can draw
 * its placeholder.
 */
export function cleanRichHtml(html: string): string {
  const held = cache.get(html);
  if (held !== undefined) {
    // Most recently used goes last; the first key is the next one out.
    cache.delete(html);
    cache.set(html, held);
    return held;
  }
  const sanitised = sanitizeRichHtml(html);
  const clean = sanitised && showsText(sanitised) ? sanitised : "";
  // The server sanitises nothing (no DOM): never hold its "".
  if (typeof window === "undefined" || html.length > CACHE_MAX_CHARS) return clean;
  cache.set(html, clean);
  if (cache.size > CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  return clean;
}

/** How many strings are held (tests). */
export function richHtmlCacheSize(): number {
  return cache.size;
}

/** The direction a list or a quote runs in, for its `dir`: its first words' own. */
export const wordsDir = (text: string): "ltr" | "rtl" =>
  textSide(text) === "right" ? "rtl" : "ltr";
