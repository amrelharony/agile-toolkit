/**
 * Everything Amr says beside himself (lib/agent/mascot/bubble.ts shows it;
 * say.ts decides whether he may). Kept in one file so his voice stays one
 * voice: short, plain, warm, a handful of words at most, and never a demand.
 */

import type { CelebrationLevel } from "@/lib/notify/prefs";

/** The kinds of thing he says, for the setting that decides how much he speaks. */
export type LineKind =
  | "ask" // a question the visitor answers (may he feel the phone?)
  | "help" // an offer when someone seems stuck
  | "welcome" // a greeting for someone he knows
  | "streak" // a run of days
  | "stretch"; // a nudge after a long stretch of work

/**
 * How much he speaks at each celebration level (Settings › Notifications).
 * Quiet: nothing at all. Balanced: only what's useful. Lively: the friendly
 * extras too.
 */
export const LINES_AT: Record<CelebrationLevel, readonly LineKind[]> = {
  quiet: [],
  balanced: ["ask", "help", "welcome"],
  lively: ["ask", "help", "welcome", "streak", "stretch"],
};

/** One offer in his panel on a phone with motion sensors. */
export const MOTION_INVITE = {
  text: "Let Amr lean with your phone?",
  allow: "Allow tilt",
  decline: "Not now",
} as const;

/** To someone back after a day or more away. */
export const WELCOME_BACK = "Welcome back";

/** On the third and seventh day running. */
export const streakLine = (days: number): string => `${days} days running`;

/** When someone seems stuck: tapping it opens his panel. */
export const HELP_OFFER = "Need a hand?";

/** Rock, paper, scissors, when the visitor asks for a game (games.ts). */
export const GAME_LINES = {
  ask: "Rock, paper, scissors. Your hand?",
  rock: "Rock",
  paper: "Paper",
  scissors: "Scissors",
  yours: "You win this one",
  his: "That one's mine",
  draw: "Same hand",
  again: "Again",
} as const;

/** What a tap does while he's in the middle of one of his own games. */
export const GAME_HINTS: Readonly<Record<string, string>> = {
  a188: "Which hand? Tap me",
  a189: "Tap left or right to shoot",
  a190: "Hide! Tap me to be found",
};

/** How a game went, for whoever played by the keyboard and may not see it. */
export const GAME_RESULTS: Readonly<Record<string, string>> = {
  "a188.left": "The ball was on the left",
  "a188.right": "The ball was on the right",
  "a189.save": "Amr saved it",
  "a189.miss": "Goal",
  "a190.found": "You found Amr",
};

/** After a long stretch of work without a break. */
export const STRETCH_OFFER = "Time to stretch?";
