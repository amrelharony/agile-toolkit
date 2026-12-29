import type { CSSProperties } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { ChosenTick } from "@/components/ink/choice-picture";
import { StepLink } from "@/components/ink/ink-circle";
import { GRID_CELL_ART } from "@/components/retro/celebration-grid/cell-art";
import { formatPicture } from "@/components/retro/retro-formats/format-art";
import type { RetroColumn } from "@/lib/constants/retro-formats";
import { nib } from "@/lib/ink/draft";
import * as ART from "@/lib/ink/drawings/options/retro";
import type { InkDrawing } from "@/lib/ink/types";
import { washPath } from "@/lib/ink/wash";
import { cn } from "@/lib/utils";
import type { FactKey } from "../facts-text";
import { PHASES, type BoardPhase } from "../types";

/** The tool's pictures. All decorative: the words beside each say the same. */

const TOOL_PAINT: CSSProperties = { fill: "var(--tool-pigment, var(--pigment-accent))" };

/* ── Columns and facts ───────────────────────────────────────────────── */

const COLUMN_ART: Readonly<Record<string, InkDrawing>> = {
  start: ART.START,
  stop: ART.STOP,
  continue: ART.CONTINUE,
  liked: ART.LIKED,
  learned: ART.LEARNED,
  lacked: ART.LACKED,
  "longed-for": ART.LONGED_FOR,
  anchor: ART.ANCHOR,
  wind: ART.WIND,
  rocks: ART.ROCKS,
  island: ART.ISLAND,
  mad: ART.MAD,
  sad: ART.SAD,
  glad: ART.GLAD,
  drop: ART.DROP,
  add: ART.ADD,
  keep: ART.KEEP,
  improve: ART.IMPROVE,
  "less-of": ART.LESS_OF,
  "more-of": ART.MORE_OF,
  "to-discuss": ART.TO_DISCUSS,
  discussing: ART.CUP_OF_COFFEE,
  done: ART.TALKED_OVER,
  q1: ART.QUARTERS[0],
  q2: ART.QUARTERS[1],
  q3: ART.QUARTERS[2],
  q4: ART.QUARTERS[3],
  highs: ART.HIGHS,
  steady: ART.STEADY,
  lows: ART.LOWS,
  "across-helps": ART.ACROSS,
  "between-us": ART.BETWEEN,
  system: ART.SYSTEM,
  ...GRID_CELL_ART,
};

/** What each fact about the sprint is a fact of. */
export const FACT_ART: Readonly<Record<FactKey, InkDrawing>> = {
  goal: ART.ACT,
  sayDo: ART.SAID_AND_DONE,
  burndown: ART.BURNING_DOWN,
  dates: ART.SPRINT_DATES,
  impediments: ART.ROAD_BLOCK,
  mood: formatPicture({ id: "mad-sad-glad", columns: [] }),
  followThrough: ART.FOLLOWED_UP,
  kudos: ART.LIKED,
};

/** The door a retro is opened with, and the one it is closed with. */
export const ACTIVITY_ART: Readonly<Record<"opening" | "closing", InkDrawing>> = {
  opening: ART.DOOR_OPEN,
  closing: ART.DOOR_SHUT,
};

const own = <T,>(record: Readonly<Record<string, T>>, key: string): T | null =>
  Object.prototype.hasOwnProperty.call(record, key) ? record[key] : null;

/** A column's picture, by the key its format gives it; null for a column the team named. */
export function columnPicture(key: string): InkDrawing | null {
  return own(COLUMN_ART, key);
}

/** Every column's picture, or null when one of them has none: a row of heads is drawn or it isn't. */
export function columnPictures(
  columns: readonly Pick<RetroColumn, "key">[]
): Readonly<Record<string, InkDrawing>> | null {
  const out: Record<string, InkDrawing> = {};
  for (const { key } of columns) {
    const art = columnPicture(key);
    if (!art) return null;
    out[key] = art;
  }
  return out;
}

/* ── The four phases ─────────────────────────────────────────────────── */

export const PHASE_ART: Readonly<Record<BoardPhase, InkDrawing>> = {
  write: ART.WRITE,
  vote: ART.VOTE,
  discuss: ART.DISCUSS,
  actions: ART.ACT,
};

