"use client";

/**
 * The shared radar: 3 to 12 axes on one scale, one series drawn solid and
 * an optional second one dashed (a comparison), theme colours only, inside
 * a `ChartFigure`, which gives it a one-sentence summary and a "View as
 * table", so the drawing itself is hidden from screen readers. Drawn on
 * the pattern of Psych Safety's and EBM's radars without importing either
 * (those stay as they are; moving them onto this one is a later follow-up).
 *
 * An axis the first series has no value for (a dimension with too few
 * answers) sits at the centre and its label says "no score", so a gap
 * never reads as a low score. Labels wrap onto at most three short lines
 * and grow away from their spoke, so twelve of them still fit a phone.
 *
 * Callers with fewer than 3 or more than 12 axes draw bars instead
 * (`radarFits`); given them anyway, this draws nothing.
 */

import { ChartFigure } from "@/components/shared/chart-card";
import { NO_VALUE, type ChartTable } from "@/lib/charts/chart-text";

/** How many axes a radar can draw. */
export const RADAR_AXES = { min: 3, max: 12 } as const;

/** Whether `n` axes make a readable radar. */
export function radarFits(n: number): boolean {
  return Number.isInteger(n) && n >= RADAR_AXES.min && n <= RADAR_AXES.max;
}

export interface RadarAxis {
  /** Unique among the axes (a dimension id). */
  id: string;
  /** Plain words, shown beside the spoke and in the table. */
  label: string;
}

export interface RadarSeries {
  /** Names it in the legend and the table ("This round", "Previous round"). */
  label: string;
  /** One value per axis, in axis order; null where there is no score. */
  values: readonly (number | null)[];
}

export interface RadarFigureProps {
  /** The figure's accessible name ("Scores by dimension"). */
  label: string;
  axes: readonly RadarAxis[];
  /** The scale the values sit on: `min` at the centre, `max` at the rim. */
  range: { min: number; max: number };
  /** One or two: the first solid, the second dashed. Any after the second are left out. */
  series: readonly RadarSeries[];
  /** The figure's one-sentence summary; default: each axis's first value. */
  summary?: string;
  /** The "View as table" rows; default: one row per axis, a column per series. */
  table?: ChartTable;
  /** The table's first column; default "Dimension". */
  axisHeading?: string;
  /** A value as text; default: at most 2 decimal places. */
  format?: (value: number) => string;
  className?: string;
}

/** The drawing's box, in viewBox units. */
export const RADAR_FIGURE_BOX = { width: 400, height: 330, cx: 200, cy: 165, radius: 88 } as const;
const { width: WIDTH, height: HEIGHT, cx: CX, cy: CY, radius: RADIUS } = RADAR_FIGURE_BOX;
const FONT = 11;
const LINE = 13;
const GAP = 8;
/** Characters a label line holds before it wraps. */
const LINE_CHARS = 13;
const MAX_LINES = 3;
const RINGS = [0.25, 0.5, 0.75, 1];

const defaultFormat = (v: number) => String(Math.round(v * 100) / 100);

/** A 0–1 share of `range`, clamped. */
function share(value: number, range: { min: number; max: number }): number {
  const span = range.max - range.min;
  if (!(span > 0) || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, (value - range.min) / span));
}

/** Axis `i` of `n`, starting straight up and going clockwise. */
function angleOf(i: number, n: number): number {
  return -Math.PI / 2 + (2 * Math.PI * i) / n;
}

function pointAt(i: number, n: number, r: number) {
  const a = angleOf(i, n);
  return { x: CX + Math.cos(a) * r, y: CY + Math.sin(a) * r };
}

/** A label as at most `max` lines of about LINE_CHARS characters, the last cut with "…". */
export function wrapRadarLabel(text: string, max = MAX_LINES): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  for (const word of words) {
    const last = lines[lines.length - 1];
    if (last !== undefined && `${last} ${word}`.length <= LINE_CHARS) {
      lines[lines.length - 1] = `${last} ${word}`;
    } else {
      lines.push(word);
    }
  }
  if (lines.length <= max) return lines;
  const kept = lines.slice(0, max);
  const tail = kept[max - 1];
  kept[max - 1] = `${tail.length > LINE_CHARS - 1 ? tail.slice(0, LINE_CHARS - 1) : tail}…`;
  return kept;
}

export interface RadarLabelPlacement {
  x: number;
  /** The first line's baseline. */
  y: number;
  anchor: "start" | "middle" | "end";
  lines: string[];
}

/**
 * Where axis `i` of `n`'s label goes: centred above the top spoke and
 * below the bottom one, growing outwards; beside a side spoke, growing
 * away from it and centred on it.
 */
export function radarLabelPlacement(
  i: number,
  n: number,
  label: string,
  scored: boolean
): RadarLabelPlacement {
  const lines = scored
    ? wrapRadarLabel(label)
    : [...wrapRadarLabel(label, MAX_LINES - 1), "no score"];
  const a = angleOf(i, n);
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const rim = pointAt(i, n, RADIUS + GAP);
  if (Math.abs(cos) < 0.3) {
    const up = sin < 0;
    return {
      x: rim.x,
      y: up ? rim.y - (lines.length - 1) * LINE - 2 : rim.y + FONT,
      anchor: "middle",
      lines,
    };
  }
  return {
    x: rim.x,
    y: rim.y - ((lines.length - 1) * LINE) / 2 + 4,
    anchor: cos > 0 ? "start" : "end",
    lines,
  };
}

