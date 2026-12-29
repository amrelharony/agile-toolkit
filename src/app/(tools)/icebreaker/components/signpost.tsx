import { nib } from "@/lib/ink/draft";
import { r1 } from "@/lib/ink/rng";
import type { InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

/** The two ways, each in its own paint: the first choice and the second. */
export const WAY_TONES: readonly [InkTone, InkTone] = ["accent3", "moss"];

const POST = "M44.6 9L51 8.2L52.4 111L45.4 111.4Z";
const LEFT = "M64 17.6L25 16.2L8.6 29.4L24.6 43L64.4 41.4Z";
const RIGHT = "M32.4 51.4L71.6 50L88 63.2L72 76.6L32 75.2Z";
const WRITING = "M27 26.6L55 27.4M27.4 33L46 33M41 60.4L68 59.6M41.4 66.8L60 66.6";
const LINES = [nib(POST, 2.4, 3), nib(LEFT, 2.6, 5), nib(RIGHT, 2.6, 7), nib(WRITING, 1.8, 2)];
const GROUND = nib("M18 112.4Q46 107.4 78 112.6M27 109.8L24.6 104M31 109L31.6 102.6", 2, 4);

/** How far the post leans at most, in degrees. */
const LEAN = 12;

/**
 * A signpost for two choices, one arm to each. It leans the way more people went:
 * upright when they split evenly, or before anyone is counted. Decorative.
 */
export function Signpost({
  first,
  second,
  className,
}: {
  first: number;
  second: number;
  className?: string;
}) {
  const total = first + second;
  const lean = total > 0 ? r1(((second - first) / total) * LEAN) : 0;
  return (
    <svg
      viewBox="0 0 96 118"
      className={cn("pointer-events-none shrink-0 overflow-visible", className)}
      aria-hidden="true"
      focusable="false"
      data-lean={lean}
    >
      <path className="ink-fill-ink" d={GROUND} />
      <g transform={lean ? `rotate(${lean} 48.6 111)` : undefined}>
        <path className="ink-paint ink-fill-paper" d={POST} />
        <path className="ink-paint ink-fill-wood" d={POST} />
        <path className="ink-fill-ink" d={LINES[0]} />
        {[LEFT, RIGHT].map((d, i) => (
          <g key={d}>
            <path className="ink-paint ink-fill-paper" d={d} />
            <path className={`ink-paint ink-fill-${WAY_TONES[i]}`} d={d} />
            <path className="ink-fill-ink" d={LINES[i + 1]} />
          </g>
        ))}
        <path className="ink-fill-ink" d={LINES[3]} />
      </g>
    </svg>
  );
}
