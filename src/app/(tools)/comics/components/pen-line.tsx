import { cn } from "@/lib/utils";

/**
 * A line ruled across by hand: what a picture stands on, or what parts one note
 * from the next. Decorative.
 */
export function PenLine({ quiet = false, className }: { quiet?: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 100 4"
      preserveAspectRatio="none"
      className={cn("pointer-events-none block h-1 w-full", className)}
      aria-hidden="true"
      focusable="false"
    >
      <path
        className={cn("ink-rule", quiet ? "ink-tone-sub" : "ink-tone-ink")}
        d="M0 1.4C22 0.9 41 2.3 63 1.7S88 1 100 1.8"
        strokeWidth={quiet ? 1.25 : 2}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
