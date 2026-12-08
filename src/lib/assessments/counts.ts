/**
 * A round's counts: for each statement, how many people gave each answer
 * (`Record<itemId, number[]>`, one entry per scale point, raw, never
 * reversed). Never anything per person. Built from a vote room's result, a
 * typed-in count or sheets folded one at a time, checked as the count entry
 * checks them, and thinned below the round's minimum.
 *
 * Imports only `types.ts` (correction 10): the CRUD imports this module and
 * `catalog.ts`, so neither may reach an instrument, zod, React, realtime
 * code or the vote room's protocol (test/assessments/boundary.test.ts).
 * Every function takes an instrument or its catalog meta, whichever the
 * caller has.
 */

import {
  ASSESSMENT_LIMITS,
  type AssessmentInstrument,
  type AssessmentRespondent,
  type InstrumentMeta,
} from "./types";

export { ASSESSMENT_ROUND_MAX } from "./types";

/** Item id → count per scale point. */
export type AssessmentCounts = Record<string, number[]>;

/** An instrument, or its catalog meta: what the count helpers read. */
export type CountsTarget = AssessmentInstrument | InstrumentMeta;

interface CountsShape {
  itemIds: readonly string[];
  retiredItemIds: readonly string[];
  points: number;
  minResponses: number;
  respondent: AssessmentRespondent;
}

function shapeOf(t: CountsTarget): CountsShape {
  if ("items" in t) {
    return {
      itemIds: t.items.map((i) => i.id),
      retiredItemIds: t.retiredItemIds ?? [],
      points: t.scale.points.length,
      minResponses: t.minResponses,
      respondent: t.respondent,
    };
  }
  return {
    itemIds: t.itemIds,
    retiredItemIds: t.retiredItemIds,
    points: t.points,
    minResponses: t.minResponses,
    respondent: t.respondent,
  };
}

/** The vote room's questionnaire id for an instrument version: "team-stage:v2". */
export function questionnaireIdOf(meta: { id: string; version: number }): string {
  return `${meta.id}:v${meta.version}`;
}

const whole = (n: unknown): number =>
  typeof n === "number" && Number.isInteger(n) && n > 0 ? n : 0;

/** How many answered a statement (whole counts only; anything else counts 0). */
export function countsTotal(c: readonly number[] | null | undefined): number {
  return Array.isArray(c) ? c.reduce((sum, n) => sum + whole(n), 0) : 0;
}

/** Zero counts for every current statement. */
export function emptyCounts(t: CountsTarget): AssessmentCounts {
  const { itemIds, points } = shapeOf(t);
  return Object.fromEntries(itemIds.map((id) => [id, new Array<number>(points).fill(0)]));
}

/** What `countsFromVoteResult` reads of a vote room's saved result (`VoteRoundResult`). */
export interface VoteResultCounts {
  questionnaireId: string;
  scale: { points: readonly { value: number }[] };
  questions: readonly { id: string; distribution: readonly number[] | null }[];
}

/**
 * A vote room's result (`VoteRoundResult`) as counts, each answer mapped by
 * its point value onto the instrument's scale (`scale`, the instrument's
 * own: the meta holds only how many points it has). Null when the result is
 * for another questionnaire or version (`questionnaireIdOf`), or holds a
 * value the scale doesn't. A withheld question (`distribution: null`) is
 * left out, never written as zeros; a question that isn't a current
 * statement is ignored.
 */
export function countsFromVoteResult(
  t: CountsTarget,
  scale: { points: readonly { value: number }[] },
  r: VoteResultCounts
): AssessmentCounts | null {
  if (!r || r.questionnaireId !== questionnaireIdOf(t)) return null;
  const { itemIds, points } = shapeOf(t);
  if (scale.points.length !== points) return null;
  const indexOf = new Map(scale.points.map((p, i) => [p.value, i]));
  const map: number[] = [];
  for (const p of r.scale?.points ?? []) {
    const i = indexOf.get(p.value);
    if (i === undefined) return null;
    map.push(i);
  }
  const current = new Set(itemIds);
  const out: AssessmentCounts = {};
  for (const q of r.questions ?? []) {
    if (!current.has(q.id) || !Array.isArray(q.distribution)) continue;
    const row = new Array<number>(points).fill(0);
    q.distribution.forEach((n, k) => {
      const i = map[k];
      if (i !== undefined) row[i] += whole(n);
    });
    out[q.id] = row;
  }
  return out;
}

