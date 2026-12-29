import { nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";

/** The most that is counted in strokes; a bigger number is only written. */
export const STROKES_MAX = 25;

/** From one gate of five to the next. */
const GATE = 24;
const LINES = [0, 1, 2, 3]
  .map((i) =>
    nib(`M${4.4 + i * 4.2} ${i % 2 ? 1.8 : 1.2}L${3.8 + i * 4.2} ${i % 2 ? 14 : 14.8}`, 1.8, i + 2)
  )
  // The fifth lies across the four before it.
  .concat(nib("M0.9 12.4L19.9 4", 1.8, 7));

const widthOf = (count: number) => {
  const last = count % 5;
  return Math.floor(count / 5) * GATE + (last ? last * 4.2 + 3 : -2);
};

/**
 * A small count as somebody keeping score marks it: a stroke each, every fifth
 * across the four before. `roomy` keeps the width of twenty-five, for a number
 * that is still being typed. Decorative: the number stands beside it.
 */
export function TallyStrokes({
  count,
  roomy = false,
  className,
}: {
  count: number;
  roomy?: boolean;
  className?: string;
}) {
  const n = Number.isInteger(count) && count > 0 && count <= STROKES_MAX ? count : 0;
  if (!n && !roomy) return null;
  const width = roomy ? (STROKES_MAX / 5) * GATE : widthOf(n);
  return (
    <svg
      viewBox={`0 0 ${width} 16`}
      width={width}
      height={16}
      className={cn("pointer-events-none block max-w-full shrink-0", className)}
      aria-hidden="true"
      focusable="false"
      data-strokes={n}
    >
      {Array.from({ length: n }, (_, i) => (
        <path
          key={i}
          className="ink-fill-ink"
          d={LINES[i % 5]}
          transform={i < 5 ? undefined : `translate(${Math.floor(i / 5) * GATE} 0)`}
        />
      ))}
    </svg>
  );
}
