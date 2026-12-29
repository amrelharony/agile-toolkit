import type { ReactNode } from "react";
import { InkArt } from "@/components/ink/ink-art";
import {
  CAMPFIRE,
  DOOR_IN,
  DOOR_OUT,
  GOLD_STAR,
  OWN_CARD,
  REAR_MIRROR,
  SPLIT_LOG,
  SPROUT,
} from "@/lib/ink/drawings/options/card-decks";
import { CLAPPING } from "@/lib/ink/drawings/options/stickers";
import type { InkDrawing } from "@/lib/ink/types";
import { cn } from "@/lib/utils";

/** By name, because that is all a joined phone is sent of a deck. */
const DECK_ART: Record<string, InkDrawing | undefined> = {
  "Retro prompts": REAR_MIRROR,
  "Coaching questions": SPROUT,
  "Tell us about…": CAMPFIRE,
  "Story splitting": SPLIT_LOG,
  "Yay! questions": CLAPPING,
  "Check-in": DOOR_IN,
  "Check-out": DOOR_OUT,
};

/** A deck's own drawing; a team's own deck is a card with a pencil. */
export function deckArt(name: string): InkDrawing {
  return DECK_ART[name] ?? OWN_CARD;
}

/** Four corners cut by hand, no two alike. */
const CORNERS = { borderRadius: "18px 13px 19px 15px / 15px 19px 14px 17px" };

/** The corner folded in: this card has had its turn. */
export function CardFold({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      className={cn("pointer-events-none absolute -bottom-[3px] -left-[3px] h-10 w-10", className)}
      aria-hidden="true"
      focusable="false"
      data-fold=""
    >
      {/* The page behind the card, which has no colour of its own on paper. */}
      <path d="M-1 1L-1 41L39 41Z" fill="var(--bg)" className="print:[fill:Canvas]" />
      <path
        className="ink-fill-paper"
        d="M1.6 3Q18 2.4 34 5.4Q36.6 6 36.8 9Q38 24 37 38.4Z"
        style={{ fill: "color-mix(in srgb, var(--text) 12%, var(--card))" }}
      />
      <path
        className="ink-rule ink-tone-ink"
        strokeWidth={2}
        d="M1.6 3Q18 2.4 34 5.4Q36.6 6 36.8 9Q38 24 37 38.4Q20 20 1.6 3Z"
      />
    </svg>
  );
}

/**
 * One card of a deck, drawn as a card: the deck's picture in two corners and the
 * question in the middle. `large` is the single card everyone looks at, a real
 * portrait card; the cards of a hand are smaller and as tall as their row. The
 * host's table and the joined phones show the same one.
 */
export function CardFace({
  art,
  large = false,
  starred = false,
  used = false,
  className,
  children,
}: {
  art: InkDrawing;
  large?: boolean;
  starred?: boolean;
  used?: boolean;
  className?: string;
  /** The card's words. */
  children: ReactNode;
}) {
  const corner = large ? "h-10 w-10 sm:h-11 sm:w-11" : "h-7 w-7";
  return (
    <div
      className={cn(
        "ink-box relative flex w-full min-w-0 flex-col items-center justify-center text-center",
        large
          ? "aspect-[5/7] max-w-[19rem] gap-3 px-7 py-16 sm:max-w-[22rem] sm:px-9"
          : "min-h-[12rem] flex-1 gap-1.5 px-4 py-11",
        className
      )}
      style={CORNERS}
    >
      <InkArt
        drawing={art}
        still
        prints
        rich={large}
        className={cn("absolute left-3 top-3", corner)}
      />
      <InkArt
        drawing={art}
        still
        prints
        rich={large}
        className={cn("absolute bottom-3 right-3 rotate-180", corner)}
      />
      {starred && (
        <InkArt
          drawing={GOLD_STAR}
          still
          prints
          rich={large}
          className={cn("absolute right-3 top-3", corner)}
        />
      )}
      {used && <CardFold className={large ? "h-14 w-14" : undefined} />}
      {children}
    </div>
  );
}
