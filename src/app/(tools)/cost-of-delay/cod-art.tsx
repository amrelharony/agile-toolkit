import { useMemo } from "react";
import { Ruler, type RulerMark } from "@/components/ink/ruler";
import {
  COST_COMES_LATE,
  COST_GROWS_STEADILY,
  COST_JUMPS_NOW,
  COST_JUMPS_ON_A_DAY,
  COST_NOT_KNOWN,
} from "@/lib/ink/drawings/options/cost-of-delay";
import { draftLine, nib } from "@/lib/ink/draft";
import type { InkDrawing } from "@/lib/ink/types";
import type { CodUrgency } from "@/lib/prioritization/methods/cost-of-delay";
import { toNumber } from "@/lib/prioritization/methods/fields";
import type { RankedRow } from "@/lib/prioritization/rank";
import { isoDayNumber } from "@/lib/sprints/calendar";
import { cn } from "@/lib/utils";
import type { FixedDateStart, LaneId } from "./lanes";

/**
 * Cost of Delay's drawings: a curve for each urgency profile, a row's cost and
 * weeks as a block, and a fixed date's start on a line of days. All decorative:
 * the figures and dates stand beside them.
 */

export const URGENCY_ART: Readonly<Record<CodUrgency, InkDrawing>> = {
  expedite: COST_JUMPS_NOW,
  fixed_date: COST_JUMPS_ON_A_DAY,
  standard: COST_GROWS_STEADILY,
  intangible: COST_COMES_LATE,
};

export const LANE_ART: Readonly<Record<LaneId, InkDrawing>> = {
  ...URGENCY_ART,
  none: COST_NOT_KNOWN,
  unscored: COST_NOT_KNOWN,
};

/* ── A row as a block: its cost per week high, its weeks wide ─────────── */

const WIDE = 56;
const HIGH = 34;
const AXES = [
  nib(draftLine(3, 2, 3, 39, { seed: 4 }), 1.6, 4),
  nib(draftLine(1, 38, 63, 38, { seed: 7 }), 1.6, 7),
];

/** The dearest week and the longest work of a list, once for all its rows. */
const measured = new WeakMap<readonly RankedRow[], { perWeek: number; weeks: number }>();
function measure(rows: readonly RankedRow[]) {
  const known = measured.get(rows);
  if (known) return known;
  const most = { perWeek: 0, weeks: 0 };
  for (const r of rows) {
    if (r.result.score === null) continue;
    most.perWeek = Math.max(most.perWeek, toNumber(r.values.perWeekUsd) ?? 0);
    most.weeks = Math.max(most.weeks, toNumber(r.values.durationWeeks) ?? 0);
  }
  measured.set(rows, most);
  return most;
}

/** A row's block against the list's dearest week and longest work, or null when it isn't scored. */
export function codBlock(
  ranked: RankedRow,
  rows: readonly RankedRow[]
): { width: number; height: number } | null {
  const perWeek = toNumber(ranked.values.perWeekUsd);
  const weeks = toNumber(ranked.values.durationWeeks);
  if (ranked.result.score === null || perWeek === undefined || weeks === undefined) return null;
  const most = measure(rows);
  // Beside a very large one, a small one still shows: as thick as a pen line.
  const side = (n: number, of: number, full: number) =>
    of > 0 && n > 0 ? Math.max(1.5, Math.min(1, n / of) * full) : 0;
  return { width: side(weeks, most.weeks, WIDE), height: side(perWeek, most.perWeek, HIGH) };
}

/** Tall and narrow goes first: much lost each week, little work to stop it. */
export function CodBlock({
  ranked,
  rows,
  className,
}: {
  ranked: RankedRow;
  rows: readonly RankedRow[];
  className?: string;
}) {
  const block = codBlock(ranked, rows);
  return (
    <svg
      viewBox="0 0 64 42"
      className={cn("pointer-events-none h-[42px] w-16 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
    >
      {block && (
        <rect
          x={4}
          y={37 - block.height}
          width={block.width}
          height={block.height}
          className="fill-accent"
        />
      )}
      {AXES.map((d) => (
        <path key={d} className="ink-fill-sub" d={d} />
      ))}
    </svg>
  );
}

/* ── A fixed date's start, on a line of days ──────────────────────────── */

/**
 * The line's ends and what stands on it, in day numbers: today, the last day to
 * start, the weeks of work from the day they can begin, and the date. Work that
 * lands late runs past its flag.
 */
export function startLine(
  s: FixedDateStart,
  today: string
): { min: number; max: number; marks: RulerMark[] } | null {
  const now = isoDayNumber(today);
  const date = isoDayNumber(s.fixedDate);
  const latest = isoDayNumber(s.latestStart);
  const startBy = isoDayNumber(s.startBy);
  if (now === null || date === null || latest === null || startBy === null) return null;
  const work = date - latest;
  const done = s.daysLate > 0 ? isoDayNumber(s.doneOn) : null;
  const gone = s.late || s.missed;
  const from = gone ? now : done !== null ? done - work : startBy;
  const to = from + work;
  const gate = gone ? latest : startBy;
  const marks: RulerMark[] = [];
  if (from < date) marks.push({ kind: "range", from, to: Math.min(to, date) });
  if (to > date) {
    marks.push({ kind: "range", from: Math.max(from, date), to, color: "var(--danger)" });
  }
  // Once the date itself has gone by, the day it had to start says nothing more.
  if (!s.missed) marks.push({ kind: "gate", at: gate });
  marks.push(
    { kind: "flag", at: date, color: to > date ? "var(--danger)" : undefined },
    { kind: "now", at: now }
  );
  return {
    min: Math.min(now, s.missed ? date : gate, from),
    max: Math.max(date, to),
    marks,
  };
}

export function StartLine({
  start,
  today,
  className,
}: {
  start: FixedDateStart;
  today: string;
  className?: string;
}) {
  const line = useMemo(() => startLine(start, today), [start, today]);
  if (!line) return null;
  return <Ruler min={line.min} max={line.max} ticks={0} marks={line.marks} className={className} />;
}
