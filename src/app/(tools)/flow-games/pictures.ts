import type { FlowGameId } from "@/lib/flow-games/games";
import type { DotRule } from "@/lib/flow-games/state";
import {
  AUTOMATE,
  BALL_PASS,
  COIN_BOARD,
  DICE_DEBT,
  DOT_NOTE,
  IMPROVE,
  PENNIES,
  PLAN,
  PLAY,
  RULE_PULL,
  RULE_PUSH,
  RULE_SINGLE,
  RUSH,
  TIDY,
} from "@/lib/ink/drawings/options/flow-games";
import { outlined } from "@/lib/ink/unpainted";
import type { InkDrawing, InkTone } from "@/lib/ink/types";

/** What each game looks like, wherever it is shown: the picker, a game's head, the saved ones. */
export const GAME_ART: Readonly<Record<FlowGameId, InkDrawing>> = {
  penny: PENNIES,
  dots: DOT_NOTE,
  featureban: COIN_BOARD,
  "dice-of-debt": DICE_DEBT,
  "ball-point": BALL_PASS,
};

export const DOT_RULE_ART: Readonly<Record<DotRule, InkDrawing>> = {
  push: RULE_PUSH,
  single: RULE_SINGLE,
  pull: RULE_PULL,
};

/** What a sprint's dice can be spent on: while it is on offer, and while it is off. */
export const CHOICE_ART = {
  tidy: { on: TIDY, off: outlined(TIDY) },
  automate: { on: AUTOMATE, off: outlined(AUTOMATE) },
  rush: { on: RUSH, off: outlined(RUSH) },
} as const;

/** Ball pass's steps in order: walked now, and still ahead. */
export const STEP_ART = [PLAN, PLAY, IMPROVE].map((art) => ({ now: art, next: outlined(art) }));

/**
 * The paints of up to eight players' cards, in seat order, so that neighbours never
 * look alike. Never the only sign of whose it is: the card says its player's letter.
 */
export const SEAT_PAINTS: readonly InkTone[] = [
  "accent",
  "accent3",
  "warning",
  "info",
  "moss",
  "danger",
  "accent2",
  "wood",
];

/**
 * The dots of up to eight stations, each in a colour of its own: the four on the game's
 * drawing first, and the first five apart in high contrast too, where tones share colours.
 */
export const DOT_PAINTS: readonly InkTone[] = [
  "accent",
  "accent3",
  "danger",
  "info",
  "moss",
  "wood",
  "ink",
  "sub",
];
