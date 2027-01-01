/**
 * The inputs in words, shared by the page and the Markdown export, so both
 * name the same source, sample and counts.
 */

import { formatPoints } from "@/lib/utils/formatters";
import { fmt, listAnd, plural } from "@/lib/charts/chart-text";
import { formatDay, type DaysOff } from "@/lib/sprints/release-forecast";
import { resizedText, type ResolvedScope, type SliceScope } from "./scope-source";
import type { ReleasePlan, VelocitySample } from "./plan";
import type { PlanStart } from "./velocity-source";

/** "14 open stories, 2 without points" — what the scope was counted from. */
export function scopeItemsText(scope: ResolvedScope): string {
  if (scope.source === "typed") return "typed";
  const noun =
    scope.source === "backlog"
      ? plural(scope.items, "open story", "open stories")
      : plural(scope.items, "card");
  if (scope.unestimated === 0) return noun;
  const missing = scope.source === "backlog" ? "without points" : "without a numeric estimate";
  return `${noun}, ${fmt(scope.unestimated)} ${missing}`;
}

/** "2 open stories have no points, so the forecast leaves them out." */
export function unestimatedText(scope: ResolvedScope): string {
  const n = scope.unestimated;
  const one = n === 1;
  return scope.source === "backlog"
    ? `${plural(n, "open story", "open stories")} ${one ? "has" : "have"} no points, so the forecast leaves ${one ? "it" : "them"} out.`
    : `${plural(n, "card")} ${one ? "has" : "have"} no numeric estimate, so the forecast leaves ${one ? "it" : "them"} out.`;
}

/** "120 points from the backlog (14 open stories, 2 without points)". */
export function scopeText(scope: ResolvedScope): string {
  if (scope.points === null) return "Not set";
  const pts = formatPoints(scope.points);
  if (scope.source === "typed") return `${pts}, typed`;
  const from =
    scope.source === "backlog" ? "the backlog" : `the story-map slice “${scope.slice?.name ?? ""}”`;
  const details = [
    scopeItemsText(scope),
    scope.slice && sliceDoneText(scope.slice),
    scope.slice && resizedText(scope.slice),
  ];
  return `${pts} from ${from} (${details.filter(Boolean).join("; ")})`;
}

/** "16 points in 2 cards are done" or null: what a slice's points left were taken from. */
export function sliceDoneText({ done }: SliceScope): string | null {
  if (!done) return null;
  const cards = plural(done.cards, "card");
  return `${formatPoints(done.points)} in ${cards} ${done.points === 1 ? "is" : "are"} done`;
}

/** Names of the sampled sprints, shortened past six: "Sprint 1, Sprint 2 … Sprint 9". */
function sampleNames(labels: readonly string[]): string {
  if (labels.length <= 6) return listAnd([...labels]);
  return `${labels.slice(0, 2).join(", ")} … ${labels[labels.length - 1]}`;
}

/** "8 completed sprints (Sprint 1, Sprint 2 … Sprint 8): 20, 0, 22, …"; "the last 10 of 18 …". */
export function sampleText(plan: Pick<ReleasePlan, "sample" | "velocitySource">): string {
  const { points, labels, onFile = 0 } = plan.sample;
  if (points.length === 0) return "None yet";
  const list = points.join(", ");
  if (plan.velocitySource !== "sprints") {
    return `${plural(points.length, "typed velocity", "typed velocities")}: ${list}`;
  }
  const count =
    onFile > points.length
      ? `the last ${points.length} of ${onFile} completed sprints`
      : plural(points.length, "completed sprint");
  const at = atLengthText(plan.sample);
  return `${count} (${sampleNames(labels)}${at ? `; ${at}` : ""}): ${list}`;
}

/** "each counted at 10 working days; they ran 5 to 10", or null when they're all this long. */
export function atLengthText({ at }: Pick<VelocitySample, "at">): string | null {
  if (!at) return null;
  const ran =
    at.shortest === at.longest ? `${fmt(at.longest)}` : `${fmt(at.shortest)} to ${fmt(at.longest)}`;
  return `each counted at ${plural(at.days, "working day")}; they ran ${ran}`;
}

/** "sprint", or "sprint of 10 working days" when the points were put on that length. */
export function perSprintText({ at }: Pick<VelocitySample, "at">): string {
  return at ? `sprint of ${plural(at.days, "working day")}` : "sprint";
}

/**
 * "21 points per sprint, the average of the last 3 sprints"; "33 points per
 * sprint of 10 working days, at the pace of the last 3 sprints" when their
 * lengths differ, as it is no average of the numbers listed above it then.
 */
export function headlineText(plan: Pick<ReleasePlan, "headline" | "sample">): string {
  const v = plan.headline;
  if (v.average === null) return "Not enough data";
  const last = v.count === 1 ? "the last sprint" : `the last ${v.count} sprints`;
  const over = plan.sample.at
    ? `at the pace of ${last}`
    : v.count === 1
      ? last
      : `the average of ${last}`;
  return `${v.average} points per ${perSprintText(plan.sample)}, ${over}`;
}

/** "Holidays ahead are taken out: 7 working days (Dec 24, 2026 to Jan 1, 2027)." or null. */
export function daysOffLine(off: DaysOff | null): string | null {
  return off && `Holidays ahead are taken out: ${off.text}.`;
}

const LENGTH_FROM = {
  user: "",
  sprints: " (as the team's sprints have run)",
  cadence: " (the team's cadence)",
};

/** "14 days (the team's cadence)". */
export function lengthText(plan: Pick<ReleasePlan, "lengthDays" | "lengthFrom">): string {
  return `${plural(plan.lengthDays, "day")}${LENGTH_FROM[plan.lengthFrom]}`;
}

/** "when Sprint 8 starts", "after Sprint 7", "today": why the forecast starts then; "" for a date set by hand. */
export function startsWhen({ from, with: next, after, date }: PlanStart): string {
  if (from !== "sprint") return from === "today" ? "today" : "";
  if (next !== undefined) return `when ${next} starts`;
  if (after && after.endDate === date) return `on ${after.name}’s review day`;
  return after ? `after ${after.name}` : "when the next sprint would start";
}

/** "Jan 18, 2027 (after Sprint 7)", and what became of a start that has passed. */
export function startText(start: PlanStart): string {
  const passed = start.expired ? `the start set for ${formatDay(start.expired)} has passed` : "";
  const why = [startsWhen(start), passed].filter(Boolean).join("; ");
  return `${formatDay(start.date)}${why ? ` (${why})` : ""}`;
}
