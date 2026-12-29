import { Meter } from "@/components/ink/meter";
import { cn } from "@/lib/utils";

/**
 * How far along the way to its target, which is the flag at the tube's end. With no
 * key result there is nothing to measure yet: a dashed tube, never an empty one, which
 * would read as 0%. Decorative: the number is written beside it.
 */
export function OkrMeter({ percent, className }: { percent: number | null; className?: string }) {
  if (percent === null) {
    return (
      <div
        className={cn("h-3 rounded border-[1.5px] border-dashed border-border", className)}
        aria-hidden="true"
        data-unmeasured=""
      />
    );
  }
  return <Meter value={percent} flag={100} small className={cn("pr-2", className)} />;
}
