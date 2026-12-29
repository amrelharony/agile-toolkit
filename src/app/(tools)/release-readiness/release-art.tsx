"use client";

/**
 * What is drawn on a release: its gates with the arm up or down, the way through them to
 * the rocket, the stamp it ends with, and its days on a line. All of it is decorative:
 * the words beside it say the same.
 */

import { useMemo, type ReactNode } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { useBoxWidth } from "@/hooks/use-box-width";
import { draftLine, nib } from "@/lib/ink/draft";
import {
  GATE_HOLDS,
  GATE_PASSED,
  ROCKET_AWAY,
  ROCKET_BACK,
  ROCKET_READY,
} from "@/lib/ink/drawings/options/release-readiness";
import { outlined } from "@/lib/ink/unpainted";
import type { Release } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { labelOf, layoutDays, type DayKind, type DayPost } from "./day-line";
import { STATUS_LABEL } from "./text";

export function GateArt({
  passed,
  prints,
  className,
}: {
  passed: boolean;
  /** On paper too: for a gate with no box beside it. */
  prints?: boolean;
  className?: string;
}) {
  return (
    <InkArt
      drawing={passed ? GATE_PASSED : GATE_HOLDS}
      still
      rich
      prints={prints}
      className={cn("h-10 w-10 shrink-0", className)}
    />
  );
}

/** Where the release stands: stamped once it went out, pencilled before. */
export function StatusStamp({ status }: { status: Release["status"] }) {
  if (status === "planning")
    return (
      <span className="shrink-0 rounded-md border-2 border-dashed border-warning bg-card px-2 text-xs font-semibold leading-5 text-warning">
        {STATUS_LABEL[status]}
      </span>
    );
  return (
    <span className={cn("ink-stamp", status === "shipped" ? "text-success" : "text-danger")}>
      {STATUS_LABEL[status]}
    </span>
  );
}

const NOT_READY = outlined(ROCKET_READY);
const ROCKET = { shipped: ROCKET_AWAY, rolled_back: ROCKET_BACK } as const;

/**
 * The way out: `meter`, notched once per gate, and the rocket waiting at its end, without
 * its paint until every gate has passed. The verdict goes under the meter, as `children`.
 */
export function WayOut({
  status,
  gates,
  ready,
  meter,
  children,
}: {
  status: Release["status"];
  gates: number;
  ready: boolean;
  meter: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2 sm:items-center sm:gap-3">
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="relative pb-2">
          {meter}
          {gates > 1 &&
            Array.from({ length: gates - 1 }, (_, i) => (
              <span
                key={i}
                aria-hidden="true"
                className="pointer-events-none absolute bottom-0.5 h-1.5 border-l-[1.5px] border-text"
                style={{ left: `${((i + 1) / gates) * 100}%` }}
              />
            ))}
        </div>
        {children}
      </div>
      <InkArt
        drawing={status === "planning" ? (ready ? ROCKET_READY : NOT_READY) : ROCKET[status]}
        still
        rich
        className="h-14 w-14 shrink-0"
      />
    </div>
  );
}

const ROW = 18;
const FLAG = "M0.4 0.6Q7 -1.4 15.4 1.2L12.4 5.4L15.4 9.8Q7 7.6 0.4 10.4Z";
const FLAG_LINE = nib(FLAG, 1.8, 4);
/** Back the way it came. */
const RETURN = "M13.4 10.6Q15.4 3.4 8.4 3.2L2.4 3.4M6 -0.6L1.8 3.4L6.2 7.4";

/** The release's days on one line: a tick a day, or a week where a day is too thin. */
export function DayLine({ release, today }: { release: Release; today: string }) {
  const [box, width] = useBoxWidth<HTMLDivElement>();
  const line = useMemo(() => layoutDays(release, today, width), [release, today, width]);
  // Without a planned day there is nothing to measure from.
  if (width > 0 && !line) return null;
  const axis = line ? line.rows * ROW + 12 : 0;
  return (
    <div ref={box} className="w-full max-w-xl" aria-hidden="true" data-day-line="">
      {!line ? (
        <div className="h-[38px]" />
      ) : (
        <svg
          width={width}
          height={axis + 8}
          viewBox={`0 0 ${width} ${axis + 8}`}
          className="pointer-events-none block max-w-full overflow-visible"
          focusable="false"
        >
          <path
            className="ink-rule ink-tone-sub"
            d={line.ticks.map((x) => `M${x.toFixed(1)} ${axis - 3}V${axis + 4}`).join("")}
            strokeWidth={1.3}
          />
          <path
            className="ink-rule ink-tone-ink"
            d={draftLine(4, axis, width - 4, axis, { seed: 5, bow: 1.2, over: 2 })}
            strokeWidth={2}
          />
          {line.gap && (
            <path
              className={cn("ink-rule", line.gap.late ? "ink-tone-warning" : "ink-tone-success")}
              d={`M${line.gap.from} ${axis}H${line.gap.to}`}
              strokeWidth={5}
              data-gap={line.gap.late ? "late" : "early"}
            />
          )}
          {line.posts.map((p) => (
            <Post key={p.kinds.join()} post={p} axis={axis} late={line.gap?.late ?? false} />
          ))}
        </svg>
      )}
    </div>
  );
}

/** What stands on a day: the last thing that happened on it. */
function Post({ post: p, axis, late }: { post: DayPost; axis: number; late: boolean }) {
  const kind = p.kinds[p.kinds.length - 1];
  const top = axis - 24 - p.row * ROW;
  const before = p.side === "before";
  // Today's is a pin with a round head, which takes less room than a flag.
  const beside = kind === "today" ? 11 : 20;
  return (
    <g data-post={p.kinds.join(" ")}>
      <path
        className="ink-rule ink-tone-ink"
        d={draftLine(p.x, axis, p.x, top, { seed: p.row + 3, bow: 0.7 })}
        strokeWidth={2.2}
      />
      <g transform={`translate(${p.x} ${top}) scale(${before ? -1 : 1} 1)`}>
        <Sign kind={kind} late={late} />
      </g>
      <text
        className={cn("ink-word", kind === "first" && "ink-word-sub")}
        x={before ? p.x - beside : p.x + beside}
        y={top + 9.5}
        textAnchor={before ? "end" : "start"}
      >
        {labelOf(p.kinds)}
      </text>
    </g>
  );
}

/** A plan is a flag with no paint, a ship a painted one. */
function Sign({ kind, late }: { kind: DayKind; late: boolean }) {
  if (kind === "back")
    return (
      <path
        className="ink-rule ink-tone-danger"
        d={RETURN}
        transform="translate(2 1)"
        strokeWidth={2.4}
      />
    );
  if (kind === "today")
    return (
      <circle
        cx={0}
        cy={4}
        r={5}
        className="fill-current text-accent"
        stroke="var(--text)"
        strokeWidth={2}
      />
    );
  return (
    <>
      <path
        d={FLAG}
        fill={kind === "shipped" ? (late ? "var(--warning)" : "var(--success)") : "var(--card)"}
      />
      {kind === "first" ? (
        <path
          className="ink-rule ink-tone-sub"
          d={FLAG}
          strokeWidth={1.4}
          strokeDasharray="2.4 2.6"
        />
      ) : (
        <path className="ink-fill-ink" d={FLAG_LINE} />
      )}
    </>
  );
}
