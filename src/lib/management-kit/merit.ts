/**
 * Merit Money on one screen (Decision D6's default): everyone splits the
 * same points among their teammates on a paper slip, leaving themselves
 * out, and someone types the slips. Nothing is saved: the round lives in
 * the page's state and goes when the page closes.
 *
 * The counting is the vote kit's own pure allocation functions (the slip
 * as an allocation sheet with every slip spending the whole budget):
 * `addAllocation` for one slip, `foldAllocationTotals` for totals added up
 * on paper, and `revealAllocation` from 3 slips. Results are each person's
 * points and share in name order, never ranked (the Kudos decision of
 * 2026-11-07 removed per-person counts). An optional pool is split by the
 * shares with largest remainders, in cents, so the parts add up exactly.
 *
 * A slip leaves its writer out, so somebody who hands none in could be named
 * on one slip more than the rest and would get a bigger share for it. With
 * fewer slips than people the page asks who handed one in, and a share is
 * then a person's points per slip that could name them.
 *
 * Pure and server-safe: no store, no React.
 */

import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import {
  addAllocation,
  allocationAmount,
  emptyAllocationTally,
  revealAllocation,
  type AllocationSheet,
  type AllocationTally,
} from "@/lib/realtime/vote-room/allocation";
import { PRACTICE_NAMES } from "./credit";
import { EMPTY_MERIT, type MeritState } from "./merit-state";
import { VOTE_LIMITS } from "@/lib/realtime/vote-room/protocol";
import { TOOL_TEXT_MAX } from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import { numberText } from "@/lib/utils/typed-number";

/** A round's recipients: 2 to 20 (the allocation sheet's items). */
export const MERIT_RECIPIENTS = {
  min: VOTE_LIMITS.minAllocationItems,
  max: VOTE_LIMITS.maxAllocationItems,
} as const;
/** The points each person splits: whole, 10 to 9,999 (the allocation's budget). */
export const MERIT_BUDGET = { min: VOTE_LIMITS.minBudget, max: VOTE_LIMITS.maxBudget } as const;
/** The unit's most characters ("pts", "$"). */
export const MERIT_UNIT_MAX = 4;
/** The defaults: 100 points. */
export const MERIT_DEFAULTS = { budget: 100, unit: "pts" } as const;
/** Results show from this many slips. */
export const MERIT_MIN_SLIPS = MIN_SAMPLE.anonymous;
/** The largest pool split. */
export const MERIT_POOL_MAX = 1_000_000_000;

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const nameKey = (s: string) => oneLine(s).toLowerCase();

export interface MeritDraft {
  recipients: readonly string[];
  budget: string;
  unit: string;
}

export interface MeritRound {
  recipients: string[];
  budget: number;
  unit: string;
}

export type MeritField = "recipients" | "budget" | "unit";

/** A round's set-up, one plain sentence per field it refuses. */
export function validateMeritRound(
  d: MeritDraft
): { ok: true; values: MeritRound } | { ok: false; errors: Partial<Record<MeritField, string>> } {
  const errors: Partial<Record<MeritField, string>> = {};
  const seen = new Set<string>();
  const recipients: string[] = [];
  for (const r of d.recipients) {
    const name = cutText(oneLine(r), TOOL_TEXT_MAX.short).trim();
    if (!name || seen.has(nameKey(name))) continue;
    seen.add(nameKey(name));
    recipients.push(name);
  }
  if (recipients.length < MERIT_RECIPIENTS.min) {
    errors.recipients = "Add at least 2 people to share the points among.";
  } else if (recipients.length > MERIT_RECIPIENTS.max) {
    errors.recipients = `Share the points among ${MERIT_RECIPIENTS.max} people at most.`;
  }
  const b = d.budget.trim();
  const budget = /^\d+$/.test(b) ? Number(b) : NaN;
  if (!Number.isInteger(budget) || budget < MERIT_BUDGET.min || budget > MERIT_BUDGET.max) {
    errors.budget = "Enter a whole number from 10 to 9,999.";
  }
  const unit = oneLine(d.unit);
  if (unit.length > MERIT_UNIT_MAX) errors.unit = "Keep the unit to 4 characters.";
  return Object.keys(errors).length > 0
    ? { ok: false, errors }
    : { ok: true, values: { recipients, budget, unit } };
}

/** The round as an allocation sheet: each slip gives out the whole budget. Never sent anywhere. */
export function meritSheet(round: MeritRound): AllocationSheet {
  return {
    id: "merit",
    title: PRACTICE_NAMES.merit,
    budget: round.budget,
    unit: round.unit,
    spendAll: true,
    items: round.recipients.map((text, i) => ({ id: `p${i}`, text })),
  };
}

/** An empty tally for the round. */
export const emptyMeritTally = (round: MeritRound): AllocationTally =>
  emptyAllocationTally("merit", meritSheet(round));

/**
 * Load example's round, counted and showing: its slips folded into the
 * totals one by one (none kept), the pool set. Page state only.
 */
