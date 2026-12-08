/**
 * Flow Games' games: their ids, their names and what each needs. The only
 * place a game's name lives (the tools plan's phase 3, P3.9).
 *
 * The names are our neutral defaults until the owner clears a published
 * game's name (Decision D4): clearing one is a change to `FLOW_GAME_NAMES`
 * and `GAME_CREDIT`, side by side, plus the guide's words. Every rule the
 * page shows is in our own words.
 *
 * Pure and light: the page, Amr's verbs, the next steps and the AI
 * fallback import it.
 */

import type { SectionCredit } from "@/lib/sectioned/model";

export const FLOW_GAME_IDS = ["penny", "dots", "featureban", "dice-of-debt", "ball-point"] as const;
export type FlowGameId = (typeof FLOW_GAME_IDS)[number];

/** The neutral names (Decision D4's defaults). */
export const FLOW_GAME_NAMES: Readonly<Record<FlowGameId, string>> = {
  penny: "Penny game",
  dots: "Dot game",
  featureban: "Coin-flip kanban",
  "dice-of-debt": "Debt dice",
  "ball-point": "Ball pass",
};

/**
 * Each game's credit line, shown under its card once the owner clears one
 * (Decision D5); none ships until then. Plain text with a link, never a
 * licence the owner hasn't checked.
 */
export const GAME_CREDIT: Readonly<Record<FlowGameId, SectionCredit | null>> = {
  penny: null,
  dots: null,
  featureban: null,
  "dice-of-debt": null,
  "ball-point": null,
};

/**
 * The games this build plays, in the order the page offers them. A game
 * left out is neither offered nor started (the page, Amr's start_run and
 * the ?game= link all read this list).
 */
export const FLOW_GAMES_BUILT: readonly FlowGameId[] = [
  "penny",
  "dots",
  "featureban",
  "dice-of-debt",
  "ball-point",
];

export const isFlowGameId = (v: unknown): v is FlowGameId =>
  typeof v === "string" && (FLOW_GAME_IDS as readonly string[]).includes(v);

export const isFlowGameBuilt = (game: FlowGameId): boolean => FLOW_GAMES_BUILT.includes(game);

export interface FlowGameCard {
  /** What it shows a team, one line. */
  lesson: string;
  /** What you need to play it in a room. */
  needs: string;
  /** How long it takes. */
  time: string;
  /** What each player is called in this game. */
  playerWord: "station" | "player" | "team" | null;
}

/** What each game's card says (our own words). */
export const FLOW_GAME_CARDS: Readonly<Record<FlowGameId, FlowGameCard>> = {
  penny: {
    lesson: "Smaller batches get the first work to the customer much sooner.",
    needs: "20 coins and a timer, or let the page work it out.",
    time: "About 20 minutes",
    playerWord: "station",
  },
  dots: {
    lesson: "Passing work on one at a time, with a limit, finishes more.",
    needs: "Sticky notes and pens.",
    time: "About 30 minutes",
    playerWord: "station",
  },
  featureban: {
    lesson: "Limiting work in progress finishes cards sooner.",
    needs: "Coins and sticky notes.",
    time: "About 45 minutes",
    playerWord: "player",
  },
  "dice-of-debt": {
    lesson: "Shortcuts pile up debt that slows every later sprint.",
    needs: "Dice, or let the page roll them.",
    time: "About 30 minutes",
    playerWord: "team",
  },
  "ball-point": {
    lesson: "A team gets better round by round when it changes how it works.",
    needs: "About 10 balls, or nothing for the remote version.",
    time: "About 20 minutes",
    playerWord: null,
  },
};
