import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { nib } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";

const SHOWN = 5;
const LASSO = nib(ring(36, 38, 33.5, 35.5, -2.1, 0.35), 2.8, 8);

/** Up to five meetings in a row, oldest first, the one on screen among them. `days` is newest first. */
export function meetingsShown(days: readonly string[], selected: string): string[] {
  const at = Math.max(0, days.indexOf(selected));
  const from = Math.max(0, at - SHOWN + 1);
  return days.slice(from, from + SHOWN).reverse();
}

/**
 * The last few meetings as leaves of the calendar on a line, with how much was logged at
 * each and a ring round the one on screen. Decorative: the select under it has them all.
 */
export function MeetingLeaves({
  days,
  selected,
  countOf,
}: {
  /** Newest first. */
  days: readonly string[];
  selected: string;
  countOf: (day: string) => number;
}) {
  if (days.length < 2) return null;
  const shown = meetingsShown(days, selected);
  // A phone has room for four: the oldest goes, unless it is the one on screen.
  const spare = shown.length < SHOWN ? undefined : shown[shown[0] === selected ? SHOWN - 1 : 0];
  return (
    <div
      className="pointer-events-none relative mb-4 flex w-fit max-w-full gap-1 sm:gap-3"
      aria-hidden="true"
      data-meetings=""
    >
      <span className="absolute inset-x-2 top-9 border-t-2 border-border" />
      {shown.map((day) => {
        const n = countOf(day);
        return (
          <span
            key={day}
            className={cn(
              "flex w-[3.75rem] flex-col items-center gap-3 pt-2.5 sm:w-20",
              day === spare && "max-sm:hidden"
            )}
            data-shown={day === selected || undefined}
          >
            <span className="relative">
              <CalendarLeaf date={day} tone={day === selected ? undefined : "paper"} />
              {day === selected && (
                <svg
                  viewBox="0 0 72 76"
                  className="absolute -left-3 -top-2.5 h-[4.75rem] w-[4.5rem] overflow-visible"
                  focusable="false"
                >
                  <path className="ink-fill-accent" d={LASSO} />
                </svg>
              )}
            </span>
            <span className="whitespace-nowrap text-xs text-sub">
              {n} {n === 1 ? "entry" : "entries"}
            </span>
          </span>
        );
      })}
    </div>
  );
}
