"use client";

import type { CSSProperties } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { personPaint } from "@/components/ink/person-badge";
import { disc, ring } from "@/lib/ink/pen";
import type { InkDrawing } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import { FOLDER_CORNERS, cssCorners } from "../../lib/object-ink";

/**
 * What a board's objects share of the site's pen (DNA-SPEC §9): the ring round
 * a selected one, the flat shadow a sheet of paper casts, the paper tag a
 * count stands on, and the round dots of a dot vote. Plain CSS or one small
 * path worked out once: a board holds a thousand of these.
 */

/** What says an object is selected: one hard line in the accent. */
export const SELECTED_RING = "0 0 0 2px var(--accent)";

/** A flat shadow's own colour, on any paper. */
export const HARD_SHADE =
  "color-mix(in srgb, var(--ink-shade) calc(var(--ink-shade-opacity) * 100% + 12%), transparent)";

/**
 * The flat shadow of a sheet on the board. High contrast has none: there the
 * shade is the ground's own black.
 */
export const SHEET_SHADOW = `2px 2px 0 ${HARD_SHADE}`;
/** A mind map's topic casts its own straight down, clear of the limb that leaves its side. */
export const TOPIC_SHADOW = `0 2.5px 0 ${HARD_SHADE}`;

/** A pen line round a sheet, px. */
export const PEN_PX = 1.5;
/** Its ink on the board's own paper: as a note's outline is, some of the paper shows through. */
export const PEN = "color-mix(in srgb, var(--text) 72%, var(--card))";

/** The ring or the shadow round a sheet that has a border of its own. */
export const sheetShadow = (selected: boolean): string => (selected ? SELECTED_RING : SHEET_SHADOW);

/** A slip of paper with a pen line round it, for a count or a short mark on an object. */
export const PAPER_TAG: CSSProperties = {
  background: "var(--card)",
  color: "var(--text)",
  border: "1.25px solid var(--text)",
  borderRadius: "5px 4px 6px 4px / 4px 6px 4px 5px",
};

/** The figures of a count. */
export const COUNT_FONT = "var(--font-mono), ui-monospace, SFMono-Regular, monospace";

/**
 * A drawing from lib/ink/drawings/options/canvas, `size` px square, with
 * `tint` where it is painted: an object's own colour, or a token (not the
 * accent's or its pigment's, which it stands in for).
 */
export function TintedArt({
  drawing,
  tint,
  size,
}: {
  drawing: InkDrawing;
  tint: string;
  size: number;
}) {
  const style = {
    "--accent": tint,
    "--pigment-accent": tint,
    width: size,
    height: size,
    flexShrink: 0,
  } as CSSProperties;
  return (
    <span className="block" style={style}>
      <InkArt drawing={drawing} still className="h-full w-full" />
    </span>
  );
}

// ── A frame's and a kanban's tab ────────────────────────────────────────

/** Its name on a folder's tab, standing on the frame's own top line and hiding it. */
export const FOLDER_TAB: CSSProperties = {
  position: "absolute",
  boxSizing: "border-box",
  border: `${PEN_PX}px solid ${PEN}`,
  borderBottom: "none",
  borderRadius: cssCorners(FOLDER_CORNERS),
  color: "var(--text)",
  fontFamily: "ui-sans-serif, system-ui, sans-serif",
};

// ── A card's marks ──────────────────────────────────────────────────────

const HEAD =
  "M2 14.5Q2.3 9.9 8 9.8Q13.7 9.9 14 14.5ZM8 1.9Q11.2 2 11.2 5.2Q11 8.5 8 8.5Q5 8.5 4.8 5.2Q4.8 2 8 1.9Z";

/** Somebody's head and shoulders in their own paint, 13 px: too small for initials. Decorative. */
export function HeadMark({ name }: { name: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={13}
      height={13}
      style={{ flexShrink: 0 }}
      aria-hidden="true"
      focusable="false"
    >
      <path className={cn("ink-paint", `ink-fill-${personPaint(name)}`)} d={HEAD} opacity={0.9} />
      <path d={HEAD} fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinejoin="round" />
    </svg>
  );
}

/** A leaf off a calendar, 13 px: its band red once the day has passed. Decorative. */
export function LeafMark({ late }: { late: boolean }) {
  return (
    <svg
      viewBox="0 0 14 15"
      width={13}
      height={14}
      style={{ flexShrink: 0 }}
      aria-hidden="true"
      focusable="false"
    >
      <path className="ink-fill-paper" d="M1.6 3.2L12.4 3L12.6 13.4L1.4 13.6Z" />
      <path
        className={cn("ink-paint", late ? "ink-fill-danger" : "ink-fill-warning")}
        d="M1.6 3.2L12.4 3L12.5 6.6L1.5 6.7Z"
      />
      <path
        d="M1.6 3.2L12.4 3L12.6 13.4L1.4 13.6ZM1.5 6.7L12.5 6.6M4.5 1.3V4.4M9.6 1.2V4.3"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.25}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// ── Stick-on dots ───────────────────────────────────────────────────────

const DOT = 9;
const DOT_STEP = 4.2;
/** The most dots drawn one over the other; the count beside them goes on. */
export const DOTS_DRAWN = 5;
const DOT_PATHS = Array.from({ length: DOTS_DRAWN }, (_, i) => {
  const x = 1 + DOT / 2 + i * DOT_STEP;
  const y = 6 + (i % 2) * 0.4;
  return {
    paint: disc(x, y, DOT / 2),
    line: ring(x, y, DOT / 2, DOT / 2 - 0.2, -2.3 + i, 0.3),
  };
});

/** The room `n` dots take, px. */
export const dotsWidth = (n: number): number =>
  Math.round((DOT + 2 + (Math.max(1, Math.min(DOTS_DRAWN, n)) - 1) * DOT_STEP) * 10) / 10;

/**
 * `n` round stick-on dots, one over the next, up to five; an empty ring for
 * none. Decorative: the number beside them is the count.
 */
export function StickDots({ n, most = DOTS_DRAWN }: { n: number; most?: number }) {
  const drawn = Math.min(most, n);
  const width = dotsWidth(drawn);
  return (
    <svg
      viewBox={`0 0 ${width} 12`}
      width={width}
      height={12}
      style={{ flexShrink: 0 }}
      aria-hidden="true"
      focusable="false"
      data-dots={drawn}
    >
      {DOT_PATHS.slice(0, Math.max(1, drawn)).map((dot, i) => (
        <g key={i}>
          {drawn > 0 && <path d={dot.paint} style={{ fill: "var(--pigment-accent3)" }} />}
          <path
            d={dot.line}
            fill="none"
            style={{ stroke: "var(--note-ink, currentColor)" }}
            strokeWidth={1.1}
          />
        </g>
      ))}
    </svg>
  );
}
