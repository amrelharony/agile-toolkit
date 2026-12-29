import { InkArt } from "@/components/ink/ink-art";
import { nib } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";
import type { InkDrawing } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

/** From the middle of one gap between two leaves to the middle of the next. */
const STRING = "M0 7Q12 9.6 24 5Q50 8 76 5Q88 9.6 100 7";
const RING = nib(ring(5, 11, 3.6, 8.6, -1.2, 0.3), 1.9, 3);

/**
 * What a leaf hangs by: its piece of the string, and two rings through the
 * leaf's top edge. The pieces meet in the gaps, so the row hangs on one string,
 * however far it scrolls.
 */
export function Hanger() {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -inset-x-2 -top-[14px] h-5 md:-inset-x-2.5"
    >
      <svg
        viewBox="0 0 100 20"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
        focusable="false"
      >
        <path
          className="ink-rule ink-tone-sub"
          d={STRING}
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {["left-[24%]", "left-[76%]"].map((place) => (
        <svg
          key={place}
          viewBox="0 0 10 22"
          className={cn("absolute -top-px h-[22px] w-2.5 -translate-x-1/2", place)}
          focusable="false"
        >
          <path className="ink-fill-ink" d={RING} />
        </svg>
      ))}
    </span>
  );
}

const CIRCLED = nib(
  "M12 6.6Q5 9 4.6 14.4Q5 24 24 25Q50 26.6 78 25Q96 23.6 96 13.6Q95.4 4 76 2.8Q46 1.6 21 3.4Q14 4 8.4 7.4",
  2.2,
  4
);

/** Today's date, circled on its leaf the way people do it on a wall calendar. */
export function Circled() {
  return (
    <svg
      viewBox="0 0 100 28"
      preserveAspectRatio="none"
      className="pointer-events-none absolute -inset-x-[11px] -inset-y-[3px] h-[calc(100%+6px)] w-[calc(100%+22px)]"
      aria-hidden="true"
      focusable="false"
    >
      <path className="ink-fill-danger" d={CIRCLED} />
    </svg>
  );
}

/** The corner that ties the open leaf to its day, right under the row. */
export function OpenCorner() {
  return (
    <svg
      viewBox="0 0 22 12"
      className="pointer-events-none absolute -bottom-[11px] left-1/2 h-3 w-[22px] -translate-x-1/2"
      aria-hidden="true"
      focusable="false"
    >
      <path className="ink-fill-paper" d="M1 0L11 10L21 0Z" />
      <path className="fill-accent/10" d="M1 0L11 10L21 0Z" />
      <path
        className="ink-rule stroke-accent"
        d="M1.4 0.8Q6.4 5 11 10.2Q15.8 5.2 20.6 0.8"
        strokeWidth={1.9}
      />
    </svg>
  );
}

/**
 * What a day produces, as the thing it is: painted once it is there, a dashed
 * outline while it is still to come. Decorative: the heading says what it is and
 * the line under it that there is none yet.
 */
export function OutputPicture({
  drawing,
  made,
  className,
}: {
  drawing: InkDrawing;
  made: boolean;
  className?: string;
}) {
  if (made)
    return <InkArt drawing={drawing} still rich prints className={cn("h-14 w-14", className)} />;
  return (
    <svg
      viewBox={drawing.viewBox}
      className={cn("pointer-events-none h-14 w-14 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-missing=""
    >
      {drawing.strokes.map((s) => (
        <path
          key={s.d}
          className="ink-rule ink-tone-sub"
          d={s.d}
          strokeWidth={1.5}
          strokeDasharray={s.fill ? "3 3" : "1.5 3"}
          // Blank paper: an outline lying on another hides the lines under it.
          style={s.fill && { fill: "var(--card)" }}
        />
      ))}
    </svg>
  );
}
