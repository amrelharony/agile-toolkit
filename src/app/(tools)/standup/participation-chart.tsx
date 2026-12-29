"use client";

import { ChartFigure } from "@/components/shared/chart-card";
import { NotEnoughData } from "@/components/shared/not-enough-data";
import { enoughData } from "@/lib/analytics/min-sample";
import type { ChartText } from "@/lib/charts/chart-text";
import type { StandupEntry } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { DayPin } from "./marks";
import { participation, shortDay, type DayCount } from "./model";

const WINDOW = 14;

/**
 * What the strip says, in words and as rows: on how many of the last two
 * weeks' days anyone posted, and (with enough posting days for it to mean
 * something) how many updates such a day brings, against the team's size.
 */
export function participationText(
  days: readonly DayCount[],
  teamSize: number
): ChartText & { activeDays: number } {
  const active = days.filter((d) => d.count > 0);
  const total = active.reduce((sum, d) => sum + d.count, 0);
  let summary =
    active.length === 0
      ? `No updates in the last ${days.length} days.`
      : `Updates on ${active.length} of the last ${days.length} days.`;
  if (enoughData(active.length, "average")) {
    const avg = Math.round((total / active.length) * 10) / 10;
    summary += ` About ${avg} a day when people post${teamSize > 0 ? `, for a team of ${teamSize}` : ""}.`;
  }
  return {
    summary,
    activeDays: active.length,
    table: {
      columns: ["Day", "Updates"],
      rows: days.map((d) => [d.date, d.count]),
      caption: `Standup updates per day, last ${days.length} days`,
    },
  };
}

/** How much of the team posted (or of the busiest day, with no team): 0 to 1. */
export function postedShare(count: number, full: number): number {
  return Math.min(1, Math.max(0, count) / Math.max(1, full));
}

/** The wire a calendar hangs by. */
const COILS = Array.from({ length: 14 }, (_, i) => i);

/**
 * The last 14 days of standup updates as two weeks of a wall calendar, each
 * day painted from the bottom to the share of the team that posted: the
 * empty days are days people stopped posting. A figure with a summary and a
 * table, so it reads without seeing the paint.
 */
export function ParticipationChart({
  entries,
  today,
  teamSize,
}: {
  entries: readonly StandupEntry[];
  today: string;
  teamSize: number;
}) {
  const days = participation(entries, today, WINDOW);
  const text = participationText(days, teamSize);
  const full = teamSize > 0 ? teamSize : Math.max(...days.map((d) => d.count));
  return (
    <div className="space-y-3">
      <h3 id="standup-participation" className="text-sm font-medium text-text">
        Last {WINDOW} days
      </h3>
      <ChartFigure labelledBy="standup-participation" summary={text.summary} table={text.table}>
        <div className="ink-box relative mt-2 overflow-visible" aria-hidden="true">
          <div className="flex h-4 justify-around rounded-t-md border-b-[1.5px] border-text bg-accent/20 px-1">
            {COILS.map((i) => (
              <span
                key={i}
                className="-mt-2 h-4 w-1.5 rounded-full border-[1.5px] border-text bg-card"
              />
            ))}
          </div>
          <ol className="grid grid-cols-7">
            {days.map((d) => (
              <li
                key={d.date}
                title={`${d.date}: ${d.count} ${d.count === 1 ? "update" : "updates"}`}
                className="relative flex min-w-0 flex-col border-border pt-1.5 text-center [&:not(:nth-child(7n+1))]:border-l [&:nth-child(n+8)]:border-t"
                data-day={d.date}
              >
                {d.date === today && <DayPin className="absolute -right-1 -top-2" />}
                {/* A phone's tile holds one of the two: the day's number has its own line there. */}
                <div
                  className={cn(
                    "text-xs",
                    d.date === today ? "font-semibold text-text" : "text-sub"
                  )}
                >
                  {shortDay(d.date).split(" ")[0]}{" "}
                  <span className="max-sm:block">{shortDay(d.date).split(" ")[1]}</span>
                </div>
                <div className={cn("font-data text-sm", d.count > 0 ? "text-text" : "text-sub")}>
                  {d.count}
                </div>
                {/* The paint has its own room, so the count stays on plain paper. */}
                <div className="relative mt-1 h-9 overflow-hidden">
                  {d.count > 0 && (
                    <span
                      className="absolute inset-x-0 bottom-0 border-t-[1.5px] border-text bg-accent/40 print:[print-color-adjust:exact]"
                      style={{ height: `${postedShare(d.count, full) * 100}%` }}
                      data-posted={d.count}
                    />
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </ChartFigure>
      {text.activeDays > 0 && (
        <NotEnoughData
          have={text.activeDays}
          need="average"
          unit={["posting day", "posting days"]}
          action="Collect"
          what="the average per day"
        />
      )}
    </div>
  );
}
