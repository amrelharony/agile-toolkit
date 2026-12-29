"use client";

/**
 * A radar of levels 1 to 5: a web ruled by hand with a ring for each level,
 * numbered up its first spoke, the ring that is aimed at drawn heavier with a
 * flag on it, the time before in dashes. A name without a level sits at the
 * centre, under the first ring. It is laid out for the room it has, so its names
 * are 12 px on a phone too. Platform Maturity scores the same five levels and
 * draws its radar with this.
 *
 * What it shows is written elsewhere on the page or in the card's table; the
 * points also say it to a mouse that rests on them.
 */

import { useId, useMemo, type ReactNode } from "react";
import { Radar } from "lucide-react";
import { chartTheme } from "@/components/charts/chart-theme";
import { HeadingIcon } from "@/components/ink/heading-icon";
import { PoleFlag } from "@/components/ink/ruler";
import { ChartFigure } from "@/components/shared/chart-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useBoxWidth } from "@/hooks/use-box-width";
import { textWidth, type ChartTable } from "@/lib/charts/chart-text";
import { draftWeb, webPoint } from "@/lib/ink/draft";

const LEVELS = 5;
const RINGS = [1, 2, 3, 4, 5].map((l) => l / LEVELS);
const LINE = 14;
const GAP = 11;
const RADIUS = { min: 60, max: 138 };
/** How far a corner's name may move in from its spoke on a phone; it goes up or down with the rim. */
const SLIDE = 14;

export interface LevelAxis {
  name: string;
  /** Its level, 1 to 5; null without one. */
  level: number | null;
  /** The time before. */
  before?: number;
  /** A line of its own under the name. */
  note?: string;
  /** What a mouse on its point reads. */
  tip: string;
}

export interface WebLabel {
  x: number;
  /** The first line's baseline. */
  y: number;
  anchor: "start" | "middle" | "end";
  lines: string[];
}

export interface WebLayout {
  height: number;
  cx: number;
  cy: number;
  radius: number;
  labels: WebLabel[];
}

/** A name in at most two lines of about the same length. */
function halves(name: string): string[] {
  const words = name.split(" ").filter(Boolean);
  if (words.length < 2) return [name];
  const cuts = words
    .slice(1)
    .map((_, i) => [words.slice(0, i + 1).join(" "), words.slice(i + 1).join(" ")]);
  const widest = (lines: string[]) => Math.max(...lines.map((l) => textWidth(l)));
  return cuts.reduce((best, cut) => (widest(cut) < widest(best) ? cut : best));
}

/**
 * Where the web and its names go on a drawing `width` px wide. Names stand
 * whole beside their spokes; with less room they take two lines, and on the
 * smallest phones the two at the sides move up over the ends of their spokes, so
 * the web keeps its size. `note` keeps a line free under every name, so nothing moves when a
 * name gets its level.
 */
