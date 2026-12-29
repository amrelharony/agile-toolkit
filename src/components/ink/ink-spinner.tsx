import { nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";

const LOOP = `${nib("M18.6 7.2A8.4 8.4 0 1 0 20.4 12.6", 3.2, 3)}${nib("M19.6 2.6L19.2 8.2L13.6 7.8", 2.8, 4)}`;

/**
 * Work going on: the sprint's own loop, drawn once and turned. It takes the
 * colour of the text it stands by. Under reduced motion it stands still, so the
 * words beside it must say what is happening. Decorative.
 */
export function InkSpinner({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn("h-4 w-4 shrink-0 motion-safe:animate-spin", className)}
      aria-hidden="true"
      focusable="false"
      data-spinner=""
    >
      <path fill="currentColor" d={LOOP} />
    </svg>
  );
}
