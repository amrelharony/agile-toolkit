import { BARRIER } from "@/lib/ink/drawings/options/signs";
import type { InkDrawing, InkStroke } from "@/lib/ink/types";
import { cn } from "@/lib/utils";
import { InkArt } from "./ink-art";

/** The plank's four fields, left to right, in the drawing's strokes. */
const FIRST_FIELD = 3;
const FIELDS = 4;

/** A broad stripe down each field: high contrast and paper have no paint to count. */
const STRIPES = [
  "M11 16.4L8 23.4",
  "M20.6 16.2L17.6 23",
  "M30.6 15.9L27.6 22.7",
  "M39.6 15.6L38 22.4",
];

const AT_LEVEL: readonly InkDrawing[] = Array.from({ length: FIELDS + 1 }, (_, level) => {
  const tone = level > 2 ? "danger" : "warning";
  return {
    ...BARRIER,
    name: `barrier-${level}`,
    strokes: BARRIER.strokes.flatMap((s, i): InkStroke[] => {
      const field = i - FIRST_FIELD;
      if (field < 0 || field >= FIELDS) return [s];
      if (field >= level) return [{ ...s, fill: "paper" }];
      return [
        { ...s, fill: tone },
        { d: STRIPES[field], tone, w: 3.4 },
      ];
    }),
  };
});

/**
 * A road barrier for something in the team's way, as many of its four fields
 * painted as it is bad: 1 low, 2 medium, 3 high, 4 critical. Decorative: the
 * severity stands beside it in words. It prints, as pen lines with its stripes.
 */
export function Barrier({ level, className }: { level: number; className?: string }) {
  const at = Math.max(0, Math.min(FIELDS, Math.round(level)));
  return (
    <InkArt
      drawing={AT_LEVEL[at]}
      still
      rich
      prints
      className={cn("h-10 w-10 shrink-0", className)}
    />
  );
}
