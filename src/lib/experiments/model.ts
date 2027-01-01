/**
 * The A/B Calculator's rules on top of the maths in ./ab: the plan and
 * count forms as typed (percentages in, fractions stored), a plan's size
 * and length, the early-look rule, and a saved test read as the page and
 * tool.ab_calculator read it.
 *
 * The early-look rule: below the planned sample (the smaller version
 * counts) the verdict reads "Too early to call", because reading a test
 * before its sample is in and stopping when it first looks good inflates
 * false wins. The numbers still show. With no plan, the verdict shows with
 * a note to decide the sample first next time.
 *
 * The split rule comes first: when A and B got further from the planned
 * split than chance would make it, something decided who was counted, and
 * more visitors don't repair that. The verdict then says not to read the
 * result, nothing names a winner, and no step or hand-off uses it.
 *
 * Pure and server-safe: no React, no store, no "use client" module.
 */

import type {
  AbDecision,
  AbTest,
  AbTestPlan,
  AbTestStatus,
  AbVariant,
} from "@/lib/stores/workspace-types";
import { isExampleId } from "@/lib/utils/example-id";
import { isBlank, parseNumber, type FormErrors, type Validation } from "@/lib/utils/form";
import {
  EVEN_SHARE,
  analyzeConversion,
  detectableEffect,
  differenceSentence,
  digitsFor,
  directionSign,
  gainOf,
  percentText,
  planDigits,
  pointsText,
  rateText,
  readGain,
  resultDigits,
  resultSentence,
  runLength,
  sampleSizes,
  treatmentRate,
  type ConversionAnalysis,
  type MdeMode,
  type RateDirection,
  type RunLength,
  type TestSided,
} from "./ab";
import { testCounts } from "./tests";

export * from "./tests";

/** The confidence levels a plan offers. */
export const PLAN_CONFIDENCES = [0.9, 0.95, 0.99] as const;
/** The power levels a plan offers. */
export const PLAN_POWERS = [0.8, 0.9] as const;
/** The most visitors or conversions a version takes, and the most visitors a day. */
export const COUNT_MAX = 1_000_000_000;
/** Past this many people a version, the plan says to pick a bigger effect. */
export const TOO_BIG_PER_VARIANT = 100_000_000;
/** A's planned share of the visitors: from 1% to 99%. */
export const SHARE_MIN = 0.01;
export const SHARE_MAX = 0.99;
/** The weeks the "smallest effect you could find" table runs over. */
export const EFFECT_WEEKS = [1, 2, 3, 4] as const;

export const STATUS_LABEL: Record<AbTestStatus, string> = {
  planned: "Planned",
  running: "Running",
  done: "Done",
};

export const DECISION_LABEL: Record<AbDecision, string> = {
  ship: "Ship B",
  keep: "Keep A",
  rerun: "Run it again",
};

/** The control and B, as every new test names them. */
export const VARIANT_IDS = ["a", "b"] as const;

const round = (n: number, digits = 10) => Math.round(n * 10 ** digits) / 10 ** digits;

/** "3,841": a whole number with thousands marks. */
export const countText = (n: number) => Math.round(n).toLocaleString("en-US");
/** "1 day", "1,200 days". */
export const countOf = (n: number, one: string) => `${countText(n)} ${n === 1 ? one : `${one}s`}`;

/* ── The plan form ───────────────────────────────────────────────────── */

/** The plan as typed: rates in percent, the change in percent or points. */
export interface PlanDraft {
  /** The current conversion rate, in percent ("10"). */
  baselinePct: string;
  /** The smallest change worth finding: percent of the baseline (relative) or points (absolute). */
  mde: string;
  mdeMode: MdeMode;
  confidence: number;
  power: number;
  sided: TestSided;
  /** Visitors a day, both versions together (optional). */
  dailyTraffic: string;
  /** Which way the rate should move. */
  direction: RateDirection;
  /** A's share of the visitors, in percent; "" for an even split. */
  shareAPct: string;
}

export type PlanField = keyof PlanDraft;

