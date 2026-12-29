/**
 * What the hill is drawn with (DNA-SPEC §9, "Inside a tool"): the hill itself,
 * a scope's numbered token, the way it came since a check-in, the boulder in
 * front of a stuck one, and the same hill small, for a row or a list. All of it
 * is decoration: the slider, the row and the lists say every place in words.
 * Every mark stands where `hillY` puts it; only the paint and the grass stray.
 */

import { memo } from "react";
import { ChosenTick } from "@/components/ink/choice-picture";
import { InkArt } from "@/components/ink/ink-art";
import { InkCircle } from "@/components/ink/ink-circle";
import { draftCurve, draftLine, nib, type Point } from "@/lib/ink/draft";
import { FINISH_FLAG, SIGNPOST } from "@/lib/ink/drawings/options/hill-chart";
import { r1 } from "@/lib/ink/rng";
import { HILL_DONE, HILL_TOP, hillY, sideOf, type HillSide } from "@/lib/hill-chart/model";
import { cn } from "@/lib/utils";

/** A hill's frame: its two feet, the ground and the height, in the drawing's units. */
interface HillFrame {
  left: number;
  right: number;
  base: number;
  peak: number;
}

/** Where position `p` stands on the line. */
const spot = (f: HillFrame, p: number): Point => [
  f.left + (p / HILL_DONE) * (f.right - f.left),
  f.base - hillY(p / HILL_DONE) * f.peak,
];

/** The hill's line from one position to another, through its true places. */
function line(f: HillFrame, from: number, to: number): string {
  const n = Math.max(1, Math.ceil(Math.abs(to - from) / 2.5));
  return draftCurve(Array.from({ length: n + 1 }, (_, i) => spot(f, from + ((to - from) * i) / n)));
}

/** The two halves as shapes to paint: from a foot to the top, and down the middle. */
function halves(f: HillFrame): Record<"uphill" | "downhill", string> {
  const middle = r1(spot(f, HILL_TOP)[0]);
  return {
    uphill: `${line(f, 0, HILL_TOP)}L${middle} ${f.base}Z`,
    downhill: `${line(f, HILL_TOP, HILL_DONE)}L${middle} ${f.base}Z`,
  };
}

/* ── The big hill ─────────────────────────────────────────────────────── */

/** The drawing's box: 16 by 9, so what is laid over it in percentages sits on the line. */
const W = 1000;
const H = 562;
/** The hill's feet sit this far in from each side, as a share of the width. */
export const HILL_PAD = 0.05;
const BIG: HillFrame = { left: W * HILL_PAD, right: W * (1 - HILL_PAD), base: 500, peak: 400 };

/** Where position `p` sits across the box, 0 to 1. */
export const across = (p: number) => spot(BIG, p)[0] / W;
/** How far down the box the line is at position `p`, 0 to 1. */
export const down = (p: number) => spot(BIG, p)[1] / H;
/** The box's height for each unit of its width. */
export const HILL_RATIO = H / W;

/** One step along the line at position `p`, going forward: (1, 0) at the top, up at the climb. */
export function slopeAt(p: number): Point {
  const [a, b] = [spot(BIG, Math.max(0, p - 0.5)), spot(BIG, Math.min(HILL_DONE, p + 0.5))];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
}

const PAINT = halves(BIG);
/** A second coat along the bottom, where the wash has run down and pooled. */
const COAT = {
  uphill: `${line(BIG, 0, 24)}Q296 372 372 392Q438 408 500 384L500 500Z`,
  downhill: `${line(BIG, 78, HILL_DONE)}L500 500L500 384Q566 360 628 384Q690 404 752 ${r1(spot(BIG, 78)[1])}Z`,
};
const CREST = line(BIG, 0, HILL_DONE);
const CREST_LINE = nib(CREST, 3, 3);
const GROUND = nib(draftLine(4, BIG.base, W - 4, BIG.base, { seed: 5, bow: 2 }), 3, 6);
const EARTH =
  "M8 501L992 501Q1000 511 972 518Q900 530 780 524Q640 516 520 527Q380 537 240 525Q120 515 40 521Q0 518 8 501Z";
const tuft = (x: number, y: number, s: number) =>
  `M${r1(x)} ${y}q${r1(-2 * s)} ${r1(-6 * s)} ${r1(-6 * s)} ${r1(-9 * s)}M${r1(x + 2 * s)} ${y}q0 ${r1(-8 * s)} ${r1(s)} ${r1(-13 * s)}M${r1(x + 4 * s)} ${y}q${r1(2 * s)} ${r1(-6 * s)} ${r1(7 * s)} ${r1(-8 * s)}`;
const GRASS = tuft(14, 500, 1.3) + tuft(226, 500, 1.1) + tuft(640, 500, 1.2) + tuft(806, 500, 1);

