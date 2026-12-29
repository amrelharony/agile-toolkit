import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { JohariWindowView } from "@/app/(tools)/know-each-other/johari-window";
import { MAP_TWO_SIDES, layoutMap, type MapBranch } from "@/app/(tools)/know-each-other/map-layout";
import { MapView } from "@/app/(tools)/know-each-other/map-view";
import {
  FactCard,
  FactCards,
  ON_A_STRING,
  PartMarks,
  SharedBy,
} from "@/app/(tools)/know-each-other/pictures";
import { textWidth } from "@/lib/charts/chart-text";
import { profileLine } from "@/lib/know-each-other/model";
import { KNOW_MAX, type KnowProfile, type KnowWindow } from "@/lib/stores/workspace-types";

const AT = "2026-12-01T09:00:00.000Z";

const branch = (id: string, n: number, text = "A line"): MapBranch => ({
  id,
  label: `Branch ${id}`,
  items: Array.from({ length: n }, (_, i) => `${text} ${i + 1}`),
});

const person = (over: Partial<KnowProfile> = {}): KnowProfile =>
  ({ id: "know_aaaaaaaa", name: "Maya", createdAt: AT, updatedAt: AT, ...over }) as KnowProfile;

const win = (people: number, counts: Record<string, number>, self: string[]): KnowWindow => ({
  setId: "how-i-work",
  self,
  peers: { people, counts, how: "pass", at: AT },
});

describe("the personal map", () => {
  it("gives every line its own leaf, on whichever side its branch grows", () => {
    const map = layoutMap("Maya", [branch("a", 3), branch("b", 0), branch("c", 6)], 672);
    expect(map.branches.map((b) => b.leaves.length)).toEqual([3, 0, 6]);
    expect(new Set(map.branches.map((b) => b.dir))).toEqual(new Set([1, -1]));
    expect(map.trunk).toBeNull();
  });

  it("holds the fullest map inside its picture, no branch over another", () => {
    const full = Array.from({ length: KNOW_MAX.branches }, (_, i) =>
      branch(`b${i}`, KNOW_MAX.branchItems, "W".repeat(KNOW_MAX.mapItem))
    );
    for (const width of [340, MAP_TWO_SIDES, 768]) {
      const map = layoutMap("N".repeat(KNOW_MAX.name), full, width);
      expect(map.name.x - map.name.rx).toBeGreaterThanOrEqual(0);
      for (const b of map.branches) {
        expect(b.tag.x).toBeGreaterThanOrEqual(0);
        expect(b.tag.x + b.tag.w).toBeLessThanOrEqual(width);
        for (const l of b.leaves) {
          expect(l.x).toBeLessThanOrEqual(width);
          expect(l.y).toBeLessThanOrEqual(map.height);
          if (!l.words) continue;
          const end = l.words.x + b.dir * textWidth(l.words.text);
          expect(Math.min(l.words.x, end)).toBeGreaterThanOrEqual(0);
          expect(Math.max(l.words.x, end)).toBeLessThanOrEqual(width);
        }
      }
      for (const dir of [1, -1]) {
        const side = map.branches.filter((b) => b.dir === dir);
        side.slice(1).forEach((b, i) => {
          const above = side[i];
          const foot = Math.max(above.tag.y + above.tag.h, ...above.leaves.map((l) => l.y));
          expect(b.tag.y).toBeGreaterThan(foot);
        });
      }
    }
  });

  it("goes down one side on a phone, with bare leaves", () => {
    const map = layoutMap("Maya", [branch("a", 2), branch("b", 1)], MAP_TWO_SIDES - 1);
    expect(map.trunk).not.toBeNull();
    expect(map.branches.every((b) => b.dir === 1)).toBe(true);
    expect(map.branches.flatMap((b) => b.leaves).every((l) => l.words === null)).toBe(true);
  });

  it("stands with no branches, and hides from screen readers", () => {
    const { container } = render(<MapView name="Kim" branches={[]} />);
    expect(container.querySelector("svg[aria-hidden='true'] ellipse")).not.toBeNull();
    expect(container.querySelectorAll("[data-branch]")).toHaveLength(0);
  });
});

describe("the Johari window", () => {
  it("draws the people who picked a word out of everyone who picked", () => {
    const { container } = render(
      <JohariWindowView window={win(5, { steady: 4, thorough: 1 }, [])} name="Omar" />
    );
    expect(
      Array.from(container.querySelectorAll("[data-tally]"), (t) => t.getAttribute("data-tally"))
    ).toEqual(["4/5", "1/5"]);
  });

  it("measures a share instead once there are many people", () => {
    const { container } = render(
      <JohariWindowView window={win(40, { steady: 10 }, [])} name="Omar" />
    );
    expect(container.querySelector("[data-tally]")).toBeNull();
    expect(container.querySelector<HTMLElement>(".meter-fill")?.style.width).toBe("25%");
    expect(screen.getByText("10 of 40 people")).toBeInTheDocument();
  });
});

describe("what a person has filled in", () => {
  const list = (text: string) => [{ id: "i1", text }];
  const parts = (p: KnowProfile, prompts = [{ id: "reach-me", label: "Reach me", text: "How?" }]) =>
    render(<PartMarks person={p} prompts={prompts} />)
      .container.querySelector("[data-parts]")
      ?.getAttribute("data-parts");

  it("marks nothing for a new person, as their line says", () => {
    expect(profileLine(person(), [])).toBe("Nothing filled in yet.");
    expect(parts(person())).toBe("0000");
  });

  it("marks each part that has something in it", () => {
    expect(
      parts(
        person({
          manual: {
            heads: [{ id: "reach-me", label: "Reach me" }],
            answers: { "reach-me": list("Chat") },
          },
          facts: list("I can juggle"),
        })
      )
    ).toBe("1010");
    expect(
      parts(
        person({
          map: { heads: [{ id: "fun", label: "Fun" }], items: { fun: list("Hiking") } },
          windows: [win(5, { steady: 2 }, ["steady"])],
        })
      )
    ).toBe("0101");
  });
});

describe("the game's cards", () => {
  it("lays one card a fact, face down, and keeps the free places", () => {
    for (const [count, laid] of [
      [0, "0/3"],
      [2, "2/3"],
      [3, "3/3"],
    ] as const) {
      const { container, unmount } = render(<FactCards count={count} shown={false} />);
      expect(container.querySelector("[data-facts]")?.getAttribute("data-facts")).toBe(laid);
      expect(container.querySelectorAll("[data-facts] svg.absolute")).toHaveLength(count);
      expect(container.textContent).toBe("");
      unmount();
    }
  });

  it("piles up the facts still to come, up to four", () => {
    for (const [left, pile] of [
      [0, "0"],
      [1, "1"],
      [4, "4"],
      [30, "4"],
    ] as const) {
      const { container, unmount } = render(<FactCard left={left}>The fact</FactCard>);
      expect(container.querySelector("[data-pile]")?.getAttribute("data-pile")).toBe(pile);
      unmount();
    }
  });

  it("hangs at most a few people on a string", () => {
    const names = Array.from({ length: 20 }, (_, i) => `Person${i} Z`);
    const { container } = render(<SharedBy names={names} />);
    expect(container.textContent).toBe("PZ".repeat(ON_A_STRING));
  });
});
