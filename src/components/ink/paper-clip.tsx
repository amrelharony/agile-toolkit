import { nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";

const WIRE = nib(
  "M4.4 21.6L4.2 6.6Q4.4 2.2 8 2.2Q11.6 2.4 11.8 6.6L12 22.4Q11.8 26 8.8 26Q6 25.8 6 22.4L6 9.4Q6.2 7.4 8 7.4Q9.6 7.6 9.6 9.4L9.6 18.6",
  1.8,
  3
);

/**
 * The clip that holds one sheet to another, over the top edge of the front one.
 * `className` says where: `-left-3 -top-4`. Decorative.
 */
export function PaperClip({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 28"
      className={cn("pointer-events-none absolute h-7 w-4", className)}
      aria-hidden="true"
      focusable="false"
      data-clip=""
    >
      <path className="ink-fill-ink" d={WIRE} />
    </svg>
  );
}
