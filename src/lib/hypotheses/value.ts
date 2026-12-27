/**
 * "Value validated": did the shipped work deliver? A value check is a
 * hypothesis that follows a finished story or epic, measured by a product
 * metric, a key result or in words, and read some days after it shipped.
 * One model for the Hypothesis Tracker's page, its agent verbs and the A/B
 * Calculator's link back, so a check reads the same in each:
 *
 *   - `shippedCandidates`: work done in the last 90 days with no check yet;
 *   - `valueCheckDraft` / `validateValueCheck` / `applyValueCheck`: the
 *     "Check its value" form, saved as a running hypothesis through
 *     validateHypothesis;
 *   - `withMeasuredBy`: how any hypothesis is measured;
 *   - `abComparison`: what a hypothesis's A/B test says about its "%"
 *     target, from B against A, never from B's rate against an old baseline;
 *   - `testToRead`: which of its linked A/B tests speaks for a hypothesis;
 *   - `readSuggestion`: the verdict a hypothesis's numbers suggest, its A/B
 *     test read with them: the card, the export, the AI prompt and the agent
 *     all say this one;
 *   - `abResultUpdate`: "Use the A/B result" (the result sentence into
 *     what we learned, and the measured number when the target reads it the
 *     way the test does);
 *   - `valueSummary`: "Value validated: 2 of 3 decisive (67%)".
 *
 * Pure and server-safe: nothing here imports a "use client" module, React
 * or the store, so the MCP route can call every function.
 */

import type {
  AbTest,
  EpicRoadmap,
  Hypothesis,
  HypothesisMeasuredBy,
  HypothesisShipped,
  MeasuredByKind,
  MetricDirection,
  ShippedKind,
  Story,
} from "@/lib/stores/workspace-types";
import { MEASURED_BY_KINDS } from "@/lib/stores/workspace-types";
import { addDays } from "@/lib/flow/days";
import { doneOn } from "@/lib/flow/items";
import { epicRollup, linkedStories } from "@/lib/roadmap/rollup";
import { EPIC_ROADMAP_ID } from "@/lib/roadmap/epic-source";
import { digitsFor, gainOf, readGain, resultDigits } from "@/lib/experiments/ab";
import {
  testForHypothesis,
  testsOfHypothesis,
  testSummary,
  tooEarlyText,
  type ResultReading,
} from "@/lib/experiments/model";
import { isExampleId } from "@/lib/utils/example-id";
import type { FormErrors, Validation } from "@/lib/utils/form";
import { putBack } from "@/lib/utils/put-back";
import { putBackList } from "@/lib/utils/put-back-list";
import {
  HYPOTHESIS_TEXT_MAX,
  applyHypothesisValues,
  formatMetric,
  isDay,
  suggestVerdict,
  suggestionText,
  validateHypothesis,
  validationRate,
  type HypothesisValues,
  type ValidationRate,
  type VerdictSuggestion,
} from "./model";
import {
  inPercent,
  isDue,
  isValueCheck,
  measureOf,
  readingOnOrBefore,
  type ValueCheckSources,
} from "./value-steps";

export * from "./value-steps";

/** How long after shipping a check is read: the "Look after" choices, in days. */
export const VALUE_CHECK_DAYS = [7, 14, 30, 60, 90] as const;
export const DEFAULT_LOOK_AFTER = 30;
/** Shipped work this recent is offered for a check. */
export const SHIPPED_WINDOW_DAYS = 90;
/** A shipped item's title as a check keeps it, so a deleted story still reads. */
export const SHIPPED_TITLE_MAX = 200;
/** How a check is measured, in words. */
export const MEASURED_NOTE_MAX = 200;

