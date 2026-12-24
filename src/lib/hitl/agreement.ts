/**
 * How often reviewers agreed with the model, by feature and by reviewer: the
 * one count the page, its AI prompt and the agent share.
 *
 * One share over everything can't say whether a feature is ready for less
 * review: 90 easy drafts, all agreed, beside 10 refund decisions of which
 * reviewers rejected 8 read "92%" in green, and so did a single agreed review
 * at 100%. So each feature stands on its own, with its count, and is judged
 * by the range its true share likely lies in (Wilson's 95% interval), not by
 * the share itself: one agreed review could be a feature anywhere above 21%.
 *
 * Under MIN_REVIEWS there is no verdict at all. The interval alone calls a
 * feature "below" 80% after a single disagreed review, and one that reviewers
 * agree with 85% of the time starts with such a review 15 times in 100.
 *
 * Pure; server-safe.
 */
import { wilsonInterval } from "@/lib/experiments/ab";
import type { HitlReview } from "@/lib/stores/workspace-types";

/**
 * The share of agreed reviews a team wants before it reviews less. 80% is
 * only where the page starts: no source sets it, so a team sets its own.
 */
export const DEFAULT_BAR = 80;
/** The page starts with the last 90 days: older reviews may be of another prompt. */
export const RECENT_DAYS = 90;
/** Reviews a feature needs before it is called above or below the bar. */
export const MIN_REVIEWS = 5;

const Z95 = 1.96;
/** A share this close to the bar, in a range this narrow, is "at the bar": more reviews won't settle it. */
const CLOSE = 0.02;
const NARROW = 0.1;
const DAY = 86_400_000;

/**
 * "above" and "below" only when the whole range is on that side of the bar.
 * "at" is a share right at the bar with plenty of reviews; "unclear" is the
 * rest: fewer than MIN_REVIEWS, or a range that still holds the bar.
 */
export type AgreementVerdict = "above" | "below" | "at" | "unclear";

export interface AgreementRow {
  /** The feature or reviewer as typed last, or the words for a review that names none. */
  name: string;
  agreed: number;
  total: number;
  /** agreed / total. */
  share: number;
  /** The 95% range of the share. */
  low: number;
  high: number;
  verdict: AgreementVerdict;
}

/** A bar as a whole percentage from 1 to 99, or null: at 100 nothing could ever be above it. */
export function validBar(value: unknown): number | null {
  const n = typeof value === "string" && value.trim() === "" ? NaN : Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 99 ? n : null;
}

/**
 * The reviews of the last `days` days; all of them for null. A date in the
 * future counts as recent, and one that can't be read only under all.
 */
export function reviewsWithin(
  reviews: readonly HitlReview[],
  days: number | null,
  now: number = Date.now()
): HitlReview[] {
  if (days === null) return [...reviews];
  const from = now - days * DAY;
  return reviews.filter((r) => Date.parse(r.loggedAt) >= from);
}

function verdictOf(
  { total, share, low, high }: Omit<AgreementRow, "verdict">,
  bar: number
): AgreementVerdict {
  if (total < MIN_REVIEWS) return "unclear";
  if (low > bar) return "above";
  if (high < bar) return "below";
  return high - low <= NARROW && Math.abs(share - bar) <= CLOSE ? "at" : "unclear";
}

const UNNAMED = { feature: "No feature named", reviewer: "No reviewer named" } as const;

/**
 * Agreement for each feature or reviewer, the lowest share first, then the
 * one with more reviews. Names that differ only in capitals or spaces are
 * one, or three spellings of a feature would each have too few reviews to
 * judge. A review that doesn't say whether the reviewer agreed isn't counted.
 */
export function agreementBy(
  reviews: readonly HitlReview[],
  key: "feature" | "reviewer",
  bar: number = DEFAULT_BAR
): AgreementRow[] {
  const groups = new Map<string, { name: string; at: number; agreed: number; total: number }>();
  for (const r of reviews) {
    if (typeof r.agreedWithModel !== "boolean") continue;
    const name = r[key]?.trim().replace(/\s+/g, " ") || UNNAMED[key];
    const at = Date.parse(r.loggedAt) || 0;
    const g = groups.get(name.toLowerCase()) ?? { name, at, agreed: 0, total: 0 };
    groups.set(name.toLowerCase(), g);
    // The spelling used last, also when the reviews came in out of order.
    if (at >= g.at) {
      g.name = name;
      g.at = at;
    }
    g.total += 1;
    if (r.agreedWithModel) g.agreed += 1;
  }
  return Array.from(groups.values(), ({ name, agreed, total }): AgreementRow => {
    const [low, high] = wilsonInterval(agreed, total, Z95);
    const row = { name, agreed, total, share: agreed / total, low, high };
    return { ...row, verdict: verdictOf(row, bar / 100) };
  }).sort((a, b) => a.share - b.share || b.total - a.total || a.name.localeCompare(b.name));
}

/** "2 of 10 agreed". */
export const countText = (r: Pick<AgreementRow, "agreed" | "total">) =>
  `${r.agreed} of ${r.total} agreed`;

/**
 * "likely 6 to 51%", in whole percents. An end that rounds to the bar itself
 * keeps a decimal, so 79.6% isn't shown as the 80% it didn't reach.
 */
export function rangeText(r: Pick<AgreementRow, "low" | "high">, bar?: number): string {
  const end = (v: number) => {
    const whole = Math.round(v * 100);
    return whole === bar ? (v * 100).toFixed(1) : String(whole);
  };
  return `likely ${end(r.low)} to ${end(r.high)}%`;
}

/** What a feature's range says against the team's bar. */
export function verdictText(verdict: AgreementVerdict, bar: number): string {
  if (verdict === "above") return `Above your ${bar}% bar`;
  if (verdict === "below") return `Below your ${bar}% bar`;
  if (verdict === "at") return `About at your ${bar}% bar`;
  return "Too few to judge";
}
