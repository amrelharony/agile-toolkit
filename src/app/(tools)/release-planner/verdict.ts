import { MIN_SAMPLE, needMore } from "@/lib/analytics/min-sample";
import { plural } from "@/lib/charts/chart-text";
import { effectiveScope, formatDay, MAX_SPRINTS } from "@/lib/sprints/release-forecast";
import { signedPct, type ReleasePlan, type TargetAnswer } from "./plan";

/**
 * Under the target date's answers when its sprints are past the cap
 * (Deliverable.cappedAt), on the page and in the export.
 */
export function cappedSprintsNote(cappedAt: number, sprints: number): string {
  return `The forecast stops at ${cappedAt} sprints: these answers are for the first ${cappedAt} of the ${sprints}.`;
}

/** "an 8%", "a 64%": the article English uses before the spoken number. */
function aPct(n: number): string {
  const an = n === 8 || n === 11 || n === 18 || (n >= 80 && n <= 89);
  return `${an ? "an" : "a"} ${n}%`;
}

/**
 * "all 132 points", or "the 132 estimated points" when some items have no
 * estimate. With an expected change the scope the user sees in the field
 * is named too ("all 207 points (180 with a +15% change)"), so the verdict's
 * number can be traced back to it.
 */
function scopePhrase(plan: ReleasePlan): string {
  const n = plan.effective ?? 0;
  const base =
    plan.scope.unestimated > 0
      ? `the ${n} estimated ${n === 1 ? "point" : "points"}`
      : `all ${n} ${n === 1 ? "point" : "points"}`;
  const before = plan.scope.points;
  const change = signedPct(plan.scopeChangePct);
  return before !== null && before !== n && change !== "0%"
    ? `${base} (${before} with a ${change} change)`
    : base;
}

/**
 * The scope, in the units the user edits (before the expected change),
 * that fits what the team can promise by the target: the P85 deliverable
 * with the change taken back out. Null when no cut gets there (nothing is
 * deliverable by then) or none is needed.
 */
