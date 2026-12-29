import { useMemo } from "react";
import { DayClock, minuteOf } from "@/components/ink/day-clock";
import { DayStrip, StripHours } from "@/components/ink/day-strip";
import type { TeamTimePerson } from "@/lib/stores/workspace-types";
import { zoneLabel } from "@/lib/team-time/zones";
import { cn } from "@/lib/utils";
import { localCoreText, type CoreHoursOnClocks } from "@/lib/working-agreement/templates";
import { coreDay } from "./core-day";

/** The words of a row, then its strip: under them on a narrow page, beside them on a wide one. */
const ROW = "grid gap-x-4 gap-y-1.5 @xl:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] @xl:items-center";

/**
 * The core hours on everybody's clock: what each person's clock says when they start, and
 * each person's working day under one bracket, all on the core hours' own clock. A day the
 * bracket sticks out of is painted as a warning, and its words say so.
 */
export function CoreClocks({
  core,
  clocks,
  people,
}: {
  core: { start: string; end: string; timeZone: string };
  clocks: CoreHoursOnClocks;
  people: readonly Pick<TeamTimePerson, "id" | "timeZone" | "start" | "end" | "workingDays">[];
}) {
  const { start, end, timeZone } = core;
  const day = useMemo(
    () => coreDay({ start, end, timeZone }, clocks.day, people),
    [start, end, timeZone, clocks.day, people]
  );
  return (
    <div className="@container">
      {day && (
        <div className={cn(ROW, "mb-1.5")} aria-hidden="true">
          <span className="text-xs text-sub @xl:text-right">{zoneLabel(timeZone)}</span>
          <StripHours start={day.start} end={day.end} />
        </div>
      )}
      <ul className="space-y-3 pb-2 text-sm">
        {clocks.people.map((p) => {
          const theirs = day?.people.get(p.id);
          return (
            <li key={p.id} className={cn(ROW, p.outside ? "text-warning" : "text-text")}>
              <span className="flex min-w-0 items-center gap-2">
                <DayClock minute={minuteOf(p.start) ?? 0} off={p.outside} className="h-9 w-9" />
                <span className="min-w-0 break-words">
                  {p.name}: {localCoreText(p)} {zoneLabel(p.zone)}
                  {p.outside ? " (outside their hours)" : ""}
                </span>
              </span>
              {day && theirs && (
                <DayStrip
                  start={day.start}
                  end={day.end}
                  night={theirs.night}
                  core={day.core}
                  spans={theirs.work.map((w) => ({
                    ...w,
                    className: p.outside ? "bg-warning/30" : undefined,
                  }))}
                />
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
