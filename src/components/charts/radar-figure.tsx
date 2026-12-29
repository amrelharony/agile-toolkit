"use client";

/**
 * The shared radar: 3 to 12 axes on one scale, one series drawn solid and
 * an optional second one dashed with hollow dots (a comparison), theme
 * colours only, inside a `ChartFigure`, which gives it a one-sentence
 * summary and a "View as table", so the drawing itself is hidden from
 * screen readers. Drawn on the pattern of Psych Safety's and EBM's radars
 * without importing either (those stay as they are; moving them onto this
 * one is a later follow-up).
 *
 * Each axis names its first series' score under its label. An axis without
 * one (a dimension with too few answers) has no dot and says "no score", so
 * a gap never reads as a low score. The drawing is laid out for the width it
 * has, so its words stay 12 px on a phone: they wrap onto at most three short
 * lines and grow away from their spoke, so twelve of them still fit.
 *
 * Callers with fewer than 3 or more than 12 axes draw bars instead
 * (`radarFits`); given them anyway, this draws nothing.
 */

import { useMemo } from "react";
import { ChartFigure } from "@/components/shared/chart-card";
import { useBoxWidth } from "@/hooks/use-box-width";
import { NO_VALUE, type ChartTable } from "@/lib/charts/chart-text";
import { draftWeb, nib, webPoint } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";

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
  /** Axes whose score gets a ring round it: the ones the summary names. */
  ringed?: readonly string[];
  className?: string;
}

/** The drawing is laid out in px: no wider than this, however wide the page. */
const MAX_WIDTH = 440;
const MIN_WIDTH = 240;
/** Its width before it has been measured (and where nothing is laid out). */
const DEFAULT_WIDTH = 400;
const RADIUS = { min: 48, max: 118 };
/** `.ink-word`'s size, about how wide one of its letters is, and from line to line. */
const FONT = 12;
const CHAR = 6.6;
const LINE = 14;
/** From a label's last line to its score, with room for a ring round it. */
const SCORE_LINE = 18;
/** From the rim to a label. */
const GAP = 9;
/** Characters a label line holds before it wraps; fewer in a narrow drawing. */
const LINE_CHARS = 13;
const NARROW = { below: 340, chars: 10 } as const;
const MAX_LINES = 3;

const defaultFormat = (v: number) => String(Math.round(v * 100) / 100);

/** A 0–1 share of `range`, clamped. */
function share(value: number, range: { min: number; max: number }): number {
  const span = range.max - range.min;
  if (!(span > 0) || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, (value - range.min) / span));
}

/** A ring of the web for each whole step of the scale; quarters where that is too many. */
function ringsOf(range: { min: number; max: number }): number[] {
  const steps = range.max - range.min;
  const n = Number.isInteger(steps) && steps >= 2 && steps <= 6 ? steps : 4;
  return Array.from({ length: n }, (_, i) => (i + 1) / n);
}

/** Axis `i` of `n`, starting straight up and going clockwise. */
function angleOf(i: number, n: number): number {
  return -Math.PI / 2 + (2 * Math.PI * i) / n;
}

/** `text` on lines of about `chars` characters; a word may break after its hyphen. */
function linesOf(text: string, chars: number): string[] {
  const lines: string[] = [];
  for (const word of text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean)) {
    (word.match(/[^-]+-*|-+/g) ?? []).forEach((piece, k) => {
      const last = lines[lines.length - 1];
      const joined = `${last}${k === 0 ? " " : ""}${piece}`;
      if (last !== undefined && joined.length <= chars) lines[lines.length - 1] = joined;
      else lines.push(piece);
    });
  }
  return lines;
}

/**
 * A label as at most `max` lines of about `chars` characters: a little longer
 * ones where that saves its last word, and the last cut with "…" where not.
 */
export function wrapRadarLabel(text: string, max = MAX_LINES, chars = LINE_CHARS): string[] {
  let room = chars;
  let lines = linesOf(text, room);
  while (lines.length > max && room < LINE_CHARS) {
    room += 1;
    lines = linesOf(text, room);
  }
  if (lines.length <= max) return lines;
  const kept = lines.slice(0, max);
  const tail = kept[max - 1];
  kept[max - 1] = `${tail.length > room - 1 ? tail.slice(0, room - 1) : tail}…`;
  return kept;
}

export interface RadarLabelPlacement {
  /** From the web's middle. */
  x: number;
  /** The first line's baseline, from the web's middle. */
  y: number;
  anchor: "start" | "middle" | "end";
  lines: string[];
}

/**
 * Where axis `i` of `n`'s label goes, from the web's middle: centred above
 * the top spoke and below the bottom one; beside any other, growing away
 * from it. A scored axis keeps a line more, for its score.
 */
