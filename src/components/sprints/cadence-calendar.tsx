import { ToolPicture } from "@/components/ink/tool-picture";
import { useToday } from "@/hooks/use-today";
import { getToolById } from "@/lib/constants/tools";
import { DEFAULT_WORKING_DAYS } from "@/lib/sprints/calendar";
import {
  CEREMONY_KINDS,
  CEREMONY_LABEL,
  WEEKDAY_LABEL,
  ceremonyDates,
  pickedSprintLength,
  worksOn,
  type CeremonyCadence,
  type CeremonyKind,
} from "@/lib/sprints/cadence";
import { dayDate, endDateFor } from "@/lib/sprints/series";
import type { Sprint } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/** The tool each ceremony is run in, whose drawing stands for it. */
const TOOL_OF: Record<CeremonyKind, string> = {
  planning: "sprint-planning",
  daily: "standup",
  refinement: "refinement",
  review: "sprint-review",
  retro: "retro",
};

const timeOf = (cadence: CeremonyCadence, kind: CeremonyKind): string | undefined =>
  ({
    planning: cadence.planningTime,
    daily: cadence.dailyTime,
    refinement: cadence.refinement?.time,
    review: cadence.reviewTime,
    retro: cadence.retroTime,
  })[kind];

export interface CadenceDay {
  day: number;
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
  works: boolean;
  kinds: CeremonyKind[];
}

/**
 * The days of one sprint with these times, from the first day of the team's week on
 * or after `today`: the ceremonies fall where the cockpit puts them (`ceremonyDates`).
 * No holidays: it is any sprint, not the next one.
 */
export function cadenceDays(cadence: CeremonyCadence, today: string): CadenceDay[] {
  const plain = { ...cadence, holidays: [] };
  const week = plain.workingDays ?? DEFAULT_WORKING_DAYS;
  const first = week.find((d) => !week.includes((d + 6) % 7)) ?? 1;
  const now = new Date(`${today}T00:00:00Z`).getUTCDay();
  if (Number.isNaN(now)) return [];
  const length = pickedSprintLength(plain) ?? plain.sprintLengthDays;
  const wait = (first - now + 7) % 7;
  const startDate = wait === 0 ? today : endDateFor(today, wait);
  const sprint: Sprint = {
    id: "cadence-sample",
    name: "",
    startDate,
    endDate: endDateFor(startDate, length),
    pointsPlanned: 0,
    status: "planned",
  };
  const at = ceremonyDates(sprint, plain);
  return Array.from({ length: length + 1 }, (_, day) => ({
    day,
    weekday: (first + day) % 7,
    works: worksOn({ workingDays: [...week] }, (first + day) % 7),
    kinds: at.filter((o) => o.day === day).map((o) => o.kind),
  })).filter((d) => dayDate(sprint, d.day) !== null);
}

/**
 * The ceremony times as a page of a wall calendar: one sprint, day by day. The form
 * around it says the same in words, so the page itself is decorative.
 */
export function CadenceCalendar({
  cadence,
  className,
}: {
  cadence: CeremonyCadence;
  className?: string;
}) {
  const days = cadenceDays(cadence, useToday());
  if (days.length === 0) return null;
  const picture = (kind: CeremonyKind, size: string) => {
    const tool = getToolById(TOOL_OF[kind]);
    return tool && <ToolPicture tool={tool} className={size} />;
  };
  return (
    <figure className={cn("max-w-2xl", className)} data-testid="cadence-calendar">
      <figcaption className="mb-2 text-sm font-medium text-text">
        One sprint with these times
      </figcaption>
      <div aria-hidden="true" className="grid grid-cols-7 gap-1 text-center text-xs text-sub">
        {days.slice(0, 7).map((d) => (
          <span key={d.day}>{WEEKDAY_LABEL[d.weekday]}</span>
        ))}
        {days.map((d) => (
          <div
            key={d.day}
            className={cn(
              "flex min-h-14 flex-col justify-between gap-0.5 rounded-sm border px-0.5 pb-0.5 pt-1",
              d.works ? "border-border bg-card" : "border-dashed border-border bg-surface"
            )}
          >
            <span className="pl-1 text-left leading-none tabular-nums">{d.day + 1}</span>
            <span className="flex flex-wrap items-center justify-center gap-0.5">
              {d.kinds.map((kind) =>
                kind === "daily" ? (
                  <span key={kind} className="ink-dot m-1.5 h-2 w-2 rounded-full bg-accent" />
                ) : (
                  <span key={kind}>{picture(kind, "h-7 w-7 sm:h-9 sm:w-9")}</span>
                )
              )}
            </span>
          </div>
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-sub">
        {CEREMONY_KINDS.filter((kind) => timeOf(cadence, kind)).map((kind) => (
          <li key={kind} className="flex items-center gap-1.5">
            {kind === "daily" ? (
              <span
                aria-hidden="true"
                className="ink-dot mx-1.5 h-2 w-2 shrink-0 rounded-full bg-accent"
              />
            ) : (
              picture(kind, "h-6 w-6")
            )}
            <span>
              {CEREMONY_LABEL[kind]} <span className="tabular-nums">{timeOf(cadence, kind)}</span>
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
