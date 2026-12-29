/**
 * What is drawn on the Card Decks table: piles as thick as their cards, boxes as deep
 * as their decks, a fan of the hand to deal, and each deck's own picture on its cards.
 */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { DeckPiles, pileHeight } from "@/app/(tools)/card-decks/components/deck-piles";
import { HandFan, fanAngles } from "@/app/(tools)/card-decks/components/hand-fan";
import { TuckBox, boxDepth } from "@/app/(tools)/card-decks/components/tuck-box";
import { BUILT_IN_DECKS } from "@/lib/card-decks/model";
import { CardFace, deckArt } from "@/lib/realtime/show-room/renderers/card-decks-face";

describe("the piles on the table", () => {
  it("stand as high as their cards, a whole deck at most", () => {
    expect(pileHeight(0, 40)).toBe(0);
    expect(pileHeight(40, 40)).toBe(30);
    expect(pileHeight(20, 40)).toBe(15);
    expect(pileHeight(3, 12)).toBe(6);
    expect(pileHeight(90, 40)).toBe(30);
    expect(pileHeight(2, 0)).toBe(0);
  });

  const art = deckArt("Check-in");
  const piles = (el: HTMLElement) =>
    Array.from(el.querySelectorAll("[data-pile]"), (p) => p.getAttribute("data-pile"));

  it("are the cards left and dealt, and the ones set aside once there are any", () => {
    const at = { dealt: 3, left: 8, inPlay: 11, total: 12 };
    const { container, rerender } = render(
      <DeckPiles art={art} progress={{ ...at, setAside: 1 }} />
    );
    expect(piles(container)).toEqual(["left:8", "dealt:3", "aside:1"]);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    rerender(<DeckPiles art={art} progress={{ ...at, total: 11, setAside: 0 }} />);
    expect(piles(container)).toEqual(["left:8", "dealt:3"]);
  });

  it("leave an empty place when the last card is dealt", () => {
    const { container } = render(
      <DeckPiles art={art} progress={{ dealt: 5, left: 0, inPlay: 5, total: 5, setAside: 0 }} />
    );
    const left = container.querySelector('[data-pile="left:0"]')!;
    expect(left.querySelector("svg")).toBeNull();
    expect(left.firstElementChild).toHaveClass("border-dashed");
  });
});

describe("the boxes and the hand", () => {
  it("draws a box as deep as its deck", () => {
    expect(boxDepth(0)).toBe(4);
    expect(boxDepth(40)).toBe(10);
    expect(boxDepth(80)).toBe(16);
    expect(boxDepth(500)).toBe(16);
  });

  it("opens the box of the deck on the table", () => {
    const { container } = render(
      <TuckBox deckId="retro" cards={26} art={deckArt("Retro prompts")} open />
    );
    expect(container.firstElementChild).toHaveAttribute("data-tuck-box", "open");
  });

  it("fans out as many cards as the hand has, evenly", () => {
    expect(fanAngles(1)).toEqual([0]);
    expect(fanAngles(3)).toEqual([-15, 0, 15]);
    expect(fanAngles(7)).toHaveLength(7);
    expect(fanAngles(7)[6]).toBeLessThanOrEqual(36);
    const { container } = render(<HandFan cards={5} />);
    expect(container.querySelectorAll("g")).toHaveLength(5);
  });
});

describe("a card's face", () => {
  it("has a picture of its own for every built-in deck, and the pencil for the team's", () => {
    const own = deckArt("Trust in a remote team");
    const names = BUILT_IN_DECKS.map((d) => deckArt(d.name).name);
    expect(new Set(names).size).toBe(BUILT_IN_DECKS.length);
    expect(names).not.toContain(own.name);
  });

  it("wears its star and its folded corner only when it has them", () => {
    const { container, rerender } = render(<CardFace art={deckArt("x")}>Words</CardFace>);
    expect(container.querySelectorAll("svg")).toHaveLength(2);
    expect(container.querySelector("[data-fold]")).toBeNull();
    rerender(
      <CardFace art={deckArt("x")} starred used>
        Words
      </CardFace>
    );
    expect(container.querySelectorAll("svg")).toHaveLength(4);
    expect(container.querySelector("[data-fold]")).not.toBeNull();
  });
});
