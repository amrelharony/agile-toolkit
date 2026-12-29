/**
 * How long the change stood at each stage: one band, cut where it moved, each
 * piece as long as its days. The last piece is open at its end, for it still
 * runs. Decorative: the dated list under it says the same.
 */

import { InkArt } from "@/components/ink/ink-art";
import type { StageDuration } from "@/lib/adkar/model";
import { ELEMENT_ART } from "@/lib/ink/drawings/options/adkar";
import { cn } from "@/lib/utils";

/** A longer history than this has no room for its pieces on a phone. */
const PIECES_MAX = 9;

/** Each piece's share of the band: its days, a day or less as a sliver of one. */
export const pieceShares = (durations: readonly StageDuration[]): number[] =>
  durations.map((d) => Math.max(1, d.days));

export function StageStrip({ durations }: { durations: readonly StageDuration[] }) {
  if (durations.length === 0 || durations.length > PIECES_MAX) return null;
  const shares = pieceShares(durations);
  return (
    <div
      className="flex items-stretch py-1 print:break-inside-avoid"
      aria-hidden="true"
      data-strip=""
    >
      {durations.map((d, k) => {
        const open = d.to === null;
        return (
          <span
            key={`${d.stage}-${d.from}-${k}`}
            className="flex min-w-7 flex-col items-center gap-0.5"
            style={{ flex: `${shares[k]} 1 0` }}
          >
            <InkArt drawing={ELEMENT_ART[d.stage]} still prints className="h-6 w-6" />
            <span
              className={cn(
                "h-3 w-full border-y-2 border-l-2 border-text",
                open ? "rounded-r-none border-dashed" : k === durations.length - 1 && "border-r-2"
              )}
              style={{
                backgroundColor: `color-mix(in srgb, var(--tool-pigment, var(--pigment-accent)) ${k % 2 ? 34 : 64}%, var(--card))`,
              }}
            />
            <span className="font-data text-xs text-sub">{d.days}</span>
          </span>
        );
      })}
    </div>
  );
}
