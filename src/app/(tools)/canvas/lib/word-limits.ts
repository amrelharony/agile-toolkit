/**
 * How long a card's assignee and an object's tag may be where they are typed
 * on the board, and what a box says past it. They used to stop at the limit,
 * or lose the rest on saving, without a word. A name or a tag that came from
 * elsewhere (a story, an import) may be longer, and stays as it is.
 */

export const ASSIGNEE_MAX = 60;
export const ASSIGNEE_TOO_LONG = `Keep the name to ${ASSIGNEE_MAX} characters.`;

export const TAG_MAX = 24;
export const TAG_TOO_LONG = `Keep a tag to ${TAG_MAX} characters.`;

/** Most tags on one object: keeps a chip row's overflow predictable. */
export const TAGS_MAX = 8;

/**
 * A tag as it is saved. Zero-width and invisible characters go first, so a
 * pasted "blocker" that carries one isn't a new tag: ZWSP, ZWNJ, ZWJ, Word
 * Joiner, BOM, soft hyphen, and the emoji Variation Selector-16, which a
 * pasted emoji has and a typed one doesn't.
 */
export function cleanTag(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\u200b-\u200d\u2060\ufeff\u00ad\ufe0f]/g, "");
}