function cutTo(plan: ReleasePlan, t: TargetAnswer): number | null {
  const promise = t.deliverable?.p85 ?? 0;
  const before = plan.scope.points;
  if (!(promise > 0) || before === null) return null;
  const pct = plan.scopeChangePct ?? 0;
  if (pct === 0) return promise < before ? promise : null;
  // Offer whole points for a whole-point plan. Keep fractions when the
  // plan uses them. Reapply the change before recommending the cut.
  const scale = Number.isInteger(promise) && Number.isInteger(before) ? 1 : 1000;
  const n = Math.floor((promise * 100 * scale) / (100 + pct)) / scale;
  const checked = effectiveScope(n, pct);
  return n < before && checked !== null && checked <= promise ? n : null;
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const sprintsOf = (n: number) => plural(n, "sprint");

/** Why there's nothing to forecast, as an instruction. */
function blockedVerdict(plan: ReleasePlan): string {
  const { scope } = plan;
  switch (plan.blocked) {
    case "no-scope":
      if (scope.items > scope.unestimated && scope.points === 0) {
        return scope.unestimated > 0
          ? "The estimated work totals 0 points. Estimate the remaining work to forecast a finish."
          : "The remaining work is estimated at 0 points. Use item count to forecast a finish.";
      }
      if (scope.source === "backlog" && scope.items > 0) {
        return `None of the ${plural(scope.items, "open story", "open stories")} has points yet, so there's nothing to forecast.`;
      }
      if (scope.source === "slice") {
        if (scope.slice && scope.items > 0) {
          return `None of the ${plural(scope.items, "card")} in “${scope.slice.name}” has a numeric estimate yet, so there's nothing to forecast.`;
        }
        if (scope.slice?.done || scope.slice?.skipped) {
          return `Nothing is left of “${scope.slice.name}” to forecast: ${
            scope.slice.skipped ? "the rest is in the running sprint" : "every story in it is done"
          }.`;
        }
        return scope.slice
          ? `“${scope.slice.name}” has no cards yet, so there's nothing to forecast.`
          : "Pick a story-map slice to get a forecast.";
      }
      return "Add the release scope to get a forecast.";
    case "no-sample":
      return plan.velocitySource === "sprints"
        ? `Close at least ${MIN_SAMPLE.forecast} sprints with their completed points to get a forecast.`
        : `Type the points of at least ${MIN_SAMPLE.forecast} past sprints to get a forecast.`;
    case "small-sample": {
      const more = needMore(plan.sample.points.length, "forecast");
      return plan.velocitySource === "sprints"
        ? `A forecast needs at least ${MIN_SAMPLE.forecast} sprints of history: close ${plural(more, "more sprint")} with ${more === 1 ? "its" : "their"} points.`
        : `A forecast needs at least ${MIN_SAMPLE.forecast} sprints of history: type ${plural(more, "more velocity", "more velocities")}.`;
    }
    case "no-progress":
      return "Every sampled sprint delivered 0 points, so at this pace the release never finishes.";
    case "beyond-cap":
      return `At this pace most runs need more than ${MAX_SPRINTS} sprints: check the scope, or split the release.`;
    default:
      return "";
  }
}

/**
 * The one-sentence answer above the forecast: the date to plan for, or the
 * chance of the target date and what to do about a long shot.
 */
export function releaseVerdict(plan: ReleasePlan): string {
  if (plan.blocked) return blockedVerdict(plan);
  const f = plan.forecast;
  if (!f) return "";
  const p85 = plan.rows.find((r) => r.pct === 85);
  const p50 = plan.rows.find((r) => r.pct === 50);
  const what = scopePhrase(plan);
  const t = plan.target;

  if (t) {
    const by = formatDay(t.date);
    if (t.sprints === 0) {
      const lead = `No full sprint fits between the start (${formatDay(plan.start.date)}) and ${by}`;
      return p85?.sprints
        ? `${lead}; plan for ${formatDay(p85.date)} to be 85% sure of finishing ${what}.`
        : `${lead}.`;
    }
    // Branch on the percentage shown, not the raw share: 84.7% reads "85%",
    // and "85% … to be 85% sure, plan for …" contradicted itself.
    const pct = Math.round((t.chance ?? 0) * 100);
    if (pct >= 100) return `Very likely: almost every run finishes ${what} by ${by}.`;
    if (pct >= 85) return `Likely: ${aPct(pct)} chance of finishing ${what} by ${by}.`;
    // Short of 85%: the two ways to get there, a later date or less scope.
    const cut = cutTo(plan, t);
    const options = [
      p85?.sprints ? `plan for ${formatDay(p85.date)}` : null,
      cut !== null ? `cut the ${plan.scope.points} points to about ${cut}` : null,
    ].filter(Boolean);
    const lead =
      pct >= 50
        ? capitalize(`${aPct(pct)} chance of finishing ${what} by ${by}`)
        : pct === 0
          ? `Very unlikely: almost no run finishes ${what} by ${by}`
          : `Unlikely: ${aPct(pct)} chance of finishing ${what} by ${by}`;
    return options.length > 0 ? `${lead}; to be 85% sure, ${options.join(" or ")}.` : `${lead}.`;
  }

  if (p85?.sprints && p50?.sprints) {
    const half =
      p50.sprints === p85.sprints ? "" : `; half the runs finish by ${formatDay(p50.date)}`;
    return `Plan for ${formatDay(p85.date)} (${sprintsOf(p85.sprints)}) to be 85% sure of finishing ${what}${half}.`;
  }
  if (p50?.sprints) {
    return `Half the runs finish ${what} by ${formatDay(p50.date)}, but more than 15% don't finish within ${MAX_SPRINTS} sprints.`;
  }
  return "";
}
