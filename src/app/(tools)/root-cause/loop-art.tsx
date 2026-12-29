/**
 * What the causal loop is drawn with: a slip for each thing, a pen stroke for each
 * arrow, its + or − in a ring, two short strokes when it takes time, and round each
 * loop's label an arrow that turns the way the loop goes. The places come from
 * loop-diagram.tsx; the units are the diagram's.
 */

import type { ReactNode } from "react";
import { InkBox } from "@/components/ink/diagram";
import { draftCurve, draftHead, nib, type Point } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";
import type { LoopKind } from "@/lib/root-cause/loops";
import type { LoopPolarity } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/** The same two inks as before: one for "same way", one for "opposite ways". */
const WAY_FILL: Record<LoopPolarity, string> = {
  same: "ink-fill-accent",
  opposite: "ink-fill-warning",
};

/** An arrow along `d`, its tip at the end. */
export function LoopArrow({
  d,
  tip,
  polarity,
  seed,
}: {
  d: string;
  tip: { x: number; y: number; angle: number };
  polarity: LoopPolarity;
  seed: number;
}) {
  return (
    <g className={WAY_FILL[polarity]}>
      <path d={nib(d, 2.7, seed)} />
      <path d={nib(draftHead(tip.x, tip.y, tip.angle, 11, seed), 2.9, seed + 3)} />
    </g>
  );
}

const RIMS = [0, 1, 2].map((i) =>
  nib(ring(0, 0, 9 - i * 0.2, 8.8 + i * 0.2, -2.4 + i * 0.8, 0.3), 1.8, i + 2)
);
/** Two strokes across the line, as a hand marks "later" on such a drawing. */
const LATER = nib("M14 -6.4L12.6 6.2", 2.4, 3) + nib("M18.6 -6.2L17.2 6.4", 2.4, 6);

/** + or − in its ring, and the two strokes of "takes time" beside it. */
export function LoopSign({
  polarity,
  delay,
  seed,
}: {
  polarity: LoopPolarity;
  delay: boolean;
  seed: number;
}) {
  return (
    <>
      <circle r={9} className="fill-card" />
      <path className={WAY_FILL[polarity]} d={RIMS[seed % RIMS.length]} />
      <text
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={14}
        fontWeight={700}
        className="fill-text"
      >
        {polarity === "same" ? "+" : "−"}
      </text>
      {delay && <path className="ink-fill-ink" d={LATER} data-later="" />}
    </>
  );
}

const TURN_R = 15.5;
/** Most of a circle, clockwise from its upper right, and the head it ends in. */
const TURN = (() => {
  const from = -0.9;
  const to = 4.15;
  const at = (a: number): Point => [Math.cos(a) * TURN_R, Math.sin(a) * TURN_R];
  const points = Array.from({ length: 9 }, (_, i) => at(from + ((to - from) * i) / 8));
  const [x, y] = at(to);
  return (
    // The head lies along the bend behind it, so a barb shows on both sides of the line.
    nib(draftCurve(points), 2.2, 4) + nib(draftHead(x, y, to + Math.PI / 2 - 0.26, 7.4, 3), 2.4, 2)
  );
})();

/** The arrow round a loop's label: clockwise for 1, the other way for −1. */
export function LoopTurn({ kind, way }: { kind: LoopKind; way: 1 | -1 }) {
  return (
    <g transform={way === 1 ? undefined : "scale(-1 1)"} data-turn={way === 1 ? "right" : "left"}>
      <circle r={13} className="fill-card" />
      <circle
        r={13}
        className={cn("ink-tint", kind === "reinforcing" ? "ink-fill-warning" : "ink-fill-accent")}
      />
      <path className="ink-fill-ink" d={TURN} />
    </g>
  );
}

/** A loop's label in the lists: the diagram's own mark, with the page's own text in it. */
export function LoopLabel({
  kind,
  way,
  children,
}: {
  kind: LoopKind;
  way: 1 | -1;
  children: ReactNode;
}) {
  return (
    <span className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center">
      <svg
        viewBox="-18 -18 36 36"
        className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
        aria-hidden="true"
        focusable="false"
      >
        <LoopTurn kind={kind} way={way} />
      </svg>
      <span className="font-data relative text-xs font-semibold text-text">{children}</span>
    </span>
  );
}

/** A thing's slip. The root cause and the thing in the most loops keep an outline of their own. */
export function LoopSlip({
  width,
  height,
  mark,
  seed,
}: {
  width: number;
  height: number;
  mark?: "root" | "busiest";
  seed: number;
}) {
  return (
    <InkBox
      x={0}
      y={0}
      w={width}
      h={height}
      r={8}
      seed={seed}
      shade
      paint={mark === "root" ? "accent" : mark === "busiest" ? "warning" : undefined}
      tone={mark === "root" ? "accent" : mark === "busiest" ? "warning" : "ink"}
      width={mark ? 3.6 : 1.7}
    />
  );
}
