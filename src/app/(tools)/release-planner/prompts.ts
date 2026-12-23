import { generateReleasePlannerPrompts } from "@/lib/ai-prompts/release-planner";
import type { PromptDefinition } from "@/lib/ai-prompts/types";
import { coverageText } from "@/lib/analytics/min-sample";
import { fmt } from "@/lib/charts/chart-text";
import { daysOffLine, perSprintText } from "./describe";
import type { ReleasePlan } from "./plan";

const AVERAGE_LINE = /^Average Velocity: .*$/m;

/**
 * The AI prompts for this forecast, from the same plan the page shows.
 *
 * The shared generator still names a buffer and an adjustment: the one
 * expected change rides in the buffer, so the numbers stay right. It also
 * averages every velocity it is given, while the page's velocity is the
 * shared definition (the latest three sprints): its "Average Velocity"
 * line is replaced with the page's number, so the prompt and the page
 * agree. (Passing the headline to the generator would be the clean fix;
 * it lives in lib/ai-prompts.) What the page says about the forecast itself
 * goes in below it: holidays taken out, and how little a short history shows.
 */
export function releasePrompts(plan: ReleasePlan): PromptDefinition[] {
  const [p50, p75, p85, p95] = plan.rows.map((r) => r.sprints);
  const results =
    p50 != null && p75 != null && p85 != null && p95 != null ? { p50, p75, p85, p95 } : null;
  const prompts = generateReleasePlannerPrompts({
    config: {
      backlogSize: plan.scope.points ?? 0,
      velocityInput: plan.sample.points.join(", "),
      scopeChangePct: plan.scopeChangePct ?? 0,
      sprintLengthDays: plan.lengthDays,
      startDate: plan.start.date,
    },
    results,
  });
  const { average, count } = plan.headline;
  if (average === null) return prompts;
  const over = count === 1 ? "the last sprint" : `the last ${count} sprints`;
  const at = plan.sample.at ? `, each counted as a ${perSprintText(plan.sample)}` : "";
  const line = [
    `Average Velocity: ${fmt(average)} pts/sprint (${over}${at}, as the Release Planner shows it)`,
    daysOffLine(plan.daysOff),
    results && coverageText(plan.sample.points.length, ["sprint", "sprints"]),
  ]
    .filter(Boolean)
    .join("\n");
  return prompts.map((p) => ({ ...p, prompt: p.prompt.replace(AVERAGE_LINE, () => line) }));
}
