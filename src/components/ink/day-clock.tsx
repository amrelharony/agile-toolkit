import { nib } from "@/lib/ink/draft";
import { disc, dot, ring } from "@/lib/ink/pen";
import { r1 } from "@/lib/ink/rng";
import { washPath } from "@/lib/ink/wash";
import { cn } from "@/lib/utils";

const FACE = disc(18, 23, 14.6);
const RIM = nib(ring(18, 23, 14.6, 14.6, -2.2, 0.22), 2.4, 4);
const HOURS = [0, 3, 6, 9]
  .map((h) => {
    const a = (h / 12) * 2 * Math.PI;
    return dot(18 + Math.sin(a) * 11.4, 23 - Math.cos(a) * 11.4);
  })
  .join("");

const SUN = disc(32, 8.6, 4.4);
const SUN_LINE = nib(ring(32, 8.6, 4.4, 4.4, -2, 0.3), 1.8, 5);
const RAYS =
  "M32 1.6L32.1 0.8M37.2 3.6L38 2.8M39.2 8.6L39.9 8.6M26.8 3.4L26.2 2.8M37.4 13.6L38 14.2";
const MOON =
  "M33.8 2Q26.4 2.6 26.6 9Q27.4 15.4 34.2 15.4Q37.4 15.2 39 12.8Q32.6 13 31.8 8.2Q31.6 4.4 33.8 2Z";
const MOON_LINE = nib(MOON, 1.8, 6);
const NIGHT_WASH = washPath({ cx: 18, cy: 23, rx: 14.8, ry: 14.6, seed: 9 }, 0.06);

/** Where the site counts a person's night: 22:00 to 07:00 on their own clock. */
export const isNight = (minute: number): boolean => minute < 7 * 60 || minute >= 22 * 60;

/** Minutes after midnight for "HH:MM", or null. */
export function minuteOf(time: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(time);
  return m ? (Number(m[1]) * 60 + Number(m[2])) % 1440 : null;
}

const hand = (turn: number, length: number, width: number) => {
  const a = turn * 2 * Math.PI;
  return nib(
    `M${r1(18 - Math.sin(a) * 1.6)} ${r1(23 + Math.cos(a) * 1.6)}L${r1(18 + Math.sin(a) * length)} ${r1(23 - Math.cos(a) * length)}`,
    width,
    3
  );
};

/** A plain clock at that time, for the time of day where the reader is. Decorative too. */
export function ClockFace({ minute, className }: { minute: number; className?: string }) {
  return (
    <svg
      viewBox="1.4 6.4 33.2 33.2"
      className={cn("pointer-events-none h-9 w-9 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
    >
      <path className="ink-paint ink-fill-paper" d={FACE} />
      <path className="ink-fill-ink" d={RIM} />
      <path className="ink-rule ink-tone-ink" d={HOURS} strokeWidth={2.2} />
      <path className="ink-fill-ink" d={hand((minute % 720) / 720, 6.6, 3)} />
      <path className="ink-fill-ink" d={hand((minute % 60) / 60, 10, 2.2)} />
    </svg>
  );
}

/**
 * What a person's own clock says: a small face with its hands there, the sun beside it
 * by day and the moon at night. For people in other time zones. Decorative: the time
 * is written beside it.
 */
export function DayClock({
  minute,
  night = isNight(minute),
  off = false,
  className,
}: {
  /** Minutes after midnight on their clock. */
  minute: number;
  night?: boolean;
  /** Outside the hours they work: the rim is dashed. */
  off?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 41 40"
      className={cn("pointer-events-none h-9 w-9 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-day-clock={night ? "night" : "day"}
    >
      <path className="ink-paint ink-fill-paper" d={FACE} />
      {night && <path className="ink-paint ink-fill-accent2" d={NIGHT_WASH} />}
      {off ? (
        <circle
          cx={18}
          cy={23}
          r={14.4}
          fill="none"
          className="ink-rule ink-tone-ink"
          strokeWidth={2}
          strokeDasharray="4 3.6"
        />
      ) : (
        <path className="ink-fill-ink" d={RIM} />
      )}
      <path className="ink-rule ink-tone-ink" d={HOURS} strokeWidth={2.2} />
      <path className="ink-fill-ink" d={hand((minute % 720) / 720, 6.6, 3)} />
      <path className="ink-fill-ink" d={hand((minute % 60) / 60, 10, 2.2)} />
      {night ? (
        <>
          <path className="ink-paint ink-fill-warning" d={MOON} />
          <path className="ink-fill-ink" d={MOON_LINE} />
        </>
      ) : (
        <>
          <path className="ink-paint ink-fill-warning" d={SUN} />
          <path className="ink-fill-ink" d={SUN_LINE} />
          <path className="ink-rule ink-tone-ink" d={RAYS} strokeWidth={1.8} />
        </>
      )}
    </svg>
  );
}
