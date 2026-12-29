"use client";

/**
 * A Value Proposition as the two shapes it is drawn as: the customer's circle
 * and the offer's square, facing each other. Every pain and gain is a mark on
 * the circle's near edge, every ease and add one on the square's, and a line
 * joins the two where the canvas links them. A pain nothing eases keeps a
 * dashed ring; one that is eased is green once it is known and amber while it is
 * a guess, as in the Fit panel's counts.
 */

import { useMemo } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { linkedTest } from "@/lib/hypotheses/model";
import { boxArt } from "@/lib/ink/drawings/options/product-canvas";
import { draftBox, nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { unpainted } from "@/lib/ink/unpainted";
import { itemsOf } from "@/lib/product-canvas/model";
import type { ProductCanvas, ProductCanvasItem } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import type { CanvasHandle } from "./boxes";

const W = 560;
const H = 232;
/** The circle, and the square, on one middle line. */
const C = { x: 118, y: 116, r: 102 };
const Q = { x: 342, y: 16, side: 200 };

const tenth = (n: number) => Math.round(n * 10) / 10;
const onCircle = (degrees: number, r = C.r): [number, number] => {
  const a = (degrees * Math.PI) / 180;
  return [tenth(C.x + Math.cos(a) * r), tenth(C.y + Math.sin(a) * r)];
};

/** A slice of the circle, clockwise from one angle to the next. */
const slice = (from: number, to: number) => {
  const [a, b] = [onCircle(from), onCircle(to)];
  return `M${C.x} ${C.y}L${a[0]} ${a[1]}A${C.r} ${C.r} 0 0 1 ${b[0]} ${b[1]}Z`;
};

const mid = { x: Q.x + Q.side / 2, y: Q.y + Q.side / 2 };
const right = Q.x + Q.side;
const foot = Q.y + Q.side;

/** Each box's part of its shape, and where its picture stands. */
const PARTS = [
  { box: "jobs", d: slice(120, 240), at: [52, 116] },
  { box: "gains", d: slice(240, 360), at: [130, 56] },
  { box: "pains", d: slice(0, 120), at: [130, 176] },
  { box: "offer", d: `M${mid.x} ${mid.y}L${right} ${Q.y}L${right} ${foot}Z`, at: [506, 116] },
  {
    box: "adds",
    d: `M${mid.x} ${mid.y}L${Q.x} ${mid.y}L${Q.x} ${Q.y}L${right} ${Q.y}Z`,
    at: [418, 54],
  },
  {
    box: "eases",
    d: `M${mid.x} ${mid.y}L${Q.x} ${mid.y}L${Q.x} ${foot}L${right} ${foot}Z`,
    at: [418, 178],
  },
] as const;

const LINES = {
  circle: nib(ring(C.x, C.y, C.r, C.r, -2.2, 0.2), 2.6, 3),
  square: nib(draftBox(Q.x, Q.y, Q.side, Q.side, { seed: 4, r: 4 }), 2.6, 5),
  spokes: nib(
    [240, 0, 120]
      .map((a) => `M${C.x} ${C.y}L${onCircle(a).join(" ")}`)
      .concat(
        `M${mid.x} ${mid.y}L${Q.x} ${mid.y}`,
        `M${mid.x} ${mid.y}L${right} ${Q.y}`,
        `M${mid.x} ${mid.y}L${right} ${foot}`
      )
      .join(""),
    1.8,
    7
  ),
};

/** Even places for `n` marks between two ends, one alone in the middle. */
const spread = (n: number, from: number, to: number) =>
  Array.from({ length: n }, (_, i) => from + ((to - from) * (i + 0.5)) / n);

export type FitHypotheses = CanvasHandle["hypotheses"];

interface Mark {
  id: string;
  x: number;
  y: number;
  /** Smaller where many share one side. */
  r: number;
  linked: boolean;
  known: boolean;
}

const size = (room: number, n: number) => tenth(Math.min(5.4, (room / Math.max(1, n)) * 0.46));

/** Whether customers have said so: a fact, or a guess that held in the Hypothesis Tracker. */
export function isKnown(item: ProductCanvasItem, hypotheses?: FitHypotheses): boolean {
  const test = linkedTest(item.sentTo, hypotheses);
  return item.evidence === "fact" || (test.state === "tested" && test.result === "validated");
}

/** Where every mark stands and which lines join them. */
export function fitMarks(canvas: ProductCanvas, hypotheses?: FitHypotheses) {
  const lines = (box: string) => itemsOf(canvas, box).filter((i) => i.text.trim());
  const side = (theirs: ProductCanvasItem[], ours: ProductCanvasItem[], down: 1 | -1) => {
    const meets = new Set(ours.flatMap((o) => o.links ?? []));
    // The gains' marks run up from the middle line, the pains' down from it.
    const wants: Mark[] = spread(theirs.length, 6, 58).map((a, i) => {
      const [x, y] = onCircle(a * down, C.r - 13);
      return {
        id: theirs[i].id,
        x,
        y,
        r: size(76, theirs.length),
        linked: meets.has(theirs[i].id),
        known: isKnown(theirs[i], hypotheses),
      };
    });
    const has = new Map(wants.map((w) => [w.id, w]));
    const gives: Mark[] = spread(ours.length, 8, 92).map((off, i) => ({
      id: ours[i].id,
      x: Q.x + 14,
      y: tenth(mid.y + off * down),
      r: size(84, ours.length),
      linked: (ours[i].links ?? []).some((l) => has.has(l)),
      known: false,
    }));
    const joins = gives.flatMap((g, i) =>
      (ours[i].links ?? []).flatMap((l) => {
        const w = has.get(l);
        if (!w) return [];
        const half = tenth((w.x + g.x) / 2);
        return [`M${tenth(g.x - 6)} ${g.y}C${half} ${g.y} ${half} ${w.y} ${tenth(w.x + 6)} ${w.y}`];
      })
    );
    return { wants, gives, joins };
  };
  return {
    pains: side(lines("pains"), lines("eases"), 1),
    gains: side(lines("gains"), lines("adds"), -1),
  };
}

function Dot({ mark, tone }: { mark: Mark; tone: string }) {
  return (
    <>
      <path className="ink-paint ink-fill-paper" d={disc(mark.x, mark.y, mark.r)} />
      {mark.linked ? (
        <>
          <path className={cn("ink-paint", tone)} d={disc(mark.x, mark.y, mark.r)} />
          <path
            className="ink-rule ink-tone-ink"
            d={ring(mark.x, mark.y, mark.r, mark.r, -2, 0.2)}
            strokeWidth={1.8}
          />
        </>
      ) : (
        <path
          className="ink-rule ink-tone-ink"
          d={disc(mark.x, mark.y, mark.r)}
          strokeWidth={1.6}
          strokeDasharray="2.4 2.8"
        />
      )}
    </>
  );
}

export function FitPage({
  canvas,
  hypotheses,
}: {
  canvas: ProductCanvas;
  hypotheses?: FitHypotheses;
}) {
  const { pains, gains } = useMemo(() => fitMarks(canvas, hypotheses), [canvas, hypotheses]);
  const holds = (box: string) => itemsOf(canvas, box).some((i) => i.text.trim());
  const place = (x: number, y: number) => ({
    left: `${(x / W) * 100}%`,
    top: `${(y / H) * 100}%`,
  });
  return (
    <div className="relative mx-auto max-w-2xl">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" focusable="false">
        <path className="ink-paint ink-fill-paper" d={disc(C.x, C.y, C.r)} />
        <path className="ink-paint ink-fill-paper" d={`M${Q.x} ${Q.y}H${right}V${foot}H${Q.x}Z`} />
        {PARTS.map((p) => (
          <path
            key={p.box}
            className="ink-tint"
            d={p.d}
            data-pane={p.box}
            data-filled={holds(p.box) ? "" : undefined}
            style={{
              fill: "var(--tool-pigment, var(--pigment-accent))",
              opacity: holds(p.box) ? 0.28 : 0,
            }}
          />
        ))}
        <path className="ink-fill-ink" d={LINES.spokes} />
        <path className="ink-fill-ink" d={LINES.circle} />
        <path className="ink-fill-ink" d={LINES.square} />
        {[pains, gains].map((s, i) => (
          <g key={i} data-joins={s.joins.length}>
            {s.joins.map((d, n) => (
              <path key={n} className="ink-rule ink-tone-accent" d={d} strokeWidth={2} />
            ))}
            {s.wants.map((m) => (
              <Dot key={m.id} mark={m} tone={m.known ? "ink-fill-success" : "ink-fill-warning"} />
            ))}
            {s.gives.map((m) => (
              <Dot key={m.id} mark={m} tone="ink-fill-accent" />
            ))}
          </g>
        ))}
      </svg>
      {PARTS.map((p) => {
        const art = boxArt("value-proposition", p.box);
        if (!art) return null;
        const there = holds(p.box);
        return (
          <span
            key={p.box}
            className="absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 sm:h-11 sm:w-11"
            style={place(p.at[0], p.at[1])}
          >
            <InkArt
              drawing={there ? art : unpainted(art)}
              still
              prints
              className={cn("h-full w-full", !there && "opacity-60")}
            />
          </span>
        );
      })}
    </div>
  );
}
