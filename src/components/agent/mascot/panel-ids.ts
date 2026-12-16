/**
 * What the site header and Amr's panel share: the panel's id, what it is for,
 * and the way a Ctrl/⌘ shortcut is written.
 *
 * No imports on purpose: the header is in every page's first load and must
 * not pull the mascot chunk in to name the panel it opens.
 */

/**
 * The id of Amr's chat panel (the dialog), for the aria-controls of every
 * button that opens it: Amr's own button and the header's opener.
 */
export const AMR_PANEL_ID = "amr-panel";

/**
 * What Amr's panel is for, for anyone but the owner: it opens on the tool
 * finder (with the chat behind it where visitor AI is on). Both of its openers
 * say it, the header's "?" button in its name ("Ask Amr: find a tool or get
 * help") and Amr's own button, named "Ask Amr", in its description, so the two
 * read as one thing that does one job.
 */
export const AMR_VISITOR_PURPOSE = "find a tool or get help";

/**
 * A Ctrl/⌘ shortcut as a platform writes it, in the site header's style:
 * "⌘J" on Apple, "Ctrl J" elsewhere. One spelling for the header's search
 * keycap, its Amr opener's tooltip and Amr's panel; each caller says whether
 * it is on Apple (the header after it mounts, so the server render matches).
 */
export function platformShortcut(key: string, apple: boolean): string {
  return apple ? `⌘${key}` : `Ctrl ${key}`;
}