/** A blank plan: 95% confidence, 80% power, two-sided, a relative rise, an even split. */
export function emptyPlanDraft(): PlanDraft {
  return {
    baselinePct: "",
    mde: "",
    mdeMode: "relative",
    confidence: 0.95,
    power: 0.8,
    sided: "two",
    dailyTraffic: "",
    direction: "increase",
    shareAPct: "",
  };
}

/** The form for a stored plan. */
export function planDraftFrom(plan: AbTestPlan): PlanDraft {
  return {
    baselinePct: String(round(plan.baseline * 100, 6)),
    mde: String(round(plan.mde * 100, 6)),
    mdeMode: plan.mdeMode,
    confidence: plan.confidence,
    power: plan.power,
    sided: plan.sided,
    dailyTraffic:
      typeof plan.dailyTraffic === "number" && plan.dailyTraffic > 0
        ? String(plan.dailyTraffic)
        : "",
    direction: plan.direction ?? "increase",
    shareAPct: isUneven(plan) ? String(round(plan.shareA * 100, 6)) : "",
  };
}

/** Whether a plan splits its visitors any way but evenly. */
export const isUneven = <P extends { shareA?: number }>(plan: P): plan is P & { shareA: number } =>
  typeof plan.shareA === "number" && plan.shareA !== EVEN_SHARE;

/** A whole number as people type it: "3,841", " 10 ". */
const typedNumber = (raw: string) => parseNumber(raw.replace(/[\s_%]/g, ""));

/**
 * A rate or a change as people type it: "2.5", "12 %", and "2,5" from a
 * phone whose decimal key is a comma, so it reads 2.5, never 25. A lone
 * comma is the decimal point; a comma next to a point, or a second one,
 * doesn't read as a number.
 */
const typedRate = (raw: string) => {
  const s = raw.replace(/[\s_%]/g, "");
  return parseNumber(/^[^.,]*,[^.,]*$/.test(s) ? s.replace(",", ".") : s);
};

/**
 * Check the plan form. The current rate is above 0 and below 100%, the
 * change is above nothing and keeps B's rate above 0 and below 100%,
 * confidence and power are ones the page offers, visitors a day (optional)
 * are a whole number, and A's share (optional) is from 1 to 99%. Rates are
 * stored as fractions; a rise and an even split aren't stored, so a plan
 * without them reads as it always has.
 */
export function validatePlan(d: PlanDraft): Validation<AbTestPlan, PlanField> {
  const errors: FormErrors<PlanField> = {};
  const baselinePct = typedRate(d.baselinePct);
  const mde = typedRate(d.mde);
  if (baselinePct === undefined) errors.baselinePct = "Enter the current conversion rate.";
  else if (!Number.isFinite(baselinePct) || baselinePct <= 0 || baselinePct >= 100) {
    errors.baselinePct = "Enter a rate above 0 and below 100%.";
  }
  if (mde === undefined) errors.mde = "Enter the smallest change worth finding.";
  else if (!Number.isFinite(mde) || mde <= 0) errors.mde = "Enter a change above 0.";
  if (!(PLAN_CONFIDENCES as readonly number[]).includes(d.confidence)) {
    errors.confidence = "Pick 90, 95 or 99%.";
  }
  if (!(PLAN_POWERS as readonly number[]).includes(d.power)) errors.power = "Pick 80 or 90%.";
  if (d.mdeMode !== "relative" && d.mdeMode !== "absolute")
    errors.mdeMode = "Pick how to count it.";
  if (d.sided !== "two" && d.sided !== "one") errors.sided = "Pick one- or two-sided.";
  const traffic = typedNumber(d.dailyTraffic);
  if (traffic !== undefined) {
    if (!Number.isInteger(traffic) || traffic < 1 || traffic > COUNT_MAX) {
      errors.dailyTraffic = "Enter visitors a day as a whole number, or leave it blank.";
    }
  }
  if (d.direction !== "increase" && d.direction !== "decrease") {
    errors.direction = "Pick whether it should rise or fall.";
  }
  const share = typedRate(d.shareAPct);
  if (share !== undefined && !(share >= SHARE_MIN * 100 && share <= SHARE_MAX * 100)) {
    errors.shareAPct = "Enter a share from 1 to 99%, or leave it blank for an even split.";
  }
  if (!errors.baselinePct && !errors.mde && !errors.mdeMode) {
    const b = (baselinePct as number) / 100;
    const m = (mde as number) / 100;
    const p2 = treatmentRate({
      baseline: b,
      mde: m,
      mdeMode: d.mdeMode,
      direction: d.direction,
    });
    if (!(p2 < 1)) {
      errors.mde = "That takes B's rate to 100% or more: pick a smaller change.";
    } else if (!(round(p2) > 0)) {
      errors.mde = "That takes B's rate to 0% or below: pick a smaller change.";
    }
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: {
      baseline: round((baselinePct as number) / 100),
      mde: round((mde as number) / 100),
      mdeMode: d.mdeMode,
      confidence: d.confidence,
      power: d.power,
      sided: d.sided,
      ...(traffic !== undefined ? { dailyTraffic: traffic } : {}),
      ...(d.direction === "decrease" ? { direction: d.direction } : {}),
      ...(share !== undefined && share !== EVEN_SHARE * 100 ? { shareA: round(share / 100) } : {}),
    },
  };
}

