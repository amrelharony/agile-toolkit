import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BallTray } from "@/app/(tools)/icebreaker/components/bingo-ball";
import { BingoArt, fullLines } from "@/app/(tools)/icebreaker/components/bingo-art";
import { Crowd, crowdUnit } from "@/app/(tools)/icebreaker/components/crowd";
import { Easel } from "@/app/(tools)/icebreaker/components/easel";
import { EscapeDoor } from "@/app/(tools)/icebreaker/components/escape-door";
import { hourSlice, PickDeck } from "@/app/(tools)/icebreaker/components/marks";
import { Signpost } from "@/app/(tools)/icebreaker/components/signpost";
import { SpectrumLine } from "@/app/(tools)/icebreaker/components/spectrum-line";
import { StatementCard } from "@/app/(tools)/icebreaker/components/statement-card";
import { lockStates, resultLocks } from "@/app/(tools)/icebreaker/games/escape";
import { PersonBadge } from "@/components/ink/person-badge";
import { deckLayers } from "@/app/(tools)/icebreaker/pictures";
import { ESCAPE_LOCK_IDS } from "@/lib/icebreaker/escape-clues";

/** What the Ice Breaker's pictures work out from the data they are given. */

const BROKEN = /NaN|undefined|Infinity/;
const sound = (root: Element) =>
  Array.from(root.querySelectorAll("path, g, svg"), (el) =>
    ["d", "transform", "viewBox", "stroke-dasharray"].map((a) => el.getAttribute(a) ?? "").join(" ")
  ).every((s) => !BROKEN.test(s));
const figures = (root: ParentNode) => root.querySelectorAll("[data-figure]").length;
const POINTS = ["Early", "Closer to Early", "In between", "Closer to Late", "Late"];

describe("Random Pick's deck", () => {
  it("is as thick as there are matches", () => {
    expect([0, 1, 2, 4, 5, 16, 28, 57, 400].map(deckLayers)).toEqual([0, 1, 2, 4, 4, 5, 6, 8, 8]);
    expect(deckLayers(-3)).toBe(0);
  });

  it("draws an empty deck without a card", () => {
    const { container } = render(<PickDeck count={0} passing={null} />);
    expect(container.querySelector("[data-deck]")).toHaveAttribute("data-deck", "0");
    expect(sound(container)).toBe(true);
  });
});

describe("the time on an activity's dial", () => {
  it("is its share of the hour, and the whole face from an hour on", () => {
    expect(hourSlice(15)).toBe("M10 10V2.6A7.4 7.4 0 0 1 17.4 10Z");
    expect(hourSlice(30)).toBe("M10 10V2.6A7.4 7.4 0 0 1 10 17.4Z");
    expect(hourSlice(45)).toContain(" 0 1 1 ");
    expect(hourSlice(60)).toBe(hourSlice(90));
    expect(hourSlice(0)).toBe("M10 10V2.6A7.4 7.4 0 0 1 10 2.6Z");
  });
});