export function meritExampleState(ex: {
  recipients: string[];
  budget: number;
  unit: string;
  slips: number[][];
  pool: string;
}): MeritState {
  const round: MeritRound = { recipients: ex.recipients, budget: ex.budget, unit: ex.unit };
  const sheet = meritSheet(round);
  let tally = emptyMeritTally(round);
  for (const slip of ex.slips) tally = addAllocation(tally, slip, sheet) ?? tally;
  return {
    ...EMPTY_MERIT,
    recipients: [...ex.recipients],
    budget: String(ex.budget),
    unit: ex.unit,
    round,
    tally,
    shown: true,
    pool: ex.pool,
    example: true,
  };
}

/** "Split 100 pts among your teammates. Leave yourself out." */
export function meritSlipLine(round: Pick<MeritRound, "budget" | "unit">): string {
  return `Split ${allocationAmount(round.budget, round.unit)} among your teammates. Leave yourself out.`;
}

export interface MeritResult {
  name: string;
  points: number;
  /** Of everyone's points, 0 to 1: the points per slip that could name the person. */
  share: number;
  /** The share as a whole number, to split a pool by. Left out: the points themselves. */
  weight?: number;
}

/** Names in alphabetical order, ignoring case and accents; never by points. */
const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, "en", { sensitivity: "base" });

/**
 * Who handed in a slip, for each of the round's people: everyone when there
 * are as many slips as people or more; with fewer, the ones ticked, once
 * their number is the number of slips. Null until then: it isn't known.
 */
export function meritWriters(
  round: MeritRound,
  slips: number,
  ticked: readonly string[]
): boolean[] | null {
  if (slips >= round.recipients.length) return round.recipients.map(() => true);
  const wrote = round.recipients.map((name) => ticked.includes(name));
  return wrote.filter(Boolean).length === slips ? wrote : null;
}

/**
 * Each person's points and share, in name order, from MERIT_MIN_SLIPS slips;
 * null under that. `ticked` is who handed in a slip; while it isn't known
 * (`meritWriters`) the shares are of the points alone. Backers and bands are
 * never read.
 */
export function meritResults(
  round: MeritRound,
  tally: AllocationTally,
  ticked: readonly string[] = []
): MeritResult[] | null {
  const revealed = revealAllocation(tally, MERIT_MIN_SLIPS);
  if (!revealed || revealed.length !== round.recipients.length) return null;
  const slips = tally.ballots;
  const wrote = meritWriters(round, slips, ticked);
  // A writer could be named on every slip but their own, anybody else on all
  // of them. Both are multiplied by slips × (slips - 1), so they stay whole.
  const weights = revealed.map((r, i) => r.total * (wrote && !wrote[i] ? slips - 1 : slips));
  const all = weights.reduce((a, b) => a + b, 0);
  return round.recipients
    .map((name, i) => ({
      name,
      points: revealed[i].total,
      share: all > 0 ? weights[i] / all : 0,
      weight: weights[i],
    }))
    .sort(byName);
}

/**
 * What fewer slips than people means for the shares, or null when everyone
 * handed one in. Before the page knows who did, it says whose share reads
 * high; after, how the shares allow for it.
 */
export function meritSlipNote(
  round: MeritRound,
  slips: number,
  ticked: readonly string[]
): string | null {
  const people = round.recipients.length;
  if (slips >= people) return null;
  return meritWriters(round, slips, ticked)
    ? `${slips} of ${people} people handed in a slip. Each share goes by the points per slip that could name the person: ${slips - 1} slips for someone who wrote one, ${slips} for someone who didn't.`
    : `${slips} slips for ${people} people. The share of anyone who didn't hand one in reads high: all ${slips} slips could name them, and only ${slips - 1} could name anybody else.`;
}

/** Under the ticks: how many are left to tick, or that the shares allow for it now. */
export function meritTickLine(slips: number, ticked: number): string {
  if (ticked === 0) return `Tick the ${slips} who did, and the shares and the pool allow for it.`;
  if (ticked < slips) return `${ticked} ticked, ${slips - ticked} more to tick.`;
  if (ticked > slips)
    return `${ticked} ticked, but there were ${slips} slips: untick ${ticked - slips}.`;
  return `${ticked} ticked. The shares and the pool now allow for it.`;
}

/** A share as a whole percentage: "23%". */
export const shareText = (share: number) => `${Math.round(share * 100)}%`;

/**
 * Why a pool can't be split, or null: a number up to 1,000,000,000 with at
 * most 2 decimals, its thousands or its decimals marked with a comma
 * (lib/utils/typed-number).
 */
export function poolProblem(text: string): string | null {
  const t = numberText(text);
  if (!t) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return "Enter a number, with at most 2 decimals.";
  if (Number(t) > MERIT_POOL_MAX) return "Enter at most 1,000,000,000.";
  return null;
}