const cut = (s: string | undefined, max: number) =>
  (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/* ── Shipped work to check ───────────────────────────────────────────── */

export interface ShippedCandidate {
  kind: ShippedKind;
  id: string;
  title: string;
  /** The day it was done; null for an epic none of whose stories says (the person picks one). */
  doneAt: string | null;
}

/** Whether a hypothesis already checks this item. */
const checked = (hypotheses: readonly Hypothesis[], kind: ShippedKind, id: string) =>
  hypotheses.some((h) => h.shipped?.kind === kind && h.shipped.id === id);

/**
 * Work shipped in the last 90 days with no value check yet, the newest
 * first: done stories by the day they were done (lib/flow/items doneOn),
 * then finished epics (every linked story done, lib/roadmap/rollup), on
 * the latest day one of their stories was done, else with no day. Example
 * rows are left out.
 */
export function shippedCandidates(
  input: {
    stories: readonly Story[] | undefined;
    roadmaps: readonly EpicRoadmap[] | undefined;
    hypotheses: readonly Hypothesis[];
  },
  today: string
): ShippedCandidate[] {
  const from = addDays(today, -SHIPPED_WINDOW_DAYS) ?? today;
  const inWindow = (day: string | null) => day !== null && day >= from && day <= today;
  const stories = (input.stories ?? []).filter((s) => s && !isExampleId(s.id));
  const out: ShippedCandidate[] = [];
  for (const s of stories) {
    if (s.status !== "done" || checked(input.hypotheses, "story", s.id)) continue;
    const day = doneOn(s);
    if (!inWindow(day)) continue;
    out.push({
      kind: "story",
      id: s.id,
      title: cut(s.title, SHIPPED_TITLE_MAX) || "Untitled story",
      doneAt: day,
    });
  }
  const roadmap = (input.roadmaps ?? []).find((r) => r.id === EPIC_ROADMAP_ID);
  for (const e of roadmap?.epics ?? []) {
    if (!e || isExampleId(e.id) || checked(input.hypotheses, "epic", e.id)) continue;
    const linked = linkedStories(e.id, stories);
    if (!epicRollup(e, linked).done) continue;
    const days = linked
      .filter((s) => s.status === "done")
      .map((s) => doneOn(s))
      .filter((d): d is string => d !== null)
      .sort();
    const day = days.at(-1) ?? null;
    if (day !== null && !inWindow(day)) continue;
    out.push({
      kind: "epic",
      id: e.id,
      title: cut(e.title, SHIPPED_TITLE_MAX) || "Untitled epic",
      doneAt: day,
    });
  }
  return out.sort((a, b) => {
    if (a.doneAt === b.doneAt) return 0;
    if (a.doneAt === null) return 1;
    if (b.doneAt === null) return -1;
    return b.doneAt.localeCompare(a.doneAt);
  });
}

/* ── The "Check its value" form ──────────────────────────────────────── */

export interface ValueCheckDraft {
  kind: ShippedKind;
  shippedId: string;
  title: string;
  /** The day it shipped (YYYY-MM-DD); an epic's may need picking. */
  shippedOn: string;
  believe: string;
  willDo: string;
  toLearn: string;
  successMetric: string;
  measuredKind: MeasuredByKind;
  metricId: string;
  /** A key result as "okrId/keyResultId", or "". */
  keyResult: string;
  note: string;
  /** Days after shipping: one of VALUE_CHECK_DAYS. */
  lookAfter: number;
  direction: MetricDirection | "";
  targetValue: string;
  unit: string;
  baseline: string;
}

export type ValueCheckField = keyof ValueCheckDraft;

export interface ValueCheckValues {
  hypothesis: HypothesisValues;
  shipped: HypothesisShipped;
  checkOn: string;
  measuredBy: HypothesisMeasuredBy;
}

/** A key result's form value. */
export const keyResultRef = (okrId: string, keyResultId: string) => `${okrId}/${keyResultId}`;

/** The okr and key result ids of a form value, or null. */
export function parseKeyResultRef(ref: string): { okrId: string; keyResultId: string } | null {
  const at = ref.indexOf("/");
  if (at <= 0 || at === ref.length - 1) return null;
  return { okrId: ref.slice(0, at), keyResultId: ref.slice(at + 1) };
}

/**
 * The form for a shipped item, its four lines pre-filled in our words,
 * measured in words until a metric or key result is picked, read 30 days
 * after it shipped.
 */
export function valueCheckDraft(c: ShippedCandidate, today: string): ValueCheckDraft {
  const t = c.title;
  return {
    kind: c.kind,
    shippedId: c.id,
    title: t,
    shippedOn: c.doneAt ?? today,
    believe: `shipping “${t}” gave people the value we expected`,
    willDo: `look at how people use “${t}” now that it has shipped`,
    toLearn: `whether “${t}” changed what we hoped it would`,
    successMetric: `the measure moves the way we expected after “${t}” shipped`,
    measuredKind: "words",
    metricId: "",
    keyResult: "",
    note: "",
    lookAfter: DEFAULT_LOOK_AFTER,
    direction: "",
    targetValue: "",
    unit: "",
    baseline: "",
  };
}

const numText = (n: number | undefined) =>
  typeof n === "number" && Number.isFinite(n) ? String(n) : "";

/**
 * What picking a metric or a key result fills in: its direction and unit,
 * the baseline from its reading (or check-in) on or before the ship day,
 * else its own baseline, and its target when that is on the far side of
 * the baseline (else left for the person to type). Null when it isn't found.
 */
export function measureDefaults(
  measuredBy: HypothesisMeasuredBy,
  sources: ValueCheckSources,
  shippedOn: string
): Pick<ValueCheckDraft, "direction" | "unit" | "baseline" | "targetValue"> | null {
  const m = measureOf(measuredBy, sources);
  if (m === null || m === "missing") return null;
  const before = isDay(shippedOn) ? readingOnOrBefore(m.entries, shippedOn) : null;
  const baseline = before?.value ?? m.baseline;
  const target = m.target;
  const beyond =
    typeof target === "number" &&
    (typeof baseline !== "number" ||
      (m.direction === "decrease" ? target < baseline : target > baseline));
  return {
    direction: m.direction,
    unit: cut(m.unit, 40),
    baseline: numText(baseline),
    targetValue: beyond ? numText(target) : "",
  };
}

/** The measuredBy a form's choice names, or why it can't be used. */
export function measuredByOf(
  d: Pick<ValueCheckDraft, "measuredKind" | "metricId" | "keyResult" | "note">,
  sources: ValueCheckSources
):
  | { ok: true; measuredBy: HypothesisMeasuredBy }
  | { ok: false; field: ValueCheckField; error: string } {
  if (d.measuredKind === "metric") {
    if (!d.metricId) return { ok: false, field: "metricId", error: "Pick the metric." };
    if (!(sources.metrics ?? []).some((m) => m.id === d.metricId)) {
      return { ok: false, field: "metricId", error: "That metric is gone: pick another." };
    }
    return { ok: true, measuredBy: { kind: "metric", metricId: d.metricId } };
  }
  if (d.measuredKind === "key-result") {
    const ref = parseKeyResultRef(d.keyResult);
    if (!ref) return { ok: false, field: "keyResult", error: "Pick the key result." };
    const measuredBy: HypothesisMeasuredBy = { kind: "key-result", ...ref };
    if (measureOf(measuredBy, sources) === "missing") {
      return { ok: false, field: "keyResult", error: "That key result is gone: pick another." };
    }
    return { ok: true, measuredBy };
  }
  if (d.measuredKind === "words") {
    const note = d.note.trim();
    if (!note)
      return {
        ok: false,
        field: "note",
        error: "Say how you'll tell, e.g. “fewer support tickets about it”.",
      };
    if (note.length > MEASURED_NOTE_MAX) {
      return {
        ok: false,
        field: "note",
        error: `Keep it to ${MEASURED_NOTE_MAX} characters or fewer.`,
      };
    }
    return { ok: true, measuredBy: { kind: "words", note } };
  }
  return { ok: false, field: "measuredKind", error: "Pick how it's measured." };
}

/**
 * Check the "Check its value" form. The four lines and the target are
 * judged by validateHypothesis, as a running hypothesis raised `today`;
 * the ship day is a real day, not after `latest`; "Look after" is one of
 * the offered days, so the check day is never before the ship day; a check
 * measured by a metric or a key result needs a target (a measured result
 * needs one to be judged against).
 *
 * `today` is the day the check is raised on and `latest` the latest day
 * allowed. The page passes its today for both. Over MCP the server's day
 * can be behind the user's, so the verb allows the day after (latestDay)
 * while the check is still raised on the server's own today.
 */
export function validateValueCheck(
  d: ValueCheckDraft,
  today: string,
  sources: ValueCheckSources,
  latest: string = today
): Validation<ValueCheckValues, ValueCheckField> {
  const errors: FormErrors<ValueCheckField> = {};
  if (!d.shippedOn.trim()) errors.shippedOn = "Pick the day it shipped.";
  else if (!isDay(d.shippedOn)) errors.shippedOn = "Pick a date from the calendar.";
  else if (d.shippedOn > latest)
    errors.shippedOn = "It can't ship on a day that hasn't happened yet.";
  if (!(VALUE_CHECK_DAYS as readonly number[]).includes(d.lookAfter)) {
    errors.lookAfter = "Pick when to look.";
  }
  if (!(MEASURED_BY_KINDS as readonly string[]).includes(d.measuredKind)) {
    errors.measuredKind = "Pick how it's measured.";
  }
  const measured = measuredByOf(d, sources);
  if (!measured.ok) errors[measured.field] = measured.error;
  if (d.measuredKind !== "words" && !d.direction) {
    errors.direction =
      "A check on a metric or a key result needs a target: pick whether it should rise or fall.";
  }
  const lines = validateHypothesis(
    {
      believe: d.believe,
      willDo: d.willDo,
      toLearn: d.toLearn,
      successMetric: d.successMetric,
      experiment: "",
      description: "",
      outcome: "",
      status: "running",
      raisedAt: today,
      resolvedAt: "",
      direction: d.direction,
      targetValue: d.targetValue,
      unit: d.unit,
      baseline: d.baseline,
      actual: "",
    },
    latest
  );
  if (!lines.ok) {
    for (const key of [
      "believe",
      "willDo",
      "toLearn",
      "successMetric",
      "direction",
      "targetValue",
      "unit",
      "baseline",
    ] as const) {
      const e = lines.errors[key];
      if (e && !errors[key]) errors[key] = e;
    }
  }
  const checkOn = isDay(d.shippedOn) ? addDays(d.shippedOn, d.lookAfter) : null;
  if (Object.keys(errors).length > 0 || !lines.ok || !measured.ok || !checkOn) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    values: {
      hypothesis: lines.values,
      shipped: {
        kind: d.kind,
        id: d.shippedId,
        title: cut(d.title, SHIPPED_TITLE_MAX) || "Untitled",
        doneAt: d.shippedOn,
      },
      checkOn,
      measuredBy: measured.measuredBy,
    },
  };
}

