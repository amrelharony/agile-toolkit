import type { Sprint, Workspace } from "../stores/workspace-types";
import { selectCompletedSprints } from "../stores/workspace-store";
import { runAntiPatternRules, sortBySeverity, type AntiPatternSignal } from "./anti-patterns";
import { cadenceOf, type CeremonyCadence } from "../sprints/cadence";
import { countsForVelocity } from "../sprints/metrics";
import {
  byLengthText,
  comingSprint,
  comparablePoints,
  nextSprint,
  rangeText,
} from "../sprints/next-sprint";
import { fmt } from "../charts/chart-text";

export interface Insight {
  id: string;
  kind: "anti-pattern" | "forecast" | "anomaly" | "summary";
  title: string;
  body: string;
  severity: "info" | "warn" | "critical";
  relatedTools: string[];
}

const points = (n: number) => (n === 1 ? "1 point" : `${fmt(n)} points`);

/** Sprints before the last one that say what is usual, and the fewest that do. */
const USUAL_SPRINTS = 6;
const USUAL_MIN = 3;

/**
 * The last finished sprint, when it did less than half or more than twice
 * the middle of the up to 6 before it: a caution beside a forecast that
 * averages it in. It used to flag any sprint in the whole history two
 * standard deviations out, which 72% of steady teams have after 24 sprints,
 * kept showing it for good, and called Sprint 41 "Sprint 2". Sprints of
 * different lengths are compared by the working day: half the points in half
 * the time is a usual sprint.
 */
function unusualSprint(
  finished: readonly Sprint[],
  sprints: readonly Sprint[],
  cadence: CeremonyCadence
): { id: string; title: string } | null {
  const recent = finished.slice(-1 - USUAL_SPRINTS);
  if (recent.length <= USUAL_MIN) return null;
  const { values, perDay } = comparablePoints(recent, sprints, cadence);
  const done = values[values.length - 1];
  const before = values.slice(0, -1).sort((a, b) => a - b);
  const mid = before.length / 2;
  const usual = (before[Math.ceil(mid) - 1] + before[Math.floor(mid)]) / 2;
  if (!(usual > 0) || (done >= usual / 2 && done <= usual * 2)) return null;
  const last = recent[recent.length - 1];
  const name = last.name?.trim() || `Sprint ${finished.length}`;
  return {
    id: last.id,
    title: `${name} finished ${points(done)}${perDay ? " a working day" : ""}, ${
      done < usual ? "less than half" : "more than twice"
    } the usual ${fmt(usual)}`,
  };
}

export function workspaceInsights(w: Workspace): Insight[] {
  const insights: Insight[] = [];

  const signals = sortBySeverity(runAntiPatternRules(w));
  for (const s of signals) {
    insights.push({
      id: `ap-${s.id}`,
      kind: "anti-pattern",
      title: s.title,
      body: `${s.description}\n\nRecommendation: ${s.recommendation}`,
      severity: s.severity,
      relatedTools: s.relatedTools,
    });
  }

  const completed = selectCompletedSprints(w).filter(countsForVelocity);
  if (completed.length >= 3) {
    // The Velocity page's own forecast, so its banner and its chart agree.
    const cadence = cadenceOf(w);
    const coming = comingSprint(w.sprints, cadence);
    const f = nextSprint(w.sprints, { next: coming, cadence });
    if (f) {
      const byLength = byLengthText(f);
      const range = rangeText(f);
      insights.push({
        id: "forecast-velocity",
        kind: "forecast",
        title: `Next-sprint velocity forecast: ${Math.round(f.points)} pts`,
        body: `${coming.sprint ? `For ${coming.sprint.name}. ` : ""}${
          byLength
            ? `${byLength[0].toUpperCase()}${byLength.slice(1)}.`
            : `The average of the last ${f.count} finished sprints.`
        }${range ? ` It lands ${range}.` : ""}`,
        severity: "info",
        relatedTools: ["velocity", "release-planner"],
      });
    }

    const odd = unusualSprint(completed, w.sprints, cadence);
    if (odd) {
      insights.push({
        id: `outlier-velocity-${odd.id}`,
        kind: "anomaly",
        title: odd.title,
        body: "The forecast counts it like any other sprint. If something out of the ordinary happened, expect the next one nearer the usual.",
        severity: "info",
        relatedTools: ["velocity", "sprint-compare"],
      });
    }
  }

  return insights;
}

export function topInsights(w: Workspace, n = 3): Insight[] {
  return workspaceInsights(w).slice(0, n);
}

export function insightsForTool(w: Workspace, toolId: string, n = 3): Insight[] {
  return workspaceInsights(w)
    .filter((i) => i.relatedTools.length === 0 || i.relatedTools.includes(toolId))
    .slice(0, n);
}

export type { AntiPatternSignal };
