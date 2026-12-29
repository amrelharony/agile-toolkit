/**
 * What the map is drawn with (DNA-SPEC §9, "Inside a tool"), the way a story map
 * hangs on a wall: the journey is a road along the top, its steps are signs that
 * stand on it, and under each slice runs the line where that release ends, with
 * the slice's flag on it. All of it is decoration; names and numbers stay text.
 */

import { memo, type ReactNode } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { draftHead, draftLine, nib } from "@/lib/ink/draft";
import { WALKER } from "@/lib/ink/drawings/options/story-mapper";
import { cn } from "@/lib/utils";
import type { CardShape } from "./card-colors";

/** The room between two columns, in px (`mr-3`): the road runs on through it. */
const GAP = 12;

/* ── The whole map on one sheet of paper ──────────────────────────────── */

/** The widest board an A4 sheet takes, in px: a browser makes a page smaller by a third at most. */
export const SHEET = 1000;
/** The slice column and the board's own padding, which every map has. */
const BESIDE = 172 + 24;
/** The narrowest column a card can still be read in. */
const PAPER_MIN = 120;

/**
 * How a map of `steps` columns prints: the columns share the sheet, and once they
 * would be too narrow to read the whole board gets smaller instead (`zoom`).
 */
export function paperFit(steps: number, colWidth: number): { column: number; zoom: number } {
  const n = Math.max(1, steps);
  const gaps = (n - 1) * GAP;
  const share = Math.floor((SHEET - BESIDE - gaps) / n);
  const column = Math.min(colWidth, Math.max(PAPER_MIN, share));
  const zoom = Math.min(1, SHEET / (BESIDE + gaps + n * column));
  return { column, zoom: Math.floor(zoom * 1000) / 1000 };
}

/* ── The road along the top ───────────────────────────────────────────── */

const ROAD_H = 14;
/** How deep in that room the road lies. */
const ROAD_Y = 10;

/** The road under one step's sign, to where the next column starts; an arrow ends the last. */
export const Road = memo(function Road({
  width,
  seed,
  last,
}: {
  width: number;
  seed: number;
  last: boolean;
}) {
  const end = width + (last ? 2 : GAP);
  return (
    <svg
      width={width + GAP}
      height={ROAD_H}
      viewBox={`0 0 ${width + GAP} ${ROAD_H}`}
      // On paper a column may be narrower: the road is as long as it is there.
      preserveAspectRatio="none"
      className="pointer-events-none block shrink-0 overflow-visible print:w-[calc(var(--paper-column)+12px)]"
      aria-hidden="true"
      focusable="false"
      data-road={last ? "end" : ""}
    >
      {/* The posts the sign stands on. */}
      <path
        className="ink-rule ink-tone-ink"
        d={`M22 0L22.4 ${ROAD_Y}M${width - 22} 0L${width - 22.4} ${ROAD_Y}`}
        strokeWidth={2.4}
      />
      <path
        className="ink-rule ink-tone-ink"
        d={draftLine(-1, ROAD_Y, end, ROAD_Y, { seed, bow: 1 })}
        strokeWidth={3}
      />
      {last && (
        <path
          className="ink-fill-ink"
          d={nib(draftHead(end + 1, ROAD_Y, 0, 10, seed), 3, seed + 2)}
        />
      )}
    </svg>
  );
});

const START = draftLine(2, ROAD_Y, 100, ROAD_Y, { seed: 3, bow: 1 });

/** Where the road starts: whoever takes the journey, in the corner over the slices. */
export function RoadStart() {
  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-0"
      aria-hidden="true"
      data-road="start"
    >
      <InkArt drawing={WALKER} still rich className="absolute bottom-[3px] left-3 h-11 w-11" />
      <svg
        viewBox={`0 0 100 ${ROAD_H}`}
        preserveAspectRatio="none"
        className="block w-full overflow-visible"
        style={{ height: ROAD_H }}
        focusable="false"
      >
        <path
          className="ink-rule ink-tone-ink"
          d={START}
          strokeWidth={3}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}

