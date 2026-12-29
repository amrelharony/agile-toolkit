import { nib } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";

const POLE = nib("M6.4 42.4L6 4.6", 2.6, 3);
const KNOB = nib(ring(6, 3.6, 1.6, 1.6, -2, 0.3), 1.8, 4);
const GROUND = "M1.6 42.8Q12 41.8 25.4 42.8";
const CLOTH = "M6.4 0.4Q13 -1.6 25.4 2.2L20.6 6.6L25 11.2Q13.4 8.4 6.6 11.6Z";
const CLOTH_LINE = nib(CLOTH, 2, 5);
const TICK = nib("M10.6 5.6L13 8L17.4 2.8", 2, 6);

/** How far down the pole the flag hangs, in the drawing's units: 27.4 at nothing done, 6 at the top. */
export function flagDrop(progress: number, goal: number): number {
  const share = goal > 0 ? Math.max(0, Math.min(1, progress / goal)) : 1;
  return Math.round((27.4 - share * 21.4) * 10) / 10;
}

/**
 * A challenge's flag, as far up its pole as the work has got; at the top, once
 * it is done, it carries a tick. Decorative: the count is written beside it.
 */
export function ChallengeFlag({
  progress,
  goal,
  done,
  className,
}: {
  progress: number;
  goal: number;
  done: boolean;
  /** Its size. Default 28 × 44 px. */
  className?: string;
}) {
  const drop = done ? flagDrop(1, 1) : flagDrop(progress, goal);
  return (
    <svg
      viewBox="0 0 28 44"
      className={cn("pointer-events-none h-11 w-7 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-flag={done ? "up" : drop}
    >
      <path className="ink-rule ink-tone-sub" d={GROUND} strokeWidth={1.6} />
      <path className="ink-fill-ink" d={POLE} />
      <path className="ink-fill-ink" d={KNOB} />
      <g transform={`translate(0 ${drop})`}>
        <path className="ink-paint ink-fill-paper" d={CLOTH} />
        {(done || progress > 0) && (
          <path
            className={cn("ink-paint", done ? "ink-fill-success" : "ink-fill-warning")}
            d={CLOTH}
          />
        )}
        <path className="ink-fill-ink" d={CLOTH_LINE} />
        {done && <path className="ink-fill-ink" d={TICK} />}
      </g>
    </svg>
  );
}
