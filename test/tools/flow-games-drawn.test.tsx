import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { BallBasket, ballPlace, ballUnit } from "@/app/(tools)/flow-games/basket";
import { NewCards, pileLayers } from "@/app/(tools)/flow-games/board-art";
import { CoinWatch, dialPoint } from "@/app/(tools)/flow-games/coin-watch";
import { DieFace, facesOf, LastRoll, sprintDice } from "@/app/(tools)/flow-games/dice";
import { FinishedNote } from "@/app/(tools)/flow-games/dot-note";
import { FeaturebanView } from "@/app/(tools)/flow-games/featureban-view";
import { LineUp } from "@/app/(tools)/flow-games/line-up";
import { PennyTimeline, pileOf, ticksTo, waitsOf } from "@/app/(tools)/flow-games/timeline";
import { choiceProblem, diceFromDebt, diceRolled, NO_CHOICE } from "@/lib/flow-games/dice-of-debt";
import { pennySchedule } from "@/lib/flow-games/penny";
import type { DebtSprint, FbCard, FlowGameRun, RunOf } from "@/lib/flow-games/state";

/** What the Flow Games' pictures work out from the data they are given. */

const BROKEN = /NaN|undefined|Infinity/;
const sound = (root: Element) =>
  Array.from(root.querySelectorAll("path, g, svg, span"), (el) =>
    ["d", "transform", "viewBox", "style"].map((a) => el.getAttribute(a) ?? "").join(" ")
  ).every((s) => !BROKEN.test(s));
const drawn = (node: JSX.Element) => {
  const { container } = render(node);
  expect(sound(container)).toBe(true);
  return container;
};
const count = (root: ParentNode, css: string) => root.querySelectorAll(css).length;

describe("the penny game's timeline", () => {
  const timeline = (flipSeconds: number[], coins: number, batch: number) =>
    drawn(
      <PennyTimeline
        names={flipSeconds.map((_, i) => `Station ${i + 1}`)}
        schedule={pennySchedule({ flipSeconds, coins, batch })}
        coins={coins}
        batch={batch}
      />
    );
  const outline = (root: Element, row: number) =>
    root.querySelectorAll("[data-blocks]")[row].getAttribute("d");

  it("puts each block where the schedule puts its batch", () => {
    // 4 coins at 2 s each: 8 s at the first station, the next 8 s at the second.
    const root = timeline([2, 2], 4, 4);
    expect(outline(root, 0)).toBe("M0 3H500V29H0Z");
    expect(outline(root, 1)).toBe("M500 3H1000V29H500Z");
    expect(count(root, "[data-pile='4']")).toBe(2);
  });

  it("draws the wait for a batch, before the first one and between two", () => {
    expect(waitsOf([[0, 8]])).toEqual([]);
    expect(waitsOf([[8, 16]])).toEqual([[0, 8]]);
    expect(
      waitsOf([
        [4, 6],
        [6, 8],
        [12, 14],
      ])
    ).toEqual([
      [0, 4],
      [8, 12],
    ]);
  });

  it("leaves the piles out once there are too many batches to tell apart", () => {
    expect(count(timeline([2, 2], 20, 1), "[data-pile='1']")).toBe(40);
    const root = timeline([2, 2, 2, 2], 40, 1);
    expect(count(root, "[data-blocks='40']")).toBe(4);
    expect(count(root, "[data-pile]")).toBe(0);
  });

  it("flags the first coins and the last ones with their seconds, on a scale of round ones", () => {
    const { container } = render(
      <PennyTimeline
        names={["Ana", "Ben"]}
        schedule={pennySchedule({ flipSeconds: [2, 2], coins: 20, batch: 5 })}
        coins={20}
        batch={5}
      />
    );
    expect(container.textContent).toContain("First coins out: 20 s");
    expect(container.textContent).toContain("All done: 50 s");
    expect(ticksTo(50)).toEqual([0, 10, 20, 30, 40, 50]);
    expect(ticksTo(4)).toEqual([0, 1, 2, 3, 4]);
    expect(ticksTo(3200)).toEqual([0, 1000, 2000, 3000]);
    for (const end of [2, 7, 46, 160, 999, 3200]) expect(ticksTo(end).length).toBeLessThan(8);
  });

  it("stacks more coins for a bigger batch", () => {
    expect([1, 2, 3, 5, 10, 20, 40].map(pileOf)).toEqual([1, 2, 3, 3, 4, 5, 5]);
  });
});