/** The plan's choices a result is read by; none needs a rate or a change typed. */
export type ReadSettings = Pick<AbTestPlan, "confidence" | "sided" | "direction" | "shareA">;

/**
 * Those choices from the form, whatever else is still blank. A result used
 * to be read by them only once the whole plan checked out: somebody who
 * picked Fall and typed the counts of a finished test, without the current
 * rate, was told in green that more people dropping off "converted better".
 */
export function readSettings(d: PlanDraft): ReadSettings {
  const share = typedRate(d.shareAPct);
  const splits =
    share !== undefined &&
    share >= SHARE_MIN * 100 &&
    share <= SHARE_MAX * 100 &&
    share !== EVEN_SHARE * 100;
  return {
    confidence: (PLAN_CONFIDENCES as readonly number[]).includes(d.confidence)
      ? d.confidence
      : 0.95,
    sided: d.sided === "one" ? "one" : "two",
    ...(d.direction === "decrease" ? { direction: d.direction } : {}),
    ...(splits ? { shareA: round(share / 100) } : {}),
  };
}

/** A plan's answer: the people each version needs, the total and how long it runs. */
export interface PlanResult {
  /** B's rate if the change is real. */
  treatment: number;
  /** People each version needs; with an uneven split, the smaller version. */
  perVariant: number;
  /** What A and B each need, when the plan splits its visitors unevenly. */
  needs?: { a: number; b: number };
  total: number;
  /** Null without visitors a day. */
  run: RunLength | null;
  /** More than TOO_BIG_PER_VARIANT a version: pick a bigger effect. */
  tooBig: boolean;
}

/** The plan sized, or null when it can't be (a rate outside 0–100%). */
export function planResult(plan: AbTestPlan): PlanResult | null {
  let needs: { a: number; b: number };
  try {
    const sized = sampleSizes(plan);
    needs = { a: Math.ceil(sized.a), b: Math.ceil(sized.b) };
  } catch {
    return null;
  }
  const uneven = isUneven(plan);
  // At an even split the two are one number (a last digit of rounding aside).
  const perVariant = Math.min(needs.a, needs.b);
  const total = uneven ? needs.a + needs.b : perVariant * 2;
  return {
    treatment: treatmentRate(plan),
    perVariant,
    ...(uneven ? { needs } : {}),
    total,
    run: runLength(total, plan.dailyTraffic, 1),
    tooBig: Math.max(needs.a, needs.b) > TOO_BIG_PER_VARIANT,
  };
}

/** "3,841 a version", or "9,604 for A and 2,401 for B" with an uneven split; `people` names them. */
export function needText(p: PlanResult, people = false): string {
  const who = people ? " people" : "";
  return p.needs
    ? `${countText(p.needs.a)}${who} for A and ${countText(p.needs.b)} for B`
    : `${countText(p.perVariant)}${who} a version`;
}

