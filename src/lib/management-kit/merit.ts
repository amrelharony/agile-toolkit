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
 * points with largest remainders, in cents, so the parts add up exactly.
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
  /** Of every slip's points, 0 to 1. */
  share: number;
}

/** Names in alphabetical order, ignoring case and accents; never by points. */
const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, "en", { sensitivity: "base" });

/**
 * Each person's points and share, in name order, from MERIT_MIN_SLIPS slips;
 * null under that. Backers and bands are never read.
 */
export function meritResults(round: MeritRound, tally: AllocationTally): MeritResult[] | null {
  const revealed = revealAllocation(tally, MERIT_MIN_SLIPS);
  if (!revealed || revealed.length !== round.recipients.length) return null;
  const all = revealed.reduce((sum, r) => sum + r.total, 0);
  return round.recipients
    .map((name, i) => ({
      name,
      points: revealed[i].total,
      share: all > 0 ? revealed[i].total / all : 0,
    }))
    .sort(byName);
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
 * A pool split by the points, in cents, with largest remainders: each part
 * is its exact share rounded down, and the cents left over go one each to
 * the largest remainders (a tie to the earlier person), so the parts add
 * up to the pool exactly. With no points at all, every part is 0.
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
 * The totals as Markdown: "Person | Points | Share" in name order, the slip
 * count, the pool split when there is one, and the practice's credit
 * (`credit`: one line, from the page).
 */
export function meritMarkdown(
  round: MeritRound,
  results: readonly MeritResult[],
  slips: number,
  pool: number | null,
  credit: string
): string {
  const cell = (v: string) => oneLine(v).replace(/\|/g, "\\|");
  // The practice's name as credit.ts holds it, so a fallback rename (Decision D4) reaches it.
  const lines = [
    `# ${PRACTICE_NAMES.merit}`,
    "",
    `${meritSlipLine(round)} ${slipsText(slips)} counted.`,
    "",
  ];
  const split =
    pool !== null && pool > 0
      ? poolSplit(
          results.map((r) => r.points),
          pool
        )
      : null;
  lines.push(
    split ? "| Person | Points | Share | Of the pool |" : "| Person | Points | Share |",
    split ? "|---|---:|---:|---:|" : "|---|---:|---:|"
  );
  results.forEach((r, i) => {
    const row = `| ${cell(r.name)} | ${cell(allocationAmount(r.points, round.unit))} | ${shareText(r.share)} |`;
    lines.push(split ? `${row} ${centsText(split[i])} |` : row);
  });
  if (split && pool !== null) lines.push("", `Pool: ${centsText(pool)}, split by the points.`);
  lines.push("", credit, "");
  return lines.join("\n");
}
