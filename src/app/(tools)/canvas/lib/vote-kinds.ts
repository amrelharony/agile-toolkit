import type { WhiteboardVoting } from "@/lib/stores/workspace-types";
import {
  VOTE_DEFAULT,
  VOTE_DEFAULT_OPTIONS,
  VOTE_DEFAULT_QUESTION,
  VOTE_T_SHIRT_OPTIONS,
} from "./create-object";
import { isNumericScale, newRoundPatch, sameOptions } from "./vote-stats";

/**
 * The three votes a vote widget is for: an estimate on a scale, a yes or
 * no, and picking one of a list. Which one a vote is shows in its options
 * alone (voteKindOf), never in a field of its own, so every client agrees,
 * one that doesn't know the kinds too: it draws the same options as chips.
 */
export type VoteKind = "estimate" | "yesNo" | "choice";

export const YES_NO_OPTIONS: readonly string[] = ["Yes", "No"];
export const CHOICE_DEFAULT_OPTIONS: readonly string[] = ["Option A", "Option B", "Option C"];

export const VOTE_KINDS: readonly {
  id: VoteKind;
  label: string;
  /** What it's for, under its name as it's picked. */
  hint: string;
  question: string;
  options: readonly string[];
}[] = [
  {
    id: "estimate",
    label: "Estimate",
    hint: "On a scale: 1, 2, 3, 5, 8, 13",
    question: VOTE_DEFAULT_QUESTION,
    options: VOTE_DEFAULT_OPTIONS,
  },
  {
    id: "yesNo",
    label: "Yes or no",
    hint: "One question, two answers",
    question: "Do we agree?",
    options: YES_NO_OPTIONS,
  },
  {
    id: "choice",
    label: "Pick one",
    hint: "Your own list of options",
    question: "Which one do we pick?",
    options: CHOICE_DEFAULT_OPTIONS,
  },
];

export const voteKind = (id: VoteKind) => VOTE_KINDS.find((k) => k.id === id)!;

/** The answers a yes-or-no vote may have beside Yes and No. */
const YES_NO_EXTRA = new Set(["abstain", "not sure", "maybe"]);
/** An option this short reads on a chip ("XL", "?", "☕", "100"). */
const CHIP_MAX_LEN = 4;

/** Which vote these options make. */
export function voteKindOf(options: readonly string[]): VoteKind {
  const said = options.map((o) => o.trim().toLowerCase());
  if (
    said.includes("yes") &&
    said.includes("no") &&
    said.every((s) => s === "yes" || s === "no" || YES_NO_EXTRA.has(s))
  ) {
    return "yesNo";
  }
  if (sameOptions(options, VOTE_T_SHIRT_OPTIONS) || isNumericScale(options)) return "estimate";
  return options.every((o) => Array.from(o).length <= CHIP_MAX_LEN) ? "estimate" : "choice";
}

/** A pick-one's row, px: 40 and the gap under it. */
export const CHOICE_ROW = 44;
/** The widget's question, footer and padding, px: a two-line question, a line of results. */
const VOTE_FRAME = 92;

/** How tall a vote has to be for its options to show, `w` wide. */
export function voteHeight(options: readonly string[], w: number = VOTE_DEFAULT.w): number {
  switch (voteKindOf(options)) {
    case "choice":
      return VOTE_FRAME + Math.max(1, options.length) * CHOICE_ROW;
    case "yesNo":
      return VOTE_FRAME + 56;
    case "estimate": {
      // 36 px chips and their gap; a longer scale runs on to more rows.
      const perRow = Math.max(1, Math.floor((w - 24) / 42));
      return VOTE_FRAME + Math.ceil(options.length / perRow) * 40;
    }
  }
}

/** New options, as the next round, the widget as tall as they need (never shorter). */
export function voteOptionsPatch(
  v: Pick<WhiteboardVoting, "round" | "w" | "h">,
  options: readonly string[]
): Partial<WhiteboardVoting> {
  const h = voteHeight(options, v.w);
  return newRoundPatch(v, { options: [...options], ...(h > v.h ? { h } : {}) });
}

/**
 * What makes `v` a vote of `kind`: its options, and its question too while
 * that's still one of the kinds' own (nobody's words are replaced). As
 * tall as that kind needs. Null when it's one already.
 */
export function voteKindPatch(
  v: Pick<WhiteboardVoting, "round" | "w" | "h" | "question" | "options">,
  kind: VoteKind
): Partial<WhiteboardVoting> | null {
  const to = voteKind(kind);
  const ownQuestion =
    !v.question.trim() || VOTE_KINDS.some((k) => k.question === v.question.trim());
  if (voteKindOf(v.options) === kind) return null;
  return {
    ...newRoundPatch(v, { options: [...to.options] }),
    h: Math.max(voteHeight(to.options, v.w), kind === "estimate" ? VOTE_DEFAULT.h : 0),
    ...(ownQuestion ? { question: to.question } : {}),
  };
}
