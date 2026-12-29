import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { FundingChart } from "@/app/(tools)/buy-a-feature/funding";
import { GameSettings } from "@/app/(tools)/buy-a-feature/game-settings";
import { PriceTag, Till, tagWidth, tillRolls } from "@/app/(tools)/buy-a-feature/market-art";
import {
  BoxPicture,
  FutureStamp,
  SMALL_PRINT_MAX,
  boxPaints,
  postmarkOf,
} from "@/app/(tools)/buy-a-feature/games/box-art";
import { TreeDrawing } from "@/app/(tools)/buy-a-feature/games/tree-drawing";
import {
  RING_AT,
  cutToWidth,
  treePlan,
  wordWidth,
  type TreeMark,
  type TreePlan,
} from "@/app/(tools)/buy-a-feature/games/tree-map";
import { gameCheck, pool, type FeatureLedger } from "@/lib/buy-a-feature/game";
import type {
  BuyAFeatureGame,
  ProductBox,
  ProductGame,
  ProductTreeLeaf,
} from "@/lib/stores/workspace-types";

/** What the buy-a-feature pictures work out from the game's own numbers. */

const branches = (n: number, label = "Branch") =>
  Array.from({ length: n }, (_, i) => ({ id: `b${i}`, label: `${label} ${i + 1}` }));
const leaf = (id: string, col: string | null, row: string | null = null, order = 0) =>
  ({ id, text: id, col, row, order }) as ProductTreeLeaf;
const game = (bs: { id: string; label: string }[], leaves: ProductTreeLeaf[]) =>
  ({ id: "g", kind: "tree", title: "T", branches: bs, leaves }) as unknown as ProductGame;

/** How far out a mark is, where the outermost ring is 1. */
const out = (p: TreePlan, m: TreeMark) =>
  Math.hypot((m.x - p.top[0]) / p.reach[0], (m.y - p.top[1]) / p.reach[1]);

describe("the feature tree's picture", () => {
  it("draws a tree with no branches and no ideas", () => {
    const p = treePlan(game([], []), 700);
    expect(p.limbs).toHaveLength(1);
    expect([p.marks, p.more, p.plates]).toEqual([[], [], []]);
  });

  it("puts each idea at its ring's distance, on its own branch", () => {
    const p = treePlan(
      game(branches(2), [
        leaf("n", "near", "b0"),
        leaf("l", "later", "b0"),
        leaf("s", "someday", "b1"),
      ]),
      700
    );
    const [n, l, s] = p.marks;
    expect(Math.abs(out(p, n) - RING_AT.near)).toBeLessThan(0.1);
    expect(Math.abs(out(p, l) - RING_AT.later)).toBeLessThan(0.1);
    expect(Math.abs(out(p, s) - RING_AT.someday)).toBeLessThan(0.1);
    expect(n.x).toBeLessThan(p.top[0]);
    expect(s.x).toBeGreaterThan(p.top[0]);
  });

  it("keeps roots under the ground, the trunk over it and what was taken off lying on it", () => {
    const p = treePlan(game([], [leaf("r", "roots"), leaf("t", "trunk"), leaf("o", "off")]), 700);
    const at = Object.fromEntries(p.marks.map((m) => [m.id, m]));
    expect(at.r.y).toBeGreaterThan(p.ground);
    expect(at.t.y).toBeLessThan(p.ground);
    expect(at.t.y).toBeGreaterThan(p.top[1]);
    expect(Math.abs(at.o.y - p.ground)).toBeLessThan(15);
  });

  it("numbers ideas by their place in the list, and leaves out what isn't placed", () => {
    const p = treePlan(
      game(branches(1), [leaf("a", null), leaf("b", "near", "b0"), leaf("c", "trunk")]),
      700
    );
    expect(p.marks.map((m) => [m.id, m.n])).toEqual([
      ["b", 2],
      ["c", 3],
    ]);
  });

  it("counts every idea it has no room for, inside its own edges, at any width", () => {
    const rings = ["near", "later", "someday", "trunk", "roots", "off"];
    const many = Array.from({ length: 120 }, (_, i) => leaf(`l${i}`, rings[i % 6], `b${i % 8}`, i));
    for (const width of [280, 390, 800]) {
      const p = treePlan(game(branches(8, "A branch with a long name"), many), width);
      expect(p.marks.length + p.more.reduce((n, m) => n + m.n, 0)).toBe(120);
      for (const m of [...p.marks, ...p.more]) {
        expect(m.x).toBeGreaterThan(0);
        expect(m.x).toBeLessThan(p.w);
        expect(m.y).toBeGreaterThan(0);
        expect(m.y).toBeLessThan(p.h);
      }
      for (const plate of p.plates) {
        expect(plate.x - plate.w / 2).toBeGreaterThanOrEqual(0);
        expect(plate.x + plate.w / 2).toBeLessThanOrEqual(p.w);
        expect(plate.y).toBeGreaterThan(0);
      }
    }
  });

  it("cuts a name to the room it has, and leaves one that fits", () => {
    expect(cutToWidth("Payments", 100)).toBe("Payments");
    const cut = cutToWidth("Payments and everything about money", 100);
    expect(cut.endsWith("…")).toBe(true);
    expect(wordWidth(cut)).toBeLessThanOrEqual(100);
  });

  it("is decoration: the board has the words", () => {
    const { container } = render(
      <TreeDrawing game={game(branches(1), [leaf("a", "near", "b0")])} />
    );
    expect(container.querySelector("[data-tree-picture]")).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelectorAll("[data-ring='near']")).toHaveLength(1);
  });
});

