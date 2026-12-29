"use client";

import { useId, useMemo } from "react";
import { CalendarClock } from "lucide-react";
import { PersonBadge } from "@/components/ink/person-badge";
import { SectionCard } from "@/components/shared/section-card";
import { ChartFigure } from "@/components/shared/chart-card";
import { ResortChip } from "@/components/shared/resort-chip";
import { useStableOrder } from "@/hooks/use-stable-order";
import { NO_VALUE, type ChartText } from "@/lib/charts/chart-text";
import { cn } from "@/lib/utils";
import {
  CADENCE_OPTIONS,
  compareCadence,
  daysBetween,
  lastText,
  targetText,
  type CadenceDays,
  type ReportCadence,
} from "./model";
import { RhythmLanes, SinceMeter } from "./one-on-one-art";
import { TIMELINE_DAYS } from "./rhythm";

/** The timeline's text: who met how often in the span, and a row per report. */
export function timelineText(rows: readonly ReportCadence[], today: string): ChartText {
  const held = rows.filter((r) => r.meetings > 0);
  const inSpan = (r: ReportCadence) =>
    r.dates.filter((d) => {
      const ago = daysBetween(d, today);
      return ago !== null && ago >= 0 && ago < TIMELINE_DAYS;
    }).length;
  const list = held.map((r) => `${r.name} ${inSpan(r)}`).join(", ");
  return {
    summary: held.length > 0 ? `1:1s in the last 26 weeks: ${list}.` : "No 1:1s yet.",
    table: {
      // The plotted span first, so the table and the summary agree; the
      // all-time count beside it.
      columns: [
        "Report",
        "1:1s (last 26 weeks)",
        "1:1s (all time)",
        "Last 1:1",
        "Median gap (days)",
        "Open actions",
      ],
      rows: held.map((r) => [
        r.name,
        inSpan(r),
        r.meetings,
        r.lastDate ?? NO_VALUE,
        r.medianGapDays ?? NO_VALUE,
        r.openActions,
      ]),
    },
  };
}

/**
 * Cadence per report: "Raj · last 1:1 18 days ago · every 14 days → 4 days
 * overdue", with the cadence picked per report (or read from their usual
 * gap once there are four 1:1s), and the timeline. The list keeps its
 * order while a cadence is changed; Re-sort puts the latest first again.
 */
export function CadenceSection({
  rows,
  today,
  onCadence,
}: {
  rows: readonly ReportCadence[];
  today: string;
  /** Set a report's cadence, or null to go back to their usual gap. */
  onCadence: (key: string, days: CadenceDays | null) => void;
}) {
  const { ordered, isStale, resort } = useStableOrder(rows, (r) => r.key, compareCadence);
  const baseId = useId();
  const text = timelineText(rows, today);
  const held = useMemo(() => rows.filter((r) => r.meetings > 0), [rows]);
  if (rows.length === 0) return null;
  return (
    <SectionCard title="Cadence per report" icon={CalendarClock} contentClassName="space-y-4">
      <ResortChip isStale={isStale} onResort={resort} what="Cadences" />
      <ul className="divide-y divide-border rounded-lg border border-border @container">
        {ordered.map((r) => {
          const selectId = `${baseId}-${r.key}`;
          const target = targetText(r);
          return (
            <li
              key={r.key}
              className="flex flex-col gap-2 px-3 py-2.5 @lg:flex-row @lg:items-center @lg:justify-between"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <PersonBadge name={r.name} />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="min-w-0 text-sm">
                    <span className="font-medium text-text">{r.name}</span>
                    <span className="text-sub"> · {lastText(r)}</span>
                    {target && <span className="text-sub"> · {target}</span>}
                    {r.overdueBy !== null && (
                      <span className="font-medium text-danger">
                        {" "}
                        → {r.overdueBy === 1 ? "1 day" : `${r.overdueBy} days`} overdue
                      </span>
                    )}
                    {r.nextDate && <span className="text-sub"> · next {r.nextDate}</span>}
                    {r.openActions > 0 && (
                      <span className="text-sub">
                        {" "}
                        · {r.openActions === 1 ? "1 open action" : `${r.openActions} open actions`}
                      </span>
                    )}
                  </p>
                  <SinceMeter row={r} />
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <label htmlFor={selectId} className="text-xs text-sub">
                  Cadence
                </label>
                <select
                  id={selectId}
                  value={r.targetSource === "set" && r.targetDays !== null ? r.targetDays : ""}
                  onChange={(e) =>
                    onCadence(
                      r.key,
                      e.target.value ? (Number(e.target.value) as CadenceDays) : null
                    )
                  }
                  aria-label={`Cadence for ${r.name}`}
                  className={cn(
                    "h-9 rounded-md border border-input bg-background px-2 text-sm text-text pointer-coarse:h-11",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  )}
                >
                  <option value="">{r.medianGapDays !== null ? "Usual gap" : "Not set"}</option>
                  {CADENCE_OPTIONS.map((d) => (
                    <option key={d} value={d}>
                      Every {d === 7 ? "week" : `${d / 7} weeks`}
                    </option>
                  ))}
                </select>
              </div>
            </li>
          );
        })}
      </ul>
      {held.length > 0 && (
        <ChartFigure
          label="1:1s per report over the last 26 weeks"
          summary={text.summary}
          table={text.table}
          caption="1:1s per report"
        >
          <RhythmLanes rows={held} today={today} />
        </ChartFigure>
      )}
    </SectionCard>
  );
}
