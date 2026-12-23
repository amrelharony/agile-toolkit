import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { isRichHtml } from "./object-render-utils";
import { cleanRichHtml } from "./rich-html";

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
 * What a person typed as a link's address, whole: "example.com" is a web
 * page and "me@example.com" an address to write to. Null for what is
 * neither (javascript: and the rest among it).
 */
export function typedLink(text: string): string | null {
  const raw = text.trim();
  if (!raw || /\s/.test(raw)) return null;
  const mail = raw.replace(/^mailto:/i, "");
  if (/^[^@/:]+@[^@/:]+\.[^@/:]+$/.test(mail)) return `mailto:${mail}`;
  // A scheme of its own, unless what follows the colon is a port.
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(raw)) return webLink(raw);
  const url = webLink(`https://${raw}`);
  return url && /\.|^localhost$/.test(new URL(url).hostname) ? url : null;
}

/** The first web link in a note's rich text, or null. */
function linkInText(content: string): string | null {
  if (!isRichHtml(content)) return webLink(content);
  const html = cleanRichHtml(content);
  for (const [, href] of Array.from(html.matchAll(/<a\b[^>]*\bhref="([^"]*)"/gi))) {
    const link = webLink(href.replace(/&amp;/g, "&"));
    if (link) return link;
  }
  return null;
}

/**
 * The web link an object stands for: an embed's page, a card whose
 * description is a link (the card a pasted link makes, lib/paste-objects),
 * or the first link in a sticky's or a text box's words. Null for anything
 * else.
 */
export function objectLink(o: WhiteboardObject): string | null {
  if (o.type === "embed") return webLink(o.src);
  if (o.type === "card") return webLink(o.description);
  if (o.type === "sticky" || o.type === "text") return linkInText(o.content);
  return null;
}

/** Opens `url` in a new tab that can't reach back to the board's. */
export function openWebLink(url: string): void {
  const safe = webLink(url);
  if (safe) window.open(safe, "_blank", "noopener,noreferrer");
}
