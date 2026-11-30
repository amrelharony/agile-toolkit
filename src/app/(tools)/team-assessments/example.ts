/**
 * Team Assessments' example (loaded with a dynamic import on Load example;
 * it imports the checks it uses): a team's Five layers of teamwork check,
 * twice, a Fluency zones check, a Zombie Scrum pair (the team and its
 * stakeholders) and a coach's two views of one conflict.
 *
 *   - Five layers, ten weeks ago: counts from paper, 8 people. One
 *     statement had only 4 answers, so it is held back ("Fewer than 5
 *     answered"). Trust is the first layer under 3.5.
 *   - Five layers, two weeks ago: a live round, 7 people. Trust has come up
 *     (a notable change), and Open debate is now the first layer under 3.5.
 *     It keeps a summary suggested without AI, with two focus lines.
 *   - Fluency zones, five weeks ago: counts from paper, 7 people. Fluent in
 *     Focusing only.
 *   - Zombie Scrum, four weeks ago: the team's round (counts, 6 people),
 *     paired with the stakeholders' round a week later (live, 5 people; one
 *     optional statement answered by only 2, so it is held back). Getting
 *     work to users is 3.92 for the team and 2.6 from outside: the views
 *     differ.
 *   - Levels of conflict, "Release-date disagreement": a coach's own view
 *     at level 3 three weeks ago, then at level 2 last week (calming). It
 *     shows only under "Just you".
 *
 * Counts are folded from answer sheets with the engine's `addSheet`, then
 * thinned with `withheldBelow`, exactly as a round is. Every id is an
 * example id; no name, note or statement holds a real name.
 */

import { addSheet, withheldBelow, type AssessmentCounts } from "@/lib/assessments/counts";
import { instrument as conflictLevel } from "@/lib/assessments/instruments/conflict-level";
import { instrument as fiveLayers } from "@/lib/assessments/instruments/five-layers";
import { instrument as fluencyZones } from "@/lib/assessments/instruments/fluency-zones";
import { instrument as zombieScrum } from "@/lib/assessments/instruments/zombie-scrum";
import { instrument as zombieOutside } from "@/lib/assessments/instruments/zombie-scrum-outside";
import { minNFor } from "@/lib/assessments/rounds";
import { scoreRound } from "@/lib/assessments/score";
import {
  assessmentSummaryFallback,
  assessmentSummaryInputFor,
  assessmentSummaryOf,
} from "@/lib/assessments/summary";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import type { AssessmentRound, AssessmentSource } from "@/lib/stores/workspace-types";
import { TEAM_ASSESSMENTS_TOOL, checkAudience } from "@/lib/team-assessments/checks";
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
    pairId?: string;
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
    audience: checkAudience(inst.id),
    ...(o.pairId ? { pairId: o.pairId } : {}),
    source: o.source,
    responses: o.people,
    minN: minNFor(inst, "team-assessments"),
    counts: countsOf(inst, o.people, o.plan),
    ...(o.note ? { note: o.note } : {}),
    createdAt: at,
    updatedAt: at,
  };
}

/**
 * A coach's own view of a conflict: one answer per statement, as point
 * indexes (0 "Not seen", 1 "Now and then", 2 "Often"), in each level's
 * statement order.
 */
function view(
  key: string,
  o: { name: string; date: string; answers: Record<string, readonly number[]> }
): AssessmentRound {
  const sheet: Record<string, number> = {};
  for (const [level, picks] of Object.entries(o.answers)) {
    picks.forEach((pick, i) => {
      sheet[`${level}-${i + 1}`] = pick;
    });
  }
  const at = `${o.date}T18:00:00.000Z`;
  return {
    id: exampleId(key),
    toolId: TEAM_ASSESSMENTS_TOOL,
    instrumentId: conflictLevel.id,
    version: conflictLevel.version,
    name: o.name,
    date: o.date,
    audience: "self",
    source: "self",
    responses: 1,
    minN: 1,
    counts: addSheet({}, conflictLevel, sheet),
    createdAt: at,
    updatedAt: at,
  };
}

/** The example's Zombie Scrum pair shares this id. */
const EXAMPLE_PAIR = "pair_examplezs";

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
  // The team's Zombie Scrum round, from paper, and the stakeholders' round paired with it.
  const zombieTeam = round(zombieScrum, "ta-zombie-scrum-1", {
    name: "Sprint 14 signs of life",
    date: dayBefore(now, 28),
    source: "count",
    people: 6,
    pairId: EXAMPLE_PAIR,
    plan: {
      "needs-1": { sum: 21 },
      "needs-2": { sum: 22 },
      "needs-3": { sum: 20 },
      "needs-4": { sum: 15 },
      "release-1": { sum: 24 },
      "release-2": { sum: 24 },
      "release-3": { sum: 22 },
      "release-4": { sum: 12 },
      "learning-1": { sum: 18 },
      "learning-2": { sum: 19 },
      "learning-3": { sum: 17 },
      "learning-4": { sum: 18 },
      "autonomy-1": { sum: 20 },
      "autonomy-2": { sum: 21 },
      "autonomy-3": { sum: 19 },
      "autonomy-4": { sum: 16 },
    },
  });
  const zombieStakeholders = round(zombieOutside, "ta-zombie-scrum-outside-1", {
    name: "Sprint 14 review, from outside",
    date: dayBefore(now, 21),
    source: "room",
    people: 5,
    pairId: EXAMPLE_PAIR,
    plan: {
      "needs-s1": { sum: 16 },
      "needs-s2": { sum: 16 },
      "release-s1": { sum: 13 },
      "release-s2": { sum: 13 },
      "learning-s1": { sum: 15 },
      // Only two stakeholders answered this optional one: fewer than 3, so it is held back.
      "learning-s2": { sum: 6, answered: 2 },
      "autonomy-s1": { sum: 17 },
      "autonomy-s2": { sum: 17 },
    },
  });
  // A coach's own views of one situation: level 3, then level 2 a fortnight later.
  const situation = "Release-date disagreement";
  const heated = view("ta-conflict-1", {
    name: situation,
    date: dayBefore(now, 21),
    answers: { l1: [0, 0, 0], l2: [1, 2, 1], l3: [1, 1, 2], l4: [0, 1, 0], l5: [0, 0, 0] },
  });
  const calmer = view("ta-conflict-2", {
    name: situation,
    date: dayBefore(now, 7),
    answers: { l1: [1, 0, 1], l2: [1, 1, 1], l3: [0, 1, 0], l4: [0, 0, 0], l5: [0, 0, 0] },
  });
  return [first, fluency, zombieTeam, zombieStakeholders, heated, second, calmer];
}
