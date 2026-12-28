/**
 * The A/B Calculator page's own reading: the details form of a saved test
 * and its check, the `?hypothesis=` link that opens a new plan for a
 * hypothesis, and how a test's hypothesis and metric read on its card.
 * Every number comes from lib/experiments; this file only arranges it.
 */

import type {
  AbTest,
  AbTestStatus,
  Hypothesis,
  MetricDirection,
  ProductMetric,
} from "@/lib/stores/workspace-types";
import { AB_TEST_STATUSES, TOOL_TEXT_MAX } from "@/lib/stores/workspace-types";
import {
  countsDraftFrom,
  emptyPlanDraft,
  planDraftFrom,
  type CountsDraft,
  type PlanDraft,
} from "@/lib/experiments/model";
import type { FormErrors, Validation } from "@/lib/utils/form";

/** A saved test's details, as typed. */
export interface DetailsDraft {
  name: string;
  question: string;
  metricName: string;
  /** A product metric's id, or "". */
  metricId: string;
  /** A hypothesis's id, or "". */
  hypothesisId: string;
  status: AbTestStatus;
}

export type DetailsField = keyof DetailsDraft;

export interface DetailsValues {
  name: string;
  question: string | undefined;
  metricName: string | undefined;
  metricId: string | undefined;
  hypothesisId: string | undefined;
  status: AbTestStatus;
}

export const emptyDetailsDraft = (): DetailsDraft => ({
  name: "",
  question: "",
  metricName: "",
  metricId: "",
  hypothesisId: "",
  status: "planned",
});

/* ── The open test's forms ───────────────────────────────────────────── */

/** The calculator's three forms. */
export interface CalculatorForms {
  plan: PlanDraft;
  counts: CountsDraft;
  details: DetailsDraft;
}

/** What the forms were filled from: the test as stored, and the words they held then. */
export interface FormsBase {
  stored: CalculatorForms;
  typed: CalculatorForms;
}

/** The forms for a stored test. */
export const formsFrom = (t: AbTest): CalculatorForms => ({
  plan: planDraftFrom(t.plan),
  counts: countsDraftFrom(t.variants),
  details: {
    name: t.name,
    question: t.question ?? "",
    metricName: t.metricName ?? "",
    metricId: t.metricId ?? "",
    hypothesisId: t.hypothesisId ?? "",
    status: t.status,
  },
});

/**
 * One form after its test changed elsewhere (another tab, the assistant):
 * a field nobody typed in takes the stored value, a typed one is kept.
 * Fields in `together` mean something only as a set (a change of 2 is 2% or
 * 2 points), so one typed in keeps them all.
 */
function followField<D extends object>(
  now: D,
  base: { stored: D; typed: D },
  stored: D,
  together: readonly (keyof D)[]
): { now: D; typed: D } {
  const next = { ...now };
  const typed = { ...base.typed };
  for (const key of Object.keys(stored) as (keyof D)[]) {
    if (now[key] === stored[key]) {
      typed[key] = stored[key];
      continue;
    }
    const set = together.includes(key) ? together : [key];
    if (set.some((k) => now[k] !== base.typed[k])) continue;
    if (stored[key] === base.stored[key]) continue;
    next[key] = stored[key];
    typed[key] = stored[key];
  }
  return { now: next, typed };
}

/** The open test's forms after the test changed elsewhere, and what they now stand on. */
export function followStored(
  now: CalculatorForms,
  base: FormsBase,
  t: AbTest
): { forms: CalculatorForms; base: FormsBase } {
  const stored = formsFrom(t);
  const of = <K extends keyof CalculatorForms>(
    key: K,
    together: readonly (keyof CalculatorForms[K])[]
  ) =>
    followField<CalculatorForms[K]>(
      now[key],
      { stored: base.stored[key], typed: base.typed[key] },
      stored[key],
      together
    );
  const plan = of("plan", ["mde", "mdeMode"]);
  const counts = of("counts", ["aVisitors", "aConversions", "bVisitors", "bConversions"]);
  const details = of("details", []);
  return {
    forms: { plan: plan.now, counts: counts.now, details: details.now },
    base: { stored, typed: { plan: plan.typed, counts: counts.typed, details: details.typed } },
  };
}

