"use client";

import { mean, quantile } from "../analytics/anomaly";
import { bayesianForecastConfidence } from "../analytics/forecasting-bayesian";
import { cadenceOf } from "../sprints/cadence";
import { countsForVelocity } from "../sprints/metrics";
import {
  byLengthText,
  forecastNextSprint,
  nextSprint,
  type NextSprint,
} from "../sprints/next-sprint";
import { bootstrapQuantile } from "../analytics/bootstrap";
import { registerPredictor } from "./registry";
import { registerRecipientPredictor } from "@/lib/kudos/llm/suggest-recipient";
import type { Sprint } from "@/lib/stores/workspace-types";
import { plural } from "@/lib/charts/chart-text";
import { isExampleId } from "@/lib/utils/example-id";

let bootstrapped = false;

/** Points completed in each finished sprint, oldest first by end date. */
const finishedPoints = (sprints: readonly Sprint[]): number[] =>
  sprints
    .filter(countsForVelocity)
    .sort((a, b) => a.endDate.localeCompare(b.endDate))
    .map((s) => s.pointsCompleted ?? 0);

/** "average of the last 3 finished sprints", or the one there is. */
const lastSprints = (n: number) =>
  n === 1 ? "the last finished sprint" : `average of the last ${n} finished sprints`;
/** Where a suggested number of points comes from, as Velocity says it. */
const sourceOf = (next: NextSprint): string => byLengthText(next) ?? lastSprints(next.count);

/**
 * Register all built-in predictors. Call once from the root layout.
 *
 * Each predictor reads from `ctx.workspace` and/or `ctx.history` and
 * returns a `PredictResult`. They're intentionally small and pure — heavy
 * work belongs in `src/lib/analytics/*`.
 */