/* ── The one row ─────────────────────────────────────────────────────── */

/**
 * The tracker's one-row check lives with the hypothesis model, so the
 * "hypothesis" hand-off can ask it without loading this module.
 */
export { TRACKER_FULL, trackerFits } from "./model";

/** The value check saved: a running hypothesis with what shipped, its check day and its measure. */
export function applyValueCheck(
  base: Pick<Hypothesis, "id"> & Partial<Hypothesis>,
  v: ValueCheckValues
): Hypothesis {
  return {
    ...applyHypothesisValues(base, v.hypothesis),
    shipped: v.shipped,
    checkOn: v.checkOn,
    measuredBy: v.measuredBy,
  };
}

/** The hypothesis measured by `m`, or with no measure (null). */
export function withMeasuredBy(h: Hypothesis, m: HypothesisMeasuredBy | null): Hypothesis {
  const next = { ...h };
  if (m) next.measuredBy = m;
  else delete next.measuredBy;
  return next;
}

/** A measure in words, for a card, a step or the export: "Sign-ups (a metric)", "metric removed". */
export function measuredByText(
  m: HypothesisMeasuredBy | undefined,
  sources: ValueCheckSources
): string | null {
  if (!m) return null;
  if (m.kind === "words") return m.note?.trim() || null;
  const measure = measureOf(m, sources);
  if (measure === "missing") return m.kind === "metric" ? "metric removed" : "key result removed";
  if (!measure) return null;
  return `${measure.name} (${measure.kind === "metric" ? "a product metric" : "a key result"})`;
}

