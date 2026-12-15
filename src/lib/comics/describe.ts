/**
 * A story in a line, for the places that describe it to other software: the
 * feed's description, the page's meta description and its structured data.
 * A weekly edition's field note runs to 50-80 words, and a search result
 * shows about 160 characters, so they take its first sentence, cut short on
 * a word when even that is too long. The page itself always shows the whole
 * note.
 *
 * Pure and browser-safe: rights.ts, which uses it, reaches the browser
 * through the image pipeline.
 */

import { cutText } from "@/lib/utils/cut-text";

/** The longest description a search result shows whole. */
export const DESCRIPTION_MAX = 160;

/**
 * A sentence's end: ".", "!", "?" or "…", any closing quotes or brackets
 * after it, then a space or the end. An abbreviation followed by a space
 * ("e.g. a list") ends one too; a field note rarely has one.
 */
const FIRST_SENTENCE = /^.*?[.!?…]["'”’)\]]*(?=\s|$)/;

/** Runs of spaces and line breaks become one space, trimmed at both ends. */
function collapse(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** The text up to the end of its first sentence, or the whole text when there's no end. */
export function firstSentence(text: string): string {
  const flat = collapse(text);
  return FIRST_SENTENCE.exec(flat)?.[0] ?? flat;
}

/**
 * The first sentence in at most `max` characters. A longer one is cut at the
 * last space that leaves room for "…", without the comma or dash before it.
 * With no space in the second half of the room (one long word, a link) it is
 * cut mid-word instead, never through an emoji.
 */
export function storyDescription(text: string, max = DESCRIPTION_MAX): string {
  const sentence = firstSentence(text);
  if (sentence.length <= max) return sentence;
  const room = max - 1;
  const space = sentence.lastIndexOf(" ", room);
  const cut =
    space >= room / 2
      ? sentence.slice(0, space).replace(/[\s,;:\-–—]+$/, "")
      : cutText(sentence, room);
  return `${cut}…`;
}
