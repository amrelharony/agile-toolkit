import type { ReactNode } from "react";
import { nib } from "@/lib/ink/draft";
import { disc, ring } from "@/lib/ink/pen";
import { r1 } from "@/lib/ink/rng";
import { washPath } from "@/lib/ink/wash";
import { cn } from "@/lib/utils";

const C = 140;
/** The middle of the channel the time runs in. */
const TRACK = 121;
const TRACK_W = 11;
const AROUND = 2 * Math.PI * TRACK;

function ticks(every: number, skip: number, from: number, to: number): string {
  let d = "";
  for (let a = 0; a < 360; a += every) {
    if (skip && a % skip === 0) continue;
    const t = (a * Math.PI) / 180;
    d += `M${r1(C + Math.sin(t) * from)} ${r1(C - Math.cos(t) * from)}L${r1(C + Math.sin(t) * to)} ${r1(C - Math.cos(t) * to)}`;
  }
  return d;
}

// Worked out once: every stopwatch on the site is the same one.
const CASE = nib(ring(C, C, 134, 134, -2.1, 0.12), 5.4, 3);
const INNER = nib(ring(C, C, 109, 109, -0.8, 0.1), 2, 5);
const HOURS = ticks(30, 0, 104.5, 95);
const MINUTES = ticks(6, 30, 104.5, 100.5);
const CROWN =
  "M124 -17Q125 -23 131 -23.4L150 -22.6Q155.6 -22 156 -16.6L155.6 -9Q155 -4.6 150 -4.4L130 -4.8Q125 -5 124.4 -10Z";
const NECK = "M133.6 -4.4L133 6.6M146.8 -4.2L147.4 6.8";
const BUTTON =
  "M236.6 26.4L246.6 16.2Q250.4 13 253.8 16.2L262.4 24.8Q265.6 28.4 262.2 32L252.4 41.6Z";
const WASH = washPath({ cx: 143, cy: 148, rx: 148, ry: 141, seed: 27 }, 0.1);

export interface StopwatchProps {
  /** The share of the time that is left, 0 to 1. */
  left: number;
  /** The arc's colour: a theme token that reads at 3:1 on paper. Default the accent. */
  color?: string;
  /** What stands on the dial, over the drawing: the digits and their notes. */
  children?: ReactNode;
  className?: string;
}

/**
 * A drawn stopwatch: the time left runs in a channel round the dial, with a
 * bead at its end (DNA-SPEC §9, "Inside a tool"). The dial itself stays plain
 * paper, because the digits stand on it. The picture is decorative: the caller's
 * digits are the timer.
 */
export function Stopwatch({ left, color = "var(--accent)", children, className }: StopwatchProps) {
  const share = Math.max(0, Math.min(1, left));
  return (
    <div className={cn("relative mt-6 aspect-square w-full", className)}>
      <svg
        viewBox="0 0 280 280"
        className="absolute inset-0 h-full w-full overflow-visible"
        aria-hidden="true"
        focusable="false"
      >
        <path className="ink-tint ink-fill-accent" d={WASH} style={TOOL_PAINT} />
        <path className="ink-paint ink-fill-warning" d={CROWN} />
        <path className="ink-paint ink-fill-warning" d={BUTTON} />
        <path className="ink-fill-ink" d={nib(CROWN, 3.2, 7)} />
        <path className="ink-fill-ink" d={nib(BUTTON, 3, 9)} />
        <path className="ink-fill-ink" d={nib(NECK, 3, 8)} />
        <path className="ink-shade" d={disc(C, C, 134)} transform="translate(4 5)" />
        <path className="ink-fill-paper" d={disc(C, C, 134)} />
        <circle
          cx={C}
          cy={C}
          r={TRACK}
          fill="none"
          stroke="var(--surface-deep)"
          strokeWidth={TRACK_W}
        />
        <g transform={`rotate(-90 ${C} ${C})`}>
          <circle
            cx={C}
            cy={C}
            r={TRACK}
            fill="none"
            stroke={color}
            strokeWidth={TRACK_W}
            strokeDasharray={AROUND}
            strokeDashoffset={AROUND * (1 - share)}
            style={{ transition: "stroke-dashoffset 0.4s linear, stroke 0.5s ease" }}
          />
        </g>
        <path className="ink-fill-ink" d={INNER} />
        <path className="ink-fill-ink" d={CASE} />
        <path className="ink-rule ink-tone-ink" d={HOURS} strokeWidth={2.6} />
        <path className="ink-rule ink-tone-sub" d={MINUTES} strokeWidth={1.3} />
        {/* The bead sits at the end of what is left, and turns with it. */}
        <g
          style={{
            transform: `rotate(${share * 360}deg)`,
            transformOrigin: `${C}px ${C}px`,
            transition: "transform 0.4s linear",
          }}
        >
          <circle
            cx={C}
            cy={C - TRACK}
            r={9.5}
            fill="var(--card)"
            stroke="var(--text)"
            strokeWidth={2.6}
          />
          <circle cx={C} cy={C - TRACK} r={4.4} fill={color} />
        </g>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-[17%] text-center">
        {children}
      </div>
    </div>
  );
}

const TOOL_PAINT = { fill: "var(--tool-pigment, var(--pigment-accent))" };