export function bootstrapPredictions(): void {
  if (bootstrapped) return;
  bootstrapped = true;

  // ── velocity / capacity-planner ──────────────────────────────────────
  // Both read finished sprints the way the Velocity page does: oldest first
  // by end date, whatever order they were added in.
  registerPredictor<number>("velocity", "nextSprintPlan", (ctx) => {
    const { sprints } = ctx.workspace;
    const series = finishedPoints(sprints);
    const cadence = cadenceOf(ctx.workspace);
    // On a sprint's own settings the answer is about that sprint, not the
    // one after it: a full sprint before Christmas isn't a 3-day one.
    const { sprint } = ctx;
    const next = sprint
      ? nextSprint(
          sprints.filter((s) => s.id !== sprint.id),
          { next: sprint, cadence }
        )
      : forecastNextSprint(sprints, cadence);
    if (!next) return { value: 0, confidence: "none" };
    return {
      value: Math.round(next.points),
      ...(next.low80 !== null && next.high80 !== null
        ? { ciLow: Math.round(next.low80), ciHigh: Math.round(next.high80) }
        : {}),
      confidence: bayesianForecastConfidence(series),
      source: sourceOf(next),
    };
  });

  // The general plan belongs to no sprint: the team's usual one. The planner
  // takes leave and holidays out itself, so they stay in here, or they would
  // come off twice.
  registerPredictor<number>("capacity-planner", "pointsCommitted", (ctx) => {
    const series = finishedPoints(ctx.workspace.sprints);
    const cadence = { ...cadenceOf(ctx.workspace), holidays: [] };
    const next = nextSprint(ctx.workspace.sprints, { cadence });
    if (!next) return { value: 0, confidence: "none" };
    return {
      value: Math.round(next.points),
      confidence: bayesianForecastConfidence(series),
      source: sourceOf(next),
    };
  });

  // ── burndown ─────────────────────────────────────────────────────────
  registerPredictor<number>("burndown", "idealSlope", (ctx) => {
    const completed = ctx.workspace.sprints.filter((s) => s.status === "completed");
    if (completed.length < 2) return { value: 1, confidence: "none" };
    // Approximate ideal slope = average daily burn during prior completed sprints.
    // Skip sprints whose dates fail to parse — `daysBetween` returns NaN there
    // and the previous `Math.max(1, NaN)` propagated NaN through to the predictor
    // value, matching the same filter applied to impediments/risks below.
    const burns = completed
      .map((s) => {
        const days = daysBetween(s.startDate, s.endDate);
        if (!Number.isFinite(days) || days <= 0) return NaN;
        return (s.pointsPlanned ?? 0) / days;
      })
      .filter((b) => Number.isFinite(b));
    if (burns.length < 2) return { value: 1, confidence: "none" };
    return {
      value: Math.round(mean(burns) * 10) / 10,
      confidence: burns.length >= 4 ? "medium" : "low",
      source: `Mean burn-rate across ${burns.length} prior sprints`,
    };
  });

  // ── cycle-time / kanban ──────────────────────────────────────────────
  registerPredictor<number>("cycle-time", "sleTargetDays", (ctx) => {
    // Read from history of cycle-time entries. Workspace doesn't carry per-
    // story timestamps, so any value we'd return here is a guess. Always
    // return confidence: "none" so the predicted-default chip stays hidden
    // and the local fallback (computed from in-tool entries) wins. Touching
    // ctx so the registered signature still resolves; remove when the
    // workspace carries cycle-time history.
    void ctx;
    return { value: 5, confidence: "none" };
  });

  // ── tech-debt ────────────────────────────────────────────────────────
  // The mean of the team's own interest estimates. With none above 0
  // there is nothing to suggest (never a made-up default), and an
  // example's made-up rates are left out.
  registerPredictor<number>("tech-debt", "interestRate", (ctx) => {
    const rates = ctx.workspace.techDebt
      .filter((i) => !isExampleId(i.id))
      .map((i) => i.interestRate ?? 0)
      .filter((r) => Number.isFinite(r) && r > 0);
    if (rates.length === 0) return { value: 0, confidence: "none" };
    return {
      value: Math.round(mean(rates) * 100) / 100,
      confidence: rates.length >= 5 ? "medium" : "low",
      source: `Mean across ${plural(rates.length, "prior tech-debt item")}`,
    };
  });

  // ── okrs ─────────────────────────────────────────────────────────────
  registerPredictor<number>("okrs", "krTargetExtrapolation", (ctx) => {
    const okrs = ctx.workspace.okrs;
    const allKrs = okrs.flatMap((o) => o.keyResults);
    if (allKrs.length === 0) return { value: 100, confidence: "none" };
    // Average target as a starting suggestion.
    const targets = allKrs.map((k) => k.target).filter((t) => Number.isFinite(t));
    if (targets.length === 0) return { value: 100, confidence: "none" };
    return {
      value: Math.round(mean(targets)),
      confidence: targets.length >= 5 ? "medium" : "low",
      source: `Mean target across ${plural(targets.length, "prior KR")}`,
    };
  });

  // ── risk-register ────────────────────────────────────────────────────
  // The team's own closed risks only: an example's made-up ones are left out.
  registerPredictor<number>("risk-register", "mitigationDays", (ctx) => {
    const closed = ctx.workspace.risks
      .filter((r) => !isExampleId(r.id) && r.status === "closed" && r.resolvedAt)
      .map((r) => daysBetween(r.raisedAt, r.resolvedAt!))
      .filter((d) => Number.isFinite(d) && d >= 0);
    if (closed.length < 3) return { value: 14, confidence: "none" };
    const sorted = closed.slice().sort((a, b) => a - b);
    return {
      value: Math.round(quantile(sorted, 0.5)),
      ciHigh: Math.round(quantile(sorted, 0.85)),
      confidence: closed.length >= 8 ? "high" : "medium",
      source: `Median across ${closed.length} closed risks`,
    };
  });

  // ── kanban: WIP limit ────────────────────────────────────────────────
  registerPredictor<number>("kanban", "wipLimit", (ctx) => {
    const inProgress = ctx.workspace.stories.filter((s) => s.status === "in_progress").length;
    if (inProgress === 0) return { value: 3, confidence: "low", source: "default" };
    return {
      value: Math.max(2, Math.round(inProgress * 1.2)),
      confidence: "medium",
      source: `120% of current in-progress count (${inProgress})`,
    };
  });

  // ── sprint-goal ──────────────────────────────────────────────────────
  registerPredictor<number>("sprint-goal", "successThresholdPct", (ctx) => {
    const completed = ctx.workspace.sprints.filter(
      (s) => s.status === "completed" && Number.isFinite(s.pointsCompleted) && s.pointsPlanned > 0
    );
    if (completed.length < 3) return { value: 80, confidence: "none" };
    const ratios = completed.map((s) => Math.min(1.5, (s.pointsCompleted ?? 0) / s.pointsPlanned));
    return {
      value: Math.round(mean(ratios) * 100),
      confidence: completed.length >= 5 ? "medium" : "low",
      source: `Mean completion ratio across ${completed.length} sprints`,
    };
  });

  // ── vuln-burndown ────────────────────────────────────────────────────
  registerPredictor<number>("vuln-burndown", "slaDaysCritical", () => {
    return { value: 7, confidence: "medium", source: "common SLA: 7 days for critical vulns" };
  });

  // ── oncall-roster ────────────────────────────────────────────────────
  registerPredictor<number>("oncall-roster", "expectedPagesPerWeek", () => {
    // Without page-history in workspace, default to 5 pages/week.
    return { value: 5, confidence: "low", source: "default (no historical pages in workspace)" };
  });

  // ── kudos: recipient suggestion (Phase 3 LLM intelligence) ──────────
  // The actual LLM call is async and lives in `suggest-recipient.ts`.
  // The predictor itself is synchronous (the registry contract) and
  // reads the LLM result from a local cache. Owner-side form callers
  // prime that cache via `primeRecipientSuggestion`; when the result
  // lands the predictor's next invocation returns the top suggestion.
  registerRecipientPredictor();
}

function daysBetween(a: string, b: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/;
  const am = m.exec(a);
  const bm = m.exec(b);
  if (!am || !bm) return NaN;
  const ad = new Date(Number(am[1]), Number(am[2]) - 1, Number(am[3]));
  const bd = new Date(Number(bm[1]), Number(bm[2]) - 1, Number(bm[3]));
  return Math.round((bd.getTime() - ad.getTime()) / 86_400_000);
}

// Touch the imports so a future bundler doesn't tree-shake them when no
// predictor uses them yet. Used by Tier-1 tools later.
void bootstrapQuantile;
