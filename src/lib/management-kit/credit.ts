/**
 * The Management 3.0 practices the toolkit names, and their credit lines:
 * one line per practice, a plain line with a link, at the foot of its tab, in
 * its Markdown, and (the Celebration Grid's) on the Retro summary; and once
 * per page, MANAGEMENT30_INDEPENDENT. No licence field until the owner clears
 * one (Decisions D4 and D5). A fallback rename changes only PRACTICE_NAMES.
 *
 * A contract module of the tools plan's phase 3 base: pure and frozen. The
 * Management Kit, Retro's Celebration Grid and the Team Structure Game read
 * it; its exports and their shapes never change.
 */

import type { SectionCredit } from "@/lib/sectioned/model";

/** The practices' names, as the headings, the page's copy, two tab labels and the Markdown use them. */
export const PRACTICE_NAMES = {
  delegation: "Delegation Poker",
  motivators: "Moving Motivators",
  merit: "Merit Money",
  grid: "Celebration Grid",
} as const;

export const MANAGEMENT30_URL = "https://management30.com/";

/** A practice's credit line: "<name> is a Management 3.0 practice, © Management 3.0, management30.com.". */
export function practiceCredit(name: string): SectionCredit {
  return {
    text: `${name} is a Management 3.0 practice, © Management 3.0, management30.com.`,
    url: MANAGEMENT30_URL,
  };
}

/** The Celebration Grid's credit, on its Retro summary and in its Markdown. */
export const CELEBRATION_GRID_CREDIT: SectionCredit = practiceCredit(PRACTICE_NAMES.grid);

/** Once, at the kit's page foot, under the tabs. */
export const MANAGEMENT30_INDEPENDENT =
  "This kit is independent and not endorsed by Management 3.0. Its cards and words are our own.";
