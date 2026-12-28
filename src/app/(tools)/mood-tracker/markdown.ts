import type { DailyMood, LowMoodStreak, MoodMode, MoodSummary } from "@/lib/team/mood";
import { MOOD_LABELS, MOOD_SCORES } from "@/lib/team/mood";
import { MIN_SAMPLE } from "@/lib/analytics/min-sample";
import { streakSpan } from "./verdict";

/** "18 Oct 2026" */
function mdDate(d: Date): string {
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

const num = (n: number | null) => (n === null ? "—" : String(Math.round(n * 10) / 10));

/**
 * Team mood as Markdown, for the team channel or a retro page: the
 * verdict, the window's average and faces, the low-mood streak, and the
 * team's average per day (`daily`: in the anonymous mode the page passes
 * only days with enough check-ins to be team level). Team level only, in
 * either mode: no names, no notes.
 */
export function toMarkdown({
  summary,
  daily,
  streak,
  mode,
  days,
  verdict,
  now = new Date(),
}: {
  summary: MoodSummary;
  daily: readonly DailyMood[];
  streak: LowMoodStreak | null;
  mode: MoodMode;
  days: number;
  verdict?: string;
  now?: Date;
}): string {
  const title = `# Team Mood — ${mdDate(now)}`;
  if (summary.checkIns === 0) return `${title}\n\nNo check-ins in the last ${days} days.\n`;
  const lines = [title, ""];
  if (verdict) lines.push(verdict, "");
  const anon = summary.anonymous ? `, ${summary.anonymous} of them anonymous` : "";
  const how = mode === "anonymous" ? "the team checks in anonymously" : "people check in by name";
  lines.push(
    summary.average === null
      ? `**Check-ins:** ${summary.checkIns} in the last ${days} days${anon} (${how}).`
      : `**Average:** ${num(summary.average)} out of 5 over the last ${days} days (${summary.checkIns} check-ins${anon}; ${how}).`
  );
  // In the anonymous mode, one or two people's faces would say who feels what.
  // By name, a pulse too small for its faces is still among the check-ins
  // counted above, so the table would not add up to them.
  const faces = MOOD_SCORES.reduce((n, s) => n + summary.distribution[s], 0);
  if (summary.average !== null || (mode === "named" && faces === summary.checkIns)) {
    lines.push(
      "",
      "| Face | Check-ins |",
      "|---|---:|",
      ...MOOD_SCORES.map((s) => `| ${s} ${MOOD_LABELS[s]} | ${summary.distribution[s]} |`)
    );
  }
  if (streak) {
    lines.push(
      "",
      `**Low-mood streak:** ${streak.days} check-in days at ${num(streak.average)} on average (${streakSpan(streak)}).`
    );
  }
  const logged = daily.filter((d) => d.n > 0);
  if (logged.length > 0) {
    lines.push(
      "",
      "## By day",
      "",
      ...(mode === "anonymous"
        ? [
            `_Days with fewer than ${MIN_SAMPLE.anonymous} check-ins are left out, so no day is one person's._`,
            "",
          ]
        : []),
      "| Day | Team average | Check-ins |",
      "|---|---:|---:|",
      ...logged.map((d) => `| ${d.date} | ${num(d.average)} | ${d.n} |`)
    );
  }
  return `${lines.join("\n")}\n`;
}