/** Only the lines: for a phase that hasn't come yet. */
const UNPAINTED =
  "opacity-55 [&_.ink-fill:not(.ink-fill-paper)]:hidden [&_.ink-glaze]:hidden [&_.ink-shade]:hidden";

const HERE = washPath({ cx: 24, cy: 24, rx: 23, ry: 21, seed: 9 }, 0.1);

/**
 * One phase on the trail, over its words: its picture painted once it has begun and
 * ticked when it is over, on a dab of the tool's paint while the team is in it.
 */
export function PhaseStop({
  phase,
  current,
  large = false,
}: {
  phase: BoardPhase;
  current: BoardPhase;
  /** For a screen read across a room. */
  large?: boolean;
}) {
  const i = PHASES.findIndex((p) => p.key === phase);
  const here = PHASES.findIndex((p) => p.key === current);
  const end = <span className="h-1.5 min-w-2 flex-1" />;
  return (
    <span
      className="flex w-full items-center gap-1 print:hidden"
      aria-hidden="true"
      data-phase-stop={phase}
    >
      {i > 0 ? <StepLink done={i <= here} className="min-w-2" /> : end}
      <span
        className={cn(
          "ink-slot relative flex shrink-0 items-center justify-center",
          large ? "h-14 w-14 sm:h-24 sm:w-24" : "h-14 w-14"
        )}
      >
        {i === here && (
          <svg viewBox="0 0 48 48" className="absolute inset-0 h-full w-full" focusable="false">
            <path className="ink-tint" d={HERE} style={{ ...TOOL_PAINT, opacity: 0.4 }} />
          </svg>
        )}
        <InkArt
          drawing={PHASE_ART[phase]}
          still
          rich
          className={cn(
            "relative",
            large ? "h-11 w-11 sm:h-[4.5rem] sm:w-[4.5rem]" : "h-11 w-11",
            i > here && UNPAINTED
          )}
        />
        {i < here && (
          <ChosenTick className={cn("absolute right-0 top-0", large && "sm:h-8 sm:w-8")} />
        )}
      </span>
      {i < PHASES.length - 1 ? <StepLink done={i < here} className="min-w-2" /> : end}
    </span>
  );
}

/* ── On a card ───────────────────────────────────────────────────────── */

const POLE = nib("M5.4 18.4L5 1.8", 1.9, 2);
const CLOTH = "M5.2 2.6Q8.8 1 12 3.2Q14.6 5 18 3.4L17.8 10.8Q14.4 12.6 11.6 10.6Q8.6 8.8 5.4 10.2Z";
const CLOTH_LINE = nib(CLOTH, 1.7, 4);
const EARTH = nib("M1.4 18.4Q6 17.2 11 18.4", 1.9, 5);

/**
 * An action item's flag: planted and painted once the card is one, else only its
 * outline. High contrast has no paint, so the planted one is solid there.
 */
export function ActionFlag({ on, className }: { on: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={cn("h-5 w-5 shrink-0", !on && "opacity-70", className)}
      aria-hidden="true"
      focusable="false"
      data-flag={on ? "planted" : "outline"}
    >
      {on && <path className="ink-paint ink-fill-danger" style={{ opacity: 0.8 }} d={CLOTH} />}
      {on && <path className="hidden fill-current [.hc_&]:inline" d={CLOTH} />}
      <path className="fill-current" d={POLE} />
      <path className="fill-current" d={CLOTH_LINE} />
      {on && <path className="fill-current" d={EARTH} />}
    </svg>
  );
}

/** A loop of the pen round the card the team is talking about. */
export function PenRing() {
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="pointer-events-none absolute -inset-1.5 h-[calc(100%+0.75rem)] w-[calc(100%+0.75rem)] overflow-visible"
      aria-hidden="true"
      focusable="false"
      data-pen-ring=""
    >
      <path
        className="ink-rule ink-tone-accent"
        d="M9 1.6Q40 -0.6 97.4 1.8Q100.8 40 98.6 97.6Q50 101 1.8 98.4Q-0.8 52 1.4 2.8Q8 -1.6 30 0"
        strokeWidth={3}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
