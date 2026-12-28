import type { Workspace } from "../stores/workspace-types";
import { selectCompletedSprints, selectActiveImpediments } from "../stores/workspace-store";
import { isoDayNumber } from "../sprints/calendar";
import { cadenceOf } from "../sprints/cadence";
import { SHORT_OF_PLAN, countsForVelocity, threeShortSprints } from "../sprints/metrics";
import { comparablePoints, forecastNextSprint } from "../sprints/next-sprint";
import { todayIso } from "../sprints/series";
import { enoughData } from "./min-sample";
import { mannKendall } from "./trend-test";
import { listAnd, plural } from "../charts/chart-text";
import {
  daysOverdue,
  impedimentAgeDays,
  impedimentDueDate,
  impedimentStatus,
} from "../impediments/model";
import { isActiveRisk, isHighRisk } from "../risks/model";
import { isExampleId } from "../utils/example-id";
import {
  SKILLS_MATRIX_ID,
  matrixColumns,
  normalizeSkillsMatrix,
  realRoster,
  skillCoverage,
} from "../skills/coverage";

export type AntiPatternId =
  | "LATE_BURN_WITH_BLOCKERS"
  | "VELOCITY_DECLINE_WITH_SCOPE_CREEP"
  | "BUS_FACTOR_UNDER_TWO"
  | "STALE_IMPEDIMENT"
  | "REFINEMENT_PASS_RATE_LOW"
  | "RISK_STACKING"
  | "MOOD_VELOCITY_DIVERGENCE"
  | "CRITICAL_PATH_BOTTLENECK"
  | "COMMITMENT_EROSION"
  | "TECH_DEBT_ACCELERATING";

export type Severity = "info" | "warn" | "critical";

export interface AntiPatternSignal {
  id: AntiPatternId;
  title: string;
  severity: Severity;
  description: string;
  recommendation: string;
  relatedTools: string[];
  evidence: string[];
}

/** Without a date to be cleared by, a serious blocker older than a sprint has waited too long. */
const STALE_DAYS = 14;
/** Blockers the alert names; the rest are counted. */
const STALE_NAMED = 3;

/**
 * High and critical blockers that have waited too long: past the day they
 * are due, or older than STALE_DAYS with no such day. It went by age alone,
 * so it missed a critical blocker 10 days overdue, counted one not due for
 * another 20 days, and named neither. The worst come first: critical ones,
 * then the longest late, or the three it names could be the mildest.
 * Example rows aren't the team's.
 */
export function detectStaleImpediments(w: Workspace, now = new Date()): AntiPatternSignal | null {
  const today = todayIso(now);
  const late = selectActiveImpediments(w)
    .flatMap((i) => {
      if (isExampleId(i.id) || (i.severity !== "high" && i.severity !== "critical")) return [];
      const over = daysOverdue(i, today);
      if (over > 0) return [{ i, over, dated: true, why: `is ${plural(over, "day")} overdue` }];
      const age = impedimentAgeDays(i, today);
      return impedimentDueDate(i) === null && age !== null && age > STALE_DAYS
        ? [
            {
              i,
              over: age - STALE_DAYS,
              dated: false,
              why: `has been open for ${plural(age, "day")}`,
            },
          ]
        : [];
    })
    .sort(
      (a, b) =>
        Number(b.i.severity === "critical") - Number(a.i.severity === "critical") || b.over - a.over
    );
  if (late.length === 0) return null;
  const named = late.slice(0, STALE_NAMED).map(({ i, why }) => `“${i.title}” ${why}`);
  const more = late.length - named.length;
  const escalated = late.filter(({ i }) => impedimentStatus(i) === "escalated").length;
  return {
    id: "STALE_IMPEDIMENT",
    title:
      late.length === 1
        ? "1 serious blocker has waited too long"
        : `${late.length} serious blockers have waited too long`,
    severity: "critical",
    description: `${listAnd(more > 0 ? [...named, `${more} more`] : named)}.`,
    recommendation:
      escalated === late.length
        ? `${late.length === 1 ? "It is" : "They are"} escalated already: ask for a ${
            late.every(({ dated }) => dated) ? "new date" : "date"
          }.`
        : `Agree who clears each one and by when, and escalate what the team can't clear itself.${
            escalated > 0 ? ` ${escalated} of them already ${escalated === 1 ? "is" : "are"}.` : ""
          }`,
    relatedTools: ["impediments", "standup"],
    evidence: late.map(({ i, why }) => `${i.title} (${i.severity}) ${why}`).slice(0, 5),
  };
}

/**
 * Three sprints in a row with a commitment, each under 85% of it. Three that
 * merely came in descending order used to count too: 1 in 6 of any three
 * numbers do, and a team that planned 30 and finished 40, 36 and 33 was told
 * its commitment was eroding. The number it says to plan on is the forecast
 * beside it, for the next sprint's own length.
 */
