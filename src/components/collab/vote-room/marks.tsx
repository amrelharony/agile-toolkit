import type { CSSProperties, ReactNode } from "react";
import { draftLine, nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";

/** Small marks the answer forms and the results share. All of them repeat what is written. */

/**
 * Which counts the pen rings: the highest, with its ties while they are few
 * enough to stand out (`most`). None when nobody answered.
 */
export function leaders(
  counts: readonly number[],
  most = Math.max(2, Math.ceil(counts.length / 2) - 1)
): boolean[] {
  const top = Math.max(0, ...counts);
  const few = top > 0 && counts.filter((n) => n === top).length <= most;
  return counts.map((n) => few && n === top);
}

const RING = ring(20, 12, 18.4, 10.4, -2.4, 0.36);

/**
 * A row's count, ringed with the pen on the answer most people chose. The box
 * is the same either way, so nothing moves. The summary says who leads.
 */
export function RingedCount({
  ringed,
  children,
  className,
}: {
  ringed: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "relative -my-1 inline-flex h-6 min-w-7 items-center justify-center px-1.5 font-data text-text",
        className
      )}
      data-ringed={ringed ? "" : undefined}
    >
      {ringed && (
        <svg
          viewBox="0 0 40 24"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          aria-hidden="true"
          focusable="false"
        >
          <path
            className="ink-rule ink-tone-ink"
            d={RING}
            strokeWidth={1.6}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      )}
      {children}
    </span>
  );
}

/** The most stickers a row shows one by one; past that a tube says it better. */
export const STICKERS_MAX = 20;

const PLACE = 20;
const discs = (from: number, to: number) => {
  let d = "";
  for (let i = from; i < to; i++) d += disc(i * PLACE + 10, 10, 7.6);
  return d;
};
const rims = (to: number) => {
  let d = "";
  for (let i = 0; i < to; i++) {
    d += ring(i * PLACE + 10, 10, 7.6 + (i % 2) * 0.3, 7.8 - (i % 3) * 0.2, -2.4 + i * 1.3, 0.3);
  }
  return d;
};

/**
 * Round stickers in a line, one per dot: `count` of them stuck on, in a line of
 * `places` equal places, so two lines compare at a glance. With `sheet`, the
 * places without one keep a dashed outline, where a sticker was peeled off.
 */
export function Stickers({
  count,
  places,
  sheet = false,
  size = 1.125,
}: {
  count: number;
  places: number;
  sheet?: boolean;
  /** One sticker's width in rem, where the line has room for it. */
  size?: number;
}) {
  const there = Math.max(0, Math.min(count, places));
  return (
    <svg
      viewBox={`0 0 ${places * PLACE} ${PLACE}`}
      className="pointer-events-none block max-w-full"
      style={{ width: `${places * size}rem` }}
      aria-hidden="true"
      focusable="false"
      data-stickers={`${there}/${places}`}
    >
      {there > 0 && (
        <>
          <path className="ink-paint ink-fill-paper" d={discs(0, there)} />
          <path
            className="ink-paint"
            d={discs(0, there)}
            style={{ fill: "var(--tool-pigment, var(--pigment-accent))" }}
          />
          <path className="ink-rule ink-tone-ink" d={rims(there)} strokeWidth={1.7} />
        </>
      )}
      {sheet && there < places && (
        <path
          className="ink-rule ink-tone-sub"
          d={discs(there, places)}
          strokeWidth={1.3}
          strokeDasharray="2.4 2.6"
        />
      )}
    </svg>
  );
}

const LINE = 100;

/**
 * A printed sheet loses a line placed in a grid's area: Chrome draws it on the first
 * page. There, the cells wear these borders and the ruled lines stay away.
 */
export const PRINTED_CELL = "print:[outline:1px_solid_var(--sub)] print:[outline-offset:-0.5px]";

/**
 * The lines of a table of counts, ruled by hand over its cells: `cols` and
 * `rows` equal ones. It fills the positioned box it is put in, or the area of a grid
 * given in `style`, whose cells then take `PRINTED_CELL`.
 * With `dotted`, only the lines between the cells, in pencil dots with a little
 * paper round them, for a grid that lies over a picture.
 */
