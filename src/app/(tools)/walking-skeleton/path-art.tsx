/**
 * What the path is drawn with (DNA-SPEC §9, "Inside a tool"): four lanes, one a
 * layer, and the line a request takes from step to step across them; and the
 * skeleton itself, a layer to a bone. All of it is decoration: every step says
 * its number, layer and state in words, and the list says each layer's count.
 */

import { memo } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { InkCircle } from "@/components/ink/ink-circle";
import { InkLine } from "@/components/ink/diagram";
import { BONES } from "@/lib/ink/drawings/options/walking-skeleton";
import { OPTION_VIEWBOX } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import { LAYERS } from "./skeleton";
import type { Layer } from "./store";

/* ── The lanes ────────────────────────────────────────────────────────── */

/**
 * How wide the four lanes are together, and how far down its row a step stands. A
 * printed row has no buttons, so it is lower.
 */
const TRACK =
  "w-[5.25rem] shrink-0 sm:w-44 [--at:1.625rem] sm:[--at:2.125rem] print:[--at:1.625rem]";

/** A lane in its layer's colour once a step is in it; an empty one is only pencilled in. */
const LANE: Record<Layer, string> = {
  ui: "border-border bg-accent/10",
  api: "border-border bg-accent-green/10",
  data: "border-border bg-accent-3/10",
  infra: "border-border bg-accent-amber/10",
};
const EMPTY_LANE = "border-dashed border-warning/60";

/**
 * The middle of a layer's lane, in percent across the track. A layer from outside
 * the four stands on the line between them, in no lane.
 */
export function laneX(layer: string): number {
  const at = LAYERS.findIndex((l) => l.id === layer);
  return at < 0 ? 50 : at * 25 + 12.5;
}

export type LaneCounts = Readonly<Record<Layer, number>>;

/**
 * The lanes, behind the whole path, each with its name at its top. A phone's lanes
 * are narrower than the names, so there these stand over them by turns, high and
 * low, the high ones on a stalk; the path leaves them the room (`PATH_TOP`).
 */
export function Lanes({ counts }: { counts: LaneCounts }) {
  return (
    <div
      className={cn("pointer-events-none absolute inset-y-0 left-0 flex", TRACK)}
      aria-hidden="true"
    >
      {LAYERS.map((l, i) => (
        <span
          key={l.id}
          className={cn(
            "relative mx-px mt-9 min-w-0 flex-1 rounded-md border sm:mt-0",
            counts[l.id] > 0 ? LANE[l.id] : EMPTY_LANE
          )}
        >
          <span
            className={cn(
              "absolute left-1/2 -translate-x-1/2 text-xs font-medium text-sub sm:top-1.5",
              i % 2 === 0 ? "-top-9" : "-top-[1.125rem]"
            )}
          >
            {l.label}
          </span>
          {i % 2 === 0 && (
            <span className="absolute -top-[1.125rem] left-1/2 h-4 w-px bg-border sm:hidden" />
          )}
        </span>
      ))}
    </div>
  );
}

/** The room over the first step for the lanes' names. */
export const PATH_TOP = "pt-9 sm:pt-7";

/** A piece of the line, stretched to the row it runs through: walked, or still to build. */
function Way({
  d,
  walked,
  className,
  height,
}: {
  d: string;
  walked: boolean;
  className?: string;
  height: string;
}) {
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className={cn("absolute inset-x-0 w-full overflow-visible", className)}
      style={{ height }}
      focusable="false"
      data-way={walked ? "walked" : "ahead"}
    >
      <path
        className={cn("ink-rule", walked ? "ink-tone-ink" : "ink-tone-sub")}
        d={d}
        strokeWidth={walked ? 3 : 2.2}
        strokeDasharray={walked ? undefined : "5 6"}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/**
 * One row's piece of the path: the line in from the step before and out to the
 * step after, and the step's number standing in its layer's lane. It fills the row
 * whatever its height, so the line stays whole beside an open editor.
 */
export const LaneTrack = memo(function LaneTrack({
  index,
  layer,
  done,
  before,
  beforeDone,
  after,
  afterDone,
}: {
  /** The step's place, from 1. */
  index: number;
  layer: string;
  done: boolean;
  /** The layer and state of the step before it, and of the one after. */
  before?: string;
  beforeDone?: boolean;
  after?: string;
  afterDone?: boolean;
}) {
  const x = laneX(layer);
  const from = before === undefined ? x : laneX(before);
  return (
    <span className={cn("pointer-events-none relative", TRACK)} aria-hidden="true">
      {before !== undefined && (
        <Way
          d={`M${from} 0C${from} 62 ${x} 38 ${x} 100`}
          walked={done && beforeDone === true}
          className="top-0"
          height="var(--at)"
        />
      )}
      {after !== undefined && (
        <Way
          d={`M${x} 0C${x - 0.6} 32 ${x + 0.6} 68 ${x} 100`}
          walked={done && afterDone === true}
          className="bottom-0"
          height="calc(100% - var(--at))"
        />
      )}
      <span
        className="absolute -translate-x-1/2 -translate-y-1/2"
        style={{ left: `${x}%`, top: "var(--at)" }}
        data-lane={x}
      >
        <InkCircle
          seed={index}
          paint={done ? "success" : undefined}
          tone={done ? "ink" : "sub"}
          className={cn(
            "font-data",
            index < 100 ? "h-[1.625rem] w-[1.625rem] sm:h-7 sm:w-7" : "h-8 w-8",
            !done && "font-medium text-sub"
          )}
        >
          {index}
        </InkCircle>
      </span>
    </span>
  );
});

/* ── The skeleton ─────────────────────────────────────────────────────── */

/**
 * The bone each layer is, bottom layer first so the skull lies on top, and where
 * the line to its row in the list beside starts and ends (four rows of equal height).
 */
const PARTS: readonly { layer: Layer; from: [number, number]; to: [number, number] }[] = [
  { layer: "infra", from: [40.6, 43.4], to: [48, 42] },
  { layer: "data", from: [32.4, 30.6], to: [48, 30] },
  { layer: "api", from: [42.8, 19.4], to: [48, 18] },
  { layer: "ui", from: [32.6, 7.6], to: [48, 6] },
];

/** The skeleton as far as the path has built it: a layer no step touches is only dashes. */
export function SkeletonFigure({ counts }: { counts: LaneCounts }) {
  return (
    <span className="ink-slot relative block h-28 w-28 shrink-0" aria-hidden="true">
      {PARTS.map(({ layer }) => {
        const drawing = BONES[layer];
        return counts[layer] > 0 ? (
          <InkArt
            key={layer}
            drawing={drawing}
            still
            rich
            className="absolute inset-0 h-full w-full"
          />
        ) : (
          <svg
            key={layer}
            viewBox={OPTION_VIEWBOX}
            className="absolute inset-0 h-full w-full"
            focusable="false"
            data-missing={layer}
          >
            <path
              className="ink-rule ink-tone-sub"
              d={drawing.strokes.map((s) => s.d).join("")}
              strokeWidth={0.8}
              strokeDasharray="1.6 1.8"
            />
          </svg>
        );
      })}
      <svg
        viewBox={OPTION_VIEWBOX}
        className="absolute inset-0 h-full w-full overflow-visible"
        focusable="false"
      >
        {PARTS.map(({ layer, from, to }, i) => (
          <InkLine key={layer} from={from} to={to} width={0.8} tone="sub" seed={i + 3} />
        ))}
      </svg>
    </span>
  );
}