/* ── A slice's flag and the line its release ends at ──────────────────── */

const LINE = "M0 5C22 3.6 46 6.2 70 4.6C82 4 92 5.4 100 5";

/** The dashed line under a slice, across everything: above it ships before what is under it. */
export function ReleaseLine({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 100 10"
      preserveAspectRatio="none"
      className={cn("pointer-events-none absolute inset-x-0 bottom-0 h-2.5 w-full", className)}
      aria-hidden="true"
      focusable="false"
      data-release-line=""
    >
      <path
        className="ink-rule ink-tone-ink"
        d={LINE}
        strokeWidth={2}
        strokeDasharray="10 7"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

const TOOL_PAINT = "var(--tool-pigment, var(--pigment-accent))";
const CLOTH =
  "M1 2.4C18 -0.4 34 5.2 52 3C68 1 84 3.4 98.6 2L91 15L98.8 27.4C82 29.6 66 26 50 28.2C34 30 16 25.6 1 28.6Z";

/** The slice's flag: a pole down to its release line, and the slice's number on the cloth. */
export function SliceFlag({ children }: { children: ReactNode }) {
  return (
    <>
      <svg
        viewBox="0 0 6 100"
        preserveAspectRatio="none"
        className="pointer-events-none absolute bottom-[5px] left-0 top-0 w-1.5"
        style={{ height: "calc(100% - 5px)" }}
        aria-hidden="true"
        focusable="false"
      >
        <path
          className="ink-rule ink-tone-ink"
          d="M3 0.4C2.4 30 3.6 70 3 100"
          strokeWidth={2.6}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span className="relative isolate -ml-[7px] inline-flex h-[30px] items-center pb-px pl-3 pr-5 text-xs font-semibold text-text">
        <svg
          viewBox="0 0 100 31"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 -z-10 h-full w-full overflow-visible"
          aria-hidden="true"
          focusable="false"
        >
          <path d={CLOTH} fill="var(--card)" />
          <path className="ink-tint" d={CLOTH} style={{ fill: TOOL_PAINT, opacity: 0.4 }} />
          <path
            className="ink-rule ink-tone-ink"
            d={CLOTH}
            strokeWidth={1.75}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {children}
      </span>
    </>
  );
}

/* ── A card's mark ────────────────────────────────────────────────────── */

/** One shape a colour, so the colours differ for an eye that can't tell them apart. */
const SHAPES: Record<CardShape, string> = {
  dot: "M8 2.4C11.4 2.2 13.7 4.8 13.6 8C13.6 11.2 11.2 13.7 8 13.6C4.8 13.6 2.3 11.2 2.4 8C2.4 4.8 4.8 2.5 8 2.4Z",
  bar: "M1.8 5.4L14.2 5L14.4 10.8L2 11.2Z",
  triangle: "M8.2 1.8L14.4 13.4L1.6 13.8Z",
  square: "M2.6 2.8L13.2 2.4L13.6 13.2L2.8 13.6Z",
  ring: "M8 1.9C11.6 1.8 14.2 4.6 14.1 8C14.1 11.6 11.4 14.2 8 14.1C4.4 14.1 1.8 11.4 1.9 8C1.9 4.5 4.5 1.9 8 1.9ZM8 5.6C6.6 5.6 5.6 6.6 5.6 8C5.6 9.4 6.6 10.4 8 10.4C9.4 10.4 10.4 9.4 10.4 8C10.4 6.6 9.4 5.6 8 5.6Z",
  diamond: "M8 1.6L14.4 8L8 14.4L1.6 8Z",
};

/** The shape of a card's colour, painted in it. */
export function CardMark({
  shape,
  tone,
  className,
}: {
  shape: CardShape;
  /** The colour's text class, e.g. `text-accent`. */
  tone: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={cn("pointer-events-none h-3 w-3 shrink-0", tone, className)}
      aria-hidden="true"
      focusable="false"
      data-card-shape={shape}
    >
      <path d={SHAPES[shape]} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}