export function RuledGrid({
  cols,
  rows,
  dotted = false,
  style,
}: {
  cols: number;
  rows: number;
  dotted?: boolean;
  style?: CSSProperties;
}) {
  const edge = dotted ? 1 : 0;
  let d = "";
  for (let i = edge; i <= rows - edge; i++) {
    d += draftLine(0, (i / rows) * LINE, LINE, (i / rows) * LINE, { seed: i + 3, bow: 0.5 });
  }
  for (let i = edge; i <= cols - edge; i++) {
    d += draftLine((i / cols) * LINE, 0, (i / cols) * LINE, LINE, { seed: i + 13, bow: 0.5 });
  }
  return (
    <svg
      viewBox={`0 0 ${LINE} ${LINE}`}
      preserveAspectRatio="none"
      className={cn(
        "pointer-events-none absolute inset-0 h-full w-full overflow-visible",
        style && "print:hidden"
      )}
      style={style}
      aria-hidden="true"
      focusable="false"
    >
      {dotted && (
        <path
          className="ink-rule ink-tone-paper"
          d={d}
          strokeWidth={2.75}
          vectorEffect="non-scaling-stroke"
        />
      )}
      <path
        className={dotted ? "ink-rule ink-tone-ink" : "ink-rule ink-tone-sub"}
        d={d}
        strokeWidth={dotted ? 1.75 : 1.4}
        strokeDasharray={dotted ? "0.1 4.5" : undefined}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

const PIN =
  "M14 33.4Q12.4 26.4 6.4 20.6Q2.6 16.6 3 11.8Q4.2 3 14 2.8Q24 3.2 25 12Q25.2 17 21.4 20.8Q15.6 26.6 14 33.4Z";
const PIN_LINE = nib(PIN, 2.2, 5);
const PIN_EYE = disc(14, 12.6, 4);

/** A pin stuck in the paper: the spot somebody picked, or where people's taps landed. */
export function InkPin({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg
      viewBox="0 0 28 36"
      className={cn("pointer-events-none h-8 w-[1.556rem] shrink-0", className)}
      style={style}
      aria-hidden="true"
      focusable="false"
      data-ink-pin=""
    >
      <ellipse className="ink-shade" cx={14} cy={33.4} rx={6} ry={2} />
      <path className="ink-fill-paper" d={PIN} />
      <path
        className="ink-paint"
        d={PIN}
        style={{ fill: "var(--tool-pigment, var(--pigment-accent))" }}
      />
      <path className="ink-fill-ink" d={PIN_LINE} />
      <path className="ink-fill-ink" d={PIN_EYE} />
    </svg>
  );
}

const HEAD = "M1.2 7Q3.8 4.8 5 1.2Q6.4 5 8.8 7";

/**
 * An arrow ruled along the edge of a grid, pointing at "more": up its left side
 * or across under it. Goes in the grid with the cells' area in `style`.
 */
export function EdgeArrow({ way, style }: { way: "up" | "across"; style: CSSProperties }) {
  const up = way === "up";
  return (
    <span
      className={cn(
        "pointer-events-none absolute print:hidden",
        up ? "-left-2.5 bottom-0 top-0.5 w-2" : "-bottom-2.5 left-0 right-0.5 h-2"
      )}
      style={style}
      aria-hidden="true"
    >
      <svg
        viewBox={up ? "0 0 8 100" : "0 0 100 8"}
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full overflow-visible"
        focusable="false"
      >
        <path
          className="ink-rule ink-tone-ink"
          d={up ? draftLine(4, 100, 4, 1, { seed: 4 }) : draftLine(0, 4, 99, 4, { seed: 7 })}
          strokeWidth={1.75}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <svg
        viewBox="0 0 10 8"
        className={cn(
          "absolute h-2 w-2.5",
          up ? "-left-[1px] -top-0.5" : "-right-[3px] top-0 rotate-90"
        )}
        focusable="false"
      >
        <path className="ink-rule ink-tone-ink" d={HEAD} strokeWidth={1.75} />
      </svg>
    </span>
  );
}