/** "80/20": A's and B's shares of the visitors. */
export const splitText = (shareA: number) =>
  `${round(shareA * 100, 1)}/${round((1 - shareA) * 100, 1)}`;

/** One row of "the smallest effect you could find in N weeks". */
export interface EffectRow {
  weeks: number;
  /** Half of the visitors: each version's at an even split. */
  perVariant: number;
  /** In points, a fraction (0.02 is 2 points; a fall is negative); null when no change is findable. */
  absolute: number | null;
  /** As a share of the baseline (0.2 is +20%, −0.2 a fall); null with absolute. */
  relative: number | null;
}

/** The smallest effect the daily traffic could find in 1 to 4 weeks; [] without traffic. */
export function effectTable(plan: AbTestPlan): EffectRow[] {
  const daily = plan.dailyTraffic;
  if (!(typeof daily === "number" && daily > 0)) return [];
  return EFFECT_WEEKS.map((weeks) => {
    const perVariant = Math.floor((daily * 7 * weeks) / 2);
    const size = detectableEffect(plan.baseline, perVariant, plan);
    const absolute = size === null ? null : directionSign(plan.direction) * size;
    return {
      weeks,
      perVariant,
      absolute,
      relative: absolute === null ? null : absolute / plan.baseline,
    };
  });
}

/* ── The counts form ─────────────────────────────────────────────────── */

export interface CountsDraft {
  aVisitors: string;
  aConversions: string;
  bVisitors: string;
  bConversions: string;
}

export type CountsField = keyof CountsDraft;

export interface CountsValues {
  a: { visitors: number; conversions: number };
  b: { visitors: number; conversions: number };
}

export const emptyCountsDraft = (): CountsDraft => ({
  aVisitors: "",
  aConversions: "",
  bVisitors: "",
  bConversions: "",
});

/** The form for a stored test's counts ("" while a version has no visitors yet). */
export function countsDraftFrom(variants: readonly AbVariant[] | undefined): CountsDraft {
  const [a, b] = variants ?? [];
  const text = (v: AbVariant | undefined, key: "visitors" | "conversions") =>
    v && v.visitors > 0 ? String(v[key]) : "";
  return {
    aVisitors: text(a, "visitors"),
    aConversions: text(a, "conversions"),
    bVisitors: text(b, "visitors"),
    bConversions: text(b, "conversions"),
  };
}

/** Whether the counts form holds anything at all. */
export const countsTyped = (d: CountsDraft) =>
  !isBlank(d.aVisitors) ||
  !isBlank(d.aConversions) ||
  !isBlank(d.bVisitors) ||
  !isBlank(d.bConversions);

/**
 * Check the counts: whole numbers up to COUNT_MAX, at least one visitor a
 * version, conversions at most the visitors.
 */
export function validateCounts(d: CountsDraft): Validation<CountsValues, CountsField> {
  const errors: FormErrors<CountsField> = {};
  const read = (key: CountsField, visitors: boolean): number | undefined => {
    const n = typedNumber(d[key]);
    if (n === undefined) {
      errors[key] = visitors ? "Enter the visitors." : "Enter the conversions.";
      return undefined;
    }
    if (!Number.isInteger(n) || n < 0 || n > COUNT_MAX) {
      errors[key] = "Enter a whole number.";
      return undefined;
    }
    if (visitors && n < 1) {
      errors[key] = "Enter at least one visitor.";
      return undefined;
    }
    return n;
  };
  const av = read("aVisitors", true);
  const ac = read("aConversions", false);
  const bv = read("bVisitors", true);
  const bc = read("bConversions", false);
  if (av !== undefined && ac !== undefined && ac > av) {
    errors.aConversions = "Can't be more than A's visitors.";
  }
  if (bv !== undefined && bc !== undefined && bc > bv) {
    errors.bConversions = "Can't be more than B's visitors.";
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: {
      a: { visitors: av as number, conversions: ac as number },
      b: { visitors: bv as number, conversions: bc as number },
    },
  };
}

/* ── Reading a result ────────────────────────────────────────────────── */