/* ── "Use the A/B result" ────────────────────────────────────────────── */

/** A rate or a change as a percentage: two decimals, and a low one's own (0.034%, never 0.03%), as its sentence. */
const ratePct = (rate: number, digits: number) => {
  const f = 10 ** Math.max(2, digits);
  return Math.round(rate * 100 * f) / f;
};
const points = (n: number) => `${n} ${Math.abs(n) === 1 ? "point" : "points"}`;

/**
 * The test's result read the way its hypothesis wants the rate to move: a
 * plan saved before it could say "fall" takes the "%" target's direction,
 * so a drop-off that went up never reads as "better".
 */
export function resultFor(h: Pick<Hypothesis, "target">, test: AbTest): ResultReading | null {
  const direction = test.plan.direction ?? (inPercent(h) ? h.target?.direction : undefined);
  const plan = direction === "decrease" ? { ...test.plan, direction } : test.plan;
  return testSummary({ ...test, plan }).result;
}

export interface AbComparison {
  /** What B against A says about the target; null when it doesn't settle it. */
  verdict: "validated" | "invalidated" | null;
  /** B against A in points, in the direction the target wants: positive is better. */
  gain: number;
  /** The gain's interval, at the test's own level. */
  gainInterval: [number, number];
  /** The points wanted: from where the rate stood to the target. */
  wanted: number;
  /** The comparison in words, with why there is no verdict when there isn't one. */
  reading: string;
}

