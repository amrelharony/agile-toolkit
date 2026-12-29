import type { ReactNode } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { CardBack } from "@/components/ink/play-card";
import type { RoundProgress } from "@/lib/card-decks/model";
import type { InkDrawing } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

/** The whole deck stands this high, in pixels; a small deck's cards are 2 px each at most. */
const FULL = 30;

/** How high a pile of `count` cards stands, when the whole deck has `total`. */
export function pileHeight(count: number, total: number): number {
  if (count <= 0 || total <= 0) return 0;
  return Math.round(Math.min(2, FULL / total) * Math.min(count, total) * 10) / 10;
}

const EDGES = Array.from({ length: 12 }, (_, i) => `M0 ${38 - i * 3}H10`).join("");

const CARD = "h-[5rem] w-[3.6rem] rounded-[8px]";

/**
 * One pile, as thick as its cards: the edges of the cards under it, and the top one.
 * With no cards left there's only the place where it stood.
 */
function Pile({
  name,
  count,
  total,
  className,
  children,
}: {
  name: string;
  count: number;
  total: number;
  className?: string;
  /** What the top card shows. */
  children: ReactNode;
}) {
  const high = pileHeight(count, total);
  return (
    <div
      className="relative flex h-[7.1rem] w-[4.2rem] shrink-0 flex-col items-center justify-end"
      data-pile={`${name}:${count}`}
    >
      {count === 0 ? (
        <span className={cn(CARD, "border-2 border-dashed border-sub/70")} />
      ) : (
        <span className={cn("relative block", className)} style={{ paddingBottom: high }}>
          <span className="absolute inset-x-0 bottom-0 h-11 overflow-hidden rounded-[8px] border-2 border-text bg-card">
            {/* The cards' edges, never closer together than a line is wide. */}
            <svg
              viewBox="0 0 10 40"
              preserveAspectRatio="none"
              className="absolute inset-x-0 bottom-0 h-10 w-full"
              focusable="false"
            >
              <path
                className="ink-rule ink-tone-sub"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
                d={EDGES}
              />
            </svg>
          </span>
          <span
            className={cn(
              CARD,
              "relative flex items-center justify-center overflow-hidden border-2 border-text bg-card"
            )}
          >
            {children}
          </span>
        </span>
      )}
    </div>
  );
}

function Labelled({ words, children }: { words: string; children: ReactNode }) {
  return (
    <span className="flex flex-col items-center gap-1">
      {children}
      <span className="whitespace-nowrap font-data text-xs text-sub">{words}</span>
    </span>
  );
}

/**
 * The deck on the table as it stands: the pile to deal from, the cards dealt this
 * round face up, and apart, in a rubber band, the ones set aside. Decorative: the line
 * over the table has the same three numbers.
 */
export function DeckPiles({ progress, art }: { progress: RoundProgress; art: InkDrawing }) {
  const { dealt, left, setAside, total } = progress;
  return (
    <div
      className="pointer-events-none flex justify-center gap-x-5 gap-y-3 sm:flex-col sm:justify-start"
      aria-hidden="true"
    >
      <Labelled words={`${left} left`}>
        <Pile name="left" count={left} total={total}>
          <CardBack />
        </Pile>
      </Labelled>
      <Labelled words={`${dealt} dealt`}>
        <Pile name="dealt" count={dealt} total={total}>
          <InkArt drawing={art} still prints className="h-9 w-9" />
        </Pile>
      </Labelled>
      {setAside > 0 && (
        <Labelled words={`${setAside} set aside`}>
          <Pile name="aside" count={setAside} total={total} className="-rotate-3">
            <CardBack className="opacity-50" />
            <span className="absolute inset-x-0 top-[40%] h-[5px] border-y-[1.5px] border-text bg-danger print:[print-color-adjust:exact]" />
          </Pile>
        </Labelled>
      )}
    </div>
  );
}