describe("the till", () => {
  const sum = (rolls: number[]) => rolls.reduce((a, b) => a + b, 0);

  it("fills its ten rolls to the share that is left", () => {
    expect(tillRolls(200, 500)).toEqual([1, 1, 1, 1, 0, 0, 0, 0, 0, 0]);
    expect(tillRolls(237, 500)[4]).toBeCloseTo(0.74);
    expect(sum(tillRolls(237, 500))).toBeCloseTo(4.74);
  });

  it("is empty with nothing left, full with all of it, and never more", () => {
    expect(sum(tillRolls(0, 500))).toBe(0);
    expect(sum(tillRolls(500, 500))).toBe(10);
    expect(sum(tillRolls(900, 500))).toBe(10);
    expect(sum(tillRolls(-50, 500))).toBe(0);
    expect(sum(tillRolls(0, 0))).toBe(0);
  });

  it("draws a coin roll only where there is money", () => {
    const { container } = render(<Till left={1} pool={100} caption="$1 left" />);
    expect(container.querySelectorAll("[data-coins]")).toHaveLength(1);
    expect(container.querySelector("[data-till]")).toHaveAttribute("aria-hidden", "true");
  });
});

describe("a price tag", () => {
  it("grows with its price, and is blank without one", () => {
    expect(tagWidth("1,000,000,000 pts")).toBeGreaterThan(tagWidth("$80"));
    const { container, rerender } = render(<PriceTag price="$80" />);
    expect(container.textContent).toBe("$80");
    rerender(<PriceTag price={null} />);
    expect(container.textContent).toBe("");
    expect(container.querySelector("[stroke-dasharray]")).not.toBeNull();
  });
});

describe("share of each price raised", () => {
  const f = (id: string, price: number | null, raised: number) =>
    ({ id, title: id, price, raised, overStored: 0 }) as FeatureLedger;

  it("runs each tube to its exact share, and ticks only what is funded", () => {
    const { container } = render(
      <FundingChart features={[f("a", 120, 120), f("b", 300, 100), f("c", 60, 0)]} unit="$" />
    );
    const widths = Array.from(
      container.querySelectorAll<HTMLElement>(".meter-fill"),
      (el) => parseFloat(el.style.width) || 0
    );
    expect(widths[0]).toBe(100);
    expect(widths[1]).toBeCloseTo(33.33, 1);
    expect(widths[2]).toBe(0);
    expect(container.querySelectorAll("[data-finish]")).toHaveLength(1);
    const ticked = Array.from(container.querySelectorAll("li"), (li) => !!li.querySelector("svg"));
    expect(ticked).toEqual([true, false, false]);
  });
});

