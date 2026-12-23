import type { Workspace } from "../stores/workspace-types";
import { selectCompletedSprints, selectActiveImpediments } from "../stores/workspace-store";
import { isPointedSprint, velocity } from "../sprints/metrics";
import { enoughData } from "./min-sample";
import { mannKendall } from "./trend-test";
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

export function detectStaleImpediments(w: Workspace, now = new Date()): AntiPatternSignal | null {
  const active = selectActiveImpediments(w);
  const stale = active.filter((i) => {
    const raisedT = new Date(i.raisedAt).getTime();
    if (!Number.isFinite(raisedT)) return false; // bad imported date — don't false-positive
    const age = (now.getTime() - raisedT) / (1000 * 60 * 60 * 24);
    return age > 14 && (i.severity === "high" || i.severity === "critical");
  });
  if (stale.length === 0) return null;
  return {
    id: "STALE_IMPEDIMENT",
    title: `${stale.length} aging impediment${stale.length > 1 ? "s" : ""}`,
    severity: "critical",
    description: `High/critical impediments open >14 days — they're compounding sprint risk.`,
    recommendation:
      "Escalate each stale impediment by name at the next standup. Assign a named owner and a resolve-by date.",
    relatedTools: ["impediments", "standup"],
    evidence: stale.map((i) => `${i.title} (${i.severity})`).slice(0, 5),
  };
}

/**
 * Three sprints in a row with a commitment, each under 85% of it. Three that
 * merely came in descending order used to count too: 1 in 6 of any three
 * numbers do, and a team that planned 30 and finished 40, 36 and 33 was told
 * its commitment was eroding.
 */
export function detectCommitmentErosion(w: Workspace): AntiPatternSignal | null {
  const last3 = selectCompletedSprints(w).filter(isPointedSprint).slice(-3);
  if (last3.length < 3) return null;
  const ratios = last3.map((s) => (s.pointsCompleted ?? 0) / s.pointsPlanned);
  if (!ratios.every((r) => r < 0.85)) return null;
  const { average } = velocity(last3);
  return {
    id: "COMMITMENT_EROSION",
    title: "Three sprints in a row under the commitment",
    severity: "warn",
    description: `The last 3 sprints finished ${Math.round(
      (ratios.reduce((a, b) => a + b, 0) / 3) * 100
    )}% of their commitment on average, none of them 85%.`,
    recommendation: `Plan the next sprint on what the last three finished, about ${Math.round(
      average ?? 0
    )} points, not on the last commitment. Look at what kept the rest from finishing in the retro.`,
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
 * cases after 8 sprints and 94% after 10.
 */
export function detectVelocityDecline(w: Workspace): AntiPatternSignal | null {
  const recent = selectCompletedSprints(w).slice(-DECLINE_WINDOW);
  if (!enoughData(recent.length, "trend")) return null;
  const points = recent.map((s) => s.pointsCompleted ?? 0);
  const test = mannKendall(points);
  if (!test.significant || test.trend !== "down") return null;
  return {
    id: "VELOCITY_DECLINE_WITH_SCOPE_CREEP",
    title: "Velocity trending down",
    severity: "warn",
    description: `Velocity has fallen steadily over the last ${recent.length} sprints (${points.join(" → ")}).`,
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

export function detectTechDebtAcceleration(w: Workspace): AntiPatternSignal | null {
  const now = Date.now();
  // Example rows (the Tech Debt page's "Load an example") aren't the team's debt.
  const items = (w.techDebt ?? []).filter((t) => !isExampleId(t.id));
  const last30 = items.filter(
    (t) => !t.resolvedAt && (now - new Date(t.raisedAt).getTime()) / (1000 * 60 * 60 * 24) <= 30
  );
  const prev30 = items.filter((t) => {
    const age = (now - new Date(t.raisedAt).getTime()) / (1000 * 60 * 60 * 24);
    return !t.resolvedAt && age > 30 && age <= 60;
  });
  if (last30.length < 3 || last30.length <= prev30.length) return null;
  return {
    id: "TECH_DEBT_ACCELERATING",
    title: "Tech debt accumulating faster than resolving",
    severity: "warn",
    description: `${last30.length} new debt items in last 30 days vs. ${prev30.length} in the prior 30.`,
    recommendation:
      "Allocate 15–20% of next sprint's capacity to debt paydown. Target highest-impact items first.",
    relatedTools: ["tech-debt"],
    evidence: last30
      // Rank by ROI (impact ÷ effort) so "highest-impact items first" in the
      // recommendation actually surfaces the best payoff. Previous sort by
      // impact*effort prioritized large items regardless of cost.
      .slice()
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