describe("the debt dice", () => {
  const states = (debt: number, choice: Partial<typeof NO_CHOICE> = {}) =>
    sprintDice(debt, { ...NO_CHOICE, ...choice }).join(" ");

  it("shows each die to roll, spent, lost to debt or gained by rushing", () => {
    expect(states(0)).toBe("roll roll roll roll roll none");
    expect(states(4, { tidy: true })).toBe("roll roll roll spent lost none");
    expect(states(0, { automate: true })).toBe("roll roll roll spent spent none");
    expect(states(99, { rush: true })).toBe("roll lost lost lost lost rush");
  });

  it("leaves as many dice to roll as the sum beside them says", () => {
    const yes = [false, true];
    for (let debt = 0; debt <= 30; debt++)
      for (const tidy of yes)
        for (const automate of yes)
          for (const rush of yes) {
            const choice = { tidy, automate, rush };
            const before = diceFromDebt(debt);
            if (choiceProblem(before, false, choice)) continue;
            const dice = sprintDice(debt, choice);
            expect(dice).toHaveLength(6);
            expect(dice.filter((d) => d === "roll" || d === "rush")).toHaveLength(
              diceRolled(before, choice)
            );
          }
  });

  it("shows the faces that were rolled, and none for a total the team typed", () => {
    const sprint = { faces: [3, 6, 1, 2, 5, 4], rolled: 4, value: 12 } as DebtSprint;
    expect(facesOf(sprint)).toEqual([3, 6, 1, 2]);
    const root = drawn(<LastRoll sprint={sprint} />);
    expect(
      Array.from(root.querySelectorAll("[data-face]"), (d) => d.getAttribute("data-face"))
    ).toEqual(["3", "6", "1", "2"]);
    expect(root.textContent).toContain("= 12");
    const typed = drawn(<LastRoll sprint={{ ...sprint, faces: null, typedTotal: 12 }} />);
    expect(count(typed, "[data-face]")).toBe(0);
  });

  it("gives each face as many pips as it is worth", () => {
    for (let face = 1; face <= 6; face++) {
      const pips = drawn(<DieFace face={face} />).querySelector("path:last-child");
      expect(pips?.getAttribute("d")?.match(/Z/g)).toHaveLength(face);
    }
  });
});

describe("the ball pass basket", () => {
  const balls = (passed: number, dropped = 0) => {
    const svg = drawn(<BallBasket passed={passed} dropped={dropped} />).querySelector("svg");
    return [svg?.getAttribute("data-balls"), svg?.getAttribute("data-dropped")].map(Number);
  };

  it("holds a ball a pass up to a hundred, and then one for ten", () => {
    expect([0, 1, 23, 100].map((n) => balls(n)[0])).toEqual([0, 1, 23, 100]);
    expect([101, 347, 999].map((n) => balls(n)[0])).toEqual([11, 35, 100]);
    expect([100, 101].map(ballUnit)).toEqual([1, 10]);
  });

  it("says when one ball stands for ten", () => {
    expect(drawn(<BallBasket passed={100} dropped={0} />).textContent).toBe("");
    expect(drawn(<BallBasket passed={101} dropped={0} />).textContent).toBe(
      "In the basket, 1 ball = 10"
    );
  });

  it("dashes the last ball while the passes haven't filled it", () => {
    const parts = (passed: number) =>
      drawn(<BallBasket passed={passed} dropped={0} />).querySelectorAll("[data-part]").length;
    expect([0, 1, 100, 101, 110, 347].map(parts)).toEqual([0, 0, 0, 1, 0, 1]);
  });

  it("lays every ball in its own place, inside the picture", () => {
    const places = Array.from({ length: 100 }, (_, i) => ballPlace(i));
    expect(new Set(places.map(String)).size).toBe(100);
    for (const [x, y] of places) {
      expect(x).toBeGreaterThan(16);
      expect(x).toBeLessThan(204);
      expect(y).toBeGreaterThan(20);
      expect(y).toBeLessThan(72);
    }
  });

  it("keeps the dropped ones to a small heap, and says how many more there are", () => {
    expect([0, 3, 9, 10, 999].map((n) => balls(5, n)[1])).toEqual([0, 3, 9, 9, 9]);
    const words = (dropped: number) =>
      drawn(<BallBasket passed={5} dropped={dropped} />).textContent;
    expect([0, 9, 10, 999].map(words)).toEqual(["", "", "+1", "+990"]);
  });
});

