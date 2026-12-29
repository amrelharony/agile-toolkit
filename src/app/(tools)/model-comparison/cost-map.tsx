"use client";

/**
 * Price against quality: the eval score up, the output price across, a dot for
 * each ranked model that has both. Cheap and good is the washed corner. The
 * table under it holds every value, so the whole map is a picture only.
 */

import { useMemo } from "react";
import { InkArrow } from "@/components/ink/diagram";
import { useBoxWidth } from "@/hooks/use-box-width";
import { textWidth } from "@/lib/charts/chart-text";
import { washPath } from "@/lib/ink/wash";
import type { ModelEntry } from "@/lib/stores/workspace-types";

/** With fewer the table says it at a glance. */
export const MAP_MIN = 3;
const DOT = 6.5;
const LABEL = { height: 15, max: 150 };

type Priced = ModelEntry & { outputCostPer1k: number; evalScore: number };
export const onMap = (m: ModelEntry): m is Priced =>
  m.outputCostPer1k !== undefined && m.evalScore !== undefined;

export const STATUS_PAINT: Record<ModelEntry["status"], string> = {
  production: "var(--success)",
  evaluation: "var(--info)",
  experimental: "var(--warning)",
  deprecated: "var(--card)",
};

/** The next 1, 2 or 5 of its power of ten: a scale's end. 1 for a scale of nothing. */
export function scaleEnd(v: number): number {
  if (!(v > 0)) return 1;
  const power = 10 ** Math.floor(Math.log10(v));
  const step = [1, 2, 5, 10].find((s) => v <= s * power * 1.000001) ?? 10;
  return Number((step * power).toPrecision(1));
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
const apart = (a: Box, b: Box) =>
  a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;

/** A name cut to the room a label has. The table has it whole. */
function short(name: string): string {
  if (textWidth(name) <= LABEL.max) return name;
  let cut = name;
  while (cut.length > 1 && textWidth(`${cut}…`) > LABEL.max) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

/** Where everything goes on a map `width` px wide. A name without a free place is left to the table. */
export function layoutMap(models: readonly Priced[], width: number) {
  const height = width < 480 ? 280 : 320;
  const plot = { left: 46, right: width - 14, top: 30, bottom: height - 40 };
  const dear = scaleEnd(Math.max(0, ...models.map((m) => m.outputCostPer1k)));
  const gap = 1 - Math.min(1, ...models.map((m) => m.evalScore));
  const step = gap <= 0.45 ? 0.1 : 0.2;
  const rows = Math.min(Math.round(1 / step), Math.max(2, Math.ceil(gap / step + 0.2)));
  const low = 1 - rows * step;
  const x = (price: number) => plot.left + (plot.right - plot.left) * (price / dear);
  const y = (score: number) => plot.bottom - (plot.bottom - plot.top) * ((score - low) / (1 - low));

  const dots = models.map((m) => ({ model: m, x: x(m.outputCostPer1k), y: y(m.evalScore) }));
  const taken: Box[] = dots.map((d) => ({
    left: d.x - DOT - 2,
    right: d.x + DOT + 2,
    top: d.y - DOT - 1,
    bottom: d.y + DOT + 1,
  }));
  const placed = dots.map((d) => {
    const label = short(d.model.name);
    const w = textWidth(label) + 4;
    const [right, left, middle] = [d.x + DOT + 4, d.x - DOT - 4 - w, d.x - w / 2];
    const [level, over, under] = [d.y - 7.5, d.y - DOT - 17, d.y + DOT + 2];
    const spots: [number, number][] = [
      [right, level],
      [left, level],
      [middle, over],
      [middle, under],
      [right - 6, over + 3],
      [right - 6, under - 3],
      [left + 6, over + 3],
      [left + 6, under - 3],
    ];
    const free = spots
      .map(([l, t]) => ({ left: l, right: l + w, top: t, bottom: t + LABEL.height }))
      .find(
        (box) =>
          box.left >= plot.left + 2 &&
          box.right <= width &&
          box.top >= plot.top - 16 &&
          box.bottom <= plot.bottom - 1 &&
          taken.every((other) => apart(box, other))
      );
    if (free) taken.push(free);
    return { ...d, label: free && { text: label, x: free.left + 2, y: free.top + 11.5 } };
  });
  return {
    height,
    plot,
    dots: placed,
    across: [0, dear / 2, dear].map((v) => ({ at: x(v), text: `$${Number(v.toPrecision(2))}` })),
    up: Array.from({ length: rows + 1 }, (_, i) => low + i * step).map((v) => ({
      at: y(v),
      text: `${Math.round(v * 100)}%`,
    })),
  };
}

export function CostMap({ ranked, left }: { ranked: readonly ModelEntry[]; left: string[] }) {
  const [ref, room] = useBoxWidth<HTMLDivElement>();
  const width = room || 760;
  const map = useMemo(() => layoutMap(ranked.filter(onMap), width), [ranked, width]);
  const { plot, height } = map;
  const [w, h] = [plot.right - plot.left, plot.bottom - plot.top];
  const corner = useMemo(
    () =>
      washPath(
        { cx: plot.left + w * 0.2, cy: plot.top + h * 0.21, rx: w * 0.17, ry: h * 0.22, seed: 12 },
        0.1
      ),
    [plot.left, plot.top, w, h]
  );
  return (
    <div className="mb-4 print:break-inside-avoid" aria-hidden="true" data-cost-map="">
      <div ref={ref} className="relative w-full" style={{ aspectRatio: `${width} / ${height}` }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="absolute inset-0 h-full w-full"
          focusable="false"
        >
          <path className="ink-tint ink-fill-success" d={corner} style={{ opacity: 0.22 }} />
          {map.up.map((t) => (
            <g key={t.text}>
              <path
                d={`M${plot.left} ${t.at}H${plot.right}`}
                className="ink-rule"
                stroke="var(--rule)"
                strokeWidth={1}
              />
              <text
                x={plot.left - 8}
                y={t.at + 4}
                textAnchor="end"
                className="ink-word ink-word-sub"
              >
                {t.text}
              </text>
            </g>
          ))}
          {map.across.map((t, i) => (
            <text
              key={t.text}
              x={t.at}
              y={plot.bottom + 18}
              textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}
              className="ink-word ink-word-sub"
            >
              {t.text}
            </text>
          ))}
          <InkArrow
            from={[plot.left, plot.bottom]}
            to={[plot.right + 10, plot.bottom]}
            seed={3}
            width={2}
          />
          <InkArrow
            from={[plot.left, plot.bottom]}
            to={[plot.left, plot.top - 16]}
            seed={8}
            width={2}
          />
          <text x={plot.left + 12} y={plot.top - 14} className="ink-word">
            Eval
          </text>
          <text x={plot.right} y={plot.bottom + 34} textAnchor="end" className="ink-word">
            Out $/1k
          </text>
          {map.dots.map((d) => (
            <g key={d.model.id} data-dot={d.model.id}>
              <title>{`${d.model.name}: $${d.model.outputCostPer1k}, ${(d.model.evalScore * 100).toFixed(0)}%`}</title>
              <circle
                cx={d.x}
                cy={d.y}
                r={DOT}
                fill={STATUS_PAINT[d.model.status]}
                stroke="var(--text)"
                strokeWidth={1.75}
              />
              {d.label && (
                // An edge of paper, or a line of the grid strikes the name out.
                <text
                  x={d.label.x}
                  y={d.label.y}
                  className="ink-word"
                  stroke="var(--card)"
                  strokeWidth={4}
                  strokeLinejoin="round"
                  style={{ paintOrder: "stroke" }}
                >
                  {d.label.text}
                </text>
              )}
            </g>
          ))}
        </svg>
      </div>
      <p className="text-xs text-sub">Top left: a high score for a low price.</p>
      {left.length > 0 && (
        <p className="line-clamp-2 text-xs text-sub">Not on the map: {left.join(", ")}</p>
      )}
    </div>
  );
}