/** Check the details: a name, and each text within the workspace's caps. */
export function validateDetails(d: DetailsDraft): Validation<DetailsValues, DetailsField> {
  const errors: FormErrors<DetailsField> = {};
  const name = d.name.trim();
  const question = d.question.trim();
  const metricName = d.metricName.trim();
  if (!name) errors.name = "Name the test, e.g. “Shorter sign-up form”.";
  else if (name.length > TOOL_TEXT_MAX.short) {
    errors.name = `Keep it to ${TOOL_TEXT_MAX.short} characters or fewer.`;
  }
  if (question.length > TOOL_TEXT_MAX.text) {
    errors.question = `Keep it to ${TOOL_TEXT_MAX.text} characters or fewer.`;
  }
  if (metricName.length > TOOL_TEXT_MAX.short) {
    errors.metricName = `Keep it to ${TOOL_TEXT_MAX.short} characters or fewer.`;
  }
  if (!(AB_TEST_STATUSES as readonly string[]).includes(d.status)) errors.status = "Pick a status.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: {
      name,
      question: question || undefined,
      metricName: metricName || undefined,
      metricId: d.metricId || undefined,
      hypothesisId: d.hypothesisId || undefined,
      status: d.status,
    },
  };
}

/** The hypothesis a `?hypothesis=<id>` link names, or null. */
export function readHypothesisParam(search: URLSearchParams): string | null {
  const id = search.get("hypothesis")?.trim();
  return id ? id : null;
}

const cut = (s: string | undefined, max: number) =>
  (s ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/**
 * Which way the hypothesis (first) or the metric a test is linked to says
 * its rate should move, when that is a "%" of its own; null when neither
 * says.
 */
export function linkedDirection(
  link: { hypothesisId?: string; metricId?: string },
  hypotheses: readonly Hypothesis[],
  metrics: readonly ProductMetric[]
): { direction: MetricDirection; from: "hypothesis" | "metric" } | null {
  const t = link.hypothesisId
    ? hypotheses.find((h) => h.id === link.hypothesisId)?.target
    : undefined;
  if (t?.unit?.trim() === "%") return { direction: t.direction, from: "hypothesis" };
  const m = link.metricId ? metrics.find((x) => x.id === link.metricId) : undefined;
  return m?.unit?.trim() === "%" ? { direction: m.direction, from: "metric" } : null;
}

/**
 * A saved test read the other way from its hypothesis or metric: "Its
 * hypothesis wants this rate to fall, and the plan reads a rise as better."
 * Null when they agree or nothing says.
 */
export function directionNote(
  t: Pick<AbTest, "plan" | "hypothesisId" | "metricId">,
  hypotheses: readonly Hypothesis[],
  metrics: readonly ProductMetric[]
): string | null {
  const linked = linkedDirection(t, hypotheses, metrics);
  if (!linked || linked.direction === (t.plan.direction ?? "increase")) return null;
  const [wants, reads, set] =
    linked.direction === "decrease" ? ["fall", "rise", "Fall"] : ["rise", "fall", "Rise"];
  return `Its ${linked.from} wants this rate to ${wants}, but the plan reads a ${reads} as better. Open it and set “The rate should” to ${set}.`;
}

/**
 * A new plan for a hypothesis: named after what it believes, linked to it,
 * and, when its target is in "%", starting from its baseline (a target
 * baseline of 9 with unit "%" is a current rate of 9%) and moving the way
 * the target does.
 */
export function planForHypothesis(h: Hypothesis): { plan: PlanDraft; details: DetailsDraft } {
  const plan = emptyPlanDraft();
  const t = h.target;
  if (t?.unit?.trim() === "%") plan.direction = t.direction;
  if (
    t?.unit?.trim() === "%" &&
    typeof t.baseline === "number" &&
    Number.isFinite(t.baseline) &&
    t.baseline > 0 &&
    t.baseline < 100
  ) {
    plan.baselinePct = String(t.baseline);
  }
  return {
    plan,
    details: {
      ...emptyDetailsDraft(),
      name: cut(h.believe, TOOL_TEXT_MAX.short) || "A/B test",
      metricName: cut(h.successMetric, TOOL_TEXT_MAX.short),
      hypothesisId: h.id,
    },
  };
}

/** How a test's hypothesis reads on its card, its status read live. */
export function hypothesisLine(
  id: string | undefined,
  hypotheses: readonly Hypothesis[]
): { text: string; hypothesis: Hypothesis | null } | null {
  if (!id) return null;
  const h = hypotheses.find((x) => x.id === id) ?? null;
  if (!h) return { text: "Hypothesis removed", hypothesis: null };
  const status = h.status.charAt(0).toUpperCase() + h.status.slice(1);
  return {
    text: `Tests “${cut(h.believe, 80) || "Untitled hypothesis"}” · ${status}`,
    hypothesis: h,
  };
}

/** How a test's metric reads on its card: its name, or "metric removed". */
export function metricLine(
  id: string | undefined,
  name: string | undefined,
  metrics: readonly ProductMetric[]
): string | null {
  if (id) {
    const m = metrics.find((x) => x.id === id);
    return m ? m.name : `${name ? `${name}: ` : ""}metric removed`;
  }
  return name?.trim() || null;
}
