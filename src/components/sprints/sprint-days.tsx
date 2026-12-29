import { Ruler, type RulerMark } from "@/components/ink/ruler";
import type { Sprint } from "@/lib/stores/workspace-types";
import { dayForDate, hasSyntheticDates, sprintLengthDays } from "@/lib/sprints/series";

/** Past a month the days stand too close to be told apart. */
const DAYS_RULED = 31;

/** What stands on the sprint's ruler today, or null for a sprint without real dates. */
export function sprintDayMarks(
  sprint: Sprint,
  today: string
): { length: number; marks: RulerMark[] } | null {
  if (hasSyntheticDates(sprint)) return null;
  const length = sprintLengthDays(sprint);
  const day = dayForDate(sprint, today);
  if (day === null || !(length > 0)) return null;
  const flag: RulerMark = { kind: "flag", at: length };
  const running = sprint.status === "active" || sprint.status === "planned";
  if (!running || day < 0 || day > length) return { length, marks: [flag] };
  const now: RulerMark = { kind: "now", at: day };
  return {
    length,
    marks: [...(day > 0 ? [{ kind: "range", from: 0, to: day } as const] : []), flag, now],
  };
}

/**
 * The sprint as a ruler with a mark for every day: the days behind it painted,
 * today standing on it and a flag on its last day. Decorative: the day is written
 * beside it.
 */
export function SprintDays({
  sprint,
  today,
  className,
}: {
  sprint: Sprint;
  today: string;
  className?: string;
}) {
  const track = sprintDayMarks(sprint, today);
  if (!track) return null;
  return (
    <Ruler
      min={0}
      max={track.length}
      ticks={track.length <= DAYS_RULED ? track.length : 0}
      marks={track.marks}
      className={className}
    />
  );
}
