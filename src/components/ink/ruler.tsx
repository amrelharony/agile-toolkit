import type { CSSProperties } from "react";
import { nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";

/**
 * What stands on a ruler. `now` is the value it is about, `before` the one it
 * came from; a `flag` is a target and a `gate` a limit.
 */
export type RulerMark =
  | { kind: "now" | "before" | "flag" | "gate"; at: number; color?: string }
  | { kind: "range" | "move"; from: number; to: number; color?: string };

const spans = (m: RulerMark): m is Extract<RulerMark, { from: number }> => "from" in m;

const FLAG = "M2.6 2.8Q7 0.8 12.4 3.2L10 6.2L12.4 9.4Q7 7.4 2.8 9.8Z";
const POLE = nib("M2.6 21L2.4 1.6", 2.2, 3);
const FLAG_LINE = nib(FLAG, 1.6, 4);

/** A flag on a pole, its foot at the bottom left. For a ruler, a meter or a line of time. */
export function PoleFlag({
  color = "var(--accent)",
  className,
  style,
}: {
  color?: string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      viewBox="0 0 14 22"
      className={cn("pointer-events-none h-[22px] w-3.5", className)}
      style={style}
      aria-hidden="true"
      focusable="false"
    >
      <path d={FLAG} fill={color} />
      <path className="ink-fill-ink" d={FLAG_LINE} />
      <path className="ink-fill-ink" d={POLE} />
    </svg>
  );
}

/**
 * A line ruled from `min` to `max` with marks standing on it at their true
 * places: a value, the value before, a likely range, a target, a limit. For one
 * number whose place says more than its size; a share of a whole is a `Meter`.
 * Decorative: the numbers are written beside it.
 */
export function Ruler({
  min = 0,
  max = 100,
  ticks = 5,
  marks,
  className,
}: {
  min?: number;
  max?: number;
  /** How many equal parts the line is ruled in. 0 for none. */
  ticks?: number;
  marks: readonly RulerMark[];
  className?: string;
}) {
  const pct = (v: number) =>
    `${(max > min ? Math.max(0, Math.min(1, (v - min) / (max - min))) : 0) * 100}%`;
  return (
    <div className={cn("pointer-events-none px-2", className)} aria-hidden="true" data-ruler="">
      <div className="relative h-7">
        <svg
          viewBox="0 0 100 10"
          preserveAspectRatio="none"
          className="absolute inset-x-0 bottom-0 h-2.5 w-full overflow-visible"
          focusable="false"
        >
          <path
            className="ink-rule ink-tone-sub"
            d="M0 5C30 4.4 68 5.5 100 5"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
          {Array.from({ length: ticks ? ticks + 1 : 0 }, (_, i) => (
            <path
              key={i}
              className="ink-rule ink-tone-sub"
              d={`M${(i / ticks) * 100} 1.6V8.4`}
              strokeWidth={1.5}
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        {marks.map((m, i) => {
          if (spans(m)) {
            const [a, b] = m.from <= m.to ? [m.from, m.to] : [m.to, m.from];
            const box = { left: pct(a), width: `calc(${pct(b)} - ${pct(a)})` };
            return m.kind === "range" ? (
              <span
                key={i}
                className="absolute bottom-[1px] h-2 rounded-full border-[1.5px] border-text"
                style={{
                  ...box,
                  backgroundColor: `color-mix(in srgb, ${m.color ?? "var(--accent)"} 30%, var(--card))`,
                }}
              />
            ) : (
              <span
                key={i}
                className="absolute bottom-[14px] h-2 border-t-2 border-text"
                style={box}
              >
                <span
                  className={cn(
                    "absolute -top-[5px] h-2 w-2 rotate-45 border-text",
                    m.from <= m.to
                      ? "right-0 border-r-2 border-t-2"
                      : "left-0 border-b-2 border-l-2"
                  )}
                />
              </span>
            );
          }
          if (m.kind === "flag")
            return (
              <PoleFlag
                key={i}
                color={m.color}
                className="absolute bottom-[4px]"
                style={{ left: `calc(${pct(m.at)} - 2.5px)` }}
              />
            );
          if (m.kind === "gate")
            return (
              <span
                key={i}
                className="absolute bottom-[-2px] h-4 w-[3px] -translate-x-1/2 rounded-full"
                style={{ left: pct(m.at), backgroundColor: m.color ?? "var(--text)" }}
              />
            );
          return (
            <span
              key={i}
              className="absolute bottom-[-1px] h-3 w-3 -translate-x-1/2 rounded-full border-2 border-text"
              style={{
                left: pct(m.at),
                backgroundColor: m.kind === "now" ? (m.color ?? "var(--accent)") : "var(--card)",
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
