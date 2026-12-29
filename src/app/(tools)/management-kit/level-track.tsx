import { InkArt } from "@/components/ink/ink-art";
import { nib } from "@/lib/ink/draft";
import { LEVEL_ART } from "@/lib/ink/drawings/options/management-kit";
import { DELEGATION_LEVELS } from "@/lib/management-kit/decks";
import { spreadOf } from "@/lib/management-kit/model";
import type { DelegationLevel } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";

/**
 * The seven levels as one rail, from the leader's own call on the left to the
 * team's on the right. What people picked last stands on it, one counter a
 * person; the level agreed hangs under it as a painted tab. The columns are
 * equal shares, so a rail lines up with the header's pictures at any width.
 */

const LEVELS = DELEGATION_LEVELS.length;

/** Where a level stands on the rail, in per cent of its width. */
export const levelAt = (level: number): number => ((level - 0.5) / LEVELS) * 100;

/** Counters closer together than this, in px, run into each other: their stack is one outline as high. */
const STEP_MIN = 3.2;

/** A counter: its width and height, how far the next one stands above it, and the room a stack has. */
interface CounterSize {
  w: number;
  h: number;
  step: number;
  room: number;
}
export const ON_A_RAIL: CounterSize = { w: 12, h: 8, step: 6.5, room: 28 };
export const IN_A_ROUND: CounterSize = { w: 24, h: 10, step: 8.5, room: 72 };

/**
 * How high each level's stack of picks is, in px: every pick adds the same, and
 * the tallest stack fits the room there is.
 */
export function stackHeights(
  counts: readonly number[],
  size: CounterSize
): { step: number; heights: number[] } {
  const most = Math.max(0, ...counts);
  const step = most > 1 ? Math.min(size.step, (size.room - size.h) / (most - 1)) : size.step;
  return { step, heights: counts.map((n) => (n > 0 ? size.h + (n - 1) * step : 0)) };
}

const RAIL = `M${levelAt(1) * 7} 6C${levelAt(3) * 7} 5 ${levelAt(5) * 7} 7.2 ${levelAt(7) * 7} 6`;
const NOTCHES = DELEGATION_LEVELS.map((l) => `M${levelAt(l.value) * 7} 1.6V10.4`).join("");

const TAB = "M14 1.6L24.6 10.4L24 27.2Q14 28.8 3.8 27.4L3.4 10.6Z";
const TAB_LINE = nib(TAB, 2.2, 4);

/** The picks and the span between them share one paint; the agreed level has the tool's. */
const PICKED = { opacity: 0.55 };

/** The picks at one level: counters lying on each other, or their outline when there are many. */
export function Picks({
  count,
  step,
  height,
  size,
}: {
  count: number;
  step: number;
  height: number;
  size: CounterSize;
}) {
  const many = step < STEP_MIN;
  return (
    <svg
      width={size.w + 2}
      height={height + 2}
      viewBox={`0 0 ${size.w + 2} ${height + 2}`}
      className="block"
      aria-hidden="true"
      focusable="false"
      data-picks={count}
    >
      {Array.from({ length: many ? 1 : count }, (_, i) => {
        const h = many ? height : size.h;
        const box = { x: 1, y: 1 + height - h - i * step, width: size.w, height: h, rx: 3.6 };
        return (
          <g key={i}>
            <rect {...box} className="ink-paint ink-fill-paper" />
            <rect {...box} className="ink-tint ink-fill-accent2" style={PICKED} />
            <rect {...box} className="ink-rule ink-tone-ink" strokeWidth={1.5} />
          </g>
        );
      })}
    </svg>
  );
}

