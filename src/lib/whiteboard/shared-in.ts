/**
 * What another app on the phone shared to Canvas: photos, a link, some
 * words. The installed app is in the phone's share menu (app/manifest's
 * share_target); the service worker keeps the post in a cache of its own
 * (public/sw.js's handleShare) and opens /canvas?shared=1, and the board
 * takes it from there, once. It never leaves the browser.
 *
 * Any site can post a form at that address, so nothing goes on the board
 * until the person taps Add (components/shared-in-sheet).
 */

/** public/sw.js names it too. */
export const SHARED_CACHE = "canvas-shared";
export const SHARED_PARAM = "shared";
/** The longest shared text kept, characters: an article's paste, not a book's. */
const MAX_TEXT = 10_000;
/** The most notes some shared lines make. */
const MAX_NOTES = 50;

export interface SharedIn {
  photos: File[];
  /** A note each. */
  notes: string[];
}

/** Whether this page was opened by a share; the address forgets it, so a reload doesn't ask again. */
export function openedByShare(): boolean {
  if (typeof window === "undefined") return false;
  const url = new URL(window.location.href);
  if (!url.searchParams.has(SHARED_PARAM)) return false;
  url.searchParams.delete(SHARED_PARAM);
  window.history.replaceState(null, "", url);
  return true;
}

/**
 * The words shared as notes: a list is a note for each line, and a link
 * goes in one note with what was said about it.
 */
export function sharedNotes(words: { title?: string; text?: string; url?: string }): string[] {
  const clean = (s: unknown) => (typeof s === "string" ? s.trim().slice(0, MAX_TEXT) : "");
  const [title, text, url] = [clean(words.title), clean(words.text), clean(words.url)];
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!url && lines.length > 1 && !lines.some((l) => /https?:\/\//.test(l))) {
    return lines.slice(0, MAX_NOTES);
  }
  // Apps repeat themselves: a title that is in the text, a link in both.
  const parts: string[] = [];
  for (const part of [title, lines.join(" "), url]) {
    if (part && !parts.some((p) => p.includes(part))) parts.push(part);
  }
  const once = parts.filter((p, i) => !parts.some((q, j) => j !== i && q.includes(p)));
  return once.length > 0 ? [once.join(" ")] : [];
}

/** Takes what was shared, leaving nothing behind; null when none arrived. */
export async function takeShared(): Promise<SharedIn | null> {
  if (typeof caches === "undefined") return null;
  try {
    if (!(await caches.has(SHARED_CACHE))) return null;
    const cache = await caches.open(SHARED_CACHE);
    const photos: File[] = [];
    let notes: string[] = [];
    for (const key of await cache.keys()) {
      const kept = await cache.match(key);
      if (!kept) continue;
      if (key.url.endsWith("/words")) {
        notes = sharedNotes((await kept.json()) as Record<string, string>);
        continue;
      }
      const blob = await kept.blob();
      const name = decodeURIComponent(kept.headers.get("X-File-Name") ?? "photo");
      photos.push(new File([blob], name, { type: blob.type }));
    }
    await caches.delete(SHARED_CACHE);
    return photos.length + notes.length > 0 ? { photos, notes } : null;
  } catch {
    return null;
  }
}
