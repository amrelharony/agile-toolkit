import { DayStrip, StripHours } from "@/components/ink/day-strip";
import { PersonBadge } from "@/components/ink/person-badge";
import { clockText } from "@/lib/team-time/format";
import { workIntervals, type Interval } from "@/lib/team-time/overlap";
import { localClock } from "@/lib/team-time/zones";
import { cn } from "@/lib/utils";

const HOUR_MS = 3_600_000;

/** The name, then the day: every row and the hours over them stand on the same two columns. */
const ROW =
  "grid grid-cols-[minmax(0,7rem)_1fr] items-center gap-2 sm:grid-cols-[minmax(0,10rem)_1fr]";

/** What a sheet shows: a day on the display clock, and what runs down through all its rows. */
export interface SheetDay {
  /** The day's first and last instants. On a day the clocks change it has 23 or 25 hours. */
  from: number;
  to: number;
  zone: string;
  /** The hours everyone has, or all but one when nobody has any with everyone. */
  shared: readonly Interval[];
  /** The hours are everyone's: a solid line, and a dashed one for all but one. */
  everyone: boolean;
  /** The present, when it is this day. */
  now?: number;
}

/** A person's nights, as the site counts them: 22:00 to 07:00 on their own clock. */
export function nightsOf(timeZone: string, from: number, to: number): Interval[] {
  const nights = { timeZone, start: "22:00", end: "07:00", workingDays: [0, 1, 2, 3, 4, 5, 6] };
  return workIntervals(nights, from, to);
}

/** Cut to the day, in hours from its start. */
function hoursOf(spans: readonly Interval[], day: SheetDay) {
  return spans
    .map((s) => ({
      from: (Math.max(s.start, day.from) - day.from) / HOUR_MS,
      to: (Math.min(s.end, day.to) - day.from) / HOUR_MS,
    }))
    .filter((s) => s.to > s.from);
}

/** A span's local times on the display clock: "09:00–17:30". */
function spanText(i: Interval, zone: string): string {
  const a = localClock(zone, i.start);
  const b = localClock(zone, i.end);
  return `${clockText(a.minute)}–${clockText(b.minute === 0 && b.day !== a.day ? 1440 : b.minute)}`;
}

/** The hours over the rows. On a day the clocks change, what that clock reads there. */
export function SheetHours({ day, label }: { day: SheetDay; label: string }) {
  const hours = (day.to - day.from) / HOUR_MS;
  const read = (h: number) => {
    if (h >= hours) return "24";
    const text = clockText(localClock(day.zone, day.from + h * HOUR_MS).minute);
    return text.endsWith(":00") ? text.slice(0, 2) : text;
  };
  return (
    <div className={cn(ROW, "text-xs text-sub")}>
      <span>{label}</span>
      <StripHours end={hours} label={read} />
    </div>
  );
}

/** One row of the sheet: somebody's working hours, or hours that are the team's. */
export function SheetRow({
  day,
  label,
  spans,
  className,
  emptyText,
  timeZone,
}: {
  day: SheetDay;
  label: string;
  spans: readonly Interval[];
  /** The bars' paint. */
  className: string;
  emptyText: string;
  /** Whose hours these are: their nights are shaded, and their badge stands by the name. */
  timeZone?: string;
}) {
  const inDay = spans.filter((s) => s.end > day.from && s.start < day.to);
  const cut = inDay.map((s) => ({
    start: Math.max(s.start, day.from),
    end: Math.min(s.end, day.to),
  }));
  const said = inDay.length > 0 ? inDay.map((s) => spanText(s, day.zone)).join(", ") : emptyText;
  const hours = (day.to - day.from) / HOUR_MS;
  return (
    <div className={ROW}>
      <span className="flex min-w-0 items-center gap-2 text-xs text-text">
        {timeZone && (
          <span className="hidden sm:inline-flex">
            <PersonBadge name={label} className="h-7 w-7" />
          </span>
        )}
        {/* Wraps: this is where a name says whose hours these are. */}
        <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
      </span>
      <div role="img" aria-label={`${label}: ${said}`}>
        <DayStrip
          end={hours}
          spans={hoursOf(cut, day).map((s) => ({ ...s, className }))}
          night={timeZone ? hoursOf(nightsOf(timeZone, day.from, day.to), day) : []}
          now={day.now === undefined ? undefined : (day.now - day.from) / HOUR_MS}
        >
          {hoursOf(day.shared, day).map((s) => (
            <span
              key={s.from}
              // As tall as the gap between two rows, so the lines run on down the sheet.
              className={cn(
                "absolute -inset-y-[0.3rem] border-x-2",
                day.everyone ? "border-success" : "border-dashed border-warning"
              )}
              style={{
                left: `${(s.from / hours) * 100}%`,
                width: `${((s.to - s.from) / hours) * 100}%`,
              }}
              data-shared=""
            />
          ))}
          {inDay.length === 0 && (
            <span className="absolute inset-0 flex items-center justify-center text-xs text-sub">
              <span className="bg-card px-1.5 leading-4">{emptyText}</span>
            </span>
          )}
        </DayStrip>
      </div>
    </div>
  );
}

/** What the shading and the pole stand for, in the sheet's own strokes. */
export function SheetKey({ now }: { now: boolean }) {
  return (
    <span aria-hidden="true" className="inline-flex gap-x-3 print:hidden">
      <span className="inline-flex items-center gap-1">
        <span className="h-3 w-4 rounded-sm border border-text bg-text/10" />
        night
      </span>
      {now && (
        <span className="inline-flex items-center gap-1">
          <span className="h-3.5 w-[2.5px] bg-danger" />
          now
        </span>
      )}
    </span>
  );
}