export function layoutWeb(names: readonly string[], width: number, note?: string): WebLayout {
  const n = names.length;
  const cx = width / 2;
  const angles = names.map((_, i) => -Math.PI / 2 + (2 * Math.PI * i) / n);
  const across = angles.map((a) => Math.abs(Math.cos(a)));
  const noteWidth = note ? textWidth(note) : 0;
  const widthOf = (lines: readonly string[]) =>
    Math.max(noteWidth, ...lines.map((l) => textWidth(l)));
  /** How big the web can be with these names beside it; `slide` lets a corner's name move in a little. */
  const fit = (named: string[][], slide = 0, over = false) =>
    named.reduce(
      (radius, lines, i) => {
        if (across[i] < 0.3) return radius;
        const free = cx - widthOf(lines) - 2;
        // Over the end of its spoke a name ends short of the rim.
        if (across[i] > 0.95) return Math.min(radius, over ? free + 2 : free - GAP);
        return Math.min(radius, (free + slide) / across[i] - GAP);
      },
      Math.min(RADIUS.max, cx - 6)
    );

  const whole = names.map((name) => [name]);
  const split = names.map(halves);
  const [named, over, radius] = ((): [string[][], boolean, number] => {
    const wide = fit(whole);
    if (wide >= RADIUS.max - 10) return [whole, false, wide];
    const beside = fit(split, SLIDE);
    if (beside >= RADIUS.min) return [split, false, beside];
    return [split, true, fit(split, SLIDE, true)];
  })();
  const r = Math.floor(Math.max(RADIUS.min, radius));
  const tall = (i: number) => (named[i].length - 1 + (note ? 1 : 0)) * LINE;
  const sidesTall = Math.max(...names.map((_, i) => (across[i] > 0.95 ? tall(i) : 0)));

  // Each name's place from the middle of the web; the web is set under them after.
  const beside = names.map((_, i): WebLabel | null => {
    if (across[i] < 0.3) return null;
    const lines = named[i];
    const [x, y] = webPoint(0, 0, r + GAP, i, n);
    const side = Math.sign(x);
    const anchor = side > 0 ? "start" : "end";
    if (across[i] > 0.95) {
      if (!over) return { x: cx + x, y: y - tall(i) / 2 + 4, anchor, lines };
      return {
        x: cx + side * (cx - 2),
        y: -tall(i) - 13,
        anchor: side > 0 ? "end" : "start",
        lines,
      };
    }
    const slid = Math.max(0, Math.abs(x) + widthOf(lines) + 2 - cx);
    const up = y - tall(i) + 3 - slid * 0.45;
    return {
      x: cx + x - side * slid,
      // Clear of the names at the sides, where those stand over their spokes.
      y: y > 0 ? y + 9 + slid * 0.45 : over ? Math.min(up, -sidesTall - LINE - 17 - tall(i)) : up,
      anchor,
      lines,
    };
  });
  const labels = beside.map((label, i): WebLabel => {
    if (label) return label;
    const lines = named[i];
    const half = widthOf(lines) / 2 + 4;
    const near = (above: boolean) =>
      beside.flatMap((l, k) =>
        l && l.y < 0 === above && across[k] < 0.95 && Math.abs(l.x - cx) < half
          ? [above ? l.y - LINE : l.y + tall(k) + LINE]
          : []
      );
    // Over or under the names at the corners where those reach in as far as this one.
    return Math.sin(angles[i]) < 0
      ? { x: cx, y: Math.min(-r - GAP - 2, ...near(true)) - tall(i), anchor: "middle", lines }
      : { x: cx, y: Math.max(r + GAP + 9, ...near(false)), anchor: "middle", lines };
  });
  const cy = Math.ceil(Math.max(r + 6, ...labels.map((l) => 14 - l.y)));
  const height = Math.ceil(cy + Math.max(r + 6, ...labels.map((l, i) => l.y + tall(i) + 6)));
  for (const label of labels) label.y += cy;
  return { height, cx, cy, radius: r, labels };
}

const shapeOf = (levels: readonly number[], { cx, cy, radius }: WebLayout) =>
  levels
    .map((l, i) => webPoint(cx, cy, (radius * l) / LEVELS, i, levels.length))
    .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
    .join(" ");

/** On the scale: a corrupt level can't leave the web. */
const onScale = (v: number | null | undefined) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(LEVELS, Math.max(0, v)) : 0;

/** A word cut out of the lines behind it: on the smallest phones a name reaches over the rim. */
const CUT_OUT = { paintOrder: "stroke", stroke: "var(--card)", strokeWidth: 3 } as const;