export interface EarlyLook {
  /** People a version the plan needs; null with no plan (or one that can't be sized). */
  planned: number | null;
  /** The smaller version's visitors: the one that decides. */
  smaller: number;
  /** The plan's sample is in. */
  met: boolean;
  /** With an uneven split: the version furthest from its own sample, which `planned` and `smaller` count. */
  version?: "A" | "B";
}

/**
 * Whether the planned sample is in: the smaller version counts, or, when
 * the plan splits its visitors unevenly, the version furthest from its own.
 */
export function earlyLook(
  plan: AbTestPlan | null | undefined,
  counts: CountsValues | null
): EarlyLook {
  const sized = plan ? planResult(plan) : null;
  const needs = sized?.needs;
  if (needs) {
    const a = counts?.a.visitors ?? 0;
    const b = counts?.b.visitors ?? 0;
    const version = a / needs.a <= b / needs.b ? "A" : "B";
    return {
      planned: version === "A" ? needs.a : needs.b,
      smaller: version === "A" ? a : b,
      met: a >= needs.a && b >= needs.b,
      version,
    };
  }
  const smaller = counts ? Math.min(counts.a.visitors, counts.b.visitors) : 0;
  const planned = sized?.perVariant ?? null;
  return { planned, smaller, met: planned !== null && smaller >= planned };
}

/** "Too early to call: 3,100 of 3,841 per variant", or "… B has 2,000 of the 2,401 it needs". */
export const tooEarlyText = (e: EarlyLook) =>
  e.version
    ? `Too early to call: ${e.version} has ${countText(e.smaller)} of the ${countText(e.planned ?? 0)} it needs`
    : `Too early to call: ${countText(e.smaller)} of ${countText(e.planned ?? 0)} per variant`;

export const NO_PLAN_NOTE = "Decide the sample before you start next time.";

/** What to do about a failed split check, for a page to show under the verdict. */
export const SPLIT_HELP =
  "If A was meant to get more or fewer people than B, set A's share in the plan. Otherwise look for the cause: a version that started later, loses people on a redirect, or counts them differently.";

/**
 * "Don't read this result yet: 5,000 against 4,500 visitors is further from
 * an even split than chance would make it. Find the cause, then run it again."
 */
export function splitHeldText(
  counts: CountsValues,
  plan: Pick<AbTestPlan, "shareA"> | null | undefined
): string {
  const planned = plan && isUneven(plan) ? `the planned ${splitText(plan.shareA)}` : "an even";
  return `Don't read this result yet: ${countText(counts.a.visitors)} against ${countText(counts.b.visitors)} visitors is further from ${planned} split than chance would make it. Find the cause, then run it again.`;
}

export interface ResultReading {
  analysis: ConversionAnalysis;
  early: EarlyLook;
  /** Why the result can't be read yet: the split check failed, or the sample isn't in. Null when it can. */
  held: "split" | "early" | "sparse" | null;
  /** The result sentence; "Don't read this result yet: …" when the split check failed, else "Too early to call: …" below the planned sample. */
  verdict: string;
  /** The result sentence (it shows even when it is too early); only the difference when the split check failed. */
  sentence: string;
  /** The result against the smallest change the plan looks for, when that adds something. */
  againstPlan: string | null;
  /** With no plan: decide the sample first next time. */
  note: string | null;
  /** The split check failed: the verdict, for a reader that looks here. */
  splitWarning: string | null;
  /** The planned split ("80/20") when it isn't even. */
  unevenPlan: string | null;
}

/**
 * The result against the smallest change the plan was made to find (a
 * relative one taken from A's measured rate): real but smaller, ruled out,
 * still possible, or better though it may be smaller. It says that the
 * number is the plan's, and of what: a hypothesis tied to the test can ask
 * for another. Null when it adds nothing: all of the interval is past the
 * change, or B did worse.
 */
