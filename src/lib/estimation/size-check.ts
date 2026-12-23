/**
 * Do the team's sizes mean anything? Every finished story with points, next
 * to the days it took from start to done: the typical time per size, and how
 * often the story with more points was the one that took longer.
 *
 * Why it is worth checking: across 37,440 stories in 37 open-source projects
 * the link between points and time in progress was mostly weak to medium, and
 * 25 of 32 projects used their sizes inconsistently, above 5 points most of
 * all (Tawosi, Moussa and Sarro, "On the Relationship Between Story Points
 * and Development Effort in Agile Open-Source Software", ESEM 2022,
 * https://solar.cs.ucl.ac.uk/pdf/tawosi2022esem.pdf). The way of looking,
 * middle and spread per size as a start for a talk and never a target, is Mike
 * Cohn's: https://www.mountaingoatsoftware.com/agile/seeing-how-well-a-teams-story-points-align-from-one-to-eight
 *
 * Days, not effort: a story that waits a week for a review took that week.
 * The days are the Cycle Time page's (start and finish both counted).
 *
 * Pure; server-safe.
 */

import { normalCdf } from "@/lib/analytics/distributions";
import { finishedItems, storyItems } from "@/lib/flow";
import { percentile } from "@/lib/sprints/metrics";
import type { Story } from "@/lib/stores/workspace-types";

/** Finished, sized stories before the page says whether the sizes hold. */
export const SIZE_CHECK_MIN = 10;
/** The latest finished stories read: how the team sizes now, not two years ago. */
export const SIZE_CHECK_LIMIT = 100;
/** Stories of a size before its typical time is compared with its neighbour's. */
const PER_SIZE_MIN = 3;

export interface SizeRow {
  points: number;
  /** Stories of this size finished. */
  n: number;
  medianDays: number;
  minDays: number;
  maxDays: number;
}

export interface SizeCheck {
  /** Finished stories with points and both days, the latest SIZE_CHECK_LIMIT. */
  n: number;
  /** Smallest size first. */
  sizes: SizeRow[];
  /** Null until there are SIZE_CHECK_MIN stories in at least two sizes. */
  link: SizeLink | null;
  /**
   * Neighbouring sizes, PER_SIZE_MIN stories each, where the bigger one is
   * not typically slower: the team doesn't tell them apart.
   */
  blurred: { smaller: SizeRow; bigger: SizeRow }[];
}

export interface SizeLink {
  /**
   * Of all pairs of stories with different points, the share where the one
   * with more points took longer; a tie counts half. 0.5 is a coin toss.
   */
  biggerSlower: number;
  /** Kendall's test on the same pairs, two-sided, corrected for ties. */
  pValue: number;
  /** Whether chance alone rarely gives a share this far above a coin toss. */
  clear: boolean;
}

export interface SizedTime {
  points: number;
  days: number;
}

/** Each team story that is done, has points and a start and finish day; oldest finish first. */
export function sizedTimes(
  stories: readonly Story[],
  opts: { includeExamples?: boolean } = {}
): SizedTime[] {
  const points = new Map(stories.map((s) => [s.id, s.points]));
  return finishedItems(storyItems(stories, opts)).flatMap((f) => {
    const p = points.get(f.id);
    return typeof p === "number" && Number.isFinite(p) && p > 0
      ? [{ points: p, days: f.days }]
      : [];
  });
}

export function sizeCheck(times: readonly SizedTime[]): SizeCheck {
  const recent = times.slice(-SIZE_CHECK_LIMIT);
  const bySize = new Map<number, number[]>();
  for (const t of recent) {
    const list = bySize.get(t.points);
    if (list) list.push(t.days);
    else bySize.set(t.points, [t.days]);
  }
  const sizes = Array.from(
    bySize,
    ([points, days]): SizeRow => ({
      points,
      n: days.length,
      medianDays: percentile(days, 50) as number,
      minDays: Math.min(...days),
      maxDays: Math.max(...days),
    })
  ).sort((a, b) => a.points - b.points);

  const enough = sizes.filter((s) => s.n >= PER_SIZE_MIN);
  const blurred = enough.slice(1).flatMap((bigger, i) => {
    const smaller = enough[i];
    return bigger.medianDays <= smaller.medianDays ? [{ smaller, bigger }] : [];
  });
  return {
    n: recent.length,
    sizes,
    link: recent.length >= SIZE_CHECK_MIN && sizes.length >= 2 ? sizeLink(recent) : null,
    blurred,
  };
}

function sizeLink(times: readonly SizedTime[]): SizeLink {
  let slower = 0;
  let faster = 0;
  let pairs = 0;
  for (let i = 0; i < times.length; i++) {
    for (let j = i + 1; j < times.length; j++) {
      const dp = times[i].points - times[j].points;
      if (dp === 0) continue;
      pairs += 1;
      const dd = (times[i].days - times[j].days) * Math.sign(dp);
      if (dd > 0) slower += 1;
      else if (dd < 0) faster += 1;
    }
  }
  const s = slower - faster;
  const variance = kendallVariance(
    times.length,
    groupSizes(times.map((t) => t.points)),
    groupSizes(times.map((t) => t.days))
  );
  // Every story took the same days: no order to test.
  const z = variance > 0 ? Math.max(0, Math.abs(s) - 1) / Math.sqrt(variance) : 0;
  const pValue = Math.min(1, 2 * (1 - normalCdf(z)));
  return {
    biggerSlower: (slower + (pairs - slower - faster) / 2) / pairs,
    pValue,
    clear: s > 0 && pValue < 0.05,
  };
}

/** How many times each repeated value comes up. */
function groupSizes(values: readonly number[]): number[] {
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return Array.from(counts.values()).filter((c) => c > 1);
}

/**
 * The variance of Kendall's S with ties in both series (Kendall, Rank
 * Correlation Methods).
 */
function kendallVariance(n: number, t: readonly number[], u: readonly number[]): number {
  const sum = (list: readonly number[], f: (x: number) => number) =>
    list.reduce((acc, x) => acc + f(x), 0);
  const v = (x: number) => x * (x - 1) * (2 * x + 5);
  const two = (x: number) => x * (x - 1);
  const three = (x: number) => x * (x - 1) * (x - 2);
  return (
    (v(n) - sum(t, v) - sum(u, v)) / 18 +
    (sum(t, two) * sum(u, two)) / (2 * n * (n - 1)) +
    (sum(t, three) * sum(u, three)) / (9 * n * (n - 1) * (n - 2))
  );
}

/** A clear link this strong lets a size say something about one story, not only the average. */
const STRONG = 0.75;

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
const sizeName = (p: number) => `${p}-point`;

/** The answer in one or two sentences; null while there is too little to say. */
export function sizeVerdict(c: SizeCheck): string | null {
  if (!c.link) return null;
  const share = `the story with more points took longer in ${Math.round(c.link.biggerSlower * 100)}% of pairs`;
  const lead = !c.link.clear
    ? `The sizes don't tell long stories from short ones yet: ${share}, and 50% is a coin toss. Forecasting by the number of stories would do as well.`
    : c.link.biggerSlower >= STRONG
      ? `The sizes hold: ${share}.`
      : `The sizes are a rough guide: ${share}. Trust them for a sprint's total more than for one story.`;
  const [first] = c.blurred;
  if (!first) return lead;
  const { smaller, bigger } = first;
  return `${lead} ${sizeName(bigger.points)} stories took ${days(bigger.medianDays)}, no longer than ${sizeName(smaller.points)} ones (${days(smaller.medianDays)}): talk about what makes one bigger.`;
}