/**
 * What a hypothesis's A/B test says about its "%" target, from B against A:
 * both ran at the same time, so a good or a bad season moves them alike,
 * while B's own rate against a baseline from before the test doesn't tell
 * the change from the season. The gain wanted is the distance from where
 * the rate stood (the target's baseline, or the plan's) to the target.
 *   validated:   B did better, by at least the gain wanted;
 *   invalidated: the whole interval is below the gain wanted;
 *   otherwise    no verdict, and the reading says why.
 * Null without a "%" target, a result that can be read (its split as
 * planned, its sample in) or a distance to go.
 */
export function abComparison(h: Pick<Hypothesis, "target">, test: AbTest): AbComparison | null {
  const t = h.target;
  if (!t || !inPercent(h) || !Number.isFinite(t.value)) return null;
  const result = resultFor(h, test);
  if (!result || result.held !== null || !result.early.met) return null;
  const from =
    typeof t.baseline === "number" && Number.isFinite(t.baseline)
      ? t.baseline
      : test.plan.baseline * 100;
  const way = (t.direction === "decrease" ? from - t.value : t.value - from) / 100;
  // One rounding for the gain and the wanted one, fine enough for both.
  const digits = Math.max(
    resultDigits(result.analysis),
    digitsFor([from / 100, t.value / 100], way)
  );
  const wanted = ratePct(way, digits);
  if (!(wanted > 0)) return null;
  const { gain, interval } = gainOf(result.analysis, t.direction);
  const g = ratePct(gain, digits);
  const [lo, hi] = [ratePct(interval[0], digits), ratePct(interval[1], digits)];
  const base = { gain: g, gainInterval: [lo, hi] as [number, number], wanted };
  switch (readGain({ gain, interval }, wanted / 100)) {
    case "met":
      break;
    case "maybe":
      if (g >= wanted) break;
      return {
        ...base,
        verdict: null,
        reading: `B did better than A by ${points(g)}, less than the ${wanted} wanted, but ${wanted} is still possible: no suggested verdict.`,
      };
    case "possible":
      return {
        ...base,
        verdict: null,
        reading: `No clear difference between A and B, and the ${points(wanted)} wanted ${wanted === 1 ? "is" : "are"} still possible: no suggested verdict.`,
      };
    case "smaller":
      return {
        ...base,
        verdict: "invalidated",
        reading: `B did better than A by ${points(g)}, less than the ${wanted} wanted.`,
      };
    default:
      return {
        ...base,
        verdict: "invalidated",
        reading:
          hi < 0
            ? `B did worse than A by ${points(Math.abs(g))}, where ${points(wanted)} better ${wanted === 1 ? "was" : "were"} wanted.`
            : `At most, B did better than A by ${points(hi)}, less than the ${wanted} wanted.`,
      };
  }
  return {
    ...base,
    verdict: "validated",
    reading: `B did better than A by ${points(g)}, and ${wanted} ${wanted === 1 ? "was" : "were"} wanted.`,
  };
}

