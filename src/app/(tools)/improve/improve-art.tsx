import { InkArt } from "@/components/ink/ink-art";
import { nib } from "@/lib/ink/draft";
import { STONE, STONE_CLEARED, STONE_WORKED } from "@/lib/ink/drawings/options/improve";
import { disc, ring } from "@/lib/ink/pen";
import { r1 } from "@/lib/ink/rng";
import type { InkDrawing } from "@/lib/ink/types";
import type { ImprovementMethod, KataObstacleStatus } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/*
 * The drawn parts of an improvement: the way to its target in the list, the
 * stones in a kata's way and the steps of its coaching talk. All decorative:
 * the words beside them say the same.
 */

/* ── The way to the target ─────────────────────────────────────────────── */

const FROM = 12;
const TO = 190;
const FOOT = 39;
const TOP = 17;
/** The peg stands this far before the start and the flag as far past the end. */
const CLEAR = 7;
const STAIRS = 6;

/** How high the way is at a share of it: a slope for an A3, a stair for a kata. */
function heightAt(method: ImprovementMethod, share: number): number {
  if (method === "kata") {
    const step = Math.min(STAIRS - 1, Math.floor(share * STAIRS));
    return FOOT - ((FOOT - TOP) * step) / (STAIRS - 1);
  }
  return FOOT - (FOOT - TOP) * share * share * (3 - 2 * share);
}

const xAt = (share: number) => FROM + (TO - FROM) * share;

/** The way from one share of it to another, as a line. */
function wayBetween(method: ImprovementMethod, from: number, to: number): string {
  const at = (share: number, x = xAt(share)) => `${r1(x)} ${r1(heightAt(method, share))}`;
  let d = `M${at(from)}`;
  if (method === "kata") {
    for (let k = 1; k < STAIRS; k++) {
      const share = k / STAIRS;
      // Along the tread, then up the riser.
      if (share > from && share <= to) d += `L${at(share - 1e-6, xAt(share))}L${at(share)}`;
    }
  } else {
    for (let k = 1; k < 24; k++) if (k / 24 > from && k / 24 < to) d += `L${at(k / 24)}`;
  }
  return `${d}L${at(to)}`;
}

const WALKER = "M-5 0Q-4.6 -8.8 0 -9Q4.8 -8.8 5 0Z";
const WALKER_LINE = nib(WALKER, 1.7, 3);
const WALKER_HEAD = nib(ring(0, -12.4, 3.5, 3.5, -2.2, 0.3), 1.7, 5);
const PEG = nib(`M${FROM - CLEAR} ${FOOT + 1}L${FROM - CLEAR - 0.4} ${FOOT - 10}`, 2.4, 3);
const POLE = nib(`M${TO + CLEAR} ${TOP + 0.6}L${TO + CLEAR - 0.4} 1.6`, 2.4, 4);
const CLOTH = `M${TO + CLEAR - 0.2} 2.4Q${TO + 15} 4 ${TO + 23} 6.6Q${TO + 15} 8.6 ${TO + CLEAR - 0.2} 11.4Z`;
const CLOTH_LINE = nib(CLOTH, 1.6, 6);

/**
 * The way from where things stood to the target, with somebody on it at the
 * share done. Without a share (no numbers yet, or dropped) nobody is on it.
 */