export function radarLabelPlacement(
  i: number,
  n: number,
  label: string,
  scored: boolean,
  radius: number = RADIUS.max,
  chars: number = LINE_CHARS
): RadarLabelPlacement {
  const lines = scored
    ? wrapRadarLabel(label, MAX_LINES, chars)
    : [...wrapRadarLabel(label, MAX_LINES - 1, chars), "no score"];
  const a = angleOf(i, n);
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  const height = lines.length * LINE + (scored ? SCORE_LINE : 0);
  return {
    x: cos * (radius + GAP),
    y: sin * (radius + GAP) + (height / 2) * (sin - 1) + FONT - 1.5,
    anchor: Math.abs(cos) < 0.1 ? "middle" : cos > 0 ? "start" : "end",
    lines,
  };
}

/** As large a web as leaves every side label its room in `width`. */
function radiusFor(labels: readonly string[], width: number, chars: number): number {
  const n = labels.length;
  return labels.reduce<number>((radius, label, i) => {
    const side = Math.abs(Math.cos(angleOf(i, n)));
    if (side < 0.1) return radius;
    const lines = wrapRadarLabel(label, MAX_LINES, chars);
    const widest = Math.max(...lines.map((line) => line.length)) * CHAR;
    return Math.max(RADIUS.min, Math.min(radius, (width / 2 - widest - 2) / side - GAP));
  }, RADIUS.max);
}

export interface RadarLayout {
  width: number;
  height: number;
  cx: number;
  cy: number;
  radius: number;
  places: RadarLabelPlacement[];
}

/** The whole drawing for a box `width` px wide: its web, and each label's place in it. */
export function radarLayout(
  labels: readonly string[],
  scored: readonly boolean[],
  width: number
): RadarLayout {
  const w = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, width || DEFAULT_WIDTH));
  const chars = w < NARROW.below ? NARROW.chars : LINE_CHARS;
  const radius = radiusFor(labels, w, chars);
  const places = labels.map((label, i) =>
    radarLabelPlacement(i, labels.length, label, scored[i], radius, chars)
  );
  const top = Math.min(...places.map((p) => p.y - FONT));
  const bottom = Math.max(
    ...places.map((p, i) => p.y + (p.lines.length - 1) * LINE + (scored[i] ? SCORE_LINE : 0) + 6)
  );
  const cy = Math.ceil(Math.max(radius + 6, -top));
  const cx = w / 2;
  return {
    width: w,
    height: Math.ceil(cy + Math.max(radius + 6, bottom)),
    cx,
    cy,
    radius,
    places: places.map((p) => ({ ...p, x: cx + p.x, y: cy + p.y })),
  };
}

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
  ringed,
  className,
}: RadarFigureProps) {
  const drawn = series.slice(0, 2);
  if (!radarFits(axes.length) || drawn.length === 0) return null;
  const [current, compare] = drawn;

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
        <RadarPlot
          axes={axes}
          range={range}
          current={current.values}
          compare={compare?.values}
          format={format}
          ringed={ringed}
        />
        <SeriesKey current={current.label} compare={compare?.label} />
      </div>
    </ChartFigure>
  );
}

/** What the two kinds of line and dot stand for; `dotsOnly` for a picture without the lines. */
export function SeriesKey({
  current,
  compare,
  dotsOnly = false,
}: {
  current: string;
  compare?: string;
  dotsOnly?: boolean;
}) {
  const sign = dotsOnly
    ? { viewBox: "8 0 12 12", className: "h-3 w-3 shrink-0" }
    : { viewBox: "0 0 28 12", className: "h-3 w-7 shrink-0" };
  return (
    <div
      className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-sub"
      aria-hidden="true"
    >
      <span className="flex min-w-0 items-center gap-1.5 [overflow-wrap:anywhere]">
        <svg {...sign} focusable="false">
          {!dotsOnly && <path d="M1 6H27" stroke="var(--accent)" strokeWidth={2} />}
          <circle cx={14} cy={6} r={4.5} fill="var(--accent)" />
        </svg>
        {current}
      </span>
      {compare !== undefined && (
        <span className="flex min-w-0 items-center gap-1.5 [overflow-wrap:anywhere]">
          <svg {...sign} focusable="false">
            {!dotsOnly && (
              <path d="M1 6H27" stroke="var(--sub)" strokeWidth={1.5} strokeDasharray="4 3" />
            )}
            <circle
              cx={14}
              cy={6}
              r={3.5}
              fill="var(--card)"
              stroke="var(--sub)"
              strokeWidth={1.75}
            />
          </svg>
          {compare}
        </span>
      )}
    </div>
  );
}

/** A score's width in the data face, 12 px. */
const scoreWidth = (text: string) => text.length * 7.2;

/**
 * The web alone, for a page that names it and gives its scores in words itself
 * (`RadarFigure` brings a summary and a table).
 */
