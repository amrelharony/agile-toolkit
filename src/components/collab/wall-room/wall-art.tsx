import type { ReactNode } from "react";
import { draftLine, nib } from "@/lib/ink/draft";
import { mulberry32, r1 } from "@/lib/ink/rng";
import { cn } from "@/lib/utils";

/**
 * What a wall of posts is drawn with: the arrow a post's votes stand in, the
 * sheets under one that others were merged into, the pile while posts are
 * hidden, and the hand of somebody who wants to speak. All decorative: every
 * count is also in words beside it.
 */

/** A choice as a tile: its radio is the browser's own, shown by the tick on the picture. */
export function pictureTile(chosen: boolean): string {
  return cn(
    "flex min-h-11 cursor-pointer items-start gap-3 rounded-lg",
    "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent",
    // The thicker edge takes its pixel from the padding: nothing moves.
    chosen
      ? "border-2 border-accent bg-accent/10 p-[11px]"
      : "border border-border bg-surface-deep p-3 hover:border-accent"
  );
}

const ARROW = "M22 2.4L42 21.6L33.2 21.8L33.6 45.4L10.8 45.8L10.6 22L2 22Z";
const ARROW_LINE = nib(ARROW, 2.2, 4);
const ARROW_FAINT = nib(ARROW, 1.5, 4);

/**
 * How many want a post higher up: the number inside an arrow, painted once there
 * is a vote. The number stays the caller's own text.
 */
export function VoteArrow({
  votes,
  children,
  className,
}: {
  votes: number;
  /** The number, where the words beside it don't show it. */
  children?: ReactNode;
  className?: string;
}) {
  const some = votes > 0;
  return (
    <span
      className={cn(
        "relative isolate inline-flex h-12 w-11 shrink-0 items-end justify-center pb-1.5 font-data text-sm font-semibold leading-5",
        some ? "text-text" : "text-sub",
        className
      )}
    >
      <svg
        viewBox="0 0 44 48"
        className="pointer-events-none absolute inset-0 -z-10 h-full w-full"
        aria-hidden="true"
        focusable="false"
        data-votes-up={some ? "" : undefined}
      >
        <path className="ink-paint ink-fill-paper" d={ARROW} />
        {some && (
          <path
            className="ink-paint"
            d={ARROW}
            style={{ fill: "var(--tool-pigment, var(--pigment-accent))", opacity: 0.4 }}
          />
        )}
        <path
          className={some ? "ink-fill-ink" : "ink-fill-sub"}
          d={some ? ARROW_LINE : ARROW_FAINT}
        />
      </svg>
      {children}
    </span>
  );
}

/** The most sheets that show under a post, however many were merged into it. */
const EDGES = [
  "inset-x-1 top-[calc(100%+1px)]",
  "inset-x-2.5 top-[calc(100%+6px)]",
  "inset-x-4 top-[calc(100%+11px)]",
] as const;

/**
 * The lower edges of the posts lying under this one: one for each merged into
 * it, three at most. Goes last in the note, which is `relative` and leaves
 * `MERGED_ROOM` under itself.
 */
export const MERGED_ROOM = "mb-4";

export function MergedEdges({ count }: { count: number }) {
  const n = Math.max(0, Math.min(EDGES.length, Math.floor(count)));
  if (n === 0) return null;
  return (
    <span aria-hidden="true" data-merged-edges={n}>
      {EDGES.slice(0, n).map((place) => (
        <span
          key={place}
          className={cn(
            "pointer-events-none absolute h-1.5 rounded-b-[5px] border-x-[1.5px] border-b-[1.5px] border-text bg-card",
            place
          )}
        />
      ))}
    </span>
  );
}

/** The most sheets the pile shows; the number beside it says the rest. */
export const PILE_MAX = 12;
const SHEETS = Array.from({ length: PILE_MAX }, (_, i) => {
  const rand = mulberry32(i * 7 + 3);
  // Left and right by turns, so every sheet's edge shows.
  const [dx, dy, tilt] = [(i % 2 ? 2.4 : -2.2) + (rand() - 0.5) * 2, 57 - i * 3.5, rand() - 0.5];
  // A square sheet seen from its corner, a little askew.
  const p = (x: number, y: number) => `${r1(48 + dx + x)} ${r1(dy + y)}`;
  const d = `M${p(-34, 1 + tilt)}L${p(-3 + tilt, -13)}L${p(35, 0 - tilt)}L${p(2 - tilt, 14)}Z`;
  return { d, line: nib(d, 1.6, i + 2) };
});
const FIRST_PLACE = "M14 57L45 43L83 56L50 70Z";

/**
 * Posts nobody may read yet: a pile of notes lying face down, one for each. Its
 * box is the full pile's, so nothing moves as it grows.
 */