/** The pool in cents, or null for a blank or bad one. */
export function poolCents(text: string): number | null {
  const t = numberText(text);
  if (!t || poolProblem(t)) return null;
  const [whole, frac = ""] = t.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

/**
 * The number a pool was read as, for one typed with marks: "1,234" could be
 * meant either way, so the page says "Read as 1,234.00." Null for plain digits.
 */
export function poolReadAs(text: string): string | null {
  const cents = poolCents(text);
  return cents === null || text.trim() === numberText(text) ? null : `Read as ${centsText(cents)}.`;
}

/**
 * A pool split by the points (or the shares' weights), in cents, with
 * largest remainders: each part is its exact share rounded down, and the
 * cents left over go one each to the largest remainders (a tie to the
 * earlier person), so the parts add up to the pool exactly. With no points
 * at all, every part is 0.
 */
export function poolSplit(points: readonly number[], cents: number): number[] {
  const total = points.reduce((a, b) => a + Math.max(0, b), 0);
  if (total <= 0 || cents <= 0) return points.map(() => 0);
  const bigTotal = BigInt(total);
  const bigCents = BigInt(Math.round(cents));
  const parts = points.map((p, i) => {
    const exact = bigCents * BigInt(Math.max(0, p));
    return { i, floor: exact / bigTotal, rem: exact % bigTotal };
  });
  let left = bigCents - parts.reduce((sum, x) => sum + x.floor, BigInt(0));
  const order = [...parts].sort((a, b) => (a.rem === b.rem ? a.i - b.i : a.rem > b.rem ? -1 : 1));
  const extra = new Set<number>();
  for (const x of order) {
    if (left <= BigInt(0)) break;
    extra.add(x.i);
    left -= BigInt(1);
  }
  return parts.map((x) => Number(x.floor) + (extra.has(x.i) ? 1 : 0));
}

/** Cents as money-like text with 2 decimals and thousands commas: "1,234.50". */
export function centsText(cents: number): string {
  const whole = Math.floor(cents / 100);
  const frac = String(cents % 100).padStart(2, "0");
  return `${whole.toLocaleString("en-US")}.${frac}`;
}

/** "3 slips". */
export const slipsText = (n: number) => `${n} ${n === 1 ? "slip" : "slips"}`;

/**
 * The pool's parts, in the results' order, in cents; null with no pool, or
 * while fewer slips than people came in and who wrote them isn't known.
 */
export function meritPool(
  round: MeritRound,
  results: readonly MeritResult[],
  slips: number,
  pool: number | null,
  ticked: readonly string[]
): number[] | null {
  if (pool === null || pool <= 0 || !meritWriters(round, slips, ticked)) return null;
  return poolSplit(
    results.map((r) => r.weight ?? r.points),
    pool
  );
}

/**
 * The totals as Markdown: "Person | Points | Share" in name order, the slip
 * count and what a missing slip means, the pool split when there is one, and
 * the practice's credit (`credit`: one line, from the page). `ticked`, who
 * handed in a slip, is never written out, and once the shares allow for it
 * nor are the points: 75 at 20% beside 85 at 17% would show it.
 */
export function meritMarkdown(
  round: MeritRound,
  results: readonly MeritResult[],
  slips: number,
  pool: number | null,
  credit: string,
  ticked: readonly string[] = []
): string {
  const cell = (v: string) => oneLine(v).replace(/\|/g, "\\|");
  // The practice's name as credit.ts holds it, so a fallback rename (Decision D4) reaches it.
  const lines = [
    `# ${PRACTICE_NAMES.merit}`,
    "",
    `${meritSlipLine(round)} ${slipsText(slips)} counted.`,
    "",
  ];
  const note = meritSlipNote(round, slips, ticked);
  const noPoints = note !== null && meritWriters(round, slips, ticked) !== null;
  if (note) {
    const why = " The points are left out here: beside these shares they would show who didn't.";
    lines.push(noPoints ? note + why : note, "");
  }
  const split = meritPool(round, results, slips, pool, ticked);
  const shown = (name: string, points: string, share: string, part: string) => [
    name,
    ...(noPoints ? [] : [points]),
    share,
    ...(split ? [part] : []),
  ];
  lines.push(
    `| ${shown("Person", "Points", "Share", "Of the pool").join(" | ")} |`,
    `|${shown("---", "---:", "---:", "---:").join("|")}|`
  );
  results.forEach((r, i) => {
    const points = cell(allocationAmount(r.points, round.unit));
    const part = split ? centsText(split[i]) : "";
    lines.push(`| ${shown(cell(r.name), points, shareText(r.share), part).join(" | ")} |`);
  });
  if (pool !== null && pool > 0) {
    lines.push(
      "",
      split
        ? `Pool: ${centsText(pool)}, split by the ${note ? "shares" : "points"}.`
        : `Pool: ${centsText(pool)}, not split: who handed in a slip wasn't ticked.`
    );
  }
  lines.push("", credit, "");
  return lines.join("\n");
}
