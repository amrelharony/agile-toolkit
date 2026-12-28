/**
 * The Pareto order and its "vital few", shared by Root Cause (the page, the
 * export, Amr's list, the AI prompts) and Impediments' blocker clusters.
 *
 * Juran puts the vital few where the running share starts to flatten, and
 * reads bars of about one height as a sign to sort the problem another way:
 * https://www.juran.com/blog/a-guide-to-the-pareto-principle-80-20-rule-pareto-analysis/
 * So a few are named only when both hold:
 *
 *   1. The counts are more uneven than level causes would give by chance (a
 *      chi-square test against level bars). Ten counts spread at random over
 *      six causes often look like a ranking. Amounts that aren't tallies,
 *      such as blocked days, skip this: the test is for counts.
 *   2. At most half the causes reach 80% of the counts, or else the count at
 *      least halves after one of them.
 *
 * Causes with the same count are never split: both are in, or neither.
 */

import { chiSquareSf } from "@/lib/analytics/distributions";
import { listAnd } from "@/lib/charts/chart-text";
import type { RootCauseCause } from "@/lib/stores/workspace-types";

/** The share of all counts the "vital few" aim for. */
export const PARETO_CUTOFF = 0.8;

/** Counted causes before the Pareto chart says anything: two, or there's no order to show. */
export const PARETO_MIN_CAUSES = 2;

/** Level causes give counts this uneven less than one time in twenty. */
export const PARETO_CHANCE_P = 0.05;

export interface ParetoRow {
  id: string;
  text: string;
  category: string;
  count: number;
  /** This cause's share of all counts, 0–1. */
  share: number;
  /** The running share up to and including this cause, 0–1. */
  cumulative: number;
  /** One of the few causes that stand out (vitalFew). */
  vital: boolean;
}

/**
 * Why no few stand out: every count is the same, the gaps could be chance,
 * or the counts fall off with no clear step.
 */
export type NoVitalFew = "level" | "chance" | "spread";

/** Whether the counts are more uneven than level causes would give by chance. */
function unevenBeyondChance(counts: readonly number[]): boolean {
  const total = counts.reduce((a, b) => a + b, 0);
  const each = total / counts.length;
  const chi = counts.reduce((sum, c) => sum + (c - each) ** 2 / each, 0);
  return chiSquareSf(chi, counts.length - 1) < PARETO_CHANCE_P;
}

/**
 * How many of `counts` (most first, all above 0) are the vital few, or why
 * none are. `tallies` is false for amounts such as days, which the chance
 * test can't judge.
 */
export function vitalFew(counts: readonly number[], tallies = true): number | NoVitalFew {
  const n = counts.length;
  if (n <= 1) return n;
  if (counts[0] === counts[n - 1]) return "level";
  if (tallies && !unevenBeyondChance(counts)) return "chance";
  const total = counts.reduce((a, b) => a + b, 0);
  // Three of seven: four would be more than half. From two causes on, at least one.
  const most = Math.floor(n / 2);
  let running = 0;
  for (let k = 1; k <= most; k++) {
    running += counts[k - 1];
    // A hair of slack: 0.1 + 0.2 days shouldn't miss the line by rounding.
    if (running / total < PARETO_CUTOFF - 1e-9) continue;
    if (counts[k] < counts[k - 1]) return k;
    break;
  }
  for (let k = most; k >= 1; k--) if (counts[k] * 2 <= counts[k - 1]) return k;
  return "spread";
}

/**
 * The causes with a count, most first (ties keep the fishbone's order),
 * each with its share, the running share and whether it is one of the vital
 * few.
 */
export function paretoRows(
  causes: readonly RootCauseCause[],
  { tallies = true }: { tallies?: boolean } = {}
): ParetoRow[] {
  const counted = causes
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.count > 0)
    .sort((x, y) => y.c.count - x.c.count || x.i - y.i);
  const total = counted.reduce((sum, { c }) => sum + c.count, 0);
  if (total === 0) return [];
  const few = vitalFew(
    counted.map(({ c }) => c.count),
    tallies
  );
  let running = 0;
  return counted.map(({ c }, i) => {
    running += c.count;
    return {
      id: c.id,
      text: c.text,
      category: c.category,
      count: c.count,
      share: c.count / total,
      cumulative: running / total,
      vital: typeof few === "number" && i < few,
    };
  });
}

const pct = (share: number) => `${Math.round(share * 100)}%`;

/**
 * "No few causes stand out: all 5 are level.", or why else none do, with the
 * biggest named. `rows` most first, two or more.
 */
export function noVitalFewSentence(
  rows: readonly { name: string; count: number; share: number }[],
  why: NoVitalFew,
  { one, many, of }: { one: string; many: string; of: string }
): string {
  const lead = rows.length === 2 ? `No ${one} stands out` : `No few ${many} stand out`;
  if (why === "level") {
    return `${lead}: ${rows.length === 2 ? "both" : `all ${rows.length}`} are level.`;
  }
  const top = rows.filter((r) => r.count === rows[0].count);
  const names = top.length <= 2 ? listAnd(top.map((r) => r.name)) : `${top.length} ${many}`;
  if (why === "chance") {
    const total = rows.reduce((sum, r) => sum + r.count, 0);
    const holds =
      top.length === 1 ? `leads with ${top[0].count}` : `lead with ${top[0].count} each`;
    return `${lead} yet: ${names} ${holds} of ${total} ${of}, and a gap that size can be chance.`;
  }
  return top.length === 1
    ? `${lead}: the biggest, ${names}, holds ${pct(top[0].share)} of ${of}.`
    : `${lead}: ${names} are the biggest, with ${pct(top[0].share)} of ${of} each.`;
}

/** What to do when no few causes stand out. */
function nextStep(rows: readonly ParetoRow[], why: NoVitalFew): string {
  if (why === "spread") return "Weigh them all, or sort them another way.";
  if (why === "chance") return "Keep counting before you pick.";
  // Every cause starts at 1, so this is a fishbone nobody has counted yet.
  return rows[0].count === 1
    ? "Count how often each one happens to rank them."
    : "Weigh them all, or sort them another way.";
}

/** The Pareto chart in one or two sentences: the page's, the export's and Amr's. */
export function paretoSummary(rows: readonly ParetoRow[]): string {
  if (rows.length === 0) return "No cause has a count yet.";
  const few = vitalFew(rows.map((r) => r.count));
  if (typeof few === "number") {
    const who = few === 1 ? "One cause accounts" : `${few} of ${rows.length} causes account`;
    const names = listAnd(rows.slice(0, few).map((r) => `“${r.text}”`));
    return `${who} for ${pct(rows[few - 1].cumulative)} of the counts: ${names}.`;
  }
  const named = rows.map((r) => ({ name: `“${r.text}”`, count: r.count, share: r.share }));
  const words = { one: "cause", many: "causes", of: "the counts" };
  const line = noVitalFewSentence(
    named,
    few,
    few === "chance" ? { ...words, of: "counts" } : words
  );
  return `${line} ${nextStep(rows, few)}`;
}