/** The hill, its ground, the signpost at the top and the flag at the far foot. */
export const HillScenery = memo(function HillScenery() {
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full overflow-visible"
        focusable="false"
      >
        <path className="ink-tint ink-fill-moss" d={EARTH} style={{ opacity: 0.35 }} />
        <path className="ink-tint ink-fill-accent" d={PAINT.uphill} style={{ opacity: 0.26 }} />
        <path className="ink-tint ink-fill-success" d={PAINT.downhill} style={{ opacity: 0.32 }} />
        <path className="ink-tint ink-fill-accent" d={COAT.uphill} style={{ opacity: 0.16 }} />
        <path className="ink-tint ink-fill-success" d={COAT.downhill} style={{ opacity: 0.2 }} />
        <path
          className="ink-rule ink-tone-sub"
          d={GRASS}
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
        <path className="ink-fill-ink" d={GROUND} />
        <path
          className="ink-rule ink-tone-sub"
          d={`M${W / 2} ${BIG.base - BIG.peak + 14}V${BIG.base - 6}`}
          strokeWidth={1.75}
          strokeDasharray="6 8"
          vectorEffect="non-scaling-stroke"
        />
        {/* The outline keeps the pen's width where the hill is narrow: a phone, or beside the sidebar. */}
        <path
          className="ink-fill-ink"
          d={CREST_LINE}
          stroke="var(--text)"
          strokeWidth={1.2}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {/* Sized by the hill: a taller post would reach into the words above it. */}
      <span
        className="absolute left-1/2 aspect-square w-[11%] min-w-10 max-w-16 -translate-x-1/2"
        style={{ bottom: `${(1 - down(HILL_TOP)) * 100}%` }}
      >
        <InkArt drawing={SIGNPOST} still rich prints className="h-full w-full" />
      </span>
      {/* Past the foot, clear of a scope that is done: on a small hill it needs a step more. */}
      <span
        className="absolute -right-2.5 aspect-square w-[12%] min-w-11 max-w-16 @lg:right-0"
        style={{ bottom: `${(1 - down(HILL_DONE)) * 100}%` }}
      >
        <InkArt drawing={FINISH_FLAG} still rich prints className="h-full w-full" />
      </span>
    </div>
  );
});

/** A footprint every so many positions, always at the same places: two trails that cross share theirs. */
const STRIDE = 2;
const PRINTS = Array.from({ length: HILL_DONE / STRIDE + 1 }, (_, i) => {
  const [x, y] = spot(BIG, i * STRIDE);
  const [ux, uy] = slopeAt(i * STRIDE);
  // Inside the hill, left foot and right foot in turn.
  const off = i % 2 ? 15 : 24;
  const [cx, cy] = [x - uy * off, y + ux * off];
  return `M${r1(cx - ux * 4)} ${r1(cy - uy * 4)}L${r1(cx + ux * 4)} ${r1(cy + uy * 4)}`;
});

/** The footprints between two positions, by their place on the stride. */
export function printsBetween(from: number, to: number): number[] {
  const [a, b] = from <= to ? [from, to] : [to, from];
  const first = Math.ceil(a / STRIDE);
  const last = Math.floor(b / STRIDE);
  return a === b ? [] : Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => first + i);
}

/** On a phone the hill is a third as wide: every third print is enough there. */
const everywhere = (s: number) => s % 3 === 0;

/**
 * The way each scope came since a check-in, as footprints along the hill: the
 * ones that slid back walk in the warning colour.
 */
export function HillTrails({ moves }: { moves: readonly { from: number; to: number }[] }) {
  const [on, back] = [new Set<number>(), new Set<number>()];
  for (const m of moves)
    for (const s of printsBetween(m.from, m.to)) (m.to < m.from ? back : on).add(s);
  if (on.size + back.size === 0) return null;
  const pathOf = (steps: ReadonlySet<number>, all: boolean) =>
    Array.from(steps)
      .filter((s) => everywhere(s) === all)
      .map((s) => PRINTS[s])
      .join("");
  const prints = (steps: ReadonlySet<number>, tone: string) => (
    <g className={cn("ink-rule stroke-[2.5px] sm:stroke-[3.5px]", tone)}>
      <path d={pathOf(steps, true)} vectorEffect="non-scaling-stroke" />
      <path
        className="hidden sm:block"
        d={pathOf(steps, false)}
        vectorEffect="non-scaling-stroke"
      />
    </g>
  );
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden="true"
      focusable="false"
      data-hill-trail=""
    >
      {on.size > 0 && prints(on, "ink-tone-sub")}
      {back.size > 0 && prints(back, "ink-tone-warning")}
    </svg>
  );
}

/* ── A scope on it ────────────────────────────────────────────────────── */

const TOKEN: Record<HillSide, { paint?: "accent" | "success"; tone: "ink" | "success" }> = {
  uphill: { paint: "accent", tone: "ink" },
  downhill: { paint: "success", tone: "ink" },
  done: { tone: "success" },
};

