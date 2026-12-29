import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface StripSpan {
  /** In the strip's own unit, usually hours. */
  from: number;
  to: number;
  /** The bar's colour classes. Default a plain tint of the accent. */
  className?: string;
}

const at = (v: number, start: number, end: number) =>
  Math.max(0, Math.min(1, (v - start) / (end - start || 1))) * 100;

/**
 * The hours along the top of a stack of strips: a number every `step`, over the place
 * its line falls. Decorative: each strip says its own times.
 */
export function StripHours({
  start = 0,
  end = 24,
  step = 6,
  label = (h) => `${String(Math.floor(h) % 24).padStart(2, "0")}:00`,
  className,
}: {
  start?: number;
  end?: number;
  step?: number;
  label?: (at: number) => ReactNode;
  className?: string;
}) {
  const marks = Array.from(
    { length: Math.floor((end - start) / step) + 1 },
    (_, i) => start + i * step
  );
  return (
    <div aria-hidden="true" className={cn("relative h-4 text-xs text-sub", className)}>
      {marks.map((h, i) => (
        <span
          key={h}
          className={cn(
            "absolute top-0 whitespace-nowrap leading-4 tabular-nums",
            i === 0
              ? ""
              : i === marks.length - 1 && h === end
                ? "-translate-x-full"
                : "-translate-x-1/2"
          )}
          style={{ left: `${at(h, start, end)}%` }}
        >
          {label(h)}
        </span>
      ))}
    </div>
  );
}

/**
 * One day as a ruled strip: a mark for every `tick`, the night shaded in the ground,
 * what fills it as plain bars, and a bracket at hours that everybody keeps. Rows of them
 * share one scale, so a glance down the page compares people. Decorative: put the times
 * in words on the row or its wrapper.
 */
export function DayStrip({
  start = 0,
  end = 24,
  tick = 1,
  spans,
  night = [],
  core,
  now,
  className,
  children,
}: {
  start?: number;
  end?: number;
  /** How far apart the marks stand. 0 for none. */
  tick?: number;
  spans: readonly StripSpan[];
  /** Shaded in the ground: hours that are night where this person is. */
  night?: readonly { from: number; to: number }[];
  /** Hours held for everybody: a bracket over the row, open to the rows around it. */
  core?: { from: number; to: number };
  /** Where a pole stands. Not on paper: it is another hour by then. */
  now?: number;
  className?: string;
  children?: ReactNode;
}) {
  const box = (s: { from: number; to: number }) => ({
    left: `${at(s.from, start, end)}%`,
    width: `${at(s.to, start, end) - at(s.from, start, end)}%`,
  });
  const ticks = tick > 0 ? Math.round((end - start) / tick) : 0;
  return (
    <div
      aria-hidden="true"
      className={cn("relative h-7 rounded-sm border-[1.5px] border-text bg-card", className)}
      data-day-strip=""
    >
      <span className="absolute inset-0 overflow-hidden rounded-[2px]">
        {night.map((s) => (
          <span key={s.from} className="absolute inset-y-0 bg-text/10" style={box(s)} />
        ))}
        {ticks > 0 && (
          <svg
            viewBox="0 0 100 10"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full"
            focusable="false"
          >
            {Array.from({ length: ticks - 1 }, (_, i) => (
              <path
                key={i}
                className="ink-rule ink-tone-sub"
                d={`M${((i + 1) / ticks) * 100} ${(i + 1) % 6 === 0 ? 5 : 7.6}V10`}
                strokeWidth={(i + 1) % 6 === 0 ? 1.6 : 1}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
        )}
        {spans.map((s, i) => (
          <span
            key={i}
            className={cn(
              "absolute inset-y-1 rounded-[3px] border-[1.5px] border-text",
              s.className ?? "bg-accent/30"
            )}
            style={box(s)}
          />
        ))}
      </span>
      {core && (
        <span
          className="absolute -inset-y-1.5 border-x-[2.5px] border-text"
          style={box(core)}
          data-core=""
        />
      )}
      {now !== undefined && now >= start && now <= end && (
        <span
          className="absolute -inset-y-1 w-[2.5px] -translate-x-1/2 bg-danger print:hidden"
          style={{ left: `${at(now, start, end)}%` }}
        />
      )}
      {children}
    </div>
  );
}
