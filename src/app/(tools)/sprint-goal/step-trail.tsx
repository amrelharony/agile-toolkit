import { InkArt } from "@/components/ink/ink-art";
import { StepLink, StepMark } from "@/components/ink/ink-circle";
import { CRITERIA, GOAL, OBJECTIVE, RESULTS } from "@/lib/ink/drawings/options/sprint-goal";
import type { InkDrawing } from "@/lib/ink/types";

const STEP_ART: readonly InkDrawing[] = [OBJECTIVE, GOAL, CRITERIA, RESULTS];

/**
 * One step's stretch of the way across the tabs: the path to it, what the step
 * writes, a tick on it once there is something written, and the path on, inked
 * once the step behind it is written. Decorative: the tab has its name, and the
 * preview shows what is written.
 */
export function StepOnTrail({ index, written }: { index: number; written: readonly boolean[] }) {
  const path = (from: number) =>
    from >= 0 && from < STEP_ART.length - 1 ? (
      <StepLink done={written[from]} className="w-0 min-w-0" />
    ) : (
      <span className="flex-1" />
    );
  return (
    <span className="flex w-full items-center gap-1 print:hidden" aria-hidden="true">
      {path(index - 1)}
      <span className="relative shrink-0">
        <InkArt drawing={STEP_ART[index]} still className="h-8 w-8 @[40rem]:h-9 @[40rem]:w-9" />
        {written[index] && (
          <StepMark state="done" seed={index} className="absolute -bottom-1 -right-1.5 h-4 w-4" />
        )}
      </span>
      {path(index)}
    </span>
  );
}
