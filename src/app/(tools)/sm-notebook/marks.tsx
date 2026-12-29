import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { InkArt } from "@/components/ink/ink-art";
import { PoleFlag } from "@/components/ink/ruler";
import { draftLine, nib } from "@/lib/ink/draft";
import { EVENT_ART } from "@/lib/ink/drawings/options/sm-notebook-events";
import { disc, ring } from "@/lib/ink/pen";
import { formatShortDay, isDay, shiftDay } from "@/lib/notebook/model";
import type { NotebookEntry } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/** By its own key: an event of the agent's own can have any name, "constructor" too. */
export const hasPicture = (event: string) => Object.hasOwn(EVENT_ART, event);

/** The event a note came from, as a picture beside its name. Nothing for an event of the agent's own. */
export function EventPicture({ event, className }: { event?: string; className?: string }) {
  const drawing = event && hasPicture(event) ? EVENT_ART[event] : undefined;
  return drawing ? (
    <InkArt drawing={drawing} still className={cn("h-8 w-8 shrink-0", className)} />
  ) : null;
}

const HOLE =
  "pointer-events-none absolute left-1.5 h-3 w-3 rounded-full border-[1.5px] border-text bg-background";

/** A slip out of the notebook, two holes punched in its edge. */
export function Slip({ children, className, ...props }: ComponentPropsWithoutRef<"article">) {
  return (
    <article {...props} className={cn("ink-box relative py-3 pl-7 pr-3 @container", className)}>
      <span className={cn(HOLE, "top-4")} aria-hidden="true" />
      <span className={cn(HOLE, "bottom-4")} aria-hidden="true" />
      {children}
    </article>
  );
}

/** The day a note is about. A day the calendar doesn't have gets no leaf: it would show another one. */
export function NoteLeaf({ date }: { date: string }) {
  return isDay(date) ? <CalendarLeaf date={date} small /> : null;
}

const RULE = draftLine(0, 3, 400, 3, { seed: 7, bow: 1.6 });

/** The line drawn under a slip's heading. */
export function SlipRule({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 400 6"
      preserveAspectRatio="none"
      className={cn("pointer-events-none block h-1.5 w-full", className)}
      aria-hidden="true"
      focusable="false"
    >
      <path
        className="ink-rule ink-tone-sub"
        d={RULE}
        strokeWidth={1.5}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

const STRING = nib("M4 1Q10.6 4.6 5.6 8.4Q2.4 11.4 7 14.6", 1.5, 3);

/** A tag cut as a paper label: round at the end with the hole in it. A long one wraps. */
const LABEL =
  "relative inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-l-[0.9rem] rounded-r-[5px] border-[1.5px] py-1 pl-2 pr-2.5 text-left text-xs [overflow-wrap:anywhere]";
const PLAIN = "border-border bg-card";
const TIED =
  "border-text bg-[color-mix(in_srgb,var(--tool-pigment,var(--pigment-accent))_38%,var(--card))]";

/** The hole at the label's end, with the string through it once the list is filtered by the tag. */
function Hole({ tied }: { tied?: boolean }) {
  return (
    <span
      className="relative h-2 w-2 shrink-0 rounded-full border-[1.5px] border-text bg-background"
      aria-hidden="true"
    >
      {tied && (
        <svg
          viewBox="0 0 12 16"
          className="pointer-events-none absolute -left-1 -top-[0.8rem] h-4 w-3"
          focusable="false"
          data-tied=""
        >
          <path className="ink-fill-ink" d={STRING} />
        </svg>
      )}
    </span>
  );
}

export function TagLabel({ children }: { children: ReactNode }) {
  return (
    <span className={cn(LABEL, PLAIN, "text-sub")}>
      <Hole />
      <span className="min-w-0">{children}</span>
    </span>
  );
}

/**
 * The same label as a switch: pressed, the notes with it are what shows. The button
 * is the finger's 44 px on a touch screen, the label in it stays a label's size.
 */
export function TagButton({
  pressed,
  children,
  ...props
}: { pressed: boolean } & Omit<ComponentPropsWithoutRef<"button">, "className">) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      {...props}
      className="min-touch-coarse group inline-flex max-w-full items-center text-left [overflow-wrap:anywhere] focus-visible:outline-none"
    >
      <span
        className={cn(
          LABEL,
          "transition-colors group-focus-visible:ring-2 group-focus-visible:ring-ring",
          pressed ? cn(TIED, "text-text") : cn(PLAIN, "text-sub group-hover:text-text")
        )}
      >
        <Hole tied={pressed} />
        <span className="min-w-0">{children}</span>
      </span>
    </button>
  );
}

