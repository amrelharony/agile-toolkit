import { isoDayNumber, isoFromDayNumber } from "@/lib/sprints/calendar";
import type { TeamTimePerson } from "@/lib/stores/workspace-types";
import { minuteOf } from "@/lib/team-time/format";
import { workIntervals } from "@/lib/team-time/overlap";
import { canonicalZone, localClock, wallToUtc } from "@/lib/team-time/zones";

/** Hours on the core hours' own clock, counted from the midnight their day starts with. */
export interface Stretch {
  from: number;
  to: number;
}

export interface CoreDay {
  /** What a strip shows: midnight to midnight, or from noon at the latest when the hours run past it. */
  start: number;
  end: number;
  core: Stretch;
  /** Per person id: when they work, and when it is night on their own clock. */
  people: ReadonlyMap<string, { work: Stretch[]; night: Stretch[] }>;
}

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
/** As the site counts a person's night (components/ink/day-clock). */
const NIGHT = { start: "22:00", end: "07:00", workingDays: EVERY_DAY };

type Person = Pick<TeamTimePerson, "id" | "timeZone" | "start" | "end" | "workingDays">;

/**
 * Everybody's day against the core hours of `day`, all on the core hours' clock, also on a
 * day that clock changes. Somebody in a zone this browser doesn't know has no day here.
 */
export function coreDay(
  core: { start: string; end: string; timeZone: string },
  day: string | null,
  people: readonly Person[]
): CoreDay | null {
  const a = minuteOf(core.start);
  const b = minuteOf(core.end);
  const first = day === null ? null : isoDayNumber(day);
  if (day === null || first === null || a === null || b === null) return null;
  const to = (b <= a ? b + 1440 : b) / 60;
  const start = to > 24 ? Math.min(12, Math.floor(a / 360) * 6) : 0;
  const edge = `${String(start).padStart(2, "0")}:00`;
  const from = wallToUtc(day, edge, core.timeZone)?.getTime();
  const until = wallToUtc(isoFromDayNumber(first + 1), edge, core.timeZone)?.getTime();
  if (from === undefined || until === undefined) return null;
  const onClock = (at: number) => {
    const c = localClock(core.timeZone, at);
    return ((isoDayNumber(c.day) ?? first) - first) * 24 + c.minute / 60;
  };
  const on = (who: Pick<Person, "timeZone" | "start" | "end" | "workingDays">) =>
    workIntervals(who, from, until).map((i) => ({ from: onClock(i.start), to: onClock(i.end) }));
  return {
    start,
    end: start + 24,
    core: { from: a / 60, to },
    people: new Map(
      people
        .filter((p) => canonicalZone(p.timeZone) !== null)
        .map((p) => [p.id, { work: on(p), night: on({ ...NIGHT, timeZone: p.timeZone }) }])
    ),
  };
}