export function detectCommitmentErosion(w: Workspace): AntiPatternSignal | null {
  const last3 = threeShortSprints(w.sprints);
  if (!last3) return null;
  const share = last3.reduce((a, s) => a + (s.pointsCompleted ?? 0) / s.pointsPlanned, 0) / 3;
  const next = forecastNextSprint(w.sprints, cadenceOf(w));
  const about = next
    ? `, about ${plural(Math.round(next.points), "point")}${next.byLength ? " at its length" : ""}`
    : "";
  return {
    id: "COMMITMENT_EROSION",
    title: "Three sprints in a row under the commitment",
    severity: "warn",
    description: `The last 3 sprints finished ${
      Math.round(share * 1000) / 10
    }% of their commitment on average, and none of them reached ${SHORT_OF_PLAN * 100}%.`,
    recommendation: `Plan the next sprint on what the team has been finishing${about}, not on the last commitment. Look at what kept the rest from finishing in the retro.`,
    relatedTools: ["velocity", "burndown", "retro"],
    evidence: last3.map((s) => `${s.name}: ${s.pointsCompleted ?? 0}/${s.pointsPlanned} pts`),
  };
}

/** Finished sprints the decline is looked for in: recent enough to act on. */
const DECLINE_WINDOW = 10;

/**
 * A steady fall in velocity, by the trend test the Velocity page runs
 * (Mann-Kendall), from the 6 sprints a trend takes anywhere in the app. Two
 * falls in the last three steps used to be enough: 46% of the sprints of a
 * team whose velocity never changed (30 ± 6) had that warning. The test
 * gives it 2%, and still finds a team losing 2 points a sprint in 63% of
 * cases after 8 sprints and 94% after 10. Sprints of different lengths are
 * compared by the working day (`comparablePoints`): a steady team that moved
 * to one-week sprints isn't slowing down.
 */
export function detectVelocityDecline(w: Workspace): AntiPatternSignal | null {
  const recent = selectCompletedSprints(w).filter(countsForVelocity).slice(-DECLINE_WINDOW);
  if (!enoughData(recent.length, "trend")) return null;
  const { values, perDay } = comparablePoints(recent, w.sprints, cadenceOf(w));
  const test = mannKendall(values);
  if (!test.significant || test.trend !== "down") return null;
  return {
    id: "VELOCITY_DECLINE_WITH_SCOPE_CREEP",
    title: "Velocity trending down",
    severity: "warn",
    description: `Velocity has fallen steadily over the last ${recent.length} sprints (${values.join(" → ")}${
      perDay ? " points a working day" : ""
    }).`,
    recommendation:
      "Run a focused retro on what's slowing the team. Check refinement quality, WIP limits, and blocker resolution times.",
    relatedTools: ["velocity", "cycle-time", "refinement"],
    evidence: recent.slice(-5).map((s) => `${s.name}: ${s.pointsCompleted ?? 0} pts`),
  };
}

/**
 * Skills that hang on one person. With a rated Skills Matrix this is the
 * matrix's own rule (lib/skills/coverage: exactly one person at
 * Intermediate or above), so Insights and the matrix agree; without one it
 * falls back to the Team page's skill tags (a skill only one member lists).
 */
export function detectBusFactorRisk(w: Workspace): AntiPatternSignal | null {
  const matrix = (w.skillsMatrices ?? []).find((d) => d.id === SKILLS_MATRIX_ID);
  if (matrix) {
    const roster = realRoster(w.teamMembers);
    const doc = normalizeSkillsMatrix(matrix);
    const columns = matrixColumns(doc, roster);
    const coverage = skillCoverage(doc, columns, roster);
    const rated = coverage.some((c) => !c.notRatedYet);
    if (rated) {
      const spofs = coverage.filter((c) => c.spof);
      if (spofs.length === 0) return null;
      return {
        id: "BUS_FACTOR_UNDER_TWO",
        title: `Bus factor = 1 on ${spofs.length} skill${spofs.length > 1 ? "s" : ""}`,
        severity: "warn",
        description:
          "Only one person on the team is at Intermediate or above in at least one skill (Skills Matrix).",
        recommendation:
          "Plan cross-training in the Skills Matrix so at least two people can do each of these skills.",
        relatedTools: ["skills-matrix"],
        evidence: spofs.slice(0, 5).map((c) => `${c.name}: ${c.holders[0]}`),
      };
    }
  }
  const skillCounts = new Map<string, number>();
  for (const m of w.teamMembers) {
    for (const skill of m.skills ?? []) {
      skillCounts.set(skill, (skillCounts.get(skill) ?? 0) + 1);
    }
  }
  const single = Array.from(skillCounts.entries()).filter(([, n]) => n === 1);
  if (single.length === 0) return null;
  // Tags say who listed a skill, not how well they know it: the source is named.
  return {
    id: "BUS_FACTOR_UNDER_TWO",
    title: `Bus factor = 1 on ${single.length} skill${single.length > 1 ? "s" : ""}`,
    severity: "warn",
    description:
      "Only one person lists these skills on the Team page (no rated Skills Matrix yet).",
    recommendation:
      "Rate these skills in the Skills Matrix to see who can really do them, and schedule pair programming or knowledge-share sessions to spread them to ≥2 people.",
    relatedTools: ["skills-matrix"],
    evidence: single.slice(0, 5).map(([skill]) => skill),
  };
}

