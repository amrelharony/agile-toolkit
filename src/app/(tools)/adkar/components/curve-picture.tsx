"use client";

/**
 * A group on the change curve: the valley as ground to walk on, a milestone with
 * its number under each of the seven stages, the shoe prints of the readings
 * before, a dotted hop from each stage to the next one read, and somebody
 * standing where the group is now, as the row of stages above draws them.
 *
 * Laid out for the room it gets, so its words stay 12 px on a phone. ChartFigure
 * hides it from assistive tech and gives the readings as a table.
 */

import { useMemo } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { InkBox, InkLine, Nib } from "@/components/ink/diagram";
import { useBoxWidth } from "@/hooks/use-box-width";
import { CHANGE_CURVE_STAGES, stageNumber } from "@/lib/adkar/curve";
import { draftCurve, type Point } from "@/lib/ink/draft";
import { CURVE_ART } from "@/lib/ink/drawings/options/adkar";
import { r1 } from "@/lib/ink/rng";
import type { ChangeCurveReading, ChangeCurveStage } from "@/lib/stores/workspace-types";

/** How deep each stage lies, from the highest (0) to the lowest point (1). */
const DEPTH: Record<ChangeCurveStage, number> = {
  surprised: 0.12,
  resisting: 0.44,
  frustrated: 0.78,
  low: 1,
  trying: 0.7,
  deciding: 0.34,
  owning: 0,
};

const FIGURE = 52;
/** The highest and the lowest the way goes, and the bottom of the ground. */
const HIGH = FIGURE + 8;
const LOW = HIGH + 74;
export const CURVE_HEIGHT = LOW + 62;

/** Where a stage's place on the way is, on a drawing `wide` px across. */
export function curvePlace(stage: ChangeCurveStage, wide: number): Point {
  const edge = Math.max(24, wide * 0.07);
  const step = (wide - edge * 2) / (CHANGE_CURVE_STAGES.length - 1);
  return [edge + step * (stageNumber(stage) - 1), HIGH + (LOW - HIGH) * DEPTH[stage]];
}

/** How steep the way is at a stage, so that prints beside each other keep under it. */
export function steepness(stage: ChangeCurveStage, wide: number): number {
  const k = CHANGE_CURVE_STAGES.indexOf(stage);
  const [x1, y1] = curvePlace(CHANGE_CURVE_STAGES[Math.max(0, k - 1)], wide);
  const [x2, y2] = curvePlace(CHANGE_CURVE_STAGES[Math.min(6, k + 1)], wide);
  return (y2 - y1) / (x2 - x1);
}

/** One shoe on a 12-unit square, its heel at the bottom left. */
const SOLE = "M5.4 7.4Q3.6 4.6 5.2 1.8Q7.4 0.2 9.2 2Q10.4 4.6 8.6 7.6Q7 8.8 5.4 7.4Z";
const HEEL = "M5 9.4Q6.8 10.4 8.4 9.5Q8.6 12 6.6 12.2Q4.6 11.8 5 9.4Z";
const PRINT = 13;
const ROWS = 2;

/** How many prints a stage shows, and how many more it only counts. */
export function printsAt(count: number, wide: number): { shown: number; more: number } {
  const across = Math.max(2, Math.min(5, Math.floor((wide * 0.86) / 6 / PRINT)));
  const places = across * ROWS;
  // The number takes the room of two prints.
  return count <= places
    ? { shown: count, more: 0 }
    : { shown: places - 2, more: count - places + 2 };
}

/** The hops between readings that follow each other at different stages, each way once. */
export function hopsOf(
  curve: readonly ChangeCurveReading[]
): { from: ChangeCurveStage; to: ChangeCurveStage }[] {
  const seen = new Set<string>();
  return curve.flatMap((r, k) => {
    const from = curve[k - 1]?.stage;
    if (!from || from === r.stage || seen.has(`${from}>${r.stage}`)) return [];
    seen.add(`${from}>${r.stage}`);
    return [{ from, to: r.stage }];
  });
}
/** More hops than this are a tangle: the prints alone say where the group was. */
const HOPS_MAX = 7;