const polygon = (values: readonly number[], n: number, range: { min: number; max: number }) =>
  values
    .map((v, i) => pointAt(i, n, RADIUS * share(v, range)))
    .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
    .join(" ");

/** The default summary: the first series' value on each axis, then what it is compared with. */
function defaultSummary(
  axes: readonly RadarAxis[],
  series: readonly RadarSeries[],
  range: { min: number; max: number },
  format: (v: number) => string
): string {
  const [first, second] = series;
  const parts = axes.map((a, i) => {
    const v = first?.values[i];
    return `${a.label} ${typeof v === "number" ? format(v) : "no score"}`;
  });
  const lead = `${first?.label ?? "Scores"}, of ${format(range.max)}: ${parts.join(", ")}.`;
  return second ? `${lead} The dashed line is ${second.label.toLowerCase()}.` : lead;
}

export function RadarFigure({
  label,
  axes,
  range,
  series,
  summary,
  table,
  axisHeading = "Dimension",
  format = defaultFormat,
  className,
}: RadarFigureProps) {
  const n = axes.length;
  const drawn = series.slice(0, 2);
  if (!radarFits(n) || drawn.length === 0) return null;
  const [current, compare] = drawn;
  const valuesOf = (s: RadarSeries) => axes.map((_, i) => s.values[i] ?? null);
  const filled = (s: RadarSeries) =>
    valuesOf(s).map((v) => (typeof v === "number" ? v : range.min));
  const currentValues = valuesOf(current);
  const compareScored = compare ? valuesOf(compare).some((v) => typeof v === "number") : false;
  const anyScored = currentValues.some((v) => typeof v === "number");

  const rows: ChartTable = table ?? {
    columns: [axisHeading, ...drawn.map((s) => s.label)],
    rows: axes.map((a, i) => [
      a.label,
      ...drawn.map((s) => {
        const v = s.values[i];
        return typeof v === "number" ? format(v) : NO_VALUE;
      }),
    ]),
  };

  return (
    <ChartFigure
      label={label}
      summary={summary ?? defaultSummary(axes, drawn, range, format)}
      table={rows}
      className={className}
    >
      <div className="space-y-2">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="mx-auto h-auto w-full max-w-[400px]"
          aria-hidden="true"
          data-testid="radar-figure"
        >
          {RINGS.map((level) => (
            <polygon
              key={level}
              points={polygon(
                axes.map(() => range.min + level * (range.max - range.min)),
                n,
                range
              )}
              fill="none"
              stroke="var(--border)"
              strokeWidth={1}
            />
          ))}
          {axes.map((a, i) => {
            const rim = pointAt(i, n, RADIUS);
            const place = radarLabelPlacement(i, n, a.label, typeof currentValues[i] === "number");
            return (
              <g key={a.id} data-axis={a.id}>
                <line x1={CX} y1={CY} x2={rim.x} y2={rim.y} stroke="var(--border)" />
                <text
                  x={place.x}
                  y={place.y}
                  fontSize={FONT}
                  fill="var(--sub)"
                  textAnchor={place.anchor}
                  className="font-data"
                >
                  {place.lines.map((line, k) => (
                    <tspan key={`${k}-${line}`} x={place.x} dy={k === 0 ? 0 : LINE}>
                      {line}
                    </tspan>
                  ))}
                </text>
              </g>
            );
          })}
          {compare && compareScored && (
            <polygon
              points={polygon(filled(compare), n, range)}
              fill="none"
              stroke="var(--sub)"
              strokeDasharray="4 3"
              strokeWidth={1.5}
              data-series="compare"
            />
          )}
          {anyScored && (
            <>
              <polygon
                points={polygon(filled(current), n, range)}
                fill="var(--accent)"
                fillOpacity={0.18}
                stroke="var(--accent)"
                strokeWidth={2}
                data-series="current"
              />
              {currentValues.map((v, i) => {
                if (typeof v !== "number") return null;
                const p = pointAt(i, n, RADIUS * share(v, range));
                return <circle key={axes[i].id} cx={p.x} cy={p.y} r={2.5} fill="var(--accent)" />;
              })}
            </>
          )}
        </svg>
        <div
          className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-sub"
          aria-hidden="true"
        >
          <span className="flex min-w-0 items-center gap-1 [overflow-wrap:anywhere]">
            <span className="inline-block h-2 w-3 shrink-0 rounded bg-accent" />
            {current.label}
          </span>
          {compare && (
            <span className="flex min-w-0 items-center gap-1 [overflow-wrap:anywhere]">
              <span className="inline-block h-2 w-3 shrink-0 rounded border border-dashed border-sub" />
              {compare.label}
            </span>
          )}
        </div>
      </div>
    </ChartFigure>
  );
}
