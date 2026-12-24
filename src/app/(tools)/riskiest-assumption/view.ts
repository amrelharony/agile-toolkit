/**
 * The Riskiest Assumption page's reading of the canvas: the ranking, the
 * not-rated and tested lists, the matrix, the counts and the verdict, all
 * from lib/assumptions (rankAssumptions, quadrantOf, testResultOf), the
 * functions tool.riskiest_assumption calls, so the page and an agent pick
 * the same assumption to test first.
 */

import type { Assumption, AssumptionStatus, Hypothesis } from "@/lib/stores/workspace-types";
import {
  quadrantOf,
  rankAssumptions,
  ratingOf,
  testResultOf,
  type Quadrant,
  type RankedAssumption,
} from "@/lib/assumptions/model";
import { linkedTest } from "@/lib/hypotheses/model";
import { isExampleId } from "@/lib/utils/example-id";

type Hypotheses = readonly Pick<Hypothesis, "id" | "status">[];

export const STATUS_LABEL: Record<AssumptionStatus, string> = {
  untested: "Untested",
  testing: "Testing",
  validated: "Validated",
  invalidated: "Invalidated",
};

export const statusLabel = (s: string) => STATUS_LABEL[s as AssumptionStatus] ?? s;

export const QUADRANTS: readonly {
  id: Quadrant;
  label: string;
  hint: string;
  tone: string;
}[] = [
  {
    id: "test-first",
    label: "Test first",
    hint: "high risk · low evidence",
    tone: "border-danger/40 bg-danger/5 text-danger",
  },
  {
    id: "monitor",
    label: "Monitor",
    hint: "high risk · high evidence",
    tone: "border-warning/40 bg-warning/5 text-warning",
  },
  {
    id: "defer",
    label: "Defer",
    hint: "low risk · low evidence",
    tone: "border-border bg-surface text-sub",
  },
  {
    id: "solid",
    label: "Solid",
    hint: "low risk · high evidence",
    tone: "border-success/40 bg-success/5 text-success",
  },
];

/* ── What the ranking counts ─────────────────────────────────────────── */

export interface Counted {
  /** The rows ranked, counted and placed: the team's own once any exist. */
  rows: Assumption[];
  /** Example rows next to the team's own: shown apart, ranked on their own, never counted. */
  aside: Assumption[];
  /** True while only the example is on the canvas: the numbers are the example's. */
  example: boolean;
}

/**
 * The rows the page ranks: the team's own, as tool.riskiest_assumption
 * ranks them, so the page and an agent name the same assumption to test
 * first. While the canvas holds only the example, the example is ranked
 * instead, so "Load an example" shows a filled-in canvas.
 */
export function countedAssumptions(list: readonly Assumption[]): Counted {
  const real = list.filter((a) => !isExampleId(a.id));
  if (real.length === 0) return { rows: [...list], aside: [], example: list.length > 0 };
  return { rows: real, aside: list.filter((a) => isExampleId(a.id)), example: false };
}

export interface CanvasView {
  ranked: RankedAssumption[];
  unrated: Assumption[];
  tested: Assumption[];
  /** Ranked only: an unrated or tested assumption isn't placed. */
  quadrants: Record<Quadrant, Assumption[]>;
  /**
   * In the Test first box, rated risk 4 or 5, and with no test yet:
   * untested, and no hypothesis running on it. A drafted hypothesis isn't
   * a test yet. A risky one with the evidence to monitor it isn't waiting
   * for a test, so it isn't counted.
   */
  untestedRisky: number;
  /** Of those, the ones whose hypothesis is drafted: awaiting a test plan. */
  awaitingPlan: number;
}

export function canvasView(assumptions: readonly Assumption[], hypotheses: Hypotheses): CanvasView {
  const { ranked, unrated, tested } = rankAssumptions(assumptions, hypotheses);
  const quadrants: Record<Quadrant, Assumption[]> = {
    "test-first": [],
    monitor: [],
    defer: [],
    solid: [],
  };
  for (const r of ranked) {
    const q = quadrantOf(r.assumption);
    if (q) quadrants[q].push(r.assumption);
  }
  // One whose hypothesis is running is being tested, whatever its own status
  // says; a drafted one still waits for its test plan, so it isn't yet.
  const notRunning = ranked
    .filter(
      (r) =>
        r.assumption.status === "untested" &&
        quadrantOf(r.assumption) === "test-first" &&
        (ratingOf(r.assumption.riskLevel) ?? 0) >= 4
    )
    .map((r) => linkedTest(r.assumption.sentTo, hypotheses))
    .filter((t) => t.state === "none" || (t.state === "testing" && t.status === "drafted"));
  return {
    ranked,
    unrated,
    tested,
    quadrants,
    untestedRisky: notRunning.length,
    awaitingPlan: notRunning.filter((t) => t.state === "testing").length,
  };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The name of the box an assumption is in; empty while it isn't rated. */
export function boxLabel(a: Assumption): string {
  const box = quadrantOf(a);
  return QUADRANTS.find((q) => q.id === box)?.label ?? "";
}

/** What is ranked when nothing is left in Test first: "1 to monitor (“Admins set up SSO”), 1 solid". */
function boxesText(v: CanvasView): string {
  const { monitor, defer, solid } = v.quadrants;
  const more = monitor.length > 1 ? ` and ${monitor.length - 1} more` : "";
  return [
    ...(monitor.length > 0
      ? [`${monitor.length} to monitor (“${monitor[0].statement.trim()}”${more})`]
      : []),
    ...(defer.length > 0 ? [`${defer.length} deferred`] : []),
    ...(solid.length > 0 ? [`${solid.length} solid`] : []),
  ].join(", ");
}

/**
 * The one-sentence verdict: what to test first and why, that nothing is
 * left to test first, or what to do before anything can be ranked. Only an
 * assumption in the matrix's Test first box is named to test.
 */
export function assumptionsVerdict(v: CanvasView): string {
  const top = v.ranked[0];
  if (!top) {
    if (v.unrated.length > 0) {
      return `Rate ${plural(v.unrated.length, "assumption")} on risk and evidence to see which to test first.`;
    }
    if (v.tested.length > 0) return `Every assumption is tested (${v.tested.length}).`;
    return "No assumptions yet.";
  }
  const a = top.assumption;
  const head =
    quadrantOf(a) === "test-first"
      ? `Test “${a.statement.trim()}” first: risk ${ratingOf(a.riskLevel)}, evidence ${ratingOf(a.evidenceLevel)}, score ${top.score}.`
      : `Nothing left to test first. ${boxesText(v)}.`;
  return v.unrated.length > 0
    ? `${head} ${plural(v.unrated.length, "assumption")} ${v.unrated.length === 1 ? "isn't" : "aren't"} rated yet.`
    : head;
}

/** What settled a tested assumption, in words. */
export function resultText(a: Assumption, hypotheses: Hypotheses): string {
  const result = testResultOf(a, hypotheses);
  if (!result) return "";
  const own = a.status === "validated" || a.status === "invalidated";
  return own ? statusLabel(result) : `${statusLabel(result)} by its hypothesis`;
}

/**
 * The status its linked hypothesis's result points to, when the
 * assumption's own status doesn't say it yet: the page offers it as one
 * click ("Mark validated"), never writes it on its own.
 */
export function offeredStatus(
  a: Assumption,
  hypotheses: Hypotheses
): "validated" | "invalidated" | null {
  if (a.status === "validated" || a.status === "invalidated") return null;
  const test = linkedTest(a.sentTo, hypotheses);
  return test.state === "tested" && test.result !== "inconclusive" ? test.result : null;
}