/** Notes hung on a thread in order of time: this on the list, `THREAD_ITEM` on each. */
export const THREAD = "ink-thread [--knot:1.7rem]";
export const THREAD_ITEM = "pb-3 pl-7 last:pb-0";

/** The flag at the top of a week's thread, and the thread from its pole to the first knot. */
export function WeekFlag() {
  return (
    <>
      <span
        className="absolute left-[calc(0.65rem-1px)] top-4 h-[2.6rem] border-l-2 border-sub"
        aria-hidden="true"
      />
      <PoleFlag
        color="var(--tool-pigment, var(--pigment-accent))"
        className="absolute left-2 top-0"
      />
    </>
  );
}

/** As many slips as fit on one pile; then three dots. */
const PILE = 5;
const TODAY = nib(ring(24, 28, 22, 26, -2.3, 0.3), 2.4, 3);
const MORE = disc(5, 3, 1.7) + disc(12, 2.8, 1.7) + disc(19, 3, 1.7);

export interface WeekDay {
  day: string;
  notes: number;
}

/** The seven days from `weekStart`, each with how many of the notes are about it. */
export function daysOfWeek(
  notes: readonly Pick<NotebookEntry, "date">[],
  weekStart: string
): WeekDay[] {
  return Array.from({ length: 7 }, (_, i) => {
    const day = shiftDay(weekStart, i);
    return { day, notes: notes.filter((n) => n.date === day).length };
  });
}

/**
 * The week on a shelf: a leaf a day under it, painted where there are notes, a slip
 * on it for each note of that day, and a ring round today. Decorative: the count is
 * in the heading, and the notes follow with their days.
 */
export function WeekShelf({ days, today }: { days: readonly WeekDay[]; today: string }) {
  return (
    <div className="relative grid max-w-lg grid-cols-7" aria-hidden="true" data-week-shelf="">
      {/* One line, not one a day: seven of them leave slivers between. */}
      <span className="absolute inset-x-0 top-10 border-t-2 border-text" />
      {days.map(({ day, notes }) => (
        <div key={day} className="flex flex-col items-center" data-notes={notes}>
          <span className="flex h-10 flex-col-reverse items-center gap-px">
            {Array.from({ length: Math.min(notes, PILE) }, (_, i) => (
              <span
                key={i}
                className="h-1.5 w-8 shrink-0 rounded-[2px] border-[1.25px] border-text bg-[color-mix(in_srgb,var(--tool-pigment,var(--pigment-accent))_45%,var(--card))]"
                style={{ translate: `${((i * 2) % 3) - 1}px 0` }}
                data-slip=""
              />
            ))}
            {notes > PILE && (
              <svg viewBox="0 0 24 6" className="mb-0.5 h-1.5 w-6 shrink-0" focusable="false">
                <path className="ink-fill-ink" d={MORE} />
              </svg>
            )}
          </span>
          <span className="relative mt-3 inline-flex">
            <CalendarLeaf date={day} small tone={notes > 0 ? undefined : "paper"} />
            {day === today && (
              <svg
                viewBox="0 0 48 56"
                className="pointer-events-none absolute -left-[0.45rem] -top-1.5 h-[3.25rem] w-[3.05rem] overflow-visible"
                focusable="false"
                data-today=""
              >
                <path className="ink-fill-accent" d={TODAY} />
              </svg>
            )}
          </span>
          <span
            className={cn("mt-1.5 text-xs", day === today ? "font-semibold text-text" : "text-sub")}
          >
            {formatShortDay(day).slice(0, 3)}
          </span>
        </div>
      ))}
    </div>
  );
}
