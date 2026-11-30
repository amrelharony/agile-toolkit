/**
 * Fixtures for Team Assessments' tests: its checks loaded through the
 * catalog, and rounds whose dimensions score exactly what a test asks
 * (every statement's adjusted mean set, over ten people by default).
 */

import { scaleRange } from "@/lib/assessments/bands";
import { loadInstrument } from "@/lib/assessments/catalog";
import type { AssessmentCounts } from "@/lib/assessments/counts";
import { minNFor } from "@/lib/assessments/rounds";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import type { AssessmentRound } from "@/lib/stores/workspace-types";
import { TEAM_CHECK_ORDER } from "@/lib/team-assessments/checks";

/** One of the tool's checks, loaded as a page loads it. */
export async function check(id: string): Promise<AssessmentInstrument> {
  const inst = await loadInstrument(id);
  if (!inst) throw new Error(`no check ${id}`);
  return inst;
}

/** Every check, in the picker's order. */
export async function allChecks(): Promise<AssessmentInstrument[]> {
  return Promise.all(TEAM_CHECK_ORDER.map((id) => check(id)));
}

/**
 * Counts where each dimension's score is `targets[dim]` (every statement's
 * adjusted mean set to it, reversed ones answered the other way); a
 * dimension that is null or missing is held back. Ten people by default,
 * so any target to one decimal place is exact.
 */
export function countsAt(
  inst: AssessmentInstrument,
  targets: Readonly<Record<string, number | null>>,
  people = 10
): AssessmentCounts {
  const { min, max } = scaleRange(inst.scale);
  const points = inst.scale.points.length;
  const out: AssessmentCounts = {};
  for (const item of inst.items) {
    const t = targets[item.dimension];
    if (t === null || t === undefined) continue;
    const raw = item.reversed ? min + max - t : t;
    const sum = Math.round(raw * people);
    const base = Math.floor(sum / people);
    const extra = sum - base * people;
    const row = new Array<number>(points).fill(0);
    row[base - min] += people - extra;
    if (extra > 0) row[base + 1 - min] += extra;
    out[item.id] = row;
  }
  return out;
}

/** A saved team round of `inst` scoring `targets`, as the page writes one. */
export function teamRound(
  inst: AssessmentInstrument,
  targets: Readonly<Record<string, number | null>>,
  o: Partial<AssessmentRound> = {},
  people = 10
): AssessmentRound {
  return {
    id: "asmt_round001",
    toolId: "team-assessments",
    instrumentId: inst.id,
    version: inst.version,
    name: "Q3 check",
    date: "2026-11-02",
    audience: "team",
    source: "count",
    responses: people,
    minN: minNFor(inst, "team-assessments"),
    counts: countsAt(inst, targets, people),
    createdAt: "2026-11-02T10:00:00.000Z",
    updatedAt: "2026-11-02T10:00:00.000Z",
    ...o,
  };
}

/** Every dimension of `inst` at `value`. */
export function every(
  inst: AssessmentInstrument,
  value: number | null
): Record<string, number | null> {
  return Object.fromEntries(inst.dimensions.map((d) => [d.id, value]));
}
