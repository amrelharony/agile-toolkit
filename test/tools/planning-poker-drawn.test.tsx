/** What Planning Poker draws from the votes: the deck line, the piles, the ruler and the table so far. */

import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { PokerBigScreenRound } from "@/app/(tools)/planning-poker/poker-room-bar";
import type { Session } from "@/app/(tools)/planning-poker/types";
import { rulerFor } from "@/components/stories/points-ruler";
import { SpanLine, VoteLine, voteLineLayout } from "@/components/stories/vote-line";

const FIB = ["1", "2", "3", "5", "8", "13", "21", "?", "∞"];
const LONG = Array.from({ length: 30 }, (_, i) => String(i + 1));
const played = (deck: string[], votes: string[]) =>
  voteLineLayout(deck, votes)
    .cards.filter((c) => c.count > 0)
    .map((c) => `${c.value}×${c.count}`);

describe("the deck a round is laid out on", () => {
  it("shows a short deck whole, with a count on each card played", () => {
    const line = voteLineLayout(FIB, ["5", "8", "5", "?"]);
    expect(line.cards.map((c) => c.value)).toEqual(["1", "2", "3", "5", "8", "13", "21"]);
    expect(played(FIB, ["5", "8", "5", "?"])).toEqual(["5×2", "8×1"]);
    expect([line.low, line.high]).toEqual([3, 4]);
    expect(line.others).toEqual([{ value: "?", count: 1 }]);
    expect([line.before, line.after]).toEqual([false, false]);
  });

  it("has no lowest or highest without a sized vote", () => {
    for (const votes of [[], ["?", "∞"]]) {
      const line = voteLineLayout(FIB, votes);
      expect([line.low, line.high]).toEqual([null, null]);
    }
  });

  it("shows the part of a long deck round the votes", () => {
    const line = voteLineLayout(LONG, ["12", "14"]);
    expect(line.cards).toHaveLength(11);
    expect(line.cards[line.low!].value).toBe("12");
    expect(line.cards[line.high!].value).toBe("14");
    expect([line.before, line.after]).toEqual([true, true]);
  });

  it("puts votes too far apart for that side by side, with a gap marked between", () => {
    const line = voteLineLayout(LONG, ["2", "28", "14"]);
    expect(line.cards.map((c) => [c.value, Boolean(c.gap)])).toEqual([
      ["2", false],
      ["14", true],
      ["28", true],
    ]);
    expect([line.low, line.high]).toEqual([0, 2]);
  });
});

describe("the votes on it", () => {
  const stacks = (votes: string[]) => {
    const { container } = render(<VoteLine deck={FIB} votes={votes} spread />);
    return {
      dots: Array.from(container.querySelectorAll("[data-stack]")).map((s) => s.children.length),
      heights: Array.from(container.querySelectorAll<HTMLElement>("[data-stack] > span")).map(
        (s) => s.style.height
      ),
      span: container.querySelector("[data-span]")?.getAttribute("data-span"),
    };
  };

  it("is a dot a person, and a bracket from the lowest to the highest", () => {
    const { dots, span } = stacks(["3", "5", "5", "8"]);
    expect(dots).toEqual([0, 0, 1, 2, 1, 0, 0]);
    expect(span).toBe("2-4");
  });

  it("has no bracket when everybody played one card", () => {
    expect(stacks(["5", "5"]).span).toBeUndefined();
  });

  it("turns to bars on one scale when more than ten played a card", () => {
    const votes = [...Array(20).fill("5"), ...Array(10).fill("8")];
    expect(stacks(votes).heights).toEqual(["100%", "50%"]);
  });

  it("marks an earlier round's lowest and highest at their places on the whole deck", () => {
    const { container } = render(<SpanLine deck={FIB} votes={["1", "21", "?"]} />);
    const dots = Array.from(container.querySelectorAll("circle"));
    expect(dots.map((d) => Number(d.getAttribute("cx")))).toEqual([4, 56]);
    const none = render(<SpanLine deck={FIB} votes={["?"]} />);
    expect(none.container.querySelectorAll("circle")).toHaveLength(0);
  });
});

describe("the ruler of the three cases", () => {
  it("ends on round numbers and holds every mark", () => {
    expect(rulerFor(2, 13)).toEqual({ from: 2, to: 14, step: 2 });
    expect(rulerFor(5, 13)).toEqual({ from: 5, to: 13, step: 1 });
    expect(rulerFor(0.5, 1)).toEqual({ from: 0.5, to: 1, step: 0.1 });
    expect(rulerFor(20, 100)).toEqual({ from: 20, to: 100, step: 10 });
  });

  it("has a length when all the cases are one size", () => {
    for (const n of [0, 1, 8]) {
      const { from, to } = rulerFor(n, n);
      expect(from).toBeLessThanOrEqual(n);
      expect(to).toBeGreaterThan(from);
    }
  });
});

describe("the big screen", () => {
  const session = (votes: (string | null)[], revealed: boolean) =>
    ({
      roomCode: "ABC234",
      sessionName: "",
      scale: FIB,
      scaleType: "fibonacci",
      host: "Ana",
      hostId: "p0",
      participants: votes.map((vote, i) => ({ id: `p${i}`, name: `Dev ${i}`, vote })),
      stories: [{ id: "s", title: "Refund a payment", finalEstimate: null }],
      currentStoryIdx: 0,
      revealed,
    }) as Session;

  it("lays a back per vote and an empty place per person to wait for, and no card's value", () => {
    const { container } = render(
      <PokerBigScreenRound session={session(["5", null, "3"], false)} />
    );
    const table = container.querySelector("[data-table]")!;
    expect(table.children).toHaveLength(3);
    expect(table.querySelectorAll("[data-empty-place]")).toHaveLength(1);
    expect(table.textContent).toBe("");
  });

  it("draws a head a vote under each card", () => {
    const { container } = render(
      <PokerBigScreenRound session={session(["5", "5", "8", null], true)} />
    );
    const heads = Array.from(container.querySelectorAll("[data-tally]"));
    expect(heads.map((h) => h.getAttribute("data-tally"))).toEqual(["2/2", "1/1"]);
  });
});