/** The comparison with the verdict it suggests: "B did better than A by 2 points, and 1.5 were wanted. Suggested verdict: validated." */
export const abComparisonText = (c: AbComparison) =>
  c.verdict ? `${c.reading} Suggested verdict: ${c.verdict}.` : c.reading;

/** B's measured rate as a result takes it: "12.5" for 12.5%. */
const rateOfB = ({ analysis }: ResultReading) => ratePct(analysis.b.rate, resultDigits(analysis));

/**
 * Whether the measured result is the linked test's own number and the test
 * doesn't bear it out: B's 12.5% against "at least 12%" when A ran at 14%,
 * or a test that can't be read at all (its split off, its sample not in).
 * What the test says then stands, not the number.
 */
export function abOverrules(h: Hypothesis, test: AbTest): boolean {
  const own = suggestVerdict(h);
  if (!own || !inPercent(h)) return false;
  const result = resultFor(h, test);
  // The number as "Use the A/B result" saves it, or as it once did: two decimals for any rate.
  if (!result || ![rateOfB(result), ratePct(result.analysis.b.rate, 2)].includes(h.actual ?? NaN)) {
    return false;
  }
  if (result.held !== null) return true;
  const c = abComparison(h, test);
  return c !== null && c.verdict !== own.verdict;
}

/**
 * The linked A/B test whose word counts: the newest that can be read (its
 * split as planned, its sample in), else the newest with counts, else the
 * newest. A follow-up with its first visitors doesn't speak over the full
 * test before it.
 */
export function testToRead(
  h: Pick<Hypothesis, "id" | "target">,
  tests: readonly AbTest[] | undefined
): AbTest | undefined {
  return (
    testsOfHypothesis(tests, h.id).find((t) => resultFor(h, t)?.held === null) ??
    testForHypothesis(tests, h.id)
  );
}

export interface HypothesisSuggestion {
  /** The measured result against the target; null without one, or when the test overrules it. */
  own: VerdictSuggestion | null;
  /** What B against A says about the target; null without a test that can say. */
  compared: AbComparison | null;
  /** An earlier linked test that gives the other verdict; null when none does. */
  earlier: { test: AbTest; verdict: "validated" | "invalidated"; text: string } | null;
  /** The two in words, or why the test's own number gives no verdict; null with neither. */
  text: string | null;
}

/**
 * The verdict a hypothesis's numbers suggest, with its linked A/B test read
 * beside them. One reading for the card, the export, the CSV, the AI prompt
 * and the agent: they used to judge B's rate alone, so a B that lost to A
 * was "validated" in all but the card. With several tests the measured
 * result may be an earlier one's number, and what that test says about it
 * stands; an earlier test that disagrees is named.
 */
