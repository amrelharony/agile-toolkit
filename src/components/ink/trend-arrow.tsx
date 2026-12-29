import { draftArrow, nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";

export type Trend = "up" | "down" | "none";

/** The shaft and the head as shapes to fill. */
function inked(x1: number, y1: number, x2: number, y2: number, seed: number): string {
  const { shaft, head } = draftArrow(x1, y1, x2, y2, { seed, head: 8 });
  return `${nib(shaft, 2.4, seed)} ${nib(head, 2.2, seed + 1)}`;
}

const ARROW: Record<Trend, string> = {
  up: inked(3, 15.4, 24, 3.6, 3),
  down: inked(3, 3, 24, 14.8, 5),
  none: inked(2.4, 9.4, 25.4, 9, 7),
};

/**
 * Which way a figure is heading: an inked arrow that rises, falls or runs level.
 * It has the ink's own colour, since up isn't always good. Decorative: the
 * sentence beside it says the same.
 */
export function TrendArrow({ trend, className }: { trend: Trend; className?: string }) {
  return (
    <svg
      viewBox="0 0 28 18"
      className={cn(
        "pointer-events-none mr-1.5 inline-block h-[1.125rem] w-7 shrink-0 align-text-bottom",
        className
      )}
      aria-hidden="true"
      focusable="false"
      data-trend={trend}
    >
      <path className="ink-fill-ink" d={ARROW[trend]} />
    </svg>
  );
}
