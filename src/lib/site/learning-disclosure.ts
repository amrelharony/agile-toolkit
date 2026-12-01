/**
 * What the tools plan's phase 3 learning tools say about saving and Amr's
 * AI: Scrum Guide & Patterns, Quiz and Scrum Master Growth (P3.5 Wording
 * 3–6). lib/site/disclosures re-exports them for the privacy page, which
 * quotes the pattern AI line; components import them from here, never
 * through disclosures.ts.
 *
 * A module of its own so the text ships only with those pages. No imports.
 *
 * The saving lines are owner-aware pairs: a visitor's data stays in this
 * browser, and the signed-in owner's syncs to their account (the house
 * form, correction 15). Pages show one only once useOwnerState() is
 * settled. Each is a draft the owner approves (D14).
 */

/** An owner-aware saving line. */
export interface SavedLine {
  readonly visitor: string;
  readonly owner: string;
}

/** Beside Ask Amr in Patterns, shown only while it will send. */
export const PATTERN_MATCH_AI_SENDS =
  "Ask Amr sends what you typed about the problem, and which patterns you've already marked, to the AI service. Leave names out.";

/** Scrum Guide & Patterns' saving line. */
export const SCRUM_GUIDE_SAVED_LINE: SavedLine = Object.freeze({
  visitor: "Your reading place, pattern marks and notes are saved in this browser only.",
  owner:
    "Your reading place, pattern marks and notes are saved in this browser and synced to your own account.",
});

/** Quiz's saving line. */
export const QUIZ_SAVED_LINE: SavedLine = Object.freeze({
  visitor: "Your quizzes and results are saved in this browser only.",
  owner: "Your quizzes and results are saved in this browser and synced to your own account.",
});

/** Under Quiz's saving line. */
export const QUIZ_LIVE_NAMES_LINE =
  "A live quiz shows players' names only while the room is open. Saved results keep counts, never names.";

/** Scrum Master Growth's saving line, on the Audit and Plan tabs. */
export const SM_GROWTH_SAVED_LINE: SavedLine = Object.freeze({
  visitor:
    "Your audits, steps and evidence are saved in this browser only. They never go to a live room.",
  owner:
    "Your audits, steps and evidence are saved in this browser and synced to your own account. They never go to a live room.",
});

/** Under Quiz's team names, when a game on one screen keeps team scores (C16, for owner approval, D14). */
export const QUIZ_SCREEN_TEAMS_LINE =
  "Team names stay on this screen while you play. Saved results keep how many teams played and how many got each question right, never their names.";

// Chains append their own constants below this line.
