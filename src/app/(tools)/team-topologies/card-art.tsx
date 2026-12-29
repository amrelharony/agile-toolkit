import type { BoardArt } from "@/components/boards/cell-board";
import { InkArt } from "@/components/ink/ink-art";
import { Tally } from "@/components/ink/tally";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import type { OrgAreaComplexity } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { LoadMark } from "./load-mark";
import { typeArt } from "./type-art";

/** The lanes of the board: each type's picture and paint, as on the map. */
export const BOARD_ART: BoardArt = {
  lane: (lane) => <InkArt drawing={typeArt(lane.id).drawing} still rich className="h-9 w-9" />,
  laneTone: (lane) => typeArt(lane.id).paint,
};

/** Heads drawn on a card: two rows of the narrowest one. */
const HEADS = 12;

/** Who and how much: the team's load as boxes, and its people as heads. Decorative. */
export function TeamCardArt({
  size,
  band,
  inst,
}: {
  /** People in the team, or null while nobody has said. */
  size: number | null;
  band: string | null;
  inst: AssessmentInstrument | null;
}) {
  if (size === null && !band) return null;
  return (
    <span aria-hidden="true" className="flex min-w-0 items-center gap-2 pt-1">
      <LoadMark band={band} inst={inst} className="h-8 w-8" />
      {size !== null && (
        <Tally
          shape="head"
          count={size}
          limit={HEADS}
          className="min-w-0"
          itemClassName="h-4 w-4"
        />
      )}
    </span>
  );
}

const KNOTS: Readonly<Record<OrgAreaComplexity, number>> = {
  simple: 1,
  complicated: 2,
  complex: 3,
};

/** How complex an area is, as one to three knots of three. The word is written after its name. */
export function Knots({ complexity }: { complexity: OrgAreaComplexity }) {
  const tied = KNOTS[complexity] ?? 0;
  return (
    <span aria-hidden="true" className="mr-1 inline-flex gap-0.5 align-middle" data-knots={tied}>
      {[1, 2, 3].map((n) => (
        <span
          key={n}
          // All border, not a fill: a fill stays off the paper.
          className={cn(
            "h-1.5 w-1.5 rounded-full border-text",
            n <= tied ? "border-[3px]" : "border"
          )}
        />
      ))}
    </span>
  );
}