describe("a team's box", () => {
  const box = (back: number, front = 0) =>
    ({
      id: "b",
      team: "Blue",
      sections: {
        front: Array.from({ length: front }, (_, i) => ({ id: `f${i}`, text: `Front ${i}` })),
        back: Array.from({ length: back }, (_, i) => ({ id: `p${i}`, text: `Back ${i}` })),
      },
    }) as ProductBox;
  const print = (el: HTMLElement) =>
    (el.querySelector("[data-print]")?.getAttribute("d")?.match(/Z/g) ?? []).length;

  it("has a line of small print for each point on the back, as many as fit", () => {
    const { container, rerender } = render(<BoxPicture box={box(0)} tone="accent2" />);
    expect(print(container)).toBe(0);
    rerender(<BoxPicture box={box(1)} tone="accent2" />);
    const one = print(container);
    expect(one).toBeGreaterThan(0);
    rerender(<BoxPicture box={box(4)} tone="accent2" />);
    expect(print(container)).toBe(one * 4);
    rerender(<BoxPicture box={box(60)} tone="accent2" />);
    expect(print(container)).toBe(one * SMALL_PRINT_MAX);
  });

  it("counts the front points it has no room for", () => {
    const { container, rerender } = render(<BoxPicture box={box(0, 3)} tone="accent2" />);
    expect(container.textContent).toBe("Front 0Front 1Front 2");
    rerender(<BoxPicture box={box(0, 5)} tone="accent2" />);
    expect(container.textContent).toBe("Front 0Front 1+3");
  });
});

describe("the boxes' paints", () => {
  it("gives a team named after a colour that colour, and nobody else", () => {
    const paints = boxPaints(["Blue table", "Green table", "Orange table", "The night shift"]);
    expect(paints.slice(0, 3)).toEqual(["accent2", "success", "wood"]);
    expect(paints.slice(0, 3)).not.toContain(paints[3]);
  });

  it("tells teams without a colour apart, and reads whole words only", () => {
    expect(new Set(boxPaints(["Team 1", "Team 2", "Team 3", "Team 4"])).size).toBe(4);
    expect(boxPaints(["Redesign", "Evergreen"])).toEqual(boxPaints(["Team 1", "Team 2"]));
    expect(boxPaints(Array.from({ length: 12 }, () => "Blue"))).toHaveLength(12);
  });
});

describe("the pool against the prices", () => {
  const f = (id: string, price: number | null) =>
    ({ id, title: id, price, raised: 0, overStored: 0 }) as FeatureLedger;
  const tubes = (features: FeatureLedger[]) => {
    const game = { players: 5, budgetPerPlayer: 100 } as BuyAFeatureGame;
    const { container } = render(
      <GameSettings
        game={game}
        unit="$"
        pool={pool(game, features)}
        check={gameCheck(game, features)}
        suggestedBudget={null}
        rosterSize={0}
        readOnly={false}
        onChange={() => {}}
      />
    );
    return container.querySelectorAll(".meter").length;
  };

  it("is a tube once a feature has a price, and nothing before", () => {
    expect(tubes([f("a", 2100)])).toBe(1);
    expect(tubes([f("a", null)])).toBe(0);
    expect(tubes([])).toBe(0);
  });
});

describe("the future's postmark", () => {
  it("carries the stored day, and stays blank without one", () => {
    expect(postmarkOf("2027-12-28")).toEqual({ day: "28", month: "Dec", year: "2027" });
    expect(postmarkOf(undefined)).toBeNull();
    expect(postmarkOf("no day")).toBeNull();
    const { container } = render(<FutureStamp date={undefined} />);
    expect(container.querySelector("[data-stamp='']")).not.toBeNull();
    expect(container.textContent).toBe("");
  });
});
