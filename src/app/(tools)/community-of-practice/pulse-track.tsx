/**
 * A statement's mean on a line from 1 to 5, with where it stood in the pulse
 * before as an empty mark and the way it went. A mean that is held back has an
 * empty track: nothing is drawn that the page doesn't say. Decorative: the
 * numbers stand beside it.
 */

import { Ruler, type RulerMark } from "@/components/ink/ruler";
import { cn } from "@/lib/utils";

const LOW = 1;
const HIGH = 5;

/** What stands on the track. Two means in one place are one mark. */
export function trackMarks(mean: number, before?: number): RulerMark[] {
  const now: RulerMark = { kind: "now", at: mean };
  if (before === undefined || before === mean) return [now];
  return [{ kind: "before", at: before }, { kind: "move", from: before, to: mean }, now];
}

export function PulseTrack({
  mean,
  before,
  className,
}: {
  mean: number | null;
  before?: number;
  className?: string;
}) {
  if (mean === null) {
    return (
      <div className={cn("flex h-7 items-end px-2 pb-1", className)} aria-hidden="true">
        <span className="w-full border-t-2 border-dashed border-sub" data-track="held" />
      </div>
    );
  }
  return (
    <div data-track={before === undefined ? `${mean}` : `${before} ${mean}`} className={className}>
      <Ruler min={LOW} max={HIGH} ticks={HIGH - LOW} marks={trackMarks(mean, before)} />
    </div>
  );
}
