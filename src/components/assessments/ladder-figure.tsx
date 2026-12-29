"use client";

/**
 * A ladder check's result as the thing it is named after, in place of the
 * radar: layers as stones on top of each other, a journey as a trail with a
 * stop for each step, conflict levels as a stair. What holds is painted and
 * inked; past the first step that doesn't, the outline is dashed, and an
 * arrow points at that one. Each step has its name and its score written on
 * it, with a solid dot, and the compared round's before it with a hollow one.
 *
 * Inside a `ChartFigure`: its summary and "View as table" carry the numbers,
 * and the drawing is hidden from screen readers.
 */

import { useMemo } from "react";
import { Nib } from "@/components/ink/diagram";
import { SeriesKey, wrapRadarLabel } from "@/components/charts/radar-figure";
import { ChartFigure } from "@/components/shared/chart-card";
import { useBoxWidth } from "@/hooks/use-box-width";
import { scoreText } from "@/lib/assessments/format";
import type { DimensionScore } from "@/lib/assessments/score";
import type { AssessmentScoring } from "@/lib/assessments/types";
import type { ChartTable } from "@/lib/charts/chart-text";
import { draftArrow, draftBox, draftCurve, type Point } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";
import { rungStates, stackBoxes, trailStops, type RungState, type StackLook } from "./ladder-shape";

export interface LadderFigureProps {
  /** The figure's accessible name. */
  label: string;
  look: StackLook | "trail";
  scoring: Extract<AssessmentScoring, { kind: "ladder" }>;
  /** In the check's order, the first at the bottom. */
  dimensions: readonly DimensionScore[];
  /** The step reached, by id (`RoundScore.leading`). */
  leading: readonly string[];
  /** Names this round, and the compared one if there is one. */
  current: string;
  compare?: { dimensions: readonly DimensionScore[]; label: string } | null;
  summary: string;
  table: ChartTable;
  className?: string;
}

interface Rung {
  id: string;
  label: string;
  state: RungState;
  /** Its score, or "no score". */
  score: string;
  scored: boolean;
  before: string | null;
}

export function LadderFigure({
  label,
  look,
  scoring,
  dimensions,
  leading,
  current,
  compare = null,
  summary,
  table,
  className,
}: LadderFigureProps) {
  const [box, boxWidth] = useBoxWidth<HTMLDivElement>();
  const width = Math.max(240, Math.min(440, boxWidth || 400));
  const states = rungStates(scoring, dimensions, leading);
  const rungs: Rung[] = dimensions.map((d, i) => {
    const before = compare?.dimensions.find((c) => c.id === d.id)?.score ?? null;
    return {
      id: d.id,
      label: d.label,
      state: states[i],
      score: d.score === null ? "no score" : scoreText(d.score),
      scored: d.score !== null,
      before: before === null ? null : scoreText(before),
    };
  });
  return (
    <ChartFigure label={label} summary={summary} table={table} className={className}>
      <div ref={box} className="space-y-2" data-testid="ladder-figure" data-look={look}>
        {look === "trail" ? (
          <Trail rungs={rungs} width={width} />
        ) : (
          <Stack look={look} rungs={rungs} width={width} />
        )}
        <SeriesKey current={current} compare={compare?.label} dotsOnly />
      </div>
    </ChartFigure>
  );
}

/** How wide a run of 12 px words is, near enough to keep two of them apart. */
const CHAR = 6.6;
const NAME_CHAR = 6.2;
const DIGIT = 8;

/** What a score takes with its dot, and the compared round's before it with its own. */
const scoreWidth = ({ score, scored }: Rung) => score.length * (scored ? DIGIT : CHAR) + 14;
const beforeWidth = ({ before }: Rung) => (before === null ? 0 : before.length * 7.2 + 24);

/**
 * A step's score, and the compared round's before it. Both end at `x`. On a
 * step's paint the older one takes the text's own colour, to stay readable.
 */