export function detectRiskStacking(w: Workspace): AntiPatternSignal | null {
  // The register's one meaning of high (lib/risks: P×I 10 and up, a
  // missing rating read as 1), on the risks still open or mitigating.
  // Example rows (the register's "Load an example") aren't the team's risks.
  const high = (w.risks ?? []).filter(
    (r) => !isExampleId(r.id) && isActiveRisk(r) && isHighRisk(r)
  );
  if (high.length < 3) return null;
  return {
    id: "RISK_STACKING",
    title: `${high.length} high-severity risks open`,
    severity: "critical",
    description:
      "Multiple risks rated high or critical (P×I 10 or more) are unresolved. Compound delivery exposure.",
    recommendation:
      "Rank these by P×I, assign a named risk owner per item, and set mitigation deadlines.",
    relatedTools: ["risk-register"],
    evidence: high.slice(0, 5).map((r) => `${r.title} (P${r.probability}×I${r.impact})`),
  };
}

/** Three months: a month's count of debt is a handful, and swings by itself. */
const DEBT_WINDOW_DAYS = 90;
/** How many more raised than paid down, and how many times as many, before it is growth. */
const DEBT_GROWTH = 3;
const DEBT_GROWTH_RATIO = 1.5;

/**
 * Debt piling up: more raised than paid down over the last three months.
 * It used to compare the open items of two months with each other, so what
 * was fixed never counted: a team that raises five a month and fixes each
 * within five weeks always has more open from this month than from last,
 * and read as "accumulating faster than resolving" while its list stood
 * still. Simulated steady teams set it off 14 to 85% of the time (2 to 10
 * items a month) and now 1 to 12%; growing ones 41 to 55%, and now 89% up.
 *
 * Silent until the register holds an item from before those months: the form
 * dates a new item today, so a team writing down the debt it already knows
 * would read as one whose debt is exploding.
 */
export function detectTechDebtAcceleration(w: Workspace): AntiPatternSignal | null {
  const today = isoDayNumber(todayIso()) as number;
  const recent = (at: string | undefined) => {
    const day = isoDayNumber((at ?? "").slice(0, 10));
    return day !== null && day <= today && today - day <= DEBT_WINDOW_DAYS;
  };
  // Example rows (the Tech Debt page's "Load an example") aren't the team's debt.
  const items = (w.techDebt ?? []).filter((t) => !isExampleId(t.id));
  const older = items.some((t) => {
    const day = isoDayNumber((t.raisedAt ?? "").slice(0, 10));
    return day !== null && today - day > DEBT_WINDOW_DAYS;
  });
  if (!older) return null;
  const raised = items.filter((t) => recent(t.raisedAt));
  const resolved = items.filter((t) => recent(t.resolvedAt)).length;
  const more = raised.length - resolved;
  if (more < DEBT_GROWTH || raised.length < DEBT_GROWTH_RATIO * resolved) return null;
  return {
    id: "TECH_DEBT_ACCELERATING",
    title: "Tech debt is growing faster than it is paid down",
    severity: "warn",
    description: `In the last ${DEBT_WINDOW_DAYS} days ${raised.length} debt items were raised and ${resolved} resolved: ${more} more than before.`,
    recommendation:
      "Allocate 15–20% of next sprint's capacity to debt paydown. Target highest-impact items first.",
    relatedTools: ["tech-debt"],
    evidence: raised
      .filter((t) => !t.resolvedAt)
      // Rank by ROI (impact ÷ effort) so "highest-impact items first" in the
      // recommendation actually surfaces the best payoff. Previous sort by
      // impact*effort prioritized large items regardless of cost.
      .sort((a, b) => b.impact / Math.max(1, b.effort) - a.impact / Math.max(1, a.effort))
      .slice(0, 3)
      .map((t) => `${t.title} (Impact ${t.impact}, Effort ${t.effort})`),
  };
}

export function runAntiPatternRules(w: Workspace): AntiPatternSignal[] {
  const checks = [
    detectStaleImpediments(w),
    detectCommitmentErosion(w),
    detectVelocityDecline(w),
    detectBusFactorRisk(w),
    detectRiskStacking(w),
    detectTechDebtAcceleration(w),
  ];
  return checks.filter((c): c is AntiPatternSignal => c !== null);
}

export function sortBySeverity(signals: AntiPatternSignal[]): AntiPatternSignal[] {
  const order: Record<Severity, number> = { critical: 0, warn: 1, info: 2 };
  return signals.slice().sort((a, b) => order[a.severity] - order[b.severity]);
}
