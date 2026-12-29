"use client";

import { useMemo } from "react";
import { useBoxWidth } from "@/hooks/use-box-width";
import { textWidth } from "@/lib/charts/chart-text";
import type { Cycle } from "@/lib/product-canvas/bets";
import { cn } from "@/lib/utils";
import { Echo } from "../canvas-art";

/*
 * The cycles on one line of days: a bar for each from its first day to its last,
 * a notch a week, the weeks between them left open, and today where it falls.
 * Hidden from readers: each cycle's row says its dates.
 */

const DAY = 86_400_000;
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY;

export interface CycleBar {
  number: number;
  name: string;
  /** Shares of the line, 0 to 1. */
  from: number;
  to: number;
  weeks: number;
  /** The row it lies in: a second one only where two cycles share days. */
  lane: number;
}

/** The dated cycles as bars, oldest first, and today when it falls among them. */
export function cycleBars(
  cycles: readonly Cycle[],
  today: string
): { bars: CycleBar[]; lanes: number; now: number | null } {
  const dated = cycles
    .flatMap((c) => {
      if (!c.start || !c.end || !c.weeks) return [];
      const [from, last] = [dayNumber(c.start), dayNumber(c.end)];
      return Number.isFinite(from) && Number.isFinite(last) && last >= from
        ? [{ number: c.number, name: c.name, weeks: c.weeks, from, to: last + 1 }]
        : [];
    })
    .sort((a, b) => a.from - b.from || a.number - b.number);
  if (dated.length === 0) return { bars: [], lanes: 0, now: null };
  const start = dated[0].from;
  const end = Math.max(...dated.map((c) => c.to));
  const share = (n: number) => (n - start) / (end - start);
  const free: number[] = [];
  const bars = dated.map((c) => {
    let lane = free.findIndex((until) => until <= c.from);
    if (lane < 0) lane = free.length;
    free[lane] = c.to;
    return { ...c, from: share(c.from), to: share(c.to), lane };
  });
  const now = share(dayNumber(today));
  return { bars, lanes: free.length, now: now >= 0 && now < 1 ? now : null };
}

const LANE = 48;

export function CycleLine({ cycles, today }: { cycles: readonly Cycle[]; today: string }) {
  const [ref, width] = useBoxWidth<HTMLDivElement>();
  const { bars, lanes, now } = useMemo(() => cycleBars(cycles, today), [cycles, today]);
  if (bars.length === 0) return null;
  const pct = (v: number) => `${v * 100}%`;
  return (
    <div
      className="pointer-events-none px-1 pt-2 [print-color-adjust:exact]"
      aria-hidden="true"
      data-cycle-line=""
    >
      <div ref={ref} className="relative" style={{ height: lanes * LANE }}>
        {Array.from({ length: lanes }, (_, lane) => (
          <svg
            key={lane}
            viewBox="0 0 100 4"
            preserveAspectRatio="none"
            className="absolute inset-x-0 h-1 w-full overflow-visible"
            style={{ top: lane * LANE + 18 }}
            focusable="false"
          >
            <path
              className="ink-rule ink-tone-sub"
              d="M0 2C30 1.4 68 2.6 100 2"
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        ))}
        {bars.map((b) => {
          const room = (b.to - b.from) * width;
          const label = [b.name, String(b.number)].find((t) => textWidth(t) + 4 <= room);
          const running = now !== null && now >= b.from && now < b.to;
          return (
            <div
              key={b.number}
              className="absolute"
              style={{ left: pct(b.from), width: pct(b.to - b.from), top: b.lane * LANE }}
              data-bar={b.number}
            >
              <div className="relative h-5 overflow-hidden rounded-[4px] border-[1.75px] border-text bg-card">
                <div
                  className={cn("absolute inset-0", running ? "bg-accent/70" : "bg-accent/25")}
                />
                {room / b.weeks >= 7 &&
                  Array.from({ length: b.weeks - 1 }, (_, i) => (
                    <span
                      key={i}
                      className="absolute bottom-0 h-1.5 w-px bg-text"
                      style={{ left: pct((i + 1) / b.weeks) }}
                    />
                  ))}
              </div>
              {label && (
                <Echo
                  text={label}
                  className="whitespace-nowrap pt-1.5 text-xs leading-4 text-sub"
                />
              )}
            </div>
          );
        })}
        {now !== null && (
          <span
            className="absolute h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-text"
            style={{ left: pct(now), top: 13, backgroundColor: "var(--pigment-warning)" }}
            data-now=""
          />
        )}
      </div>
    </div>
  );
}