export function readSuggestion(
  h: Hypothesis,
  tests: readonly AbTest[] | undefined
): HypothesisSuggestion {
  const test = testToRead(h, tests);
  if (!test) {
    return { own: suggestVerdict(h), compared: null, earlier: null, text: suggestionText(h) };
  }
  const compared = abComparison(h, test);
  const linked = testsOfHypothesis(tests, h.id);
  const overruling = linked.find((t) => abOverrules(h, t));
  const own = overruling ? null : suggestVerdict(h);
  const earlier = earlierVerdict(h, linked, test, compared?.verdict ?? own?.verdict ?? null);
  const said = [
    own ? suggestionText(h) : null,
    compared && compared.verdict !== own?.verdict ? abComparisonText(compared) : null,
  ].filter(Boolean);
  if (said.length === 0 && overruling) {
    said.push((resultFor(h, overruling)?.verdict ?? "").replace(/\.?$/, "."));
  }
  if (earlier) said.push(earlier.text);
  return { own, compared, earlier, text: said.join(" ") || null };
}

/** The newest of the other linked tests whose verdict isn't `verdict`, in words. */
function earlierVerdict(
  h: Hypothesis,
  linked: readonly AbTest[],
  test: AbTest,
  verdict: "validated" | "invalidated" | null
): HypothesisSuggestion["earlier"] {
  for (const t of linked) {
    const c = t === test ? null : abComparison(h, t);
    if (!c?.verdict || c.verdict === verdict) continue;
    const name = cut(t.name, 60) || "Untitled";
    return {
      test: t,
      verdict: c.verdict,
      text: `An earlier test, “${name}”, says ${c.verdict}: ${c.reading}`,
    };
  }
  return null;
}

export type AbResultUpdate =
  | {
      ok: true;
      next: Hypothesis;
      /** "A/B test “name”: B converted better than A by …. B 11.98% against A 10%." (below the plan, "…: Too early to call: …. So far: …"). */
      sentence: string;
      /** Whether the measured result was set (B's rate in %). */
      actualSet: boolean;
      /** What the test says about the target; null when it can't say. */
      comparison: AbComparison | null;
    }
  | { ok: false; reason: "no_result" | "split" | "already_used" | "too_long" };

/**
 * The hypothesis with its A/B test's result: the result sentence and both
 * rates added to what we learned (on their own line, once), and B's rate ×
 * 100 as the measured result only when the comparison gives a verdict and
 * the target reads that rate the same way, so a card never says "Target
 * met" over a B that lost. Below the planned sample the line starts "Too
 * early to call: …. So far:", as the page reads it, so an early peek's
 * "significant" never stands as a result. A test whose split is off gives
 * nothing to use. It never sets the status.
 */
export function abResultUpdate(h: Hypothesis, test: AbTest): AbResultUpdate {
  const result = resultFor(h, test);
  if (!result) return { ok: false, reason: "no_result" };
  if (result.held === "split") return { ok: false, reason: "split" };
  const reading =
    result.held === "early"
      ? `${tooEarlyText(result.early)}. So far: ${result.sentence}`
      : result.sentence;
  const line = `A/B test “${cut(test.name, 120) || "Untitled"}”: ${reading}`;
  const rateA = ratePct(result.analysis.a.rate, resultDigits(result.analysis));
  const sentence = `${line} B ${rateOfB(result)}% against A ${rateA}%.`;
  const prev = (h.outcome ?? "").trim();
  // The line alone, as it was written before it carried the rates, counts too.
  if (prev.includes(line)) return { ok: false, reason: "already_used" };
  const outcome = prev ? `${prev}\n${sentence}` : sentence;
  if (outcome.length > HYPOTHESIS_TEXT_MAX) return { ok: false, reason: "too_long" };
  const comparison = abComparison(h, test);
  const next: Hypothesis = { ...h, outcome };
  const measured = { ...next, actual: rateOfB(result) };
  const agrees =
    comparison !== null &&
    comparison.verdict !== null &&
    suggestVerdict(measured)?.verdict === comparison.verdict;
  return {
    ok: true,
    next: agrees ? measured : next,
    sentence,
    actualSet: agrees,
    comparison,
  };
}