/**
 * `counts` with one person's sheet folded in (item id → the point index
 * they picked, or null when they skipped it). Pure: returns new counts.
 * An unknown item or an index off the scale is ignored.
 */
export function addSheet(
  counts: AssessmentCounts,
  t: CountsTarget,
  sheet: Readonly<Record<string, number | null | undefined>>
): AssessmentCounts {
  const { itemIds, points } = shapeOf(t);
  const out: AssessmentCounts = {};
  for (const [id, row] of Object.entries(counts)) out[id] = [...row];
  for (const id of itemIds) {
    const pick = sheet[id];
    if (typeof pick !== "number" || !Number.isInteger(pick) || pick < 0 || pick >= points) {
      continue;
    }
    const row = out[id] ?? new Array<number>(points).fill(0);
    row[pick] = whole(row[pick]) + 1;
    out[id] = row;
  }
  return out;
}

export type AssessmentCountsCheck =
  | { ok: true; counts: AssessmentCounts; responses: number }
  | { ok: false; reason: string };

/**
 * Counts typed in (by the count entry or one of Amr's verbs), checked as
 * the count entry checks them, in one plain sentence when refused:
 *   - an object of statement id → one whole count of 0 or more per scale
 *     point; current and retired statements only, and at least one;
 *   - `responses`, the people who answered, a whole number up to
 *     ASSESSMENT_LIMITS.maxResponses, and 1 exactly on a check you answer
 *     alone;
 *   - at least `minN` people (never fewer than the instrument's own
 *     minimum), and no statement with more answers than people.
 * It returns clean copies and withholds nothing: pass the result through
 * `withheldBelow` for that.
 */
export function checkCounts(
  t: CountsTarget,
  counts: unknown,
  responses: unknown,
  minN: number
): AssessmentCountsCheck {
  const no = (reason: string): AssessmentCountsCheck => ({ ok: false, reason });
  const { itemIds, retiredItemIds, points, minResponses, respondent } = shapeOf(t);
  if (!counts || typeof counts !== "object" || Array.isArray(counts)) {
    return no("Give the counts as statement id → how many gave each answer.");
  }
  const known = new Set([...itemIds, ...retiredItemIds]);
  const out: AssessmentCounts = {};
  for (const [id, row] of Object.entries(counts as Record<string, unknown>)) {
    if (!known.has(id)) return no(`"${id}" isn't a statement of this check.`);
    if (!Array.isArray(row) || row.length !== points) {
      return no(`${id} needs ${points} counts: how many gave each answer, in the scale's order.`);
    }
    if (!row.every((n) => typeof n === "number" && Number.isInteger(n) && n >= 0)) {
      return no(`${id}: every count is a whole number, 0 or more.`);
    }
    out[id] = [...(row as number[])];
  }
  if (Object.keys(out).length === 0) return no("Give counts for at least one statement.");
  if (
    typeof responses !== "number" ||
    !Number.isInteger(responses) ||
    responses < 1 ||
    responses > ASSESSMENT_LIMITS.maxResponses
  ) {
    return no(`responses is a whole number from 1 to ${ASSESSMENT_LIMITS.maxResponses}.`);
  }
  if (respondent === "self" && responses !== 1) {
    return no("A check you answer alone has exactly one response.");
  }
  const floor = Math.max(1, Math.floor(minN) || 1, minResponses);
  if (responses < floor) {
    return no(
      `A round needs at least ${floor} people, so no one's answers can be singled out; this has ${responses}.`
    );
  }
  for (const [id, row] of Object.entries(out)) {
    if (countsTotal(row) > responses) {
      return no(`${id} has more answers than the ${responses} people who answered.`);
    }
  }
  return { ok: true, counts: out, responses };
}

/** `counts` without the statements fewer than `minN` people answered (as a vote room withholds them). */
export function withheldBelow(counts: AssessmentCounts, minN: number): AssessmentCounts {
  const out: AssessmentCounts = {};
  for (const [id, row] of Object.entries(counts)) {
    if (countsTotal(row) >= minN && countsTotal(row) > 0) out[id] = [...row];
  }
  return out;
}
