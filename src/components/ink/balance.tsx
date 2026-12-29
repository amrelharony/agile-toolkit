import { draftLine, nib } from "@/lib/ink/draft";
import { r1 } from "@/lib/ink/rng";
import type { InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

const [CX, TOP] = [24, 7.6];
const ARM = 17.4;
/** A pan hangs this far under its end of the beam. */
const HANG = 11.6;
/** The beam stands in one of nine places: level, or up to four steps to a side. */
const STEPS = 4;
const STEP_ANGLE = (4.2 * Math.PI) / 180;

const POST = nib("M24.2 6.4Q23.6 19 24.1 32", 2.4, 4);
const FOOT = nib("M14.6 32.8Q24 31.6 33.8 32.6", 2.6, 6);
const PIVOT = nib("M22.6 5.8Q24 3.4 25.6 5.6Q26 8.2 24 8.4Q22 8 22.6 5.8Z", 2, 3);

interface Pan {
  strings: string;
  bowl: string;
  edge: string;
}
interface Pose {
  beam: string;
  level: string;
  pans: [Pan, Pan];
}

const poses = new Map<number, Pose>();

/** The beam and pans at `step` (above 0: the left one is down), worked out once. */
function poseAt(step: number): Pose {
  const had = poses.get(step);
  if (had) return had;
  const a = step * STEP_ANGLE;
  const end = (side: -1 | 1) =>
    [CX + side * ARM * Math.cos(a), TOP - side * ARM * Math.sin(a)] as const;
  const pan = (side: -1 | 1): Pan => {
    const [x, y] = end(side);
    const rim = y + HANG;
    const bowl = `M${r1(x - 6.6)} ${r1(rim)}Q${r1(x)} ${r1(rim - 0.7)} ${r1(x + 6.6)} ${r1(rim + 0.1)}Q${r1(x + 4.6)} ${r1(rim + 5)} ${r1(x)} ${r1(rim + 4.9)}Q${r1(x - 4.8)} ${r1(rim + 4.8)} ${r1(x - 6.6)} ${r1(rim)}Z`;
    return {
      strings: `M${r1(x)} ${r1(y)}L${r1(x - 5.8)} ${r1(rim)}M${r1(x)} ${r1(y)}L${r1(x + 5.8)} ${r1(rim)}`,
      bowl,
      edge: nib(bowl, 2, side + 7),
    };
  };
  const [l, r] = [end(-1), end(1)];
  const level = draftLine(l[0], l[1], r[0], r[1], { seed: step + 9, bow: 0.6 });
  const pose: Pose = { beam: nib(level, 2.6, step + 11), level, pans: [pan(-1), pan(1)] };
  poses.set(step, pose);
  return pose;
}

/** How far `left` against `right` tips the beam: one step for every half as much again. */
export function tipOf(left: number, right: number): number {
  if (!(left > 0) || !(right > 0)) return left > 0 ? STEPS : right > 0 ? -STEPS : 0;
  const steps = Math.log(left / right) / Math.log(1.5);
  return Math.max(-STEPS, Math.min(STEPS, Math.round(steps))) || 0;
}

/**
 * Two amounts on a pair of scales: the heavier pan goes down, further the more
 * it outweighs the other. Without one of them the beam hangs level, in dashes.
 * Decorative: both amounts are written beside it.
 */
export function Balance({
  left,
  right,
  tones = ["success", "wood"],
  className,
}: {
  left: number | null | undefined;
  right: number | null | undefined;
  /** The paint in the left and the right pan. */
  tones?: readonly [InkTone, InkTone];
  className?: string;
}) {
  const known = typeof left === "number" && typeof right === "number";
  const pose = poseAt(known ? tipOf(left, right) : 0);
  return (
    <svg
      viewBox="0 0 48 36"
      className={cn("pointer-events-none h-9 w-12 shrink-0", className)}
      aria-hidden="true"
      focusable="false"
    >
      <path className={known ? "ink-fill-ink" : "ink-fill-sub"} d={POST} />
      <path className={known ? "ink-fill-ink" : "ink-fill-sub"} d={FOOT} />
      {pose.pans.map((pan, i) => (
        <g key={i}>
          <path
            d={pan.strings}
            fill="none"
            stroke="var(--sub)"
            strokeWidth={1}
            strokeLinecap="round"
          />
          {known && <path className={`ink-paint ink-fill-${tones[i]}`} d={pan.bowl} />}
          <path className={known ? "ink-fill-ink" : "ink-fill-sub"} d={pan.edge} />
        </g>
      ))}
      {known ? (
        <path className="ink-fill-ink" d={pose.beam} />
      ) : (
        <path
          d={pose.level}
          fill="none"
          stroke="var(--sub)"
          strokeWidth={2}
          strokeDasharray="4 3"
          strokeLinecap="round"
        />
      )}
      <path className={known ? "ink-fill-ink" : "ink-fill-sub"} d={PIVOT} />
    </svg>
  );
}
