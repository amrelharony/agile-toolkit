import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { nib } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";

/** Drawn round the leaf as one would circle a date: it starts and ends a little apart. */
const RING = nib(ring(32, 34, 27.6, 31, -2, 0.42), 2.6, 6);

/**
 * The day of one time on offer. The best time so far has its leaf circled; the chosen one's
 * is circled and painted. Decorative: the date and "chosen" are written beside it.
 */
export function SlotLeaf({ day, mark }: { day: string; mark: "best" | "chosen" | null }) {
  return (
    // The circle's room is always there, so a new best time moves nothing.
    <span
      aria-hidden="true"
      className="relative flex h-[4.25rem] w-16 shrink-0 items-center justify-center"
    >
      <CalendarLeaf date={day} tone={mark === "chosen" ? "success" : undefined} />
      {mark && (
        <svg
          viewBox="0 0 64 68"
          className="pointer-events-none absolute inset-0 h-full w-full"
          focusable="false"
          data-ringed={mark}
        >
          <path d={RING} className="fill-success" />
        </svg>
      )}
    </span>
  );
}