describe("the bingo card", () => {
  const card = (size: number, ...on: number[]) =>
    Array.from({ length: size * size }, (_, i) => on.includes(i));
  const full = (size: number) => card(size).fill(true);

  it("threads a ribbon through each full line and nothing else", () => {
    expect(fullLines(3, card(3), -1)).toEqual([]);
    expect(fullLines(3, card(3, 0, 1), -1)).toEqual([]);
    expect(fullLines(3, card(3, 0, 1, 2), -1)).toEqual([[0, 1, 2]]);
    expect(fullLines(3, card(3, 0, 1, 2, 4, 8), -1)).toEqual([
      [0, 1, 2],
      [0, 4, 8],
    ]);
    expect(fullLines(4, full(4), -1)).toHaveLength(10);
  });

  it("counts the free centre as marked", () => {
    expect(fullLines(5, card(5, 2, 7, 17, 22), 12)).toEqual([[2, 7, 12, 17, 22]]);
    expect(fullLines(5, card(5, 2, 7, 17, 22), -1)).toEqual([]);
  });

  it("turns the squares of a full line gold, and leaves the other marks as they were", () => {
    const { container } = render(<BingoArt size={3} marked={card(3, 3, 5, 7)} free={4} />);
    const dabs = Array.from(container.querySelectorAll("[data-dab]"), (d) =>
      d.getAttribute("data-dab")
    );
    expect(dabs).toEqual(["line", "line", "line", "mark"]);
  });

  it("draws an untouched card and a full one alike", () => {
    for (const marks of [card(5), full(5)]) {
      const { container, unmount } = render(<BingoArt size={5} marked={marks} free={12} />);
      expect(sound(container)).toBe(true);
      unmount();
    }
  });

  it("keeps the last three words called in the tray, newest first", () => {
    const { container } = render(<BallTray words={["Epic", "Spike", "Velocity", "Backlog"]} />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(Array.from(container.querySelectorAll(".truncate"), (w) => w.textContent)).toEqual([
      "Backlog",
      "Velocity",
      "Spike",
    ]);
  });
});

describe("the escape room's door", () => {
  const [first, second] = ESCAPE_LOCK_IDS;

  it("knows which lock the team is on", () => {
    expect(lockStates({})).toEqual(["now", "waiting", "waiting", "waiting"]);
    expect(lockStates({ [first]: true })).toEqual(["open", "now", "waiting", "waiting"]);
    expect(lockStates({ [first]: true, [second]: false })).toEqual([
      "open",
      "stuck",
      "now",
      "waiting",
    ]);
  });

  it("reads a saved result lock by lock", () => {
    expect(resultLocks({ right: [1, 0, 3, 0], answered: [1, 1, 6, 0] })).toEqual([
      "open",
      "stuck",
      "open",
      "waiting",
    ]);
  });

  it("opens only when every lock is open", () => {
    const door = (locks: Parameters<typeof EscapeDoor>[0]["locks"], hints = [0, 0, 0, 0]) => {
      const { container, unmount } = render(<EscapeDoor locks={locks} hints={hints} />);
      const state = container.querySelector("[data-door]")!.getAttribute("data-door");
      expect(sound(container)).toBe(true);
      unmount();
      return state;
    };
    expect(door([null, null, null, null])).toBe("shut");
    expect(door(["open", "open", "open", "stuck"], [2, 1, 0, 2])).toBe("shut");
    expect(door(["open", "open", "open", "open"])).toBe("open");
  });
});

describe("a count of people", () => {
  it("stands for one, or for 5, 10, 50 or 100 once there is no room", () => {
    expect([0, 1, 10, 11, 50, 51, 100, 101, 500, 501, 999].map((n) => crowdUnit(n, 10))).toEqual([
      1, 1, 1, 5, 5, 10, 10, 50, 50, 100, 100,
    ]);
    // More than there is room for even so: the biggest figure there is.
    expect(crowdUnit(5000, 10)).toBe(100);
  });

  it("draws one figure for each, the last one as far as it is filled", () => {
    const drawn = (count: number, unit: number) => {
      const { container, unmount } = render(
        <Crowd shape="head" count={count} unit={unit} tone="accent3" />
      );
      expect(sound(container)).toBe(true);
      const n = figures(container);
      unmount();
      return n;
    };
    expect([drawn(0, 1), drawn(7, 1), drawn(12, 5), drawn(999, 100)]).toEqual([0, 7, 3, 10]);
  });

  it("dashes only the figure that is not full", () => {
    const parts = (count: number, unit: number) => {
      const { container, unmount } = render(
        <Crowd shape="hand" count={count} unit={unit} tone="accent3" />
      );
      const at = Array.from(container.querySelectorAll("[data-figure]"), (f) =>
        f.hasAttribute("data-part")
      );
      unmount();
      return at;
    };
    expect(parts(2, 1)).toEqual([false, false]);
    expect(parts(10, 5)).toEqual([false, false]);
    expect(parts(12, 5)).toEqual([false, false, true]);
  });

  it("stands on the spectrum's line, with the numbers in its rings", () => {
    const { container, rerender } = render(<SpectrumLine points={POINTS} totals={null} />);
    expect(figures(container)).toBe(0);
    expect(container.querySelectorAll("li")).toHaveLength(5);
    rerender(<SpectrumLine points={POINTS} totals={[3, 2, 0, 1, 6]} />);
    expect(Array.from(container.querySelectorAll("li"), figures)).toEqual([3, 2, 0, 1, 6]);
    rerender(<SpectrumLine points={POINTS} totals={[12, 27, 4, 50, 1]} />);
    expect(Array.from(container.querySelectorAll("li"), figures)).toEqual([3, 6, 1, 10, 1]);
    expect(container).toHaveTextContent("1 head = 5");
  });

  it("tips the signpost to the bigger side", () => {
    const lean = (first: number, second: number) => {
      const { container, unmount } = render(<Signpost first={first} second={second} />);
      const tip = Number(container.querySelector("svg")!.getAttribute("data-lean"));
      unmount();
      return tip;
    };
    expect(lean(0, 0)).toBe(0);
    expect(lean(5, 5)).toBe(0);
    expect(lean(7, 0)).toBe(-12);
    expect(lean(0, 999)).toBe(12);
    expect(lean(1, 3)).toBe(6);
  });
});

describe("Two Truths' cards", () => {
  it("turns only the lie, and only once it is shown", () => {
    const { container } = render(
      <>
        <StatementCard number={1} lie={false} />
        <StatementCard number={2} lie />
        <StatementCard number={3} lie={false} />
      </>
    );
    expect(
      Array.from(container.querySelectorAll("[data-card]"), (c) => c.getAttribute("data-card"))
    ).toEqual(["1", "lie", "3"]);
  });
});

describe("the drawing turn", () => {
  it("has drawn as much of its doodle as the turn has run", () => {
    const drawn = (left: number | null, total = 90) => {
      const { container, unmount } = render(<Easel left={left} total={total} />);
      const n = Number(container.querySelector("[data-drawn]")!.getAttribute("data-drawn"));
      expect(sound(container)).toBe(true);
      unmount();
      return n;
    };
    expect(drawn(null)).toBe(0);
    expect(drawn(90)).toBe(0);
    expect(drawn(45)).toBe(50);
    expect(drawn(0)).toBe(100);
    // A clock that ran over, or one with no length, still gives a drawing.
    expect(drawn(-4)).toBe(100);
    expect(drawn(10, 0)).toBe(0);
  });

  it("takes no initial from a role in brackets", () => {
    const initials = ["Sam (PO)", "Priya Shah (design lead)", "Cher"].map(
      (name) => render(<PersonBadge name={name} />).container.textContent
    );
    expect(initials).toEqual(["S", "PS", "C"]);
  });
});
