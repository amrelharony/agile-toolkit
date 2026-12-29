"use client";

import { useMemo } from "react";
import { CalendarLeaf } from "@/components/ink/calendar-leaf";
import { useBoxWidth } from "@/hooks/use-box-width";
import { draftHead, draftLine, nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";
import { layoutJourney, type JourneyStop, type StopState } from "./journey";
import { isIsoDay } from "./model";

const FLAG = "M0.4 0.6Q6 -1.2 13.6 1L11 5L13.6 9Q6 7 0.4 9.6Z";
const FLAG_LINE = nib(FLAG, 1.7, 4);
const ROW = 12;

const FLAG_PAINT: Record<StopState, string> = {
  done: "var(--success)",
  overdue: "var(--danger)",
  next: "var(--tool-pigment, var(--pigment-accent))",
  later: "var(--card)",
};

/**
 * The days ahead of a new joiner on one line: a flag at each target day, painted once it
 * is reached, and today's place on the way. It starts at the leaf of their first day.
 * Decorative: the rows under it hold the names, the days and the states.
 */
export function JourneyLine({
  stops,
  today,
  startDate,
}: {
  stops: readonly JourneyStop[];
  /** Days since the start; null when that isn't known. */
  today: number | null;
  startDate?: string;
}) {
  const [box, width] = useBoxWidth<HTMLDivElement>();
  const line = useMemo(() => layoutJourney(width, stops, today), [width, stops, today]);
  if (stops.length === 0) return null;
  const axis = line ? line.rows * ROW + 14 : 0;
  return (
    <div className="flex items-center gap-1" aria-hidden="true" data-journey="">
      {startDate && isIsoDay(startDate) && <CalendarLeaf date={startDate} />}
      <div ref={box} className="min-w-0 flex-1">
        {!line ? (
          <div className="h-12" />
        ) : (
          <svg
            width={width}
            height={axis + 22}
            viewBox={`0 0 ${width} ${axis + 22}`}
            className="pointer-events-none block max-w-full overflow-visible"
            focusable="false"
          >
            <path
              className="ink-rule ink-tone-sub"
              d={draftLine(0, axis, line.end, axis, { seed: 5, bow: 1.2, over: 2 })}
              strokeWidth={2}
            />
            {line.now && line.now.x > 6 && (
              <path
                className="ink-rule ink-tone-ink"
                d={`M2 ${axis}H${line.now.x}`}
                strokeWidth={4}
              />
            )}
            {line.now?.beyond && (
              // Further on than the line goes.
              <path
                className="ink-rule ink-tone-ink"
                d={`M${line.end} ${axis}H${width - 3}${draftHead(width - 3, axis, 0, 6, 2)}`}
                strokeWidth={2.2}
              />
            )}
            {line.flags.map((f) => {
              const top = axis - 14 - f.row * ROW;
              return (
                <g key={f.day} data-flag={f.day} data-state={f.state}>
                  <path
                    className="ink-rule ink-tone-ink"
                    d={draftLine(f.x, axis, f.x, top, { seed: f.day % 7, bow: 0.5 })}
                    strokeWidth={2}
                  />
                  <g transform={`translate(${f.x} ${top})`}>
                    <path d={FLAG} fill={FLAG_PAINT[f.state]} />
                    <path className="ink-fill-ink" d={FLAG_LINE} />
                  </g>
                </g>
              );
            })}
            {line.now && (
              <circle
                cx={line.now.x}
                cy={axis}
                r={5}
                fill="var(--card)"
                stroke="var(--text)"
                strokeWidth={2.6}
                data-now=""
              />
            )}
            {line.labels.map((l) => (
              <text
                key={l.text}
                className={cn("ink-word", !l.now && "ink-word-sub")}
                x={l.x}
                y={axis + 19}
                textAnchor="middle"
              >
                {l.text}
              </text>
            ))}
          </svg>
        )}
      </div>
    </div>
  );
}