describe("the coin-flip board", () => {
  const card = (id: string, stage: number, blocked = false): FbCard => ({
    id,
    owner: 0,
    stage,
    blocked,
    startDay: 0,
    blockedDays: 0,
  });
  const board = (cards: FbCard[], limits: { doing: number; checking: number }) => {
    const round = { n: 1, days: 7, limits, day: 0, fresh: true, counts: [], cycles: [], cards };
    const run = {
      id: "fg_00000001",
      title: "Game",
      game: "featureban",
      players: ["Ana", "Ben"],
      play: { seed: 7, rounds: [{ ...round, unfinished: 0, unfinishedAge: 0 }] },
    } as unknown as RunOf<"featureban">;
    const actions = {
      startRound: () => null,
      playDay: () => ({ ok: false as const, reason: "" }),
      change: () => null,
    };
    return drawn(
      <LiveAnnouncerProvider>
        <FeaturebanView run={run} readOnly={false} actions={actions} />
      </LiveAnnouncerProvider>
    );
  };
  const places = (root: Element, column: string) =>
    count(root, `[data-fb-column="${column}"] [data-place]`);

  it("keeps a place for every card a limit still lets in", () => {
    const two = [card("A1", 1), card("A2", 1)];
    const root = board(two, { doing: 3, checking: 2 });
    expect([places(root, "Doing"), places(root, "Checking"), places(root, "Done")]).toEqual([
      1, 2, 0,
    ]);
    // Full, over its limit after a change by hand, and with no limit at all.
    expect(places(board(two, { doing: 2, checking: 0 }), "Doing")).toBe(0);
    expect(places(board(two, { doing: 1, checking: 0 }), "Doing")).toBe(0);
    expect(count(board(two, { doing: 0, checking: 0 }), "[data-place]")).toBe(0);
  });

  it("clips the blocked cards and no other", () => {
    const root = board([card("A1", 1), card("A2", 1, true)], { doing: 0, checking: 0 });
    expect(count(root, "[data-clip]")).toBe(1);
    expect(root.querySelector('[data-fb-card="A2"] [data-clip]')).toBeInTheDocument();
  });

  it("turns up the side of the coin that was pressed", () => {
    const root = board([], { doing: 0, checking: 0 });
    expect(count(root, "[data-coin$='-up']")).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Tails for Ben" }));
    expect(count(root, "[data-coin$='-up']")).toBe(1);
    expect(root.querySelector("[data-coin='tails-up']")).toBeInTheDocument();
  });

  it("has a pile of new cards that goes down to nothing", () => {
    expect([80, 71, 11, 10, 1, 0, -4].map(pileLayers)).toEqual([8, 8, 2, 1, 1, 0, 0]);
    expect(drawn(<NewCards left={0} />).querySelector("[data-layers='0']")).toBeInTheDocument();
  });
});

describe("the real-coin stopwatch", () => {
  it("goes round once a minute, from twelve", () => {
    expect(dialPoint(0, 10)).toEqual(["24", "18"]);
    expect(dialPoint(15, 10)).toEqual(["34", "28"]);
    expect(dialPoint(75, 10)).toEqual(dialPoint(15, 10));
    drawn(<CoinWatch seconds={3600} firstOut={61.4} />);
  });
});

describe("who is playing", () => {
  const run = (game: string, players: string[]) =>
    ({ id: "fg_00000001", title: "Game", game, players }) as unknown as FlowGameRun;

  it("shows every seat, with the work going from station to station", () => {
    const seats = (root: Element) => count(root, "[data-seat]");
    expect(seats(drawn(<LineUp run={run("penny", ["Ana", "Ben", "Chloe"])} />))).toBe(3);
    const cards = drawn(<LineUp run={run("featureban", Array.from("abcdefgh"))} />);
    expect(cards.textContent).toBe("ABCDEFGH");
    expect(drawn(<LineUp run={run("ball-point", [])} />).textContent).toBe("");
    const named = run("penny", ["Quality assurance (outsourced)", "Ana"]);
    expect(drawn(<LineUp run={named} />).textContent).toBe("QAA");
  });

  it("puts two dots a station on the finished note", () => {
    const pairs = (n: number) =>
      drawn(<FinishedNote stations={n} />)
        .querySelector("svg")
        ?.getAttribute("data-pairs");
    expect([2, 4, 8].map(pairs)).toEqual(["2", "4", "8"]);
  });
});