export function LevelWeb({
  axes,
  aim,
  note,
}: {
  axes: readonly LevelAxis[];
  /** The level aimed at: its ring is drawn heavier, with a flag. */
  aim?: number;
  /** The words any axis may have as its `note`, so that their room is kept. */
  note?: string;
}) {
  const [ref, room] = useBoxWidth<HTMLDivElement>();
  const width = room || 560;
  const names = axes.map((a) => a.name).join("\n");
  const drawn = useMemo(() => {
    const at = layoutWeb(names.split("\n"), width, note);
    const n = at.labels.length;
    return {
      at,
      web: draftWeb(at.cx, at.cy, at.radius, n, RINGS),
      aim: aim ? draftWeb(at.cx, at.cy, (at.radius * aim) / LEVELS, n, [], 60).rim : "",
    };
  }, [names, width, note, aim]);
  const { at, web } = drawn;
  const { cx, cy, radius, labels, height } = at;
  const n = axes.length;
  const scored = axes.some((a) => a.level !== null);
  const compared = axes.some((a) => a.before !== undefined);
  // The flag stands in the middle of the aim's side between the first two spokes.
  const [ax, ay] = webPoint(cx, cy, (radius * (aim ?? 0)) / LEVELS, 0, n);
  const [bx, by] = webPoint(cx, cy, (radius * (aim ?? 0)) / LEVELS, 1, n);
  return (
    <div
      ref={ref}
      // On a phone it takes the card's margin too.
      className="relative max-sm:-mx-4"
      style={{ aspectRatio: `${width} / ${height}` }}
      data-level-web={radius}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="absolute inset-0 h-full w-full"
        focusable="false"
      >
        <path className="ink-rule" d={web.web} stroke="var(--rule)" strokeWidth={1.25} />
        <path className="ink-rule" d={web.rim} stroke="var(--border)" strokeWidth={1.25} />
        {drawn.aim && (
          <path
            className="ink-rule ink-tone-accent"
            d={drawn.aim}
            strokeWidth={1.75}
            data-aim={aim}
          />
        )}
        {compared && (
          <polygon
            points={shapeOf(
              axes.map((a) => onScale(a.before)),
              at
            )}
            fill="none"
            stroke={chartTheme.colors.purple}
            strokeWidth={1.75}
            strokeDasharray="4 3"
            strokeLinejoin="round"
            data-series="before"
          />
        )}
        {scored && (
          <polygon
            points={shapeOf(
              axes.map((a) => onScale(a.level)),
              at
            )}
            fill={chartTheme.colors.cyan}
            fillOpacity={0.18}
            stroke={chartTheme.colors.cyan}
            strokeWidth={2.25}
            strokeLinejoin="round"
            data-series="now"
          />
        )}
        {RINGS.map((_, k) =>
          // Every other ring where they are close together.
          k % 2 && radius < 100 ? null : (
            <text
              key={k}
              x={cx - 7}
              y={cy - (radius * (k + 1)) / LEVELS + 4}
              textAnchor="end"
              className="ink-word ink-word-sub"
              style={CUT_OUT}
            >
              {k + 1}
            </text>
          )
        )}
        {axes.map((a, i) => {
          const label = labels[i];
          return (
            <text
              key={a.name}
              x={label.x}
              y={label.y}
              textAnchor={label.anchor}
              className="ink-word ink-word-sub"
              style={CUT_OUT}
              data-axis=""
            >
              {[...label.lines, ...(a.note ? [a.note] : [])].map((line, k) => (
                <tspan key={k} x={label.x} dy={k === 0 ? 0 : LINE}>
                  {line}
                </tspan>
              ))}
            </text>
          );
        })}
        {axes.map((a, i) => {
          if (a.level === null) return null;
          const [x, y] = webPoint(cx, cy, (radius * onScale(a.level)) / LEVELS, i, n);
          return (
            <g key={a.name}>
              <title>{a.tip}</title>
              <circle cx={x} cy={y} r={14} fill="transparent" />
              <circle
                cx={x}
                cy={y}
                r={5}
                fill={chartTheme.colors.cyan}
                stroke="var(--card)"
                strokeWidth={2}
                data-point={a.level}
              />
            </g>
          );
        })}
      </svg>
      {aim !== undefined && (
        <PoleFlag
          className="absolute"
          style={{
            left: `${(((ax + bx) / 2 - 2.5) / width) * 100}%`,
            top: `${(((ay + by) / 2 - 21) / height) * 100}%`,
          }}
        />
      )}
    </div>
  );
}

/** One line under a web: a mark as it is drawn there, and what it is. */
function Key({ mark, children }: { mark: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {mark}
      {children}
    </span>
  );
}

const stroke = (color: string, dash?: string) => (
  <svg viewBox="0 0 22 10" className="h-2.5 w-[22px]" focusable="false">
    <path d="M1 5L21 5" stroke={color} strokeWidth={2.25} strokeDasharray={dash} />
  </svg>
);

/** What the web's marks are, in the order they matter. */
export function WebKeys({ now, before, aim }: { now?: string; before?: string; aim?: string }) {
  return (
    <p
      className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-sub"
      aria-hidden="true"
    >
      {before && <Key mark={stroke(chartTheme.colors.purple, "4 3")}>{before}</Key>}
      {now && <Key mark={stroke(chartTheme.colors.cyan)}>{now}</Key>}
      {aim && <Key mark={<PoleFlag className="h-4 w-2.5" />}>{aim}</Key>}
    </p>
  );
}

/** The card round a web: its title names the figure, as a chart card's does. */
export function LevelWebCard({
  title,
  summary,
  table,
  children,
}: {
  title: string;
  summary?: string;
  table?: ChartTable;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle
          className="flex min-w-0 items-center gap-2 font-display text-lg text-text"
          id={id}
        >
          <HeadingIcon icon={Radar} seed={title} />
          <span className="min-w-0 break-words">{title}</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ChartFigure labelledBy={id} summary={summary} table={table} caption={title}>
          {children}
        </ChartFigure>
      </CardContent>
    </Card>
  );
}
