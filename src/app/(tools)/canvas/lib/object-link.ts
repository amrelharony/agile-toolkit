import type { WhiteboardObject } from "@/lib/stores/workspace-types";

/**
 * `text` as a web link, or null: a whole http(s) URL and nothing else
 * (javascript:, data: and the rest never open, whoever put them on the
 * board). The URL as the browser parses it, so what opens is what was
 * checked.
 */
export function webLink(text: string | undefined): string | null {
  const raw = text?.trim();
  if (!raw || /\s/.test(raw)) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
}

/**
 * The web link an object stands for: an embed's page, or a card whose
 * description is a link (the card a pasted link makes, lib/paste-objects).
 * Null for anything else.
 */
export function objectLink(o: WhiteboardObject): string | null {
  if (o.type === "embed") return webLink(o.src);
  if (o.type === "card") return webLink(o.description);
  return null;
}

/** Opens `url` in a new tab that can't reach back to the board's. */
export function openWebLink(url: string): void {
  const safe = webLink(url);
  if (safe) window.open(safe, "_blank", "noopener,noreferrer");
}
