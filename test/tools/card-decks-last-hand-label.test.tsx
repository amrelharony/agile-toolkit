import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { BUILT_IN_DECKS } from "@/lib/card-decks/decks";
import { dealCards, marksOf, roundProgress } from "@/lib/card-decks/model";
import { DeckTable } from "@/app/(tools)/card-decks/components/deck-table";
import { RoomDeal } from "@/app/(tools)/card-decks/components/room-deal";

/**
 * Audit V3 T129: with 5 of the 26 Retro prompts left, Deal said "Deal 7
 * cards" and dealt 5; the room's Deal said the same. Both name the cards the
 * deal will hold.
 */
const deck = BUILT_IN_DECKS.find((d) => d.id === "retro")!;
const marks = marksOf({ used: [], starred: [], hidden: [] });

function afterThreeDeals() {
  let round: string[][] = [];
  for (let i = 0; i < 3; i++) round = dealCards(deck, marks, round, 7, () => 0).round;
  return roundProgress(deck, marks, round);
}

const table = (progress: ReturnType<typeof roundProgress>) =>
  render(
    <DeckTable
      deck={deck}
      hand={[]}
      marks={marks}
      progress={progress}
      handSize={7}
      onHandSize={() => {}}
      starredOnly={null}
      onStarredOnly={() => {}}
      onDeal={() => {}}
      onBack={() => {}}
      onShuffle={() => {}}
      canBack
      onToggleStar={() => {}}
      onToggleUsed={() => {}}
      status={null}
    />
  );

describe("Card Decks: the last hand's Deal", () => {
  it("names the 5 cards left, not the 7 a hand holds", () => {
    const progress = afterThreeDeals();
    expect(progress.left).toBe(5);
    table(progress);
    expect(screen.getByRole("button", { name: "Deal 5 cards" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Deal 7 cards/ })).toBeNull();
  });

  it("names one card left as a card, and the full hand at a round's start", () => {
    const full = roundProgress(deck, marks, []);
    const { unmount } = table(full);
    expect(screen.getByRole("button", { name: "Deal 7 cards" })).toBeInTheDocument();
    unmount();
    table({ ...full, dealt: full.inPlay - 1, left: 1 });
    expect(screen.getByRole("button", { name: "Deal a card" })).toBeInTheDocument();
  });

  it("says the same for the room", () => {
    render(
      <RoomDeal
        room={{ status: "live", show: vi.fn(() => true) }}
        deckName={deck.name}
        hand={[]}
        handSize={7}
        left={5}
        onDealForRoom={() => ({ status: "dealt", cards: [] })}
      />
    );
    expect(screen.getByRole("button", { name: "Deal 5 cards for the room" })).toBeInTheDocument();
  });
});