export function WayMark({ method, pct }: { method: ImprovementMethod; pct: number | null }) {
  const share = pct === null ? 0 : Math.max(0, Math.min(1, pct / 100));
  const there = share >= 1;
  return (
    <svg
      viewBox="0 0 216 44"
      className="pointer-events-none mt-1 h-11 w-full max-w-[13.5rem]"
      preserveAspectRatio="xMinYMid meet"
      aria-hidden="true"
      focusable="false"
      data-way={pct === null ? "none" : Math.round(share * 100)}
    >
      {share < 1 && (
        <path
          className="ink-rule ink-tone-sub"
          d={`${wayBetween(method, share, 1)}L${TO + CLEAR} ${TOP}`}
          strokeWidth={2.2}
          strokeDasharray="0.5 5"
        />
      )}
      {pct !== null && (
        <path
          className="ink-rule ink-tone-ink"
          d={`M${FROM - CLEAR} ${FOOT}L${wayBetween(method, 0, share).slice(1)}`}
          strokeWidth={2.6}
        />
      )}
      <path className="ink-fill-ink" d={PEG} />
      <path className="ink-paint ink-fill-paper" d={CLOTH} />
      {there && <path className="ink-paint ink-fill-success" d={CLOTH} />}
      <path className="ink-fill-ink" d={CLOTH_LINE} />
      <path className="ink-fill-ink" d={POLE} />
      {pct !== null && (
        <g transform={`translate(${r1(xAt(share))} ${r1(heightAt(method, share))})`}>
          <path className="ink-paint ink-fill-paper" d={WALKER} />
          <path className="ink-paint" d={WALKER} style={TOOL_PAINT} />
          <path className="ink-fill-ink" d={WALKER_LINE} />
          <path className="ink-paint ink-fill-paper" d={disc(0, -12.4, 3.5)} />
          <path className="ink-fill-ink" d={WALKER_HEAD} />
        </g>
      )}
    </svg>
  );
}

const TOOL_PAINT = { fill: "var(--tool-pigment, var(--pigment-accent))" };

/* ── What is in the way ────────────────────────────────────────────────── */

export const STONES: Record<KataObstacleStatus, InkDrawing> = {
  open: STONE,
  working: STONE_WORKED,
  cleared: STONE_CLEARED,
};

/** An obstacle's stone: whole, with a pick in it, or out of the way. */
export function ObstaclePicture({
  status,
  prints,
  className,
}: {
  status: KataObstacleStatus;
  /** On the stairs it is part of the diagram, so it is on the paper too. */
  prints?: boolean;
  className?: string;
}) {
  return (
    <InkArt
      drawing={STONES[status]}
      still
      rich
      prints={prints}
      className={cn("h-11 w-11 shrink-0", className)}
    />
  );
}

/* ── The coaching talk ─────────────────────────────────────────────────── */

const STRIDE = 24;
/** A shoe's print, walking to the right: its sole and its heel. */
const SOLE = "M9.4 1.6Q15 -0.2 19 2.4Q21.8 5.4 18.6 8.4Q14.4 10.4 9.6 8.6Q8.4 5 9.4 1.6Z";
const HEEL = "M2.6 2.2Q5 1 6.6 2Q7.4 5.2 6.6 8.2Q4.6 9.2 2.4 8Q0.8 5 2.6 2.2Z";
const PRINT = `${SOLE}${HEEL}`;
const PRINT_LINE = nib(SOLE, 1.5, 3) + nib(HEEL, 1.5, 5);

/** The talk as footprints, one a question: walked, being asked, still to come. */
export function Footprints({ at, count }: { at: number; count: number }) {
  return (
    <svg
      viewBox={`0 0 ${count * STRIDE} 26`}
      className="pointer-events-none h-[1.625rem] w-auto shrink-0"
      style={{ aspectRatio: `${count * STRIDE} / 26` }}
      aria-hidden="true"
      focusable="false"
      data-footprints={`${at + 1}/${count}`}
    >
      {Array.from({ length: count }, (_, i) => (
        // Left, right, left.
        <g key={i} transform={`translate(${i * STRIDE + 1} ${i % 2 ? 14 : 2})`}>
          {i < at && <path className="ink-fill-ink" d={PRINT} />}
          {i === at && <path className="ink-paint ink-fill-warning" d={PRINT} />}
          {i > at ? (
            <path
              className="ink-rule ink-tone-sub"
              d={PRINT}
              strokeWidth={1.3}
              strokeDasharray="2 2.2"
            />
          ) : (
            <path className="ink-fill-ink" d={PRINT_LINE} />
          )}
        </g>
      ))}
    </svg>
  );
}
