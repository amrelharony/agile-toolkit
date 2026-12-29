import { ThumbSign } from "@/components/ink/hand-sign";
import type { RlhfPair } from "@/lib/stores/workspace-types";
import type { InkTone } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

type Winner = RlhfPair["winner"];
type Side = "A" | "B";

/** Each answer's own paint, the same in every picture of this page. */
export const SIDE_TONE: Record<Side, InkTone> = { A: "accent", B: "plum" };

/** Written out whole for Tailwind. */
const SIDE_PAINT: Record<Side, string> = {
  A: "bg-[color-mix(in_srgb,var(--pigment-accent)_45%,var(--card))]",
  B: "bg-[color-mix(in_srgb,var(--pigment-plum)_45%,var(--card))]",
};

/** The side's letter on its own paint. */
function SideLetter({ side }: { side: Side }) {
  return (
    <span
      className={cn(
        "grid h-7 w-7 shrink-0 place-items-center rounded-[6px] border-[1.75px] border-text text-sm font-bold text-text [.hc_&]:bg-card",
        SIDE_PAINT[side]
      )}
    >
      {side}
    </span>
  );
}

/**
 * Who answers: the side's letter on its own paint, and the thumb the reviewer
 * gave it. Its height is the same with and without a thumb, so choosing a
 * winner moves nothing.
 */
export function SideMark({
  side,
  winner,
  facing = false,
  decorative = false,
  className,
}: {
  side: Side;
  /** Null before one is chosen. */
  winner: Winner | null;
  /** B stands at the right end, looking at A. */
  facing?: boolean;
  /** The letter is said beside it already. */
  decorative?: boolean;
  className?: string;
}) {
  const thumb = winner === "tie" ? "side" : winner === side ? "up" : null;
  return (
    <span
      className={cn(
        "flex h-9 items-center gap-1.5",
        facing && side === "B" && "flex-row-reverse",
        className
      )}
      aria-hidden={decorative || undefined}
      data-side={side}
    >
      <SideLetter side={side} />
      {/* In a tie the two hands lie level towards each other: both pointing at A said A. */}
      {thumb && (
        <ThumbSign
          thumb={thumb}
          className={cn("h-9 w-9", thumb === "side" && side === "A" && "-scale-x-100")}
        />
      )}
    </span>
  );
}

/** From the left: what A won, what nobody won, what B won. White, grey and black in high contrast. */
const PARTS = [
  { winner: "A", paint: "bg-[var(--pigment-accent)] [.hc_&]:bg-text" },
  { winner: "tie", paint: "bg-sub/50" },
  { winner: "B", paint: "bg-[var(--pigment-plum)] [.hc_&]:bg-card" },
] as const;

/**
 * How the verdicts split between the two sides, the ties in the middle, each part
 * as wide as its share. Decorative: the tiles over it say the counts. Before the
 * first pair it is an empty slot of the same height, so logging one moves nothing.
 */
export function VerdictBar({ counts }: { counts: Record<Winner, number> }) {
  const total = counts.A + counts.B + counts.tie;
  return (
    <div className="flex items-center gap-2" aria-hidden="true">
      <SideLetter side="A" />
      {total === 0 ? (
        <div
          className="h-5 flex-1 rounded-[6px] border-[1.5px] border-dashed border-border"
          data-verdicts=""
        />
      ) : (
        <div
          className="flex h-5 flex-1 overflow-hidden rounded-[6px] border-[1.75px] border-text [print-color-adjust:exact]"
          data-verdicts=""
        >
          {PARTS.filter((p) => counts[p.winner] > 0).map((p, i) => (
            <span
              key={p.winner}
              // One win in hundreds still shows.
              className={cn(
                "h-full min-w-1.5 basis-0",
                i > 0 && "border-l-[1.75px] border-text",
                p.paint
              )}
              style={{ flexGrow: counts[p.winner] }}
              data-part={p.winner}
            />
          ))}
        </div>
      )}
      <SideLetter side="B" />
    </div>
  );
}
