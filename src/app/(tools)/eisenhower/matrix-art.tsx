import { InkArt } from "@/components/ink/ink-art";
import {
  CARD_PASSED_ON,
  PAPER_IN_BIN,
  RINGED_DAY,
  RINGING_ALARM,
} from "@/lib/ink/drawings/options/eisenhower";
import { draftBox, draftHatch, draftLine, nib } from "@/lib/ink/draft";
import type { InkDrawing } from "@/lib/ink/types";
import type { EisenhowerQuadrant } from "@/lib/prioritization/methods/eisenhower";
import { cn } from "@/lib/utils";

/**
 * What the matrix is drawn with: each pane's picture and coat of paint, the
 * cross ruled between them, a miniature for the form, and the tray of tasks
 * nobody has sorted. All decorative.
 */

export const PANE_ART: Readonly<Record<EisenhowerQuadrant, InkDrawing>> = {
  do: RINGING_ALARM,
  schedule: RINGED_DAY,
  delegate: CARD_PASSED_ON,
  delete: PAPER_IN_BIN,
};

/** The same paint, thin enough for words and full in the miniature. */
const TINT: Readonly<Record<EisenhowerQuadrant, string>> = {
  do: "ink-tint ink-fill-danger",
  schedule: "ink-tint ink-fill-accent",
  delegate: "ink-tint ink-fill-warning",
  delete: "ink-tint ink-fill-sub",
};
const PAINT: Readonly<Record<EisenhowerQuadrant, string>> = {
  do: "ink-paint ink-fill-danger",
  schedule: "ink-paint ink-fill-accent",
  delegate: "ink-paint ink-fill-warning",
  delete: "ink-tint ink-fill-sub",
};

/** Brushed by hand: no edge of a pane's coat is quite straight. */
const COATS: Readonly<Record<EisenhowerQuadrant, string>> = {
  do: "M0.6 1.4Q50 -0.4 99.4 1Q100.4 50 99.2 98.6Q50 100.4 1 99Q-0.4 50 0.6 1.4Z",
  schedule: "M0.8 0.8Q48 1.6 99.2 0.4Q100 46 99.6 99.2Q52 98.6 0.6 99.4Q1.6 52 0.8 0.8Z",
  delegate: "M0.4 0.6Q52 1.4 99.2 1.2Q98.8 50 99.6 98.8Q46 100.2 0.8 99.2Q0 48 0.4 0.6Z",
  delete: "M1 1.2Q50 0 99.6 0.8Q99 52 99.4 99.4Q50 98.8 0.6 98.8Q0.4 50 1 1.2Z",
};

/** The coat of paint a pane's tasks lie on. */
export function PaneCoat({ quadrant }: { quadrant: EisenhowerQuadrant }) {
  return (
    <svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 -z-10 h-full w-full"
      aria-hidden="true"
      focusable="false"
    >
      <path className={TINT[quadrant]} d={COATS[quadrant]} />
    </svg>
  );
}