/** A scope's number on a disc in its side's paint; done, a plain disc with a tick on it. */
export function ScopeToken({
  number,
  side,
  className,
}: {
  number: number;
  side: HillSide;
  /** Its size and the number's. Default `h-8 w-8 text-xs`. */
  className?: string;
}) {
  const { paint, tone } = TOKEN[side];
  return (
    <span className={cn("relative inline-flex h-8 w-8 shrink-0", className)} aria-hidden="true">
      <svg viewBox="0 0 40 40" className="absolute inset-0 h-full w-full overflow-visible">
        <circle className="ink-shade" cx={23} cy={24} r={18} />
      </svg>
      <InkCircle seed={number} paint={paint} tone={tone} className="h-full w-full">
        {number}
      </InkCircle>
      {side === "done" && <ChosenTick className="absolute -right-[22%] -top-[22%] h-1/2 w-1/2" />}
    </span>
  );
}

const ROCK = "M2.8 16.8L2.4 10.4L7.6 4.2L15 2.4L21.6 6L24 13L21.4 20.4L14.4 23.8L6.8 22.4Z";
const ROCK_LINE = nib(ROCK, 2.1, 4);
const ROCK_FACES = nib(
  "M7.8 4.4L11.8 10.2L21.4 6.2M11.8 10.2L10.4 17.4L3 16.6M10.4 17.4L14.4 23.4",
  1.5,
  6
);

/** The boulder in a stuck scope's way. */
export function Boulder() {
  return (
    <svg
      viewBox="0 0 26 26"
      className="block h-[26px] w-[26px] overflow-visible"
      aria-hidden="true"
      focusable="false"
    >
      <path className="ink-paint ink-fill-paper" d={ROCK} />
      <path className="ink-paint ink-fill-wood" d={ROCK} />
      <path className="ink-fill-ink" d={ROCK_FACES} />
      <path className="ink-fill-ink" d={ROCK_LINE} />
    </svg>
  );
}

/* ── The small hill ───────────────────────────────────────────────────── */

const SMALL: HillFrame = { left: 5, right: 91, base: 46, peak: 37 };
const SMALL_PAINT = halves(SMALL);
const SMALL_CREST = nib(line(SMALL, 0, HILL_DONE), 2, 3);
const SMALL_GROUND = nib(draftLine(1, 46.4, 95, 46.2, { seed: 9 }), 1.5, 2);
const STAR = "M0 -7L2 -2.4L6.8 -2L3.2 1.4L4.3 6.3L0 3.8L-4.3 6.3L-3.2 1.4L-6.8 -2L-2 -2.4Z";

/** Where position `p` stands on the small hill, in its 96 by 52 units. */
export const smallSpot = (p: number) => spot(SMALL, p);

export interface SmallHillMark {
  id: string;
  to: number;
  /** Where it was before, when that is known. */
  from?: number | null;
  /** New on the hill: a star. */
  fresh?: boolean;
}

/**
 * The hill at the size of a thumbnail: a dot where a scope is now, a ring where
 * it was, and the stretch between them inked, back ones in the warning colour.
 */
export const SmallHill = memo(function SmallHill({
  marks,
  className,
}: {
  marks: readonly SmallHillMark[];
  className?: string;
}) {
  const moved = marks.flatMap((m) =>
    typeof m.from === "number" && m.from !== m.to ? [{ id: m.id, from: m.from, to: m.to }] : []
  );
  // Several on one hill: smaller, so near ones stay apart and a short way shows.
  const dot = marks.length > 1 ? 3.1 : 4.3;
  return (
    <svg
      viewBox="0 0 96 52"
      className={cn("pointer-events-none h-[3.25rem] w-24 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-small-hill=""
    >
      <path className="ink-tint ink-fill-accent" d={SMALL_PAINT.uphill} style={{ opacity: 0.3 }} />
      <path
        className="ink-tint ink-fill-success"
        d={SMALL_PAINT.downhill}
        style={{ opacity: 0.36 }}
      />
      <path className="ink-fill-sub" d={SMALL_GROUND} />
      <path className="ink-fill-ink" d={SMALL_CREST} />
      {moved.map((m) => (
        <path
          key={m.id}
          className={cn("ink-rule", m.to < m.from ? "ink-tone-warning" : "ink-tone-success")}
          d={line(SMALL, m.from, m.to)}
          strokeWidth={4}
        />
      ))}
      {moved.map((m) => {
        const [x, y] = smallSpot(m.from);
        return (
          <circle
            key={m.id}
            cx={r1(x)}
            cy={r1(y)}
            r={dot * 0.64}
            fill="var(--card)"
            stroke="var(--text)"
            strokeWidth={1.4}
          />
        );
      })}
      {marks.map((m) => {
        const [x, y] = smallSpot(m.to);
        return m.fresh ? (
          <g key={m.id} transform={`translate(${r1(x)} ${r1(y)})`}>
            <path className="ink-paint ink-fill-paper" d={STAR} />
            <path className="ink-paint ink-fill-warning" d={STAR} />
            <path className="ink-rule ink-tone-ink" d={STAR} strokeWidth={1.4} />
          </g>
        ) : (
          <circle
            key={m.id}
            cx={r1(x)}
            cy={r1(y)}
            r={dot}
            fill={sideOf(m.to) === "uphill" ? "var(--accent)" : "var(--success)"}
            stroke="var(--text)"
            strokeWidth={1.5}
          />
        );
      })}
    </svg>
  );
});