export function RadarPlot({
  axes,
  range,
  current,
  compare,
  format = defaultFormat,
  ringed = [],
}: {
  axes: readonly RadarAxis[];
  range: { min: number; max: number };
  current: readonly (number | null)[];
  compare?: readonly (number | null)[];
  format?: (value: number) => string;
  ringed?: readonly string[];
}) {
  const [box, boxWidth] = useBoxWidth<HTMLDivElement>();
  const n = axes.length;
  const now = axes.map((_, i) => current[i] ?? null);
  const before = axes.map((_, i) => compare?.[i] ?? null);
  const { width, height, cx, cy, radius, places } = radarLayout(
    axes.map((a) => a.label),
    now.map((v) => v !== null),
    boxWidth
  );
  const { min, max } = range;
  const web = useMemo(
    () => draftWeb(cx, cy, radius, n, ringsOf({ min, max })),
    [cx, cy, radius, n, min, max]
  );
  const at = (i: number, value: number) => {
    const [x, y] = webPoint(cx, cy, radius * share(value, range), i, n);
    return { x, y };
  };
  const polygon = (values: readonly (number | null)[]) =>
    values
      .map((v, i) => at(i, v ?? min))
      .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
      .join(" ");
  const some = (values: readonly (number | null)[]) => values.some((v) => v !== null);

  return (
    // On a phone the web may use the card's padding too.
    <div ref={box} className="-mx-2 sm:mx-0">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width }}
        className="mx-auto block h-auto max-w-full"
        aria-hidden="true"
        data-testid="radar-figure"
      >
        {/* The web is ruled by hand; the scores on it are plotted exactly. */}
        <path className="ink-rule" d={web.web} stroke="var(--rule)" strokeWidth={1.25} />
        <path className="ink-rule" d={web.rim} stroke="var(--border)" strokeWidth={1.25} />
        {axes.map((a, i) => {
          const { x, y, anchor, lines } = places[i];
          const value = now[i];
          const score = value === null ? null : format(value);
          const scoreY = y + (lines.length - 1) * LINE + SCORE_LINE;
          const half = scoreWidth(score ?? "") / 2;
          const middle = anchor === "start" ? x + half : anchor === "end" ? x - half : x;
          return (
            <g key={a.id} data-axis={a.id}>
              <text x={x} y={y} textAnchor={anchor} className="ink-word ink-word-sub">
                {lines.map((line, k) => (
                  <tspan key={`${k}-${line}`} x={x} dy={k === 0 ? 0 : LINE}>
                    {line}
                  </tspan>
                ))}
              </text>
              {score !== null && (
                <text
                  x={x}
                  y={scoreY}
                  textAnchor={anchor}
                  fontSize={FONT}
                  fill="var(--text)"
                  className="font-data font-semibold"
                >
                  {score}
                </text>
              )}
              {score !== null && ringed.includes(a.id) && (
                <path
                  className="ink-fill-ink"
                  d={nib(ring(middle, scoreY - 4.4, half + 6, 9, -2.4, 0.5), 1.7, i + 2)}
                  data-ringed=""
                />
              )}
            </g>
          );
        })}
        {some(before) && (
          <polygon
            points={polygon(before)}
            fill="none"
            stroke="var(--sub)"
            strokeDasharray="4 3"
            strokeWidth={1.5}
            data-series="compare"
          />
        )}
        {some(now) && (
          <polygon
            points={polygon(now)}
            fill="var(--accent)"
            fillOpacity={0.18}
            stroke="var(--accent)"
            strokeWidth={2}
            data-series="current"
          />
        )}
        {/* The two ends of the scale, on the first spoke, clear of the lines they stand on. */}
        <g stroke="var(--card)" strokeWidth={3.5} paintOrder="stroke" strokeLinejoin="round">
          <text className="ink-word ink-word-sub" x={cx - 8} y={cy - radius + 5} textAnchor="end">
            {format(max)}
          </text>
          <text className="ink-word ink-word-sub" x={cx} y={cy + 16} textAnchor="middle">
            {format(min)}
          </text>
        </g>
        {before.map((v, i) => {
          if (v === null) return null;
          const { x, y } = at(i, v);
          return (
            <circle
              key={axes[i].id}
              cx={x}
              cy={y}
              r={3.5}
              fill="var(--card)"
              stroke="var(--sub)"
              strokeWidth={1.75}
            />
          );
        })}
        {now.map((v, i) => {
          if (v === null) return null;
          const { x, y } = at(i, v);
          return (
            <circle
              key={axes[i].id}
              cx={x}
              cy={y}
              r={5}
              fill="var(--accent)"
              stroke="var(--card)"
              strokeWidth={2}
            />
          );
        })}
      </svg>
    </div>
  );
}
