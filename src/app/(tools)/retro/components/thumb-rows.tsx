import { ThumbSign, type Thumb } from "@/components/ink/hand-sign";
import { cn } from "@/lib/utils";

/** Thumbs a side at most; for a bigger room each one stands for several people. */
export const THUMBS_SHOWN = 10;

/**
 * How many thumbs to draw on each side: one a person while both sides fit,
 * else one for every few, the same number on both, so the longer row is always
 * the bigger vote. A side somebody voted for never shows none.
 */
export function thumbRows(votes: { keep: number; move: number }): { keep: number; move: number } {
  const keep = Math.max(0, Math.floor(votes.keep) || 0);
  const move = Math.max(0, Math.floor(votes.move) || 0);
  const each = Math.max(1, Math.ceil(Math.max(keep, move) / THUMBS_SHOWN));
  const row = (n: number) => (n === 0 ? 0 : Math.max(1, Math.round(n / each)));
  return { keep: row(keep), move: row(move) };
}

function Row({ thumb, n, size, lap }: { thumb: Thumb; n: number; size: string; lap: string }) {
  return (
    <span className="flex shrink-0 items-center">
      {Array.from({ length: n }, (_, i) => (
        <ThumbSign key={i} thumb={thumb} className={cn(size, i > 0 && lap)} />
      ))}
    </span>
  );
}

/**
 * A thumbs vote as the hands themselves: the ones that keep going to the left of
 * the line, the ones that move on to the right. Decorative: the totals are
 * written beside it.
 */
export function ThumbRows({
  keep,
  move,
  large = false,
  className,
}: {
  keep: number;
  move: number;
  /** For a screen read across a room. */
  large?: boolean;
  className?: string;
}) {
  const rows = thumbRows({ keep, move });
  if (rows.keep + rows.move === 0) return null;
  // One overlap for both sides, or the longer row would not be the bigger vote. A few
  // hands stand clear of each other; more of them each hide the one before's fingers.
  const many = Math.max(rows.keep, rows.move) > 4;
  const hand = large
    ? { size: "h-8 w-8 sm:h-14 sm:w-14", lap: many ? "-ml-5 sm:-ml-9" : "-ml-1.5 sm:-ml-2.5" }
    : { size: "h-8 w-8", lap: many ? "-ml-5" : "-ml-1.5" };
  return (
    <span
      className={cn("flex w-fit items-center gap-2", className)}
      aria-hidden="true"
      data-thumbs={`${rows.keep}/${rows.move}`}
    >
      <Row thumb="up" n={rows.keep} {...hand} />
      <svg
        viewBox="0 0 4 40"
        preserveAspectRatio="none"
        className={cn("w-1 shrink-0", large ? "h-10 sm:h-16" : "h-10")}
        focusable="false"
      >
        <path className="ink-rule ink-tone-ink" d="M2.2 1Q1.4 20 2.2 39" strokeWidth={2} />
      </svg>
      <Row thumb="down" n={rows.move} {...hand} />
    </span>
  );
}
