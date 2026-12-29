"use client";

import { ChosenTick } from "@/components/ink/choice-picture";
import { InkArt } from "@/components/ink/ink-art";
import { SLIDE_CURRENT, SlideX } from "@/components/shared/slide-x";
import { DAY_ART } from "@/lib/ink/drawings/options/design-sprint";
import type { DesignSprintDay, DesignSprintDayNumber } from "@/lib/stores/workspace-types";
import type { DesignSprintToday } from "@/lib/design-sprint/day";
import { DESIGN_SPRINT_DAY_NAMES } from "@/lib/design-sprint/plan";
import { cn } from "@/lib/utils";
import { dayTasks, shortDay } from "./doc";
import { Circled, Hanger, OpenCorner } from "./sprint-art";

/** The sprint day that falls on `todayIso`; null before, after, and on a day off. */
export function dayOnDate(t: DesignSprintToday, todayIso: string): DesignSprintDayNumber | null {
  return t.status === "running" && t.day && t.dates[t.day - 1] === todayIso ? t.day : null;
}

/**
 * The five days with their dates, five leaves on one string: what the day is
 * about, a tick once its tasks are done, today's date circled. Selecting a day
 * only opens it on the page, it never moves the sprint on (the day is
 * worked out from the start date). Where the five don't fit, the row slides
 * sideways inside its own container, and starts at the open day, also after the
 * site's menu opened beside it.
 */
export function DayTimeline({
  days,
  today,
  todayIso,
  viewed,
  onView,
}: {
  days: readonly DesignSprintDay[];
  today: DesignSprintToday;
  /** "YYYY-MM-DD": a weekend in the middle of the sprint marks no day as today. */
  todayIso: string;
  viewed: DesignSprintDayNumber;
  onView: (day: DesignSprintDayNumber) => void;
}) {
  const todays = dayOnDate(today, todayIso);
  return (
    <div className="mb-4">
      <SlideX
        role="group"
        aria-label="Sprint days"
        current={viewed}
        className="scroll-x-snap items-stretch pb-4 pt-4"
      >
        {days.map((d, i) => {
          const tasks = dayTasks(d);
          const done = tasks.filter((t) => t.done).length;
          const pct = tasks.length === 0 ? 0 : Math.round((done / tasks.length) * 100);
          const isViewed = viewed === d.day;
          const isToday = todays === d.day;
          const date = shortDay(today.dates[i]);
          return (
            <button
              key={d.day}
              type="button"
              onClick={() => onView(d.day)}
              aria-pressed={isViewed}
              aria-current={isToday ? "date" : undefined}
              {...(isViewed ? SLIDE_CURRENT : undefined)}
              className={cn(
                "ink-box relative flex min-w-[120px] flex-col text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:flex-1",
                isViewed ? "border-accent" : "hover:border-accent"
              )}
            >
              <Hanger />
              <span
                className={cn(
                  "flex min-h-[2.125rem] w-full items-center justify-between gap-2 rounded-t-[6px] border-b border-text px-2.5 pb-1 pt-2 text-xs font-semibold text-text",
                  isToday ? "bg-accent/20" : "bg-surface-deep"
                )}
              >
                Day {d.day}
                <span className="flex items-center gap-1.5">
                  {isToday && <span className="font-medium text-accent">Today</span>}
                  {done > 0 && done === tasks.length && <ChosenTick className="-my-1" />}
                </span>
              </span>
              <span
                className={cn(
                  "flex w-full flex-1 flex-col justify-between gap-1.5 rounded-b-[6px] px-2.5 pb-2 pt-1.5",
                  isViewed && "bg-accent/10"
                )}
              >
                <span className="flex flex-wrap-reverse items-end justify-between gap-x-2">
                  <span className="min-w-0 flex-1 basis-[5.25rem]">
                    <span className="block text-sm font-semibold text-text">
                      {DESIGN_SPRINT_DAY_NAMES[d.day]}
                    </span>
                    {date && (
                      <span className="relative inline-block whitespace-nowrap text-xs text-sub">
                        {date}
                        {isToday && <Circled />}
                      </span>
                    )}
                  </span>
                  <InkArt drawing={DAY_ART[d.day]} still rich className="h-14 w-14 shrink-0" />
                </span>
                <span className="flex w-full items-center gap-2">
                  <span className="meter meter-sm min-w-0 flex-1" aria-hidden="true">
                    <span
                      className={cn("meter-fill", done === tasks.length && "bg-success")}
                      style={{ width: `${tasks.length === 0 ? 0 : (done / tasks.length) * 100}%` }}
                    />
                  </span>
                  <span className="shrink-0 font-data text-xs text-sub">{pct}% done</span>
                </span>
              </span>
              {isViewed && <OpenCorner />}
            </button>
          );
        })}
      </SlideX>
    </div>
  );
}
