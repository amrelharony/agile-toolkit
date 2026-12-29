import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { HillView } from "@/app/(tools)/hill-chart/hill";
import {
  SmallHill,
  across,
  down,
  printsBetween,
  smallSpot,
} from "@/app/(tools)/hill-chart/hill-art";
import type { HillScope } from "@/lib/stores/workspace-types";

vi.mock("@/components/a11y/live-region", () => ({ useAnnounce: () => vi.fn() }));

/** The drawn hill: every dot, trail and small hill stands where the position says. */

const scope = (id: string, position: number): HillScope => ({
  id,
  title: `Scope ${id}`,
  position,
  movedAt: "2026-06-01T09:00:00.000Z",
});

describe("the places on the drawn hill", () => {
  it("puts 0 and 100 at the feet, on the ground, and 50 at the top in the middle", () => {
    expect(across(0)).toBeCloseTo(0.05);
    expect(across(50)).toBeCloseTo(0.5);
    expect(across(100)).toBeCloseTo(0.95);
    expect(down(0)).toBeCloseTo(500 / 562);
    expect(down(100)).toBeCloseTo(500 / 562);
    expect(down(50)).toBeCloseTo(100 / 562);
    expect(down(25)).toBeCloseTo(300 / 562);
  });

  it("does the same on the small hill", () => {
    expect(smallSpot(0)).toEqual([5, 46]);
    expect(smallSpot(50)[0]).toBeCloseTo(48);
    expect(smallSpot(50)[1]).toBeCloseTo(9);
    expect(smallSpot(100)[0]).toBeCloseTo(91);
    expect(smallSpot(100)[1]).toBeCloseTo(46);
  });

  it("lays a footprint every second position walked, whichever way", () => {
    expect(printsBetween(40, 40)).toEqual([]);
    expect(printsBetween(40, 46)).toEqual([20, 21, 22, 23]);
    expect(printsBetween(46, 40)).toEqual([20, 21, 22, 23]);
    expect(printsBetween(41, 42)).toEqual([21]);
    expect(printsBetween(0, 100)).toHaveLength(51);
  });
});

describe("the trail since a check-in", () => {
  const draw = (moves: [string, number | null][], scopes: HillScope[]) =>
    render(
      <HillView
        scopes={scopes}
        stuckIds={new Set()}
        since={new Map(moves.map(([id, from]) => [id, { from }]))}
        onMove={vi.fn()}
      />
    ).container;

  it("is there only for a scope that moved", () => {
    const still = draw(
      [
        ["a", 30],
        ["b", null],
      ],
      [scope("a", 30), scope("b", 70)]
    );
    expect(still.querySelector("[data-hill-trail]")).toBeNull();
    const moved = draw([["a", 10]], [scope("a", 30)]);
    expect(moved.querySelectorAll("[data-hill-trail] g")).toHaveLength(1);
    expect(moved.querySelector("[data-hill-trail] .ink-tone-warning")).toBeNull();
    expect(moved.innerHTML).not.toContain("NaN");
  });

  it("marks a way back in the warning colour", () => {
    const back = draw([["a", 60]], [scope("a", 20)]);
    expect(back.querySelector("[data-hill-trail] .ink-tone-warning")).not.toBeNull();
    expect(back.querySelector("[data-hill-trail] .ink-tone-sub")).toBeNull();
  });
});

describe("the small hill", () => {
  const circles = (el: HTMLElement) =>
    Array.from(el.querySelectorAll("circle"), (c) => [
      Number(c.getAttribute("cx")),
      Number(c.getAttribute("cy")),
    ]);

  it("shows one dot for a scope that stands still, and a ring where a moved one was", () => {
    const { container: still } = render(<SmallHill marks={[{ id: "a", from: 50, to: 50 }]} />);
    expect(circles(still)).toEqual([[48, 9]]);
    const { container: moved } = render(<SmallHill marks={[{ id: "a", from: 0, to: 100 }]} />);
    expect(circles(moved)).toEqual([
      [5, 46],
      [91, 46],
    ]);
  });

  it("draws a new scope as a star and holds thirty scopes on one spot", () => {
    const { container: fresh } = render(
      <SmallHill marks={[{ id: "a", from: null, to: 25, fresh: true }]} />
    );
    expect(circles(fresh)).toHaveLength(0);
    expect(fresh.querySelector("g")?.getAttribute("transform")).toBe("translate(26.5 27.5)");
    const { container: many } = render(
      <SmallHill marks={Array.from({ length: 30 }, (_, i) => ({ id: `${i}`, to: 0 }))} />
    );
    expect(circles(many)).toHaveLength(30);
    expect(many.innerHTML).not.toContain("NaN");
  });
});
