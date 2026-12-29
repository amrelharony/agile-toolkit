import type { ReactNode } from "react";
import { draftArrow, draftBox, draftLine, nib } from "@/lib/ink/draft";
import type { InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

/**
 * The parts a diagram is drawn from, for an SVG worked out from a team's data
 * (DNA-SPEC §9, "Inside a tool"). They stand still, print, and take theme tones
 * only. Give each its own `seed`, from its index or its id: two lines that stray
 * alike look printed.
 */

interface LineProps {
  /** Pen width in the drawing's units. */
  width?: number;
  tone?: InkTone;
  seed?: number;
  className?: string;
}

/** The line a nib leaves along `d`: fine where it starts, full under the hand. */
export function Nib({
  d,
  width = 2.4,
  tone = "ink",
  seed = 1,
  className,
}: LineProps & { d: string }) {
  return <path className={cn(`ink-fill-${tone}`, className)} d={nib(d, width, seed)} />;
}

type At = readonly [number, number];

/** A ruled line from one place to another. */
export function InkLine({
  from,
  to,
  bow,
  ...line
}: LineProps & { from: At; to: At; bow?: number }) {
  return <Nib d={draftLine(from[0], from[1], to[0], to[1], { seed: line.seed, bow })} {...line} />;
}

/** A ruled arrow; its tip lands on `to`. */
export function InkArrow({
  from,
  to,
  head = 9,
  bow,
  ...line
}: LineProps & { from: At; to: At; head?: number; bow?: number }) {
  const arrow = draftArrow(from[0], from[1], to[0], to[1], { seed: line.seed, bow, head });
  return (
    <>
      <Nib d={arrow.shaft} {...line} />
      <Nib d={arrow.head} {...line} />
    </>
  );
}

/** A box with uneven corners: paper, a thin coat of paint that words may lie on, an outline. */
export function InkBox({
  x,
  y,
  w,
  h,
  r = 6,
  paint,
  shade = false,
  children,
  ...line
}: LineProps & {
  x: number;
  y: number;
  w: number;
  h: number;
  r?: number;
  paint?: InkTone;
  /** A flat shadow under it, for a box that stands on the page. */
  shade?: boolean;
  children?: ReactNode;
}) {
  const d = draftBox(x, y, w, h, { seed: line.seed, r });
  return (
    <g>
      {shade && <path className="ink-shade" d={d} transform="translate(2.5 2.5)" />}
      <path className="ink-paint ink-fill-paper" d={d} />
      {paint && <path className={`ink-tint ink-fill-${paint}`} d={d} />}
      <Nib d={d} width={2} {...line} />
      {children}
    </g>
  );
}

const MAP = 400;

/**
 * The two axes of a square map laid out in HTML, ruled over it and pointing at
 * "more": `x` and `y` are where they cross, as shares from the bottom left.
 */
export function MapAxes({
  x = 0.5,
  y = 0.5,
  className,
}: {
  x?: number;
  y?: number;
  className?: string;
}) {
  const across = MAP * (1 - y);
  const up = MAP * x;
  return (
    <svg
      viewBox={`0 0 ${MAP} ${MAP}`}
      className={cn(
        "pointer-events-none absolute inset-0 h-full w-full overflow-visible",
        className
      )}
      aria-hidden="true"
      focusable="false"
    >
      <InkArrow from={[0, across]} to={[MAP - 3, across]} seed={3} width={1.9} head={9} />
      <InkArrow from={[up, MAP]} to={[up, 3]} seed={8} width={1.9} head={9} />
    </svg>
  );
}
