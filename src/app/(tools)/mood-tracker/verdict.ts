import { fmt } from "@/lib/charts/chart-text";
import type { MannKendallResult } from "@/lib/analytics/trend-test";
import {
  moodShortfall,
  type LowMoodStreak,
  type MoodMode,
  type MoodSummary,
} from "@/lib/team/mood";

/** "24 Oct" for a YYYY-MM-DD day. */
export function shortDay(day: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(day);
  if (!m) return day;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
}

/** "24–26 Oct", or "30 Sept–2 Oct" across months. */
export function streakSpan(s: Pick<LowMoodStreak, "start" | "end">): string {
  if (s.start === s.end) return shortDay(s.start);
  if (s.start.slice(0, 7) === s.end.slice(0, 7)) {
    const [day] = shortDay(s.start).split(" ");
    return `${day}–${shortDay(s.end)}`;
  }
  return `${shortDay(s.start)}–${shortDay(s.end)}`;
}

/** Which way the daily averages went over the window; "none": no clear way. */
export type MoodTrend = "rising" | "falling" | "none";

/**
 * The trend for the tile and the sentence: the Mann-Kendall test the
 * Advanced panel quotes, so the three can't disagree. Null while there are
 * too few days to test.
 *
 * It used to count the days that went up. That says "rising" or "falling"
 * for every order of six different days: 64% of six-day and 24% of seven-day
 * windows of a simulated team whose mood is steady, against 3% for the test.
 * Three steps up, each followed by two small dips, read as falling.
 */
export function moodTrend(test: MannKendallResult | null): MoodTrend | null {
  if (!test) return null;
  if (!test.significant) return "none";
  return test.trend === "up" ? "rising" : "falling";
}

/**
 * The team's mood in one sentence, over the window shown:
 *
 *   "Team mood has been low for 3 check-in days (2.1 on average, 24–26 Oct):
 *    worth raising at the retro."
 *   "Team mood averaged 3.6 out of 5 over the last 14 days, from 42
 *    check-ins (18 anonymous)."
 *   "3 check-ins in the last 14 days, all from one person: a team average
 *    needs three people."
 */
export function moodVerdict(
  summary: MoodSummary,
  streak: LowMoodStreak | null,
  { days, trend, mode = "named" }: { days: number; trend?: MoodTrend | null; mode?: MoodMode }
): string {
  if (summary.checkIns === 0) {
    // The anonymous mode has no list of people to pick a face for.
    const how = mode === "anonymous" ? "" : "pick a face for each person, or ";
    return `No check-ins in the last ${days} days: ${how}run an anonymous pulse.`;
  }
  if (streak) {
    return `Team mood has been low for ${streak.days} check-in days (${fmt(streak.average)} on average, ${streakSpan(streak)}): worth raising at the retro.`;
  }
  const short = moodShortfall(
    summary,
    `${summary.checkIns} ${summary.checkIns === 1 ? "check-in" : "check-ins"} in the last ${days} days`
  );
  if (short) return short;
  const anon = summary.anonymous ? ` (${summary.anonymous} anonymous)` : "";
  const moving = !trend ? "" : trend === "none" ? ", with no clear trend" : `, and ${trend}`;
  return `Team mood averaged ${fmt(summary.average ?? 0)} out of 5 over the last ${days} days, from ${summary.checkIns} check-ins${anon}${moving}.`;
}
