/**
 * Saved A/B tests as a list: which rows read as tests, which one tests a
 * hypothesis, and whether its counts are in. No maths, so a module that
 * every tool page fetches (the next steps' eager half) can ask without the
 * statistics; ./model re-exports these and reads the numbers.
 *
 * Pure and server-safe: imports only types.
 */

import type { AbTest, AbVariant } from "@/lib/stores/workspace-types";
import type { CountsValues } from "./model";

/** A saved test's counts, once both versions have visitors. */
export function testCounts(t: Pick<AbTest, "variants">): CountsValues | null {
  const [a, b] = t.variants ?? [];
  if (!a || !b) return null;
  const ok = (v: AbVariant) =>
    Number.isInteger(v.visitors) &&
    v.visitors > 0 &&
    Number.isInteger(v.conversions) &&
    v.conversions >= 0 &&
    v.conversions <= v.visitors;
  if (!ok(a) || !ok(b)) return null;
  return {
    a: { visitors: a.visitors, conversions: a.conversions },
    b: { visitors: b.visitors, conversions: b.conversions },
  };
}

/** Rows that read as tests: two versions and a plan. Anything else an agent wrote is left out. */
export function abTests(raw: readonly AbTest[] | undefined): AbTest[] {
  return (raw ?? []).filter(
    (t) =>
      t &&
      typeof t.id === "string" &&
      typeof t.name === "string" &&
      Array.isArray(t.variants) &&
      t.variants.length === 2 &&
      t.plan !== null &&
      typeof t.plan === "object"
  );
}

/** The day a test's numbers are from: its end, else its start, else the day it was planned. */
const testDay = (t: AbTest) => t.endedOn ?? t.startedOn ?? (t.createdAt ?? "").slice(0, 10);

/**
 * The tests linked to a hypothesis, the newest first by the day their
 * numbers are from. Never by the last edit: a renamed test isn't a newer
 * result.
 */
export function testsOfHypothesis(
  tests: readonly AbTest[] | undefined,
  hypothesisId: string
): AbTest[] {
  return abTests(tests)
    .filter((t) => t.hypothesisId === hypothesisId)
    .sort(
      (x, y) =>
        testDay(y).localeCompare(testDay(x)) || (y.createdAt ?? "").localeCompare(x.createdAt ?? "")
    );
}

/**
 * The test that tests a hypothesis: the newest with counts, so a follow-up
 * that is only planned doesn't hide the result before it; without any, the
 * newest. `testToRead` (lib/hypotheses/value) also asks whether the result
 * can be read.
 */
export function testForHypothesis(
  tests: readonly AbTest[] | undefined,
  hypothesisId: string
): AbTest | undefined {
  const all = testsOfHypothesis(tests, hypothesisId);
  return all.find((t) => testCounts(t) !== null) ?? all[0];
}