/** A bracket over the levels a round's picks spread across; in amber when they are far apart. */
export function SpreadBrace({ low, high, far }: { low: number; high: number; far: boolean }) {
  return (
    <svg
      viewBox="0 0 100 10"
      preserveAspectRatio="none"
      className="block h-2.5 overflow-visible"
      style={{
        marginLeft: `calc(${levelAt(low)}% - 12px)`,
        width: `calc(${levelAt(high) - levelAt(low)}% + 24px)`,
      }}
      aria-hidden="true"
      focusable="false"
      data-spread={`${low}-${high}`}
    >
      <path
        className={cn("ink-rule", far ? "ink-tone-warning" : "ink-tone-sub")}
        d="M0.4 9.4L0.6 2.4Q32 0.6 50 1.6T99.4 2L99.6 9.4"
        strokeWidth={2.2}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function LevelRail({
  level,
  counts,
  className,
}: {
  /** The level agreed. */
  level?: DelegationLevel;
  /** How many picked each level in the last round. */
  counts?: readonly number[];
  className?: string;
}) {
  const spread = counts ? spreadOf(counts) : null;
  const { step, heights } = stackHeights(spread && counts ? counts : [], ON_A_RAIL);
  return (
    <span
      className={cn(
        "relative block w-full pb-8 @[40rem]:w-[21rem]",
        spread ? "pt-8" : "pt-1",
        className
      )}
    >
      <span className="relative block h-3">
        {spread && spread.high > spread.low && (
          <span
            className="ink-tint absolute inset-y-px rounded-full"
            style={{
              ...PICKED,
              backgroundColor: "var(--pigment-accent2)",
              left: `calc(${levelAt(spread.low)}% - 8px)`,
              right: `calc(${100 - levelAt(spread.high)}% - 8px)`,
            }}
            data-spread={`${spread.low}-${spread.high}`}
          />
        )}
        <svg
          viewBox="0 0 700 12"
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full overflow-visible"
          focusable="false"
        >
          <path
            className="ink-rule ink-tone-ink"
            d={RAIL}
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
          <path
            className="ink-rule ink-tone-ink"
            d={NOTCHES}
            strokeWidth={1.6}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {spread &&
          counts?.map((n, i) =>
            n > 0 ? (
              <span
                key={i}
                className="absolute bottom-[9px] -translate-x-1/2"
                style={{ left: `${levelAt(i + 1)}%` }}
              >
                <Picks count={n} step={step} height={heights[i]} size={ON_A_RAIL} />
              </span>
            ) : null
          )}
        {level && (
          <span
            className="absolute top-[7px] flex h-[30px] w-7 -translate-x-1/2 items-end justify-center pb-1 font-data text-sm font-bold leading-5 text-text"
            style={{ left: `${levelAt(level)}%` }}
            data-agreed={level}
          >
            <svg
              viewBox="0 0 28 30"
              className="absolute inset-0 -z-10 h-full w-full overflow-visible"
              focusable="false"
            >
              <path className="ink-paint ink-fill-paper" d={TAB} />
              <path
                className="ink-paint"
                d={TAB}
                style={{ fill: "var(--tool-pigment, var(--pigment-accent))", opacity: 0.55 }}
              />
              <path className="ink-fill-ink" d={TAB_LINE} />
            </svg>
            {level}
          </span>
        )}
      </span>
    </span>
  );
}

/** What each level is like, over its number, in seven equal columns. */
export function LevelPictures({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("grid w-full grid-cols-7 text-center text-xs text-sub", className)}
    >
      {DELEGATION_LEVELS.map((l, i) => (
        <span key={l.value} title={l.label} className="flex min-w-0 flex-col items-center gap-0.5">
          <InkArt drawing={LEVEL_ART[i]} still className="h-8 w-8" />
          {l.value}
        </span>
      ))}
    </span>
  );
}

/**
 * The head of a board's list of areas: their rails line up under these. From 40rem of the
 * list's own width (`@container`) the rails stand beside the words, not under them.
 */
export function LevelHeader() {
  return (
    <div
      aria-hidden="true"
      className="px-3 text-xs text-sub @[40rem]:flex @[40rem]:items-end @[40rem]:gap-2"
    >
      <span className="hidden flex-1 @[40rem]:block">Level</span>
      <LevelPictures className="@[40rem]:w-[21rem]" />
    </div>
  );
}
