import type { CapacityConfig, CapacityMember } from "@/lib/stores/workspace-types";
import {
  appliedDaysOff,
  countedPlan,
  forecastHint,
  planCapacity,
  type ForecastContext,
} from "@/lib/sprints/capacity";
import {
  allocationWarnings,
  capacityVerdict,
  fmt,
  forecastSentence,
  hoursBreakdown,
  interruptionLabel,
} from "./model";

/** "18 Oct 2026" */
function mdDate(d: Date): string {
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** A table cell: one line, pipes escaped. */
function cell(v: unknown): string {
  return String(v ?? "")
    .replace(/\s*[\r\n]+\s*/g, " ")
    .replace(/\|/g, "\\|")
    .trim();
}

/**
 * The capacity plan as Markdown, for a sprint planning page: the sprint and
 * settings, the total hours and where the rest went, the points forecast,
 * then each member's availability, days off and effective hours. The hours
 * are `planCapacity`'s over the members who count (`countedPlan`: a blank
 * row is nobody), so they match the planner and Sprint Planning.
 */
export function toMarkdown(
  {
    members,
    config,
    sprintName,
    velocity,
    forecast,
    committed,
  }: {
    members: CapacityMember[];
    config: CapacityConfig;
    /** The sprint the plan is for; absent for the general plan. */
    sprintName?: string;
    /** Recent velocity, for the points forecast (absent or null: no forecast line). */
    velocity?: number | null;
    /** What the forecast measures the sprint against, as the page does. */
    forecast?: ForecastContext;
    /** The commitment to report instead of the plan's own (a sprint's, from Sprint Planning). */
    committed?: string;
  },
  now: Date = new Date()
): string {
  const title = `# Sprint Capacity — ${mdDate(now)}`;
  const plan = countedPlan({ members, config });
  if (plan.members.length === 0) return `${title}\n\nNo team members yet.\n`;

  const summary = planCapacity(plan);
  const b = hoursBreakdown(plan);
  const commitment = String(committed ?? config.pointsCommitted ?? "").trim();

  const lines = [title, ""];
  if (sprintName) lines.push(`**For:** ${cell(sprintName)}`, "");
  for (const warning of allocationWarnings(plan.members))
    lines.push(`**Check availability** ${cell(warning)}`, "");
  lines.push(
    `**Sprint:** ${config.sprintDays} days · ${config.hoursPerDay} h/day · focus factor ${config.focusFactor} · ceremony overhead ${config.ceremonyOverhead}%`,
    "",
    `**Total capacity:** ${summary.totalHours} hours across ${plan.members.length} member${
      plan.members.length === 1 ? "" : "s"
    }`,
    "",
    capacityVerdict(b)
  );
  if (typeof velocity === "number") {
    lines.push("", `**Points forecast:** ${forecastSentence(plan, velocity, forecast)}`);
    const hint = forecastHint(plan, velocity, forecast);
    if (hint) lines.push("", hint);
  }
  if (commitment) lines.push("", `**Points committed:** ${cell(commitment)}`);
  lines.push(
    "",
    "## Where the hours go",
    "",
    "| | Hours |",
    "|---|---:|",
    `| Full time (${b.people} × ${fmt(b.sprintDays)} days × ${fmt(b.hoursPerDay)} h) | ${fmt(b.fullTime)} |`,
    `| Days off (${fmt(b.daysOff)} ${b.daysOff === 1 ? "day" : "days"}) | −${fmt(b.daysOffHours)} |`,
    `| Time away from the team (availability) | −${fmt(b.availabilityHours)} |`,
    `| Scrum events (${config.ceremonyOverhead}%) | −${fmt(b.ceremonyHours)} |`,
    `| ${interruptionLabel(config.focusFactor)} | −${fmt(b.interruptionHours)} |`,
    `| **Capacity** | **${fmt(b.capacity)}** |`,
    "",
    "## Team",
    "",
    "| Member | Role | Availability | Days off | Effective hours | Notes |",
    "|---|---|---:|---:|---:|---|",
    ...plan.members.map(
      (m, i) =>
        `| ${cell(m.name) || "(unnamed)"} | ${cell(m.role)} | ${m.availability}% | ${fmt(appliedDaysOff(m, plan.config))} | ${
          summary.perMember[i].effectiveHours
        } | ${cell(m.description)} |`
    ),
    `| **Total** | | | | **${summary.totalHours}** | |`
  );
  return `${lines.join("\n")}\n`;
}
