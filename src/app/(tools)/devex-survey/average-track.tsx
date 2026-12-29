import { InkArt } from "@/components/ink/ink-art";
import { Ruler, type RulerMark } from "@/components/ink/ruler";
import { SUN } from "@/lib/ink/drawings/options/devex-survey";

/** A change smaller than this has no room for an arrow between its two dots. */
const ARROW_FROM = 0.4;

/** The latest average, and the one it came from as a hollow dot. */
export function averageMarks(now: number | null, before: number | null): RulerMark[] {
  if (now === null || !Number.isFinite(now)) return [];
  const marks: RulerMark[] = [];
  if (before !== null && Number.isFinite(before)) {
    marks.push({ kind: "before", at: before });
    if (Math.abs(now - before) >= ARROW_FROM) marks.push({ kind: "move", from: before, to: now });
  }
  marks.push({ kind: "now", at: now });
  return marks;
}

/**
 * Where an average stands from 1 to 5, with a sun at the end where it is good to
 * be: for cognitive load that is the low one.
 */
export function AverageTrack({
  now,
  before,
  higherIsBetter,
}: {
  now: number | null;
  before: number | null;
  higherIsBetter: boolean;
}) {
  const sun = <InkArt drawing={SUN} still className="mb-px h-5 w-5 shrink-0" />;
  return (
    // A tile with a picture is only as wide as what it holds, so the ruler asks for
    // the tile's width itself, less the picture's.
    <div
      className="pointer-events-none mt-1 flex w-[calc(100cqw-3rem)] max-w-full items-end font-sans text-xs font-normal text-sub"
      aria-hidden="true"
    >
      {!higherIsBetter && sun}
      <span className="pb-0.5 pl-1">1</span>
      <Ruler
        min={1}
        max={5}
        ticks={4}
        marks={averageMarks(now, before)}
        className="mb-1 min-w-0 flex-1"
      />
      <span className="pb-0.5 pr-1">5</span>
      {higherIsBetter && sun}
    </div>
  );
}