function Scores({
  rung,
  x,
  y,
  painted = false,
}: {
  rung: Rung;
  x: number;
  y: number;
  painted?: boolean;
}) {
  const { scored } = rung;
  const older = painted ? "var(--text)" : "var(--sub)";
  const dot = x - scoreWidth(rung) + 5;
  const before = dot - 14;
  return (
    <>
      <text
        x={x}
        y={y}
        textAnchor="end"
        fontSize={scored ? 14 : 12}
        fill={scored ? "var(--text)" : "var(--sub)"}
        className={scored ? "font-data font-bold" : "ink-word ink-word-sub"}
      >
        {rung.score}
      </text>
      {scored && <circle cx={dot} cy={y - 4.4} r={4} fill="var(--accent)" data-series="current" />}
      {rung.before !== null && (
        <>
          <text x={before} y={y} textAnchor="end" fontSize={12} fill={older} className="font-data">
            {rung.before}
          </text>
          <circle
            cx={before - rung.before.length * 7.2 - 8}
            cy={y - 4}
            r={3.5}
            fill="var(--card)"
            stroke={older}
            strokeWidth={1.75}
            data-series="compare"
          />
        </>
      )}
    </>
  );
}

/** What the scores at a step's end take, with some air before them. */
const scoresWidth = (rung: Rung) => scoreWidth(rung) + beforeWidth(rung) + 8;

