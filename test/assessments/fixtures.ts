/**
 * Shared fixtures for the assessment engine's tests: a fresh copy of the
 * sample instrument to mutate, a round builder, and counts from answer
 * sheets (point indexes, one sheet per person).
 */

import type { AssessmentRound } from "@/lib/stores/workspace-types";
import { addSheet, emptyCounts, type AssessmentCounts } from "@/lib/assessments/counts";
import { instrument as SAMPLE } from "@/lib/assessments/instruments/_sample";
import type { AssessmentInstrument } from "@/lib/assessments/types";

export { SAMPLE };

/** A deep copy of the sample instrument, safe to change in a test. */
export function sampleCopy(): AssessmentInstrument {
  return JSON.parse(JSON.stringify(SAMPLE)) as AssessmentInstrument;
}

/** Counts from sheets of point indexes (item id → index, or null to skip). */
export function countsFrom(
  inst: AssessmentInstrument,
  sheets: readonly Record<string, number | null>[]
): AssessmentCounts {
  return sheets.reduce((c, sheet) => addSheet(c, inst, sheet), emptyCounts(inst));
}

/** Every current item answered at the same point index. */
export function sheetAll(inst: AssessmentInstrument, index: number): Record<string, number> {
  return Object.fromEntries(inst.items.map((i) => [i.id, index]));
}

/** A stored round of the sample check, team audience, five people, as a page would write it. */
export function round(o: Partial<AssessmentRound> = {}): AssessmentRound {
  return {
    id: "asmt_abcdefgh",
    toolId: "team-assessments",
    instrumentId: "_sample",
    version: 2,
    name: "Round 1",
    date: "2026-11-02",
    audience: "team",
    source: "count",
    responses: 5,
    minN: 3,
    counts: countsFrom(SAMPLE, [
      sheetAll(SAMPLE, 3),
      sheetAll(SAMPLE, 3),
      sheetAll(SAMPLE, 4),
      sheetAll(SAMPLE, 2),
      sheetAll(SAMPLE, 3),
    ]),
    createdAt: "2026-11-02T10:00:00.000Z",
    updatedAt: "2026-11-02T10:00:00.000Z",
    ...o,
  };
}