const linesOf = (text: string | undefined) => (text ?? "").split("\n");

/**
 * Undo of a recorded result (a metric read, or the A/B result used) on the
 * row as it is `now`: `prev` before it, `saved` after. A verdict or a target
 * set since stays, and "What we learned" written on since loses only the
 * lines the result added.
 */
export function resultPutBack(now: Hypothesis, prev: Hypothesis, saved: Hypothesis): Hypothesis {
  const next: Hypothesis = { ...putBack(now, prev, saved) };
  if (now.outcome !== saved.outcome && prev.outcome !== saved.outcome) {
    const left = putBackList(
      linesOf(now.outcome),
      linesOf(prev.outcome),
      linesOf(saved.outcome),
      (line) => line.trim()
    )
      .join("\n")
      .trim();
    if (left) next.outcome = left;
    else delete next.outcome;
  }
  return next;
}

/** Why "Use the A/B result" did nothing, in the page's words. */
export const AB_RESULT_REASON: Record<
  "no_result" | "split" | "already_used" | "too_long" | "no_test",
  string
> = {
  no_test: "No A/B test is linked to it.",
  no_result: "Its A/B test has no counts yet.",
  split: "Its A/B test's visitors didn't split as planned: find the cause before using the result.",
  already_used: "Its A/B result is in “What we learned” already.",
  too_long: "“What we learned” is too long to add the result: shorten it first.",
};

/* ── The summary ─────────────────────────────────────────────────────── */

export interface ValueSummary extends ValidationRate {
  total: number;
  due: number;
}

/**
 * How the value checks stand, over the rows given (the page passes the
 * rows its rate counts; examples count only with `includeExamples`).
 */
export function valueSummary(
  rows: readonly Hypothesis[],
  today: string,
  { includeExamples = false }: { includeExamples?: boolean } = {}
): ValueSummary {
  const checks = rows.filter((h) => isValueCheck(h) && (includeExamples || !isExampleId(h.id)));
  return {
    ...validationRate(checks, { includeExamples: true }),
    total: checks.length,
    due: checks.filter((h) => isDue(h, today)).length,
  };
}

/**
 * "Value validated: 2 of 3 decisive (67%)", or, with nothing decisive,
 * "… no check has a decisive result yet (1 open, 1 inconclusive)", naming
 * only the parts there are: an inconclusive check has a result, just not
 * one that says yes or no.
 */
export function valueSummaryText(s: ValueSummary): string {
  if (s.rate === null) {
    const parts = [
      s.open > 0 ? `${s.open} open` : "",
      s.inconclusive > 0 ? `${s.inconclusive} inconclusive` : "",
    ].filter(Boolean);
    const tail = parts.length > 0 ? ` (${parts.join(", ")})` : "";
    return `Value validated: no check has a decisive result yet${tail}`;
  }
  return `Value validated: ${s.validated} of ${s.decisive} decisive (${Math.round(s.rate * 100)}%)`;
}

/** A check's shipped line: "Shipped “Onboarding checklist” on 2026-10-20 · check on 2026-11-19". */
export function shippedText(h: Pick<Hypothesis, "shipped" | "checkOn">): string | null {
  if (!h.shipped) return null;
  const on = isDay(h.shipped.doneAt) ? ` on ${h.shipped.doneAt}` : "";
  const check = h.checkOn ? ` · check on ${h.checkOn}` : "";
  return `Shipped “${h.shipped.title || "untitled"}”${on}${check}`;
}

/** The measured value a reading gives, in the hypothesis's unit: "14%". */
export const readingText = (value: number, unit?: string) => formatMetric(value, unit);