/** One arm of the cross, ruled along its whole gutter however long that grows. */
export function CrossLine({ across, className }: { across?: boolean; className?: string }) {
  return (
    <svg
      viewBox={across ? "0 0 100 12" : "0 0 12 100"}
      preserveAspectRatio="none"
      className={cn("pointer-events-none h-full w-full overflow-visible", className)}
      aria-hidden="true"
      focusable="false"
    >
      <path
        className="ink-rule ink-tone-ink"
        d={across ? "M0 6.8C24 4.2 62 8.4 100 5.4" : "M5.4 0C8.2 30 4 66 6.6 100"}
        strokeWidth={2.4}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/* ── The matrix in miniature, beside the two questions ───────────────── */

const FRAME = draftBox(4, 4, 88, 88, { seed: 3, r: 7 });
const RIM = nib(FRAME, 2.4, 3);
const UP = nib(draftLine(48, 4, 48, 92, { seed: 5 }), 2.2, 5);
const ALONG = nib(draftLine(4, 48, 92, 48, { seed: 8 }), 2.2, 8);

/** Where each pane lies: urgent to the left, important on top. */
const CORNER: Readonly<Record<EisenhowerQuadrant, readonly [x: number, y: number]>> = {
  do: [5, 5],
  schedule: [48, 5],
  delegate: [5, 48],
  delete: [48, 48],
};
const PLACED: Readonly<Record<EisenhowerQuadrant, string>> = {
  do: "left-[9%] top-[9%]",
  schedule: "right-[8%] top-[9%]",
  delegate: "bottom-[8%] left-[9%]",
  delete: "bottom-[8%] right-[8%]",
};

/** Pencilled over the half a first answer leaves open. */
const HALVES = {
  important: draftHatch(8, 8, 80, 38, { gap: 8, seed: 2 }),
  notImportant: draftHatch(8, 51, 80, 37, { gap: 8, seed: 3 }),
  urgent: draftHatch(8, 8, 37, 80, { gap: 8, seed: 4 }),
  notUrgent: draftHatch(51, 8, 37, 80, { gap: 8, seed: 5 }),
} as const;

/**
 * Where the answers so far put the task: a first answer shades its half of the
 * matrix, both leave the one pane it goes to, with that pane's picture.
 */
export function MatrixMiniature({
  important,
  urgent,
  quadrant,
  className,
}: {
  /** The answers given, or undefined. */
  important?: boolean;
  urgent?: boolean;
  /** Known once both are answered; a near due date can change it. */
  quadrant: EisenhowerQuadrant | null;
  className?: string;
}) {
  const half =
    quadrant !== null
      ? null
      : important !== undefined
        ? HALVES[important ? "important" : "notImportant"]
        : urgent !== undefined
          ? HALVES[urgent ? "urgent" : "notUrgent"]
          : null;
  return (
    <span
      className={cn("pointer-events-none relative inline-block h-24 w-24 shrink-0", className)}
      aria-hidden="true"
      data-pane={quadrant ?? ""}
    >
      <svg viewBox="0 0 96 96" className="absolute inset-0 h-full w-full" focusable="false">
        <path className="ink-paint ink-fill-paper" d={FRAME} />
        {half && <path className="ink-rule ink-tone-sub" d={half} strokeWidth={1.4} />}
        {quadrant && (
          <rect
            className={PAINT[quadrant]}
            x={CORNER[quadrant][0]}
            y={CORNER[quadrant][1]}
            width={43}
            height={43}
          />
        )}
        <path className="ink-fill-ink" d={UP} />
        <path className="ink-fill-ink" d={ALONG} />
        <path className="ink-fill-ink" d={RIM} />
      </svg>
      {quadrant && (
        <InkArt
          drawing={PANE_ART[quadrant]}
          still
          className={cn("absolute h-[2.1rem] w-[2.1rem]", PLACED[quadrant])}
        />
      )}
    </span>
  );
}

/* ── The tray of tasks still to sort ─────────────────────────────────── */

const TRAY_BACK = draftBox(9, 22, 54, 20, { seed: 4, r: 3 });
const TRAY_FRONT =
  "M3.6 33.4L20.4 33L24.6 38.6L47.6 38.2L51.4 32.6L68.6 32.4L66 52.4Q36 54 6.2 52.8Z";
const TRAY_RIM = nib(TRAY_FRONT, 2.4, 6);
const BACK_RIM = nib(TRAY_BACK, 1.8, 9);
/** The slips it holds, the first at the back; more than five don't show. */
const SLIPS = [0, 1, 2, 3, 4].map((i) => {
  const top = 4.4 + i * 6;
  const d = draftBox(13 + i * 2.6, top, 40 + (i % 2) * 3, 46 - top, { seed: 21 + i, r: 2 });
  return { d, rim: nib(d, 1.7, 21 + i) };
});
export const TRAY_SHOWS = SLIPS.length;

/** A desk tray with one slip standing in it for each task that waits (up to five). */
export function InTray({ count, className }: { count: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 72 56"
      className={cn("pointer-events-none shrink-0", className)}
      aria-hidden="true"
      focusable="false"
    >
      <path className="ink-paint ink-fill-paper" d={TRAY_BACK} />
      <path className="ink-fill-ink" d={BACK_RIM} />
      {SLIPS.slice(0, count).map(({ d, rim }) => (
        <g key={d} data-slip="">
          <path className="ink-paint ink-fill-paper" d={d} />
          <path className="ink-fill-ink" d={rim} />
        </g>
      ))}
      <path className="ink-paint ink-fill-paper" d={TRAY_FRONT} />
      <path className="ink-paint ink-fill-wood" d={TRAY_FRONT} />
      <path className="ink-fill-ink" d={TRAY_RIM} />
    </svg>
  );
}
