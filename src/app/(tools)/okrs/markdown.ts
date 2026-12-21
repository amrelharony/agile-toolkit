import type {
  KeyResult,
  KeyResultCheckIn,
  Okr,
  Sprint,
  SprintGoal,
} from "@/lib/stores/workspace-types";
import {
  confidenceBand,
  CONFIDENCE_BAND_LABEL,
  confidenceTrend,
  isConfidence,
  krBaseline,
  krDirection,
  krPercent,
  krProgressText,
  lastCheckIn,
  objectivePercent,
  okrVerdict,
  sprintGoalsFor,
} from "@/lib/okrs/progress";
import { quarterBounds } from "@/lib/roadmap/quarters";
import { GOAL_OUTCOME_LABEL } from "@/lib/sprints/goal-doc";
import { fmt, plural } from "@/lib/charts/chart-text";
import { measuredObjectives, measuredProgressPct, quarterKey } from "./view";
import { dayLabel } from "./chart-text";

/** "18 Oct 2026" */
function mdDate(d: Date): string {
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** One line of text: newlines collapsed. */
function oneLine(v: unknown): string {
  return String(v ?? "")
    .replace(/\s*[\r\n]+\s*/g, " ")
    .trim();
}

/** A table cell: one line, pipes escaped. */
function cell(v: unknown): string {
  return oneLine(v).replace(/\|/g, "\\|");
}

/** "↑ 0 → 60", "↓ 8% → 3%", or "↑ to 60 (no baseline)" for a key result saved before baselines. */
function span(kr: KeyResult): string {
  const unit = kr.unit?.trim() === "%" ? "%" : "";
  const arrow = krDirection(kr) === "decrease" ? "↓" : "↑";
  const base = krBaseline(kr);
  const target = `${fmt(kr.target, 4)}${unit}`;
  return base === null
    ? `${arrow} to ${target} (no baseline)`
    : `${arrow} ${fmt(base, 4)}${unit} → ${target}`;
}

function confidenceCell(kr: KeyResult): string {
  if (!isConfidence(kr.confidence)) return "Not scored";
  const band = confidenceBand(kr.confidence);
  return `${fmt(kr.confidence)}/10${band ? ` (${CONFIDENCE_BAND_LABEL[band]})` : ""}`;
}

export interface OkrLinks {
  sprintGoals: readonly SprintGoal[];
  sprints: readonly Sprint[];
}

/**
 * Objectives with each key result's progress from its baseline, its
 * confidence and its last check-in, the verdict, and the sprint goals that
 * move it, for a quarterly review page.
 */
export function toMarkdown(
  okrs: readonly Okr[],
  now: Date = new Date(),
  links: OkrLinks = { sprintGoals: [], sprints: [] }
): string {
  const title = `# OKRs — ${mdDate(now)}`;
  if (okrs.length === 0) return `${title}\n\nNo objectives yet.\n`;

  const krCount = okrs.reduce((n, o) => n + o.keyResults.length, 0);
  // Only objectives with a key result are measured; the rest are named, never averaged in as 0%.
  const pct = measuredProgressPct(okrs);
  const measured = measuredObjectives(okrs).length;
  const unmeasured = okrs.length - measured;
  const lines = [
    title,
    "",
    pct === null
      ? `**Not measured yet**: ${plural(okrs.length, "objective")}, no key results.`
      : `**${pct}% average progress** across ${plural(measured, "objective")} and ${plural(
          krCount,
          "key result"
        )}${unmeasured > 0 ? `; ${unmeasured} more with no key results yet` : ""}.`,
  ];

  for (const o of okrs) {
    const name = oneLine(o.objective) || "Untitled objective";
    const quarter = quarterKey(o.quarter);
    const reading = o.keyResults.length > 0 ? `${objectivePercent(o)}%` : "not measured yet";
    lines.push("", `## ${name} (${quarter}) — ${reading}`);
    const meta = [o.owner && `Owner: ${oneLine(o.owner)}`, o.description && oneLine(o.description)]
      .filter(Boolean)
      .join(". ");
    if (meta) lines.push("", meta);
    lines.push("", okrVerdict(o, now));
    if (o.keyResults.length > 0) {
      lines.push(
        "",
        "| Key result | Start → target | Now | Progress | Confidence | Last check-in |",
        "|---|---|---|---:|---|---|",
        ...o.keyResults.map((kr) => {
          const last = lastCheckIn(kr);
          return `| ${cell(kr.title) || "Untitled key result"} | ${cell(span(kr))} | ${cell(
            krProgressText(kr)
          )} | ${krPercent(kr)}% | ${confidenceCell(kr)} | ${last ? dayLabel(last.date) : "None yet"} |`;
        })
      );
    }
    const goals = sprintGoalsFor(o.id, links.sprintGoals, links.sprints);
    if (goals.length > 0) {
      lines.push(
        "",
        `Moved by: ${goals
          .map((g) => `${oneLine(g.sprintName)}${g.met ? ` (${GOAL_OUTCOME_LABEL[g.met]})` : ""}`)
          .join(", ")}.`
      );
    }
  }
  return `${lines.join("\n")}\n`;
}

/**
 * A key result's latest readable check-in that `keep` takes, as
 * lastCheckIn picks one (of two on the same day, the one recorded last),
 * or null.
 */
function latestWhere(kr: KeyResult, keep: (c: KeyResultCheckIn) => boolean) {
  return lastCheckIn({ checkIns: (kr.checkIns ?? []).filter(keep) });
}

/**
 * The check-ins of `kr` a share link carries: the ones the Markdown reads,
 * each with its day and value, never its note, oldest first (two on the
 * same day in the order recorded, as the import records them):
 * - its last check-in, the day the table names;
 * - its latest check-in by `quarterEnd`, its quarter's last day: where an
 *   ended quarter closed (progressTrend as of that day), which a check-in
 *   dated later doesn't move;
 * - when the verdict reads a trend (`before` isn't null, the day of its
 *   reading before: confidenceTrend's last day but one) and the key
 *   result was scored on or after that day, its latest scored check-in and
 *   its latest scored by `before`, with their confidence: so the copy's
 *   trend has the same last two days and the same mean on the earlier one
 *   ("down from 8 since 3 Oct").
 * A key result last scored before `before` already had the score it has
 * now on that day, and still has it on the last: its own confidence, which
 * the link carries, gives the copy both (confidenceTrend counts a score
 * with no dated check-in on every day), so no check-in goes for its trend.
 * Nor does any when the verdict has no reading before: it gives only the
 * confidence now. The latest scored check-in keeps its confidence (the key
 * result's) when it goes as one of the others. A confidence none of these
 * reads is left out.
 */
function sharedCheckIns(kr: KeyResult, quarterEnd: string | null, before: string | null) {
  const scored = (c: KeyResultCheckIn) => isConfidence(c.confidence);
  const latestScored = latestWhere(kr, scored);
  const trendReads =
    before === null || latestScored === null || latestScored.date < before
      ? []
      : [latestScored, latestWhere(kr, (c) => scored(c) && c.date <= before)];
  const withConfidence = new Set([latestScored, ...trendReads]);
  const kept = new Set([
    lastCheckIn(kr),
    quarterEnd === null ? null : latestWhere(kr, (c) => c.date <= quarterEnd),
    ...trendReads,
  ]);
  return (kr.checkIns ?? [])
    .filter((c) => kept.has(c))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map((c) => ({
      date: c.date,
      value: c.value,
      ...(withConfidence.has(c) && isConfidence(c.confidence) ? { confidence: c.confidence } : {}),
    }));
}

/**
 * What the share link carries beside the Markdown, for "Copy into my
 * browser" (lib/share/snapshot-import's readOkrs): the objectives the
 * Markdown is made from (the quarter picked, not every quarter), each with
 * only what it shows: the objective, quarter, owner and description, and
 * each key result's title, start, target, unit, direction, value now and
 * confidence, with the check-ins the Markdown's last check-in day and
 * verdict read (sharedCheckIns: day, value and, on the scored ones the
 * verdict's trend or the key result's confidence reads, confidence; no
 * note), so the copy's Markdown reads as this one does. A
 * key result's description and its other check-ins stay in this browser;
 * ids are left out, as the import makes new ones. Links made before carry
 * whole objectives, or one check-in per key result, and readOkrs still
 * takes them.
 */
export function toShareState(okrs: readonly Okr[]) {
  return okrs.map((o) => {
    const trend = confidenceTrend(o);
    const before = trend.length >= 2 ? trend[trend.length - 2].date : null;
    const quarterEnd = quarterBounds(o.quarter)?.end ?? null;
    return {
      objective: o.objective,
      quarter: o.quarter,
      ...(o.owner ? { owner: o.owner } : {}),
      ...(o.description ? { description: o.description } : {}),
      keyResults: o.keyResults.map((kr) => {
        const base = krBaseline(kr);
        const checkIns = sharedCheckIns(kr, quarterEnd, before);
        return {
          title: kr.title,
          target: kr.target,
          current: kr.current,
          ...(kr.unit !== undefined ? { unit: kr.unit } : {}),
          ...(isConfidence(kr.confidence) ? { confidence: kr.confidence } : {}),
          ...(base !== null ? { baseline: base } : {}),
          ...(kr.direction === "increase" || kr.direction === "decrease"
            ? { direction: kr.direction }
            : {}),
          ...(checkIns.length > 0 ? { checkIns } : {}),
        };
      }),
    };
  });
}
