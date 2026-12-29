import { nib } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";
import { cn } from "@/lib/utils";

const CASE = nib(ring(20, 24, 15.4, 15.4, -2.1, 0.2), 2.6, 3);
/** The winder on its neck, and the button at the side. */
const CROWN = "M17 2.8L23 2.7M20 3.4L20 7.6M32.4 10.6L34 9";
const R = 6.2;
const AROUND = 2 * Math.PI * R;

/**
 * A clock's colour by the share of its time left, as theme variables that read
 * at 3:1 on paper: the accent while there's time, amber in the last fifth, and
 * the warning colour once it runs over (the caller says "over" in words too).
 * Nothing before zero is more urgent than running over, so there is no red step
 * on the way.
 */
export function clockColor(left: number, over: boolean): string {
  if (over) return "var(--warning)";
  if (left <= 0.2) return "var(--chart-4)";
  return "var(--accent)";
}

/**
 * A stopwatch small enough to stand beside its digits: a slice of the dial is
 * filled for the share of the time that is left, and the whole dial once it is
 * over. Decorative, like the big one: the digits are the timer.
 */
export function MiniDial({
  left,
  over = false,
  paused = false,
  color,
  className,
}: {
  /** The share of the time that is left, 0 to 1. */
  left: number;
  /** The time is up. */
  over?: boolean;
  /** Stopped part-way: two bars stand on its face. */
  paused?: boolean;
  /** The slice's colour, when it isn't the clock's own (`clockColor`). */
  color?: string;
  className?: string;
}) {
  const share = over ? 1 : Math.max(0, Math.min(1, left));
  return (
    <svg
      viewBox="0 0 40 42"
      className={cn("pointer-events-none h-8 w-8 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
    >
      <circle cx={20} cy={24} r={15.4} fill="var(--card)" />
      <circle
        cx={20}
        cy={24}
        r={R}
        fill="none"
        stroke={color ?? clockColor(share, over)}
        strokeWidth={R * 2}
        strokeDasharray={`${share * AROUND} ${AROUND}`}
        transform="rotate(-90 20 24)"
      />
      {paused && (
        <>
          <circle cx={20} cy={24} r={8.6} fill="var(--card)" />
          <path className="ink-rule ink-tone-ink" d="M17 20.2V27.8M23 20.2V27.8" strokeWidth={3} />
        </>
      )}
      <path className="ink-fill-ink" d={CASE} />
      <path className="ink-rule ink-tone-ink" d={CROWN} strokeWidth={3.4} />
    </svg>
  );
}
