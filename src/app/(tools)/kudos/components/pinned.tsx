import type { CSSProperties, ReactNode } from "react";
import { seedFrom } from "@/lib/ink/rng";
import { cn } from "@/lib/utils";

interface PinnedProps {
  /** The card's id: the same card always hangs the same way. */
  id: string;
  /** Hung straight: a ring round a tilted card would cross its corners. */
  level?: boolean;
  /** How many more cards lie under it. Two edges show at most. */
  under?: number;
  children: ReactNode;
}

/** Up to 1.2 degrees either way. */
const tiltOf = (id: string) => ((seedFrom(id) % 25) - 12) / 10;

const PLATE = "pointer-events-none absolute -z-10 rounded-lg print:hidden";

/**
 * A kudos card on the wall: a strip of tape, a tilt of its own and a flat shadow.
 * All of it is round the card, never on it, so the printed card and the picture
 * made of it stay as they are.
 */
export function Pinned({ id, level = false, under = 0, children }: PinnedProps) {
  return (
    <div
      className={cn(
        "taped isolate",
        !level &&
          "[rotate:var(--tilt)] has-[:focus-visible]:[rotate:0deg] motion-reduce:[rotate:0deg] print:[rotate:0deg]"
      )}
      style={
        {
          "--tilt": `${level ? 0 : tiltOf(id)}deg`,
          "--turn": `${tiltOf(`${id} tape`) * 3}deg`,
        } as CSSProperties
      }
      data-pinned=""
    >
      {under > 1 && (
        <span aria-hidden="true" data-edge="" className={cn(PLATE, UNDER, "inset-x-4 -bottom-3")} />
      )}
      {under > 0 && (
        <span
          aria-hidden="true"
          data-edge=""
          className={cn(PLATE, UNDER, "inset-x-2 -bottom-1.5")}
        />
      )}
      {under === 0 && (
        <span
          aria-hidden="true"
          className={cn(
            PLATE,
            "inset-0 translate-x-[3px] translate-y-[3px] bg-[var(--ink-shade)] [opacity:calc(var(--ink-shade-opacity)*1.4)]"
          )}
        />
      )}
      {children}
    </div>
  );
}

/** The edge of a card further down the pile, in the page's own line. */
const UNDER = "h-8 border-[1.5px] border-text bg-card";
