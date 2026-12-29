"use client";

/**
 * The five levels as the stairs they are: the ones the team has reached are
 * painted, the team stands at its exact average and a flag marks the target. A
 * level covers the averages that round to it, so the team always stands on the
 * step its level names. Until a first assessment is saved the stairs are only
 * outlines. The figure's words are the page's own (`children`), in the free
 * corner over the low steps; the drawing is hidden from readers.
 */

import { useMemo, type ReactNode } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { PoleFlag } from "@/components/ink/ruler";
import { useBoxWidth } from "@/hooks/use-box-width";
import { MATURITY_LEVEL_LABELS } from "@/lib/constants/maturity-model";
import { nib } from "@/lib/ink/draft";
import { TEAM } from "@/lib/ink/drawings/options/maturity";
import { cn } from "@/lib/utils";

const LEVELS = [1, 2, 3, 4, 5];
/** How high the lowest step stands: room for its number and its name. */
const FIRST = 42;
const TEAM_SIZE = 52;
/** A step this wide holds the flag with its word beside it. */
const FLAG_ROOM = 84;

/** The stairs on a picture `width` px wide: how high it is, and each step's top. */
export function stairsLayout(width: number) {
  const wide = width >= 560;
  // On a phone the figure's words stand over the stairs, not beside the team. Both are equally
  // high, so nothing moves when the page has measured its room.
  const head = wide ? 58 : 78;
  const rise = wide ? 24 : 19;
  return {
    height: head + rise * 4 + FIRST,
    tread: width / LEVELS.length,
    tops: LEVELS.map((l) => head + rise * (5 - l)),
  };
}

/** Where an average from 1 to 5 stands across the stairs, 0 to 1. */
export function placeOnStairs(average: number): number {
  return (Math.min(5, Math.max(1, average)) - 0.5) / LEVELS.length;
}

const TOOL_PAINT = { fill: "var(--tool-pigment, var(--pigment-accent))", opacity: 0.5 };

export function LevelStairs({
  level,
  average,
  target,
  children,
}: {
  /** The level reached; null while nothing is assessed. */
  level: number | null;
  average: number | null;
  target: number;
  children: ReactNode;
}) {
  const [ref, room] = useBoxWidth<HTMLDivElement>();
  const width = room || 860;
  const { height, tread, tops } = useMemo(() => stairsLayout(width), [width]);
  const reached = level ?? 0;
  const lines = useMemo(() => {
    const n1 = (v: number) => Math.round(v * 10) / 10;
    const walk = (from: number, to: number) =>
      tops
        .slice(from, to)
        .map((y, i) => `L${n1(tread * (from + i))} ${y}L${n1(tread * (from + i + 1))} ${y}`)
        .join("");
    return {
      paint: reached ? `M0 ${height}${walk(0, reached)}L${n1(tread * reached)} ${height}Z` : "",
      done: reached ? nib(`M0 ${tops[0]}${walk(0, reached)}`, 2.6, 3) : "",
      ahead:
        reached < 5
          ? `M${n1(tread * reached)} ${reached ? tops[reached - 1] : tops[0]}${walk(reached, 5)}`
          : "",
    };
  }, [tops, tread, height, reached]);

  const x = average === null ? null : placeOnStairs(average);
  const flagged = level !== null;
  // On the team's own step the flag keeps to the other end of it, and flies back over the step before.
  const together = level === target;
  const back = together && (x ?? 0) * 5 - (target - 1) > 0.4;
  // The flag and its word stand on the step, or over the lower one where the next step would meet them.
  const left = together ? back : target < 5 ? tread >= FLAG_ROOM : width >= 560;
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card print:break-inside-avoid">
      <div
        ref={ref}
        className="relative"
        // On paper the stairs only get narrower: their words keep their size.
        style={{ height }}
        data-stairs={reached}
      >
        <svg
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          className="absolute inset-0 h-full w-full"
          aria-hidden="true"
          focusable="false"
        >
          {lines.paint && <path className="ink-tint" d={lines.paint} style={TOOL_PAINT} />}
          {lines.ahead && (
            <path
              className="ink-rule ink-tone-sub"
              d={lines.ahead}
              strokeWidth={1.75}
              strokeDasharray="5 5"
            />
          )}
          {lines.done && <path className="ink-fill-ink" d={lines.done} />}
        </svg>
        <div className="absolute left-4 top-3 z-[1]">{children}</div>
        <div aria-hidden="true">
          {LEVELS.map((l) => (
            <span
              key={l}
              className={cn(
                "absolute flex w-1/5 flex-col items-center text-xs leading-4",
                l <= reached ? "font-semibold text-text" : "text-sub"
              )}
              style={{ left: `${(l - 1) * 20}%`, top: tops[l - 1] + 6 }}
            >
              <span className="font-data">{l}</span>
              <span>{MATURITY_LEVEL_LABELS[l]}</span>
            </span>
          ))}
          {flagged && (
            <span
              className={cn("absolute flex h-9 items-start gap-1", !left && "flex-row-reverse")}
              style={{
                top: tops[target - 1] - 35,
                ...(left
                  ? { left: `calc(${(target - 1) * 20}% ${back ? "- 17px" : "+ 8px"})` }
                  : { right: `calc(${(5 - target) * 20}% + 2px)` }),
              }}
              data-flag={target}
            >
              <PoleFlag className={cn("h-9 w-[23px]", back && "-scale-x-100")} />
              {!together && <span className="text-xs text-sub">Target</span>}
            </span>
          )}
          {x !== null && level !== null && (
            <span
              className="absolute -translate-x-1/2"
              style={{
                left: `${x * 100}%`,
                // The team's feet are 4 of 48 units over the edge of its square.
                top: tops[level - 1] - TEAM_SIZE * (44.4 / 48),
              }}
              data-average={average ?? undefined}
            >
              <InkArt drawing={TEAM} still rich prints className="block h-[52px] w-[52px]" />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
