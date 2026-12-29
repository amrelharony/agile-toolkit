/** The outlines of the suite's shapes: over the days of the chart, and one beside the other. */

import { memo } from "react";
import { InkArrow } from "@/components/ink/diagram";
import { InkArt } from "@/components/ink/ink-art";
import { Ruler, type RulerMark } from "@/components/ink/ruler";
import { cn } from "@/lib/utils";
import { shapeArtOf, thinned } from "./shapes";
import type { CompareRow, ShapePoint } from "./view";

/**
 * A row of outlines over the chart, each above its day: the shape's name is in
 * the table and the summary. As many as there is room for, the first and the
 * last always there.
 */
export const ShapesOverTime = memo(function ShapesOverTime({
  points,
}: {
  points: readonly ShapePoint[];
}) {
  const n = points.length;
  const [narrow, wide] = [new Set(thinned(n, 6)), new Set(thinned(n, 12))];
  return (
    <div className="ink-slot relative h-10 shrink-0" aria-hidden="true">
      {/* The plot's own edges: the value axis takes 48 px, the margin 16. */}
      <div className="absolute inset-y-0 left-12 right-4">
        {points.map((p, i) => {
          const art = shapeArtOf(p.shape);
          if (!art || !(narrow.has(i) || wide.has(i))) return null;
          return (
            <span
              key={p.id}
              data-shape-day={p.takenOn}
              className={cn(
                "absolute bottom-0 -translate-x-1/2",
                !narrow.has(i) && "hidden sm:block",
                !wide.has(i) && "sm:hidden"
              )}
              style={{ left: `${n > 1 ? (i / (n - 1)) * 100 : 50}%` }}
            >
              <InkArt drawing={art} still className="h-8 w-8 sm:h-9 sm:w-9" />
            </span>
          );
        })}
      </div>
    </div>
  );
});

/** The snapshot's shape turning into today's, and how far each layer's share went. */
export function ThenAndNow({
  thenShape,
  nowShape,
  rows,
}: {
  thenShape: string;
  nowShape: string;
  rows: readonly CompareRow[];
}) {
  const [before, after] = [shapeArtOf(thenShape), shapeArtOf(nowShape)];
  return (
    <div className="flex flex-wrap items-center gap-x-10 gap-y-3" aria-hidden="true">
      {before && after && (
        <div className="ink-slot flex items-center gap-3">
          <InkArt drawing={before} still rich className="h-16 w-16" />
          <svg viewBox="0 0 44 20" className="h-5 w-11 overflow-visible" focusable="false">
            <InkArrow from={[2, 10]} to={[42, 10]} width={2.4} head={10} seed={6} />
          </svg>
          <InkArt drawing={after} still rich className="h-16 w-16" />
        </div>
      )}
      <div className="grid min-w-0 flex-1 basis-60 gap-1">
        {rows.map((r) => {
          const marks: RulerMark[] = [];
          if (r.thenPct !== null && r.nowPct !== null && Math.abs(r.nowPct - r.thenPct) > 3)
            marks.push({ kind: "move", from: r.thenPct, to: r.nowPct });
          if (r.thenPct !== null) marks.push({ kind: "before", at: r.thenPct });
          if (r.nowPct !== null) marks.push({ kind: "now", at: r.nowPct });
          return (
            <div key={r.layer} className="flex items-end gap-2">
              <span className="w-20 shrink-0 text-xs text-sub">{r.label}</span>
              <Ruler marks={marks} ticks={4} className="min-w-0 flex-1" />
            </div>
          );
        })}
      </div>
    </div>
  );
}
