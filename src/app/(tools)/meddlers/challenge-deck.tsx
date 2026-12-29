import { CardBack } from "@/components/ink/play-card";
import { CHALLENGE_DECK, cardKey } from "@/lib/meddlers/deck";
import { cn } from "@/lib/utils";

/** How many of the deck's cards aren't in the game yet. */
export function cardsLeft(challenges: readonly { text: string; deckId?: string }[]): number {
  const ids = new Set(challenges.map((c) => c.deckId));
  const texts = new Set(challenges.map((c) => cardKey(c.text)));
  return CHALLENGE_DECK.filter((d) => !ids.has(d.id) && !texts.has(cardKey(d.text))).length;
}

const CARD = "absolute inset-0 rounded-[6px] border-[1.5px] border-text bg-card";

/**
 * The deck lying face down beside its button: a pile while there are cards in it,
 * its empty place once they are all in the game. Decorative.
 */
export function ChallengeDeck({ left, className }: { left: number; className?: string }) {
  const under = Math.min(3, Math.max(0, left - 1));
  return (
    <span
      aria-hidden="true"
      className={cn("relative block h-14 w-[2.6rem] shrink-0", className)}
      data-deck={left}
    >
      {left <= 0 ? (
        <span className="absolute inset-0 rounded-[6px] border-[1.5px] border-dashed border-sub" />
      ) : (
        <>
          {Array.from({ length: under }, (_, i) => (
            <span
              key={i}
              className={CARD}
              style={{ translate: `${(under - i) * 2}px ${(under - i) * 2}px` }}
            />
          ))}
          <span className={CARD}>
            <CardBack />
          </span>
        </>
      )}
    </span>
  );
}
