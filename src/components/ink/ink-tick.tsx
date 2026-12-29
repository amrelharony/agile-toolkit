import { TICK } from "@/lib/ink/drawings/marks";
import { cn } from "@/lib/utils";
import { InkArt } from "./ink-art";

/**
 * A tick written by hand, for a finished moment. `still` draws it finished,
 * with no ink-in: for a tick that is being shown again (a remount) rather
 * than for the moment itself. `prints` keeps it on paper, for a tick that no
 * word stands beside: without it a finished line prints as an open one.
 */
export function InkTick({
  className,
  delay = 120,
  still = false,
  prints = false,
}: {
  className?: string;
  delay?: number;
  still?: boolean;
  prints?: boolean;
}) {
  return (
    <InkArt
      drawing={TICK}
      className={cn("h-5 w-5 shrink-0", className)}
      delay={delay}
      still={still}
      prints={prints}
    />
  );
}
