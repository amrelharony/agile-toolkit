import { InkArt } from "@/components/ink/ink-art";
import { CHART_AXES, CHART_LINE } from "@/lib/ink/drawings/marks";
import { cn } from "@/lib/utils";

/**
 * In a chart's place while its code loads: two inked axes, and a pen that
 * draws, rests and lifts off along a line. The caller gives the box the
 * chart's own height, so nothing moves when the chart arrives.
 */
export function ChartSketch({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("flex h-full w-full items-center justify-center p-4", className)}
    >
      <div className="relative aspect-[2/1] h-full max-h-40 max-w-full opacity-80">
        <InkArt drawing={CHART_AXES} still className="absolute inset-0 h-full w-full" />
        <InkArt drawing={CHART_LINE} className="ink-scribble absolute inset-0 h-full w-full" />
      </div>
    </div>
  );
}
