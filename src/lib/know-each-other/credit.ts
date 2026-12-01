/**
 * The names Know Each Other gives its parts, and the two credit lines it
 * shows (Decisions D4 and D5): one place for each, so a rename the owner
 * asks for is one field. "Personal maps" falls back to "Life maps" with no
 * credit if Management 3.0's terms don't clear; the game ships as "Guess
 * the teammate" ("Guess Who?" is Hasbro's mark, kept only as a search word).
 * A user manual is a widely shared practice and carries no credit.
 *
 * Plain lines with a link, never a licence the owner hasn't checked. Pure,
 * with no imports but a type.
 */

import type { SectionCredit } from "@/lib/sectioned/model";

/** The tabs' and the Markdown's names for the four parts. */
export const KNOW_PART_NAMES = {
  manual: "User manuals",
  map: "Personal maps",
  words: "Johari",
  facts: "Game",
} as const;

/** One person's part, as a heading names it. */
export const KNOW_PART_HEADINGS = {
  manual: "User manual",
  map: "Personal map",
  words: "Johari window",
  facts: "Game facts",
} as const;

/**
 * A part's name inside a sentence: "the personal maps", "Maya's user
 * manual". Only for the manual's and the map's names (Johari keeps its
 * capital), so every place that says them reads the fields above.
 */
export function partInSentence(name: string): string {
  return name.charAt(0).toLowerCase() + name.slice(1);
}

/** The guessing game's name (D4, D7). */
export const KNOW_GAME_NAME = "Guess the teammate";

/** Under the Personal maps tab and in the Markdown. */
export const PERSONAL_MAPS_CREDIT: SectionCredit = {
  text: "Personal maps are a Management 3.0 practice, © Management 3.0, management30.com. The branches and questions here are our own, and this tool isn't endorsed by Management 3.0.",
  url: "https://management30.com/",
};

/** Under the Johari tab and in the Markdown. */
export const JOHARI_CREDIT: SectionCredit = {
  text: "The Johari window is Joseph Luft and Harrington Ingham's model (1955). The words here are our own.",
};
