/**
 * The A/B Calculator's data-aware next steps (lib/tools/next-steps.ts calls
 * `abCalculatorSteps` with the workspace's tests and the Hypothesis
 * Tracker's list). Example rows are left out. In order:
 *   1. a running test's visitors don't split as planned: find out why,
 *      since its result can't be read until then;
 *   2. a running test has run the whole weeks its plan advises, or has the
 *      planned sample: read its result;
 *   3. a decided test's hypothesis is still drafted or running: use the
 *      result on the hypothesis card (the tracker writes it, not this page),
 *      only while the card offers it (a result in, not used yet);
 *   4. a running hypothesis with a "%" target and an A/B or split
 *      experiment has no test yet: plan one.
 * Pure: no store, no React, no "use client" module.
 */

import type { AbTest, HypothesisTracker } from "@/lib/stores/workspace-types";
import type { NextStep } from "@/lib/tools/next-steps";
import { HYPOTHESIS_TRACKER_ID } from "@/lib/hypotheses/model";
import { addDays } from "@/lib/flow/days";
import { abResultUpdate, testToRead } from "@/lib/hypotheses/value";
import { isExampleId } from "@/lib/utils/example-id";
import { abTests, countText, resultReady, testSummary } from "./model";

/** What the rule reads from the workspace. */
export interface AbCalculatorStepsInput {
  tests: readonly AbTest[] | undefined;
  trackers: readonly HypothesisTracker[] | undefined;
}

/** An experiment line that names a split test. */
export const SPLIT_EXPERIMENT = /\b(a\/b|split)\b/i;

const QUOTE_MAX = 60;

/** A name for a label: one line, cut at a word, in curly quotes. */
function quoted(text: string | undefined, untitled: string): string {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  if (!t) return `“${untitled}”`;
  if (t.length <= QUOTE_MAX) return `“${t}”`;
  const cut = t.slice(0, QUOTE_MAX);
  const space = cut.lastIndexOf(" ");
  return `“${(space > QUOTE_MAX / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, "")}…”`;
}

/** Why a running test's split needs a look, or null while it is as planned (or has no counts). */
const splitReason = (t: AbTest): string | null => testSummary(t).result?.splitWarning ?? null;

/**
 * Why a running test is ready to read, or null while it still runs. Days
 * are counted in the whole weeks the plan advises, so weekdays and
 * weekends both count; a sample that came in within the first week says so.
 */
function readyReason(t: AbTest, today: string): string | null {
  const s = testSummary(t);
  if (!s.plan) return null;
  if (resultReady(s)) {
    const firstWeek = t.startedOn ? addDays(t.startedOn, 7) : null;
    const wait =
      firstWeek && firstWeek > today
        ? ` It started on ${t.startedOn}: let the week finish first, so weekdays and weekends both count.`
        : "";
    const has = s.plan.needs
      ? `A has at least ${countText(s.plan.needs.a)} visitors and B ${countText(s.plan.needs.b)}`
      : `Each version has at least ${countText(s.plan.perVariant)} visitors`;
    return `${has}, the sample the plan needs.${wait}`;
  }
  if (s.plan.run && t.startedOn) {
    const { weeks } = s.plan.run;
    const end = addDays(t.startedOn, weeks * 7);
    if (end && end <= today) {
      return `It started on ${t.startedOn} and has run the ${weeks} whole ${weeks === 1 ? "week" : "weeks"} the plan advises. Type the visitors and conversions to read it.`;
    }
  }
  return null;
}

/** The A/B Calculator's next steps, given today (YYYY-MM-DD). */
export function abCalculatorSteps(s: AbCalculatorStepsInput, today: string): NextStep[] {
  const tests = abTests(s.tests).filter((t) => !isExampleId(t.id));
  const hypotheses = (
    (s.trackers ?? []).find((d) => d.id === HYPOTHESIS_TRACKER_ID)?.hypotheses ?? []
  ).filter((h) => !isExampleId(h.id));
  const steps: NextStep[] = [];

  const running = tests.filter((t) => t.status === "running");
  const [off] = running
    .map((t) => ({ t, why: splitReason(t) }))
    .filter((x): x is { t: AbTest; why: string } => x.why !== null);
  if (off) {
    steps.push({
      id: "ab-calculator-split",
      label: `Check the split of ${quoted(off.t.name, "a running test")}`,
      detail: off.why,
      href: "/ab-calculator",
    });
  }

  const ready = running
    .filter((t) => splitReason(t) === null)
    .map((t) => ({ t, why: readyReason(t, today) }))
    .filter((x): x is { t: AbTest; why: string } => x.why !== null);
  const [first] = ready;
  if (first) {
    steps.push({
      id: "ab-calculator-read",
      label: `Read the result of ${quoted(first.t.name, "a running test")}`,
      detail:
        ready.length > 1
          ? `${first.why} ${ready.length - 1} other running ${ready.length - 1 === 1 ? "test is" : "tests are"} ready too.`
          : first.why,
      href: "/ab-calculator",
    });
  }

  const byId = new Map(hypotheses.map((h) => [h.id, h]));
  const decided = tests.find((t) => {
    if (!t.decision || !t.hypothesisId) return false;
    const h = byId.get(t.hypothesisId);
    if (!h || (h.status !== "drafted" && h.status !== "running")) return false;
    // Only while the card offers it: the card uses the hypothesis's newest
    // test that can be read, and its button goes once the result is in What
    // we learned (or there is no result to use yet).
    return testToRead(h, s.tests)?.id === t.id && abResultUpdate(h, t).ok;
  });
  if (decided) {
    const h = byId.get(decided.hypothesisId as string);
    steps.push({
      id: "ab-calculator-use-result",
      label: "Use the A/B result on its hypothesis",
      detail: `${quoted(decided.name, "A test")} is decided, and its hypothesis ${quoted(h?.believe, "untitled")} is still ${h?.status}. “Use the A/B result” on its card records it there.`,
      href: "/hypothesis-tracker",
    });
  }

  const tested = new Set(tests.map((t) => t.hypothesisId).filter(Boolean));
  const untested = hypotheses.find(
    (h) =>
      h.status === "running" &&
      h.target?.unit?.trim() === "%" &&
      SPLIT_EXPERIMENT.test(h.experiment ?? "") &&
      !tested.has(h.id)
  );
  if (untested) {
    steps.push({
      id: "ab-calculator-plan",
      label: "Plan the A/B test",
      detail: `${quoted(untested.believe, "A running hypothesis")} is tested with a split, but no A/B plan says how many people it needs or for how long.`,
      href: `/ab-calculator?hypothesis=${encodeURIComponent(untested.id)}`,
    });
  }
  return steps;
}
