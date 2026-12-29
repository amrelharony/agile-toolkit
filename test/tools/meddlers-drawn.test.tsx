import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { ChallengeDeck, cardsLeft } from "@/app/(tools)/meddlers/challenge-deck";
import { buildExample } from "@/app/(tools)/meddlers/example";
import {
  ScorePips,
  StructurePicture,
  TeamLanes,
  miniature,
  pipsWidth,
  placesIn,
  standing,
  todaysPaints,
} from "@/app/(tools)/meddlers/structure-picture";
import { CHALLENGE_DECK } from "@/lib/meddlers/deck";
import type { MeddlersStructure, MeddlersTeam } from "@/lib/stores/workspace-types";

const team = (n: number, type?: MeddlersTeam["type"], id = `team-${n}`): MeddlersTeam => ({
  id,
  name: id,
  type,
  people: Array.from({ length: n }, (_, i) => `${id}-${i}`),
});

describe("the size people stand at", () => {
  it("is the largest there is for a small team", () => {
    expect(standing(4, 100, 16, 6)).toEqual({ r: 6, across: 4 });
    expect(standing(0, 100, 16, 6)).toEqual({ r: 6, across: 1 });
  });

  it("goes to two rows when that leaves everybody larger", () => {
    const { r, across } = standing(40, 100, 16, 6);
    expect(Math.ceil(40 / across)).toBeGreaterThan(1);
    expect(r).toBeGreaterThan(standing(40, 100, 2, 6).r);
  });

  it("keeps every person inside the lane", () => {
    const box = { x: 0, y: 0, w: 110, h: 20 };
    for (const n of [1, 7, 13, 40]) {
      const stand = standing(n, 100, 14, 6);
      const places = placesIn(n, box, stand);
      expect(places).toHaveLength(n);
      for (const [x, y] of places) {
        expect(x - stand.r).toBeGreaterThanOrEqual(0);
        expect(x + stand.r).toBeLessThanOrEqual(box.w + 0.01);
        expect(y - stand.r).toBeGreaterThanOrEqual(-0.01);
        expect(y + stand.r).toBeLessThanOrEqual(box.h + 0.01);
      }
    }
    expect(placesIn(0, box, standing(0, 100, 14, 6))).toEqual([]);
  });
});

describe("a structure's miniature", () => {
  it("gives a bigger team a longer lane, on one scale", () => {
    const { boxes } = miniature([team(2), team(4), team(6)]);
    const [two, four, six] = boxes.map((b) => b.w);
    expect(four - two).toBeCloseTo(six - four);
    expect(new Set(boxes.map((b) => b.x)).size).toBe(1);
  });

  it("keeps its lanes on the paper: none, one, ten, and one of forty", () => {
    for (const teams of [
      [],
      [team(0)],
      [team(40)],
      Array.from({ length: 10 }, (_, i) => team(i)),
    ]) {
      const { boxes, view } = miniature(teams);
      expect(boxes).toHaveLength(teams.length);
      for (const b of boxes) {
        expect(b.x).toBeGreaterThanOrEqual(view.x);
        expect(b.y).toBeGreaterThanOrEqual(view.y);
        expect(b.x + b.w).toBeLessThanOrEqual(view.x + view.w + 0.01);
        expect(b.y + b.h).toBeLessThanOrEqual(view.y + view.h + 0.01);
      }
    }
  });

  it("paints each person by the team they are in today, whatever structure they stand in", () => {
    const [game] = buildExample("2026-01-05");
    const paints = todaysPaints(game);
    const [today, journey] = game.structures;
    const tones = (s: MeddlersStructure) => {
      const { container } = render(<StructurePicture structure={s} paints={paints} />);
      return Array.from(container.querySelectorAll("[data-person]"), (p) =>
        p.getAttribute("data-person")
      );
    };
    const of = (tone: string, n: number) => Array.from({ length: n }, () => tone);
    expect(tones(today)).toEqual([...of("accent2", 4), ...of("wood", 4), ...of("plum", 4)]);
    // Browse: Person 1, 5, 6 and 9.
    expect(tones(journey).slice(0, 4)).toEqual(["accent2", "wood", "wood", "plum"]);
    // With no "today" nobody has a paint.
    const none = { ...game, structures: [journey] };
    expect(todaysPaints(none).size).toBe(0);
  });

  it("names each team beside its lane, hidden from assistive tech", () => {
    const [game] = buildExample("2026-01-05");
    const { container } = render(
      <TeamLanes structure={game.structures[1]} paints={todaysPaints(game)} most={4} />
    );
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(container.textContent).toBe("BrowseBuyAfter the sale");
    expect(container.querySelectorAll("[data-person]")).toHaveLength(12);
  });
});

describe("a score out of five", () => {
  it("fills the pips as far as it goes", () => {
    expect(pipsWidth(0)).toBe(0);
    expect(pipsWidth(3)).toBe(30);
    // Four pips and a fifth of the last.
    expect(pipsWidth(4.2)).toBeCloseTo(40 + 0.2 * 8);
    expect(pipsWidth(5)).toBe(50);
    expect(pipsWidth(9)).toBe(50);
  });

  it("fills none when nobody rated it", () => {
    const { container } = render(<ScorePips score={null} />);
    expect(container.querySelector("svg svg")).toBeNull();
    expect(container.querySelectorAll("circle")).toHaveLength(5);
  });
});

describe("the challenge deck", () => {
  it("counts the cards not in the game, by id or by text", () => {
    expect(cardsLeft([])).toBe(CHALLENGE_DECK.length);
    expect(cardsLeft([{ text: "Changed since", deckId: CHALLENGE_DECK[0].id }])).toBe(
      CHALLENGE_DECK.length - 1
    );
    expect(cardsLeft([{ text: CHALLENGE_DECK[0].text.toUpperCase() }, { text: "Our own" }])).toBe(
      CHALLENGE_DECK.length - 1
    );
    expect(cardsLeft(CHALLENGE_DECK.map((d) => ({ text: d.text })))).toBe(0);
  });

  it("is an empty place once every card is out", () => {
    const { container, rerender } = render(<ChallengeDeck left={16} />);
    const cards = () => container.firstElementChild!.children.length;
    expect(cards()).toBe(4);
    rerender(<ChallengeDeck left={1} />);
    expect(cards()).toBe(1);
    rerender(<ChallengeDeck left={0} />);
    expect(container.querySelector("svg")).toBeNull();
  });
});
