import type { WhiteboardVoting } from "@/lib/stores/workspace-types";
import { voteRound } from "@/lib/whiteboard/diff-sync";
import { latinCommas } from "@/lib/utils/typed-list";

/**
 * A vote widget's rounds and results (VotingObject, the bar's Voting
 * section, the phone's More sheet).
 *
 * A round runs Reveal, then New round: New round, a new scale and custom
 * options each start the next round with no ballots (round + 1), which a
 * peer takes over whatever it holds (lib/whiteboard/diff-sync), so the
 * reset reaches everyone. There's no Hide: a round once revealed stays so,
 * as every peer freezes it.
 */

/** Most options a vote keeps, and the longest one (the validator's caps). */
export const VOTE_OPTIONS_MAX = 50;
export const VOTE_OPTION_MAX_LEN = 100;

/**
 * How many ballots `patch` clears from `v`: every one when it starts a
 * later round (New round, a new scale or options), none otherwise.
 */
export function ballotsCleared(
  v: Pick<WhiteboardVoting, "round" | "votes">,
  patch: Partial<WhiteboardVoting>
): number {
  if (typeof patch.round !== "number" || patch.round <= voteRound(v)) return 0;
  return Object.keys(v.votes ?? {}).length;
}

/** "New round, 5 votes cleared": the Undo toast's words for a change that cleared ballots. */
export function clearedLabel(cleared: number, scale: boolean): string {
  return `${scale ? "New scale" : "New round"}, ${cleared} vote${cleared === 1 ? "" : "s"} cleared`;
}

/** The patch that starts `v`'s next round, with `extra` (new options). */
export function newRoundPatch(
  v: Pick<WhiteboardVoting, "round">,
  extra: Partial<WhiteboardVoting> = {}
): Partial<WhiteboardVoting> {
  return { ...extra, votes: {}, revealed: false, round: voteRound(v) + 1 };
}

/**
 * Options typed as a comma list ("0, ½, 1, 2, 3, 5, 8"), or one a line
 * (`by` "line": a pick-one's, whose options can have commas in them):
 * trimmed, blanks and repeats dropped, each cut to the validator's length,
 * at most VOTE_OPTIONS_MAX. Empty when nothing's left.
 */
export function parseVoteOptions(text: string, by: "comma" | "line" = "comma"): string[] {
  const out: string[] = [];
  const parts = by === "line" ? text.split(/\r\n|\n|\r/) : latinCommas(text).split(",");
  for (const raw of parts) {
    const opt = raw.trim().slice(0, VOTE_OPTION_MAX_LEN);
    if (!opt || out.includes(opt)) continue;
    out.push(opt);
    if (out.length === VOTE_OPTIONS_MAX) break;
  }
  return out;
}

/** Whether two option lists are the same, in order. */
export function sameOptions(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/** An option as a number: "5", "0.5", "½", "1/2", "+2". Null when it isn't one ("?", "☕", "XL"). */
export function optionNumber(opt: string): number | null {
  const s = opt.trim();
  if (s === "½") return 0.5;
  if (/^[+-]?\d+(?:[.,]\d+)?$/.test(s)) return Number(s.replace(",", "."));
  const frac = /^(\d+)\/(\d+)$/.exec(s);
  if (frac && Number(frac[2]) !== 0) return Number(frac[1]) / Number(frac[2]);
  return null;
}

/** A scale is numeric when at least two of its options, and most of them, are numbers. */
export function isNumericScale(options: readonly string[]): boolean {
  const numbers = options.filter((o) => optionNumber(o) !== null).length;
  return numbers >= 2 && numbers * 2 >= options.length;
}

export interface VoteResults {
  /** Ballots for one of the options. */
  total: number;
  /** Each option's votes, in the scale's order. */
  counts: { option: string; count: number }[];
  /** The options with the most votes: two or more is a tie. Empty with no votes. */
  top: string[];
  /** Numeric scales: the average and median of the votes that are numbers. */
  average: number | null;
  median: number | null;
  /** Two votes or more, every one the same. */
  consensus: boolean;
}

/** What a vote's ballots come to. */
export function voteResults(v: Pick<WhiteboardVoting, "options" | "votes">): VoteResults {
  const counts = v.options.map((option) => ({ option, count: 0 }));
  const byOption = new Map(counts.map((c) => [c.option, c]));
  const numbers: number[] = [];
  let total = 0;
  for (const choice of Object.values(v.votes ?? {})) {
    const c = byOption.get(choice);
    if (!c) continue;
    c.count += 1;
    total += 1;
    const n = optionNumber(choice);
    if (n !== null) numbers.push(n);
  }
  const most = Math.max(0, ...counts.map((c) => c.count));
  const top = most > 0 ? counts.filter((c) => c.count === most).map((c) => c.option) : [];
  let average: number | null = null;
  let median: number | null = null;
  if (isNumericScale(v.options) && numbers.length > 0) {
    average = numbers.reduce((a, b) => a + b, 0) / numbers.length;
    const sorted = numbers.slice().sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return {
    total,
    counts,
    top,
    average,
    median,
    consensus: total >= 2 && top.length === 1 && most === total,
  };
}

/** A number as a result shows it: at most one decimal ("4.3", "5"). */
export function formatResult(n: number): string {
  return String(Math.round(n * 10) / 10);
}
