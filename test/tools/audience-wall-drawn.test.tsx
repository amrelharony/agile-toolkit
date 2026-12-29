import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { HandQueue } from "@/app/(tools)/audience-wall/live-wall";
import { TopTen, meanScore } from "@/app/(tools)/audience-wall/top-ten";
import {
  HiddenPile,
  MergedEdges,
  PILE_MAX,
  RaisedHand,
  VoteArrow,
} from "@/components/collab/wall-room/wall-art";

/** What the wall's pictures count, against the numbers they are given. */

describe("the queue of raised hands", () => {
  const smallHands = (hands: number) => {
    const { container } = render(<HandQueue hands={hands} />);
    const all = container.querySelectorAll("svg").length;
    return {
      waiting: all - 1,
      words: container.textContent,
      up: container.querySelector("[data-hand-up]"),
    };
  };

  it("lays the hand on the desk while nobody waits", () => {
    const q = smallHands(0);
    expect(q.up).toBeNull();
    expect(q.waiting).toBe(0);
  });

  it("raises the first hand, with its place on it, and stands the rest behind", () => {
    const one = smallHands(1);
    expect(one.up).toHaveAttribute("data-hand-up", "1");
    expect(one.waiting).toBe(0);
    expect(smallHands(3).waiting).toBe(2);
  });

  it("says in a number how many more there are than it draws", () => {
    const q = smallHands(60);
    const more = Number(/\+(\d+)$/.exec(q.words ?? "")?.[1]);
    expect(1 + q.waiting + more).toBe(60);
  });
});

describe("posts nobody may read yet", () => {
  const pile = (count: number) =>
    render(<HiddenPile count={count} />).container.querySelector("[data-pile]");

  it("has a sheet for each post, up to a full pile", () => {
    expect(pile(0)).toHaveAttribute("data-pile", "0");
    expect(pile(0)?.querySelectorAll("g")).toHaveLength(0);
    expect(pile(5)?.querySelectorAll("g")).toHaveLength(5);
    expect(pile(200)?.querySelectorAll("g")).toHaveLength(PILE_MAX);
  });
});

describe("merged posts and votes", () => {
  it("shows an edge for each post merged into one, three at most", () => {
    const edges = (count: number) =>
      render(<MergedEdges count={count} />)
        .container.querySelector("[data-merged-edges]")
        ?.getAttribute("data-merged-edges");
    expect(edges(-1)).toBeUndefined();
    expect(edges(0)).toBeUndefined();
    expect(edges(2)).toBe("2");
    expect(edges(40)).toBe("3");
  });

  it("paints the arrow once there is a vote", () => {
    const painted = (votes: number) =>
      render(<VoteArrow votes={votes} />).container.querySelector("[data-votes-up]") !== null;
    expect([painted(0), painted(1), painted(900)]).toEqual([false, true, true]);
  });

  it("puts no place on a hand that has none", () => {
    const { container } = render(<RaisedHand up />);
    expect(container.textContent).toBe("");
  });
});

describe("the ten best ideas", () => {
  it("fills each tube to the average of the scores it got", () => {
    expect(meanScore({ score: 21, scorers: 5 })).toBeCloseTo(4.2);
    expect(meanScore({ score: 0, scorers: 0 })).toBe(0);
    expect(meanScore({})).toBe(0);
    const { container } = render(
      <TopTen
        ideas={[
          { id: "a", text: "A", mean: 5, words: "5 on average" },
          { id: "b", text: "B", mean: 2.5, words: "2.5 on average" },
          { id: "c", text: "C", mean: 0, words: "Nobody scored it" },
        ]}
      />
    );
    const fills = Array.from(
      container.querySelectorAll<HTMLElement>(".meter-fill"),
      (el) => parseFloat(el.style.width) || 0
    );
    expect(fills).toEqual([100, 50, 0]);
  });
});