export function againstPlanText(r: ConversionAnalysis, plan: AbTestPlan): string | null {
  const size = plan.mdeMode === "relative" ? r.a.rate * plan.mde : plan.mde;
  if (r.sparse || !(size > 0) || r.outcome === "worse") return null;
  // The decimals the rate and the change are shown with beside it: "+2.0", and "+0.04" for a low rate.
  const relative = plan.mdeMode === "relative";
  const rd = resultDigits(r);
  const digits = relative ? Math.max(rd, digitsFor([], size)) : planDigits(plan);
  const rate = rd > 1 ? rateText(r.a.rate, rd) : percentText(r.a.rate);
  const of = relative ? ` (${percentText(plan.mde)} of A's ${rate})` : "";
  const wanted = `${pointsText(directionSign(plan.direction) * size, digits)} points the plan looks for${of}`;
  switch (readGain(gainOf(r), size)) {
    case "smaller":
      return `Real, but smaller than the ${wanted}.`;
    case "ruled_out":
      return `The ${wanted} are ruled out.`;
    case "possible":
      return `The ${wanted} are still possible: this test can't rule them in or out.`;
    case "maybe":
      return `Better, though it may be less than the ${wanted}.`;
    default:
      return null;
  }
}

/**
 * The result as the page reads it, at the plan's confidence, sides,
 * direction and split, or at `settings` while the plan isn't complete (95%
 * two-sided, a rise and an even split without either). Null without counts.
 */
export function readResult(
  plan: AbTestPlan | null | undefined,
  counts: CountsValues | null,
  settings?: ReadSettings
): ResultReading | null {
  if (!counts) return null;
  const by: Partial<ReadSettings> = plan ?? settings ?? {};
  const analysis = analyzeConversion(counts.a, counts.b, {
    confidence: by.confidence ?? 0.95,
    sided: by.sided ?? "two",
    direction: by.direction,
    shareA: by.shareA,
  });
  const early = earlyLook(plan, counts);
  // The split first: more visitors don't repair a broken one.
  const held = analysis.split.flagged
    ? "split"
    : early.planned !== null && !early.met
      ? "early"
      : analysis.sparse
        ? "sparse"
        : null;
  const splitWarning = held === "split" ? splitHeldText(counts, by) : null;
  const sentence = splitWarning ? differenceSentence(analysis) : resultSentence(analysis);
  return {
    analysis,
    early,
    held,
    verdict: splitWarning ?? (held === "early" ? tooEarlyText(early) : sentence),
    sentence,
    againstPlan:
      held === null && plan && early.planned !== null ? againstPlanText(analysis, plan) : null,
    note: plan && early.planned !== null ? null : NO_PLAN_NOTE,
    splitWarning,
    unevenPlan: isUneven(by) ? splitText(by.shareA) : null,
  };
}

/* ── A saved test ────────────────────────────────────────────────────── */

/** The two versions with these counts, keeping their ids and names. */
export function withCounts(
  variants: readonly AbVariant[] | undefined,
  counts: CountsValues | null
): AbVariant[] {
  const [a, b] = variants ?? [];
  const version = (v: AbVariant | undefined, id: string, name: string, c?: CountsValues["a"]) => ({
    id: v?.id ?? id,
    name: v?.name ?? name,
    visitors: c?.visitors ?? 0,
    conversions: c?.conversions ?? 0,
  });
  return [version(a, VARIANT_IDS[0], "A", counts?.a), version(b, VARIANT_IDS[1], "B", counts?.b)];
}

/** A saved test as the page and tool.ab_calculator read it. */
export interface TestSummary {
  plan: PlanResult | null;
  counts: CountsValues | null;
  result: ResultReading | null;
}

export function testSummary(t: AbTest): TestSummary {
  const counts = testCounts(t);
  let result: ResultReading | null = null;
  try {
    result = readResult(t.plan, counts);
  } catch {
    result = null;
  }
  return { plan: t.plan ? planResult(t.plan) : null, counts, result };
}

/** Whether a test's result can be used: its counts in, the plan's sample met and its split as planned. */
export const resultReady = (s: TestSummary) =>
  Boolean(s.result && s.result.held === null && s.result.early.met);

/** The team's own tests, or the example's while there are none. */
export function countedTests(list: readonly AbTest[]): { tests: AbTest[]; example: boolean } {
  const real = list.filter((t) => !isExampleId(t.id));
  if (real.length > 0 || list.length === 0) return { tests: real, example: false };
  return { tests: [...list], example: true };
}
