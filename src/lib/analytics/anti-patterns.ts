import type { Workspace } from "../stores/workspace-types";
import { selectCompletedSprints, selectActiveImpediments } from "../stores/workspace-store";
import { isPointedSprint } from "../sprints/metrics";
import { MIN_SAMPLE } from "./min-sample";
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

export function detectCommitmentErosion(w: Workspace): AntiPatternSignal | null {
  const finished = selectCompletedSprints(w);
  const sprints = finished.filter(isPointedSprint);
  // A team that no longer commits to points isn't warned about old sprints.
  if (sprints.length < 3 || sprints[sprints.length - 1] !== finished[finished.length - 1]) {
    return null;
  }
  const last3 = sprints.slice(-3);
  const ratios = last3.map((s) => (s.pointsCompleted ?? 0) / s.pointsPlanned);
  const allBelow = ratios.every((r) => r < 0.85);
  // A slide has to end below the commitment too: 130%, 125%, 120% is a team
  // beating its plan, and the advice is to plan 15–20% less.
  const declining = ratios[0] > ratios[1] && ratios[1] > ratios[2] && ratios[2] < 0.85;
  if (!allBelow && !declining) return null;
  const [first, second, third] = ratios.map((r) => `${Math.round(r * 100)}%`);
  return {
    id: "COMMITMENT_EROSION",
    title: "Commitment erosion detected",
    severity: "warn",
    description: `The last 3 sprints with a commitment completed ${first}, ${second} and ${third} of it.`,
    recommendation:
      "Reduce next sprint commitment by 15–20% and protect capacity. Review what's blocking completion at retro.",
    relatedTools: ["velocity", "burndown", "retro"],
    evidence: last3.map((s) => `${s.name}: ${s.pointsCompleted ?? 0}/${s.pointsPlanned} pts`),
  };
}

/**
 * The Velocity page's own trend test (Mann-Kendall) on the latest sprints, so
 * the warning and the page agree. Counting the drops among the last four read
 * 20 → 40 → 39 → 38 as a fall, and half of all steady teams with it.
 */
export function detectVelocityDecline(w: Workspace): AntiPatternSignal | null {
  const sprints = selectCompletedSprints(w).slice(-MIN_SAMPLE.trend);
  if (sprints.length < MIN_SAMPLE.trend) return null;
  const last = sprints.map((s) => s.pointsCompleted ?? 0);
  if (mannKendall(last).trend !== "down") return null;
  return {
    id: "VELOCITY_DECLINE_WITH_SCOPE_CREEP",
    title: "Velocity trending down",
    severity: "warn",
    description: `Velocity has fallen across the last ${last.length} sprints (${last.join(" → ")}).`,
    recommendation:
      "Run a focused retro on what's slowing the team. Check refinement quality, WIP limits, and blocker resolution times.",
    relatedTools: ["velocity", "cycle-time", "refinement"],
    evidence: sprints.map((s) => `${s.name}: ${s.pointsCompleted ?? 0} pts`),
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
  const daysSince = (at: string) => (now - new Date(at).getTime()) / (1000 * 60 * 60 * 24);
  // Everything raised counts, paid down since or not: older items have had
  // longer to be fixed, so leaving those out made paying debt look like a rise.
  const last30 = items.filter((t) => daysSince(t.raisedAt) <= 30);
  const prev30 = items.filter((t) => {
    const age = daysSince(t.raisedAt);
    return age > 30 && age <= 60;
  });
  const paid30 = items.filter((t) => t.resolvedAt && daysSince(t.resolvedAt) <= 30);
  if (last30.length < 3 || last30.length <= prev30.length || last30.length <= paid30.length) {
    return null;
  }
  return {
    id: "TECH_DEBT_ACCELERATING",
    title: "Tech debt accumulating faster than resolving",
    severity: "warn",
    description: `${last30.length} new debt items in last 30 days (${paid30.length} paid down) vs. ${prev30.length} in the prior 30.`,
    recommendation:
      "Allocate 15–20% of next sprint's capacity to debt paydown. Target highest-impact items first.",
    relatedTools: ["tech-debt"],
    evidence: last30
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