/** A step's name, its middle at `y`: on one line or two, and on a third before a word is cut. */
function Name({ rung, x, y, room }: { rung: Rung; x: number; y: number; room: number }) {
  const chars = Math.max(8, Math.floor(room / NAME_CHAR));
  const two = wrapRadarLabel(rung.label, 2, chars);
  const lines = two[1]?.endsWith("…") ? wrapRadarLabel(rung.label, 3, chars) : two;
  const quiet = rung.state === "short" || rung.state === "unscored";
  return (
    <text
      x={x}
      y={y + 4.3 - (lines.length - 1) * 6.75}
      className={cn("ink-word", quiet && "ink-word-sub")}
    >
      {lines.map((line, k) => (
        <tspan key={`${k}-${line}`} x={x} dy={k === 0 ? 0 : 13.5}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

const TOOL_PAINT = { fill: "var(--tool-pigment, var(--pigment-accent))" };

/** Its outline and paint: painted and inked while it holds, dashed past that. */
function Shape({ d, state, seed }: { d: string; state: RungState; seed: number }) {
  const solid = state === "held" || state === "open";
  return (
    <>
      <path className="ink-paint ink-fill-paper" d={d} />
      {(state === "held" || state === "loose") && (
        <path
          className="ink-tint"
          d={d}
          style={state === "held" ? { ...TOOL_PAINT, opacity: 0.42 } : TOOL_PAINT}
        />
      )}
      {solid ? (
        <Nib d={d} width={state === "open" ? 2.8 : 2.2} seed={seed} />
      ) : (
        <path
          className="ink-rule ink-tone-sub"
          d={d}
          strokeWidth={1.5}
          strokeDasharray="4 4"
          data-dashed=""
        />
      )}
    </>
  );
}

/** Points at the step to start with. */
function Here({ x, y }: { x: number; y: number }) {
  const { shaft, head } = draftArrow(x - 20, y, x - 3, y, { seed: 5, head: 8 });
  return (
    <g data-here="">
      <Nib d={shaft} width={3} seed={4} />
      <Nib d={head} width={2.8} seed={6} />
    </g>
  );
}

/** A flag standing at (x, y): on the top once every step holds, or on the level reached. */
function Flag({ x, y, tone }: { x: number; y: number; tone: "success" | "danger" }) {
  const cloth = `M${x} ${y - 23}Q${x + 7} ${y - 24} ${x + 15} ${y - 19}Q${x + 7} ${y - 14.6} ${x} ${y - 13}Z`;
  return (
    <g data-flag="">
      <path className={`ink-fill-${tone}`} d={cloth} />
      <Nib d={cloth} width={1.6} seed={3} />
      <Nib d={`M${x} ${y}L${x} ${y - 24}`} width={2.4} seed={8} />
    </g>
  );
}

function Stack({ look, rungs, width }: { look: StackLook; rungs: Rung[]; width: number }) {
  const top = rungs.reduce((last, r, i) => (r.state === "held" ? i : last), -1);
  // Stones: the whole pile stands. A stair: how far it has gone.
  const flagged = look === "stair" ? top : rungs.every((r) => r.state === "held") ? top : -1;
  const flagOnTop = flagged === rungs.length - 1;
  const { boxes, height, ledge } = useMemo(
    () => stackBoxes(look, rungs.length, width, flagOnTop),
    [look, rungs.length, width, flagOnTop]
  );
  const shapes = useMemo(
    () => boxes.map((b, i) => draftBox(b.x, b.y, b.w, b.h, { seed: i + 3, r: 6 })),
    [boxes]
  );
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      style={{ width }}
      className="mx-auto block h-auto max-w-full"
      aria-hidden="true"
      focusable="false"
    >
      {rungs.map((rung, i) => {
        const b = boxes[i];
        const middle = b.y + b.h / 2;
        return (
          <g key={rung.id} data-rung={rung.state}>
            <Shape d={shapes[i]} state={rung.state} seed={i + 2} />
            <Name rung={rung} x={b.x + 12} y={middle} room={b.w - 24 - scoresWidth(rung)} />
            <Scores
              rung={rung}
              x={b.x + b.w - 12}
              y={middle + 4.8}
              painted={rung.state === "held"}
            />
            {rung.state === "open" && <Here x={b.x} y={middle} />}
          </g>
        );
      })}
      {flagged >= 0 && (
        <Flag
          x={boxes[flagged].x + (look === "stair" ? ledge / 2 - 4 : boxes[flagged].w / 2)}
          y={boxes[flagged].y + 1}
          tone={look === "stair" ? "danger" : "success"}
        />
      )}
    </svg>
  );
}

function Trail({ rungs, width }: { rungs: Rung[]; width: number }) {
  const open = rungs.findIndex((r) => r.state === "open");
  const { stops, height } = useMemo(() => trailStops(rungs.length, open < 0), [rungs.length, open]);
  const last = rungs.length - 1;
  // Trodden as far as the open step; dashed from there on.
  const reach = open < 0 ? last : open;
  const line = (from: number, to: number) =>
    draftCurve(stops.slice(from, to + 1).map((s): Point => [s.x, s.y]));
  const text = Math.max(...stops.map((s) => s.x)) + 28;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      style={{ width }}
      className="mx-auto block h-auto max-w-full"
      aria-hidden="true"
      focusable="false"
    >
      {reach > 0 && <Nib d={line(0, reach)} width={3.4} seed={4} />}
      {reach < last && (
        <path
          className="ink-rule ink-tone-sub"
          d={line(reach, last)}
          strokeWidth={2}
          strokeDasharray="2 6"
        />
      )}
      {open < 0 && <Flag x={stops[last].x} y={stops[last].y - 12} tone="success" />}
      {rungs.map((rung, i) => {
        const { x, y } = stops[i];
        return (
          <g key={rung.id} data-rung={rung.state}>
            <path
              className="ink-rule"
              d={`M${x + 18} ${y}H${text - 8}`}
              stroke="var(--rule)"
              strokeWidth={1.25}
            />
            <Shape
              d={rung.state === "held" ? ring(x, y, 12, 12, -2.2, 0.3) : disc(x, y, 12, 12)}
              state={rung.state}
              seed={i + 2}
            />
            <text x={x} y={y + 4.3} textAnchor="middle" className="ink-word">
              {i + 1}
            </text>
            <Name rung={rung} x={text} y={y} room={width - text - 4 - scoresWidth(rung)} />
            <Scores rung={rung} x={width - 4} y={y + 4.8} />
            {rung.state === "open" && <Here x={x - 13} y={y} />}
          </g>
        );
      })}
    </svg>
  );
}