export function HiddenPile({ count, className }: { count: number; className?: string }) {
  const n = Math.max(0, Math.min(PILE_MAX, Math.floor(count) || 0));
  return (
    <svg
      viewBox="0 0 96 74"
      className={cn("pointer-events-none h-16 w-[5.2rem] shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-pile={n}
    >
      {n === 0 ? (
        <path
          className="ink-rule ink-tone-sub"
          d={FIRST_PLACE}
          strokeWidth={1.6}
          strokeDasharray="4 4"
        />
      ) : (
        SHEETS.slice(0, n).map((s, i) => (
          <g key={i}>
            <path className="ink-paint ink-fill-paper" d={s.d} />
            <path className="ink-paint ink-fill-warning" d={s.d} />
            <path className="ink-fill-ink" d={s.line} />
          </g>
        ))
      )}
    </svg>
  );
}

const DESK = "M4 96.4L116 95.2L116 106.4L4 107.6Z";
const DESK_LINE = nib(DESK, 2.2, 3);
const PALM =
  "M50.4 62Q49.4 54 45 48.4L35.6 36.4Q33.8 31 38.6 30.8Q42.4 31.4 45.8 36L46.8 36.8L43 13Q45 7 49.8 10.6L54 29.6L54.4 6Q58.4 0.8 62.6 6L63.2 29.6L68 9.8Q73 6.2 75.4 11.8L72.2 32.4L78.4 19.6Q83.6 17.2 84.6 23L77.6 44.6Q73.2 54.6 72.6 62Z";
const PALM_LINE = nib(PALM, 2.4, 5);
const SLEEVE = "M46.4 61.4L76.2 61L79.6 98L43.4 98.4Z";
const SLEEVE_LINE = nib(SLEEVE, 2.4, 6);
const BAND = "M45.4 69.6L77.4 69L79 89.4L43.6 90Z";
const BAND_LINE = nib(BAND, 1.8, 7);

/** The same arm lying on the desk: four fingers over its edge. */
const REST_SLEEVE = "M40 78Q42 66 60.4 65.8Q79 66 81 78L83 91L37.6 91.4Z";
const REST_SLEEVE_LINE = nib(REST_SLEEVE, 2.4, 6);
const REST_FINGERS = [0, 1, 2, 3].map((i) => {
  const x = 40.4 + i * 10.2;
  const d = `M${r1(x)} 89.6Q${r1(x)} 84.4 ${r1(x + 4.8)} 84.4Q${r1(x + 9.6)} 84.4 ${r1(x + 9.6)} 89.6L${r1(x + 9.2)} 99.4Q${r1(x + 4.8)} 103.6 ${r1(x + 0.6)} 99.4Z`;
  return { d, line: nib(d, 2.1, i + 3) };
});
const UP_MARKS = [
  "M26 27L31 30.4",
  "M22.6 42L28.6 42.6",
  "M94.4 25.6L89.6 29.4",
  "M98.4 40L92.2 41.2",
]
  .map((d, i) => nib(d, 2, i + 2))
  .join("");
const DESK_SHADE = draftLine(10, 101.8, 110, 100.8, { seed: 4 });

/**
 * Somebody's hand: lying on the desk, or up, with their place in the queue on an
 * armband once they have one. Both fill the same box, so nothing moves.
 */
export function RaisedHand({
  up,
  place,
  className,
}: {
  up: boolean;
  /** Their place in the queue, from 1. */
  place?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 120 110"
      className={cn("pointer-events-none h-24 w-[6.55rem] shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-hand-up={up ? (place ?? "") : undefined}
    >
      {up && (
        <>
          <path className="ink-paint ink-fill-paper" d={PALM} />
          <path className="ink-paint ink-fill-warning" d={PALM} />
          <path className="ink-fill-ink" d={PALM_LINE} />
          <path className="ink-paint ink-fill-paper" d={SLEEVE} />
          <path
            className="ink-paint"
            d={SLEEVE}
            style={{ fill: "var(--tool-pigment, var(--pigment-accent))" }}
          />
          <path className="ink-fill-ink" d={SLEEVE_LINE} />
          <path className="ink-fill-sub" d={UP_MARKS} />
          {place !== undefined && (
            <>
              <path className="ink-paint ink-fill-paper" d={BAND} />
              <path className="ink-fill-ink" d={BAND_LINE} />
              <text
                x={61.4}
                y={86}
                textAnchor="middle"
                className="ink-word font-data"
                style={{ fontSize: 18, fontWeight: 700 }}
              >
                {place}
              </text>
            </>
          )}
        </>
      )}
      <path className="ink-paint ink-fill-paper" d={DESK} />
      <path className="ink-paint ink-fill-wood" d={DESK} />
      <path className="ink-rule ink-tone-sub" d={DESK_SHADE} strokeWidth={1.4} />
      <path className="ink-fill-ink" d={DESK_LINE} />
      {!up && (
        <>
          <path className="ink-paint ink-fill-paper" d={REST_SLEEVE} />
          <path
            className="ink-paint"
            d={REST_SLEEVE}
            style={{ fill: "var(--tool-pigment, var(--pigment-accent))" }}
          />
          <path className="ink-fill-ink" d={REST_SLEEVE_LINE} />
          {REST_FINGERS.map((f) => (
            <g key={f.d}>
              <path className="ink-paint ink-fill-paper" d={f.d} />
              <path className="ink-paint ink-fill-warning" d={f.d} />
              <path className="ink-fill-ink" d={f.line} />
            </g>
          ))}
        </>
      )}
    </svg>
  );
}
