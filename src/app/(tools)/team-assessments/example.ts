/**
 * Team Assessments' example (loaded with a dynamic import on Load example;
 * it imports the two checks it uses): a team's Five layers of teamwork
 * check, twice, and a Fluency zones check.
 *
 *   - Five layers, ten weeks ago: counts from paper, 8 people. One
 *     statement had only 4 answers, so it is held back ("Fewer than 5
 *     answered"). Trust is the first layer under 3.5.
 *   - Five layers, two weeks ago: a live round, 7 people. Trust has come up
 *     (a notable change), and Open debate is now the first layer under 3.5.
 *     It keeps a summary suggested without AI, with two focus lines.
 *   - Fluency zones, five weeks ago: counts from paper, 7 people. Fluent in
 *     Focusing only.
 *
 * Counts are folded from answer sheets with the engine's `addSheet`, then
 * thinned with `withheldBelow`, exactly as a round is. Every id is an
 * example id; no name, note or statement holds a real name.
 */

import { addSheet, withheldBelow, type AssessmentCounts } from "@/lib/assessments/counts";
import { instrument as fiveLayers } from "@/lib/assessments/instruments/five-layers";
import { instrument as fluencyZones } from "@/lib/assessments/instruments/fluency-zones";
import { minNFor } from "@/lib/assessments/rounds";
import { scoreRound } from "@/lib/assessments/score";
import {
  assessmentSummaryFallback,
  assessmentSummaryInputFor,
  assessmentSummaryOf,
} from "@/lib/assessments/summary";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import type { AssessmentRound, AssessmentSource } from "@/lib/stores/workspace-types";
import { TEAM_ASSESSMENTS_TOOL } from "@/lib/team-assessments/checks";
import { exampleId } from "@/lib/utils/example-id";

/** Local YYYY-MM-DD, `days` before `now`. */
function dayBefore(now: Date, days: number): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * How `people` answered each statement, as the sum of their answers on the
 * scale's values (1 to N): spread as evenly as it goes, so the mean is
 * `sum / people`. `answered` (default everyone) is how many gave one.
 */
type Plan = Record<string, { sum: number; answered?: number }>;

/** The plan as answer sheets folded into counts, held back below the check's minimum. */
function countsOf(inst: AssessmentInstrument, people: number, plan: Plan): AssessmentCounts {
  const sheets: Record<string, number | null>[] = Array.from({ length: people }, () => ({}));
  for (const [itemId, { sum, answered = people }] of Object.entries(plan)) {
    const base = Math.floor(sum / answered);
    const extra = sum % answered;
    for (let p = 0; p < people; p++) {
      // Each value is a point on the scale (1 to N): its index is value − 1.
      sheets[p][itemId] = p < answered ? base + (p < extra ? 1 : 0) - 1 : null;
    }
  }
  let counts: AssessmentCounts = {};
  for (const sheet of sheets) counts = addSheet(counts, inst, sheet);
  return withheldBelow(counts, minNFor(inst, "team-assessments"));
}

function round(
  inst: AssessmentInstrument,
  key: string,
  o: {
    name: string;
    date: string;
    source: AssessmentSource;
    people: number;
    plan: Plan;
    note?: string;
  }
): AssessmentRound {
  const at = `${o.date}T10:00:00.000Z`;
  return {
    id: exampleId(key),
    toolId: TEAM_ASSESSMENTS_TOOL,
    instrumentId: inst.id,
    version: inst.version,
    name: o.name,
    date: o.date,
    audience: "team",
    source: o.source,
    responses: o.people,
    minN: minNFor(inst, "team-assessments"),
    counts: countsOf(inst, o.people, o.plan),
    ...(o.note ? { note: o.note } : {}),
    createdAt: at,
    updatedAt: at,
  };
}

/** The example rounds, oldest first, dated against `now`. */
export function buildExample(now: Date = new Date()): AssessmentRound[] {
  const first = round(fiveLayers, "ta-five-layers-1", {
    name: "Spring teamwork check",
    date: dayBefore(now, 70),
    source: "count",
    people: 8,
    plan: {
      "trust-1": { sum: 28 },
      "trust-2": { sum: 28 },
      "trust-3": { sum: 24 },
      "debate-1": { sum: 24 },
      "debate-2": { sum: 26 },
      "debate-3": { sum: 24 },
      "commit-1": { sum: 30 },
      "commit-2": { sum: 28 },
      "commit-3": { sum: 20 },
      "account-1": { sum: 20 },
      "account-2": { sum: 20 },
      // Only four answered this one on paper: fewer than 5, so it is held back.
      "account-3": { sum: 12, answered: 4 },
      "results-1": { sum: 32 },
      "results-2": { sum: 30 },
      "results-3": { sum: 32 },
    },
  });
  const secondBase = round(fiveLayers, "ta-five-layers-2", {
    name: "Summer teamwork check",
    date: dayBefore(now, 14),
    source: "room",
    people: 7,
    note: "Taken after two people joined the team.",
    plan: {
      "trust-1": { sum: 28 },
      "trust-2": { sum: 27 },
      "trust-3": { sum: 16 },
      "debate-1": { sum: 22 },
      "debate-2": { sum: 23 },
      "debate-3": { sum: 20 },
      "commit-1": { sum: 28 },
      "commit-2": { sum: 26 },
      "commit-3": { sum: 16 },
      "account-1": { sum: 18 },
      "account-2": { sum: 19 },
      "account-3": { sum: 24 },
      "results-1": { sum: 28 },
      "results-2": { sum: 28 },
      "results-3": { sum: 28 },
    },
  });
  // Its summary, suggested without AI from its scores against the round before, two focus lines kept.
  const input = assessmentSummaryInputFor(fiveLayers, scoreRound(fiveLayers, secondBase), {
    audience: "team",
    previous: scoreRound(fiveLayers, first),
  });
  const kept = assessmentSummaryOf(input, assessmentSummaryFallback(input), {
    source: "fallback",
    at: secondBase.createdAt,
  });
  const second: AssessmentRound = {
    ...secondBase,
    summary: { ...kept, focus: kept.focus.slice(0, 2) },
  };
  const fluency = round(fluencyZones, "ta-fluency-zones-1", {
    name: "Fluency check",
    date: dayBefore(now, 35),
    source: "count",
    people: 7,
    plan: {
      "focusing-1": { sum: 24 },
      "focusing-2": { sum: 24 },
      "focusing-3": { sum: 23 },
      "delivering-1": { sum: 19 },
      "delivering-2": { sum: 19 },
      "delivering-3": { sum: 19 },
      "optimizing-1": { sum: 14 },
      "optimizing-2": { sum: 14 },
      "optimizing-3": { sum: 14 },
      "strengthening-1": { sum: 11 },
      "strengthening-2": { sum: 11 },
      "strengthening-3": { sum: 12 },
    },
  });
  return [first, fluency, second];
}