export function CurvePicture({ curve }: { curve: readonly ChangeCurveReading[] }) {
  const [ref, room] = useBoxWidth<HTMLDivElement>();
  const wide = room || 560;
  const base = CURVE_HEIGHT - 4;
  const { way, ground, at } = useMemo(() => {
    const places = CHANGE_CURVE_STAGES.map((s) => curvePlace(s, wide));
    const first = places[0];
    const last = places[places.length - 1];
    const line = draftCurve([[2, first[1] - 4], ...places, [wide - 2, last[1] - 2]]);
    return {
      way: line,
      ground: `${line}L${wide - 2} ${base}L2 ${base}Z`,
      at: new Map(CHANGE_CURVE_STAGES.map((s, k) => [s, places[k]])),
    };
  }, [wide, base]);

  const latest = curve[curve.length - 1];
  const before = curve.slice(0, -1);
  const hops = hopsOf(curve);
  const now = latest && at.get(latest.stage);

  return (
    <div ref={ref} className="relative w-full" style={{ height: CURVE_HEIGHT }}>
      <svg
        viewBox={`0 0 ${wide} ${CURVE_HEIGHT}`}
        // On paper the box is another width than the measured one: the way keeps under its stages.
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full overflow-visible"
        aria-hidden="true"
      >
        <path className="ink-tint ink-fill-moss" d={ground} style={{ opacity: 0.34 }} />
        <InkLine from={[2, base]} to={[wide - 2, base]} tone="sub" width={1.6} seed={4} />
        <Nib d={way} width={3.2} seed={2} />
        {CHANGE_CURVE_STAGES.map((s, k) => {
          const [x, y] = at.get(s) as Point;
          const slope = steepness(s, wide);
          const n = before.filter((r) => r.stage === s).length;
          const { shown, more } = printsAt(n, wide);
          const across = Math.min(
            shown + (more ? 2 : 0),
            Math.ceil((shown + (more ? 2 : 0)) / (n > 3 ? ROWS : 1))
          );
          return (
            <g key={s} data-stage={s} data-prints={n}>
              <InkBox x={x - 11} y={base - 21} w={22} h={21} r={8} seed={k + 2} width={1.7}>
                <text className="ink-word" x={x} y={base - 6} textAnchor="middle">
                  {stageNumber(s)}
                </text>
              </InkBox>
              {Array.from({ length: shown }, (_, i) => {
                const row = Math.floor(i / across);
                const inRow = Math.min(across, shown + (more ? 2 : 0) - row * across);
                const px = x + ((i % across) - (inRow - 1) / 2) * PRINT - 6;
                const py = y + 8 + row * (PRINT + 1) + (px + 6 - x) * slope;
                return (
                  <g key={i} transform={`translate(${r1(px)} ${r1(py)})`} className="ink-fill-ink">
                    <path d={SOLE} />
                    <path d={HEEL} />
                  </g>
                );
              })}
              {more > 0 && (
                <text
                  className="ink-word"
                  x={x + (across / 2) * PRINT}
                  y={y + 8 + PRINT + 12 + (across / 4) * PRINT * slope}
                  textAnchor="end"
                >
                  +{more}
                </text>
              )}
            </g>
          );
        })}
        {hops.length <= HOPS_MAX &&
          hops.map(({ from, to }) => {
            const [x1, y1] = at.get(from) as Point;
            const [x2, y2] = at.get(to) as Point;
            // Forward hops go over the way; one back goes lower, so the two don't lie on each other.
            const lift = (x2 > x1 ? 20 : 9) + Math.abs(x2 - x1) * 0.1;
            return (
              <path
                key={`${from}-${to}`}
                className="ink-rule ink-tone-ink"
                d={`M${r1(x1)} ${r1(y1 - 7)}Q${r1((x1 + x2) / 2)} ${r1(Math.min(y1, y2) - lift)} ${r1(x2)} ${r1(y2 - 7)}`}
                strokeWidth={2}
                strokeDasharray="0.5 5"
                data-hop={`${from} ${to}`}
              />
            );
          })}
      </svg>
      {latest && now && (
        <span
          className="absolute"
          style={{
            left: `${(now[0] / wide) * 100}%`,
            top: now[1] - FIGURE + 3,
            width: FIGURE,
            height: FIGURE,
            marginLeft: -FIGURE / 2,
          }}
          data-now={latest.stage}
        >
          <InkArt drawing={CURVE_ART[latest.stage]} still rich prints className="h-full w-full" />
        </span>
      )}
    </div>
  );
}
