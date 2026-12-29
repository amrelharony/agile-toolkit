import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { A3Sheet, sparkOf } from "@/app/(tools)/improve/a3-sheet";
import { WayMark } from "@/app/(tools)/improve/improve-art";
import { KataStairs, figureFor, stairsOf } from "@/app/(tools)/improve/kata-stairs";
import { blankImprovement, ownStatusOnly } from "@/lib/improve/model";
import type { ImprovementObstacle, KataObstacleStatus } from "@/lib/stores/workspace-types";

/** What the improve tool draws from a team's own data stands where the data says. */

const NOW = "2026-12-28T10:00:00.000Z";
const reading = (value: number, day: number) => ({ id: `r${day}`, date: `2026-12-0${day}`, value });

describe("the way to the target", () => {
  const way = (pct: number | null, method: "a3" | "kata" = "a3") => {
    const { container, unmount } = render(<WayMark method={method} pct={pct} />);
    const svg = container.querySelector("svg")!;
    const at = svg.querySelector("g")?.getAttribute("transform");
    const said = svg.getAttribute("data-way");
    unmount();
    return { said, x: at ? Number(at.match(/\(([\d.]+)/)![1]) : null };
  };

  it("has somebody on it at the share done, from the peg to the flag", () => {
    expect(way(0).x).toBe(12);
    expect(way(50).x).toBe(101);
    expect(way(100).x).toBe(190);
    expect(way(60, "kata").x).toBe(118.8);
  });

  it("stops at its ends, and has nobody on it without a number", () => {
    expect(way(-20)).toEqual({ said: "0", x: 12 });
    expect(way(140)).toEqual({ said: "100", x: 190 });
    expect(way(null)).toEqual({ said: "none", x: null });
  });
});

describe("the kata's stairs", () => {
  const some = (n: number, status: KataObstacleStatus): ImprovementObstacle[] =>
    Array.from({ length: n }, (_, i) => ({ id: `${status}-${i}`, text: `${status} ${i}`, status }));

  it("has a step for every stone: cleared behind, the one worked on first, the target on top", () => {
    const treads = stairsOf(
      [...some(2, "open"), ...some(1, "cleared"), ...some(1, "working")],
      700
    );
    expect(treads.map((t) => t.status ?? t.holds)).toEqual([
      "cleared",
      "today",
      "working",
      "open",
      "open",
      "target",
    ]);
    for (let i = 1; i < treads.length; i++) {
      expect(treads[i].y).toBeLessThan(treads[i - 1].y);
      expect(treads[i].x).toBeCloseTo(treads[i - 1].x + treads[i - 1].w, 0);
    }
  });

  it("counts the stones it has no step for", () => {
    const treads = stairsOf([...some(9, "cleared"), ...some(21, "open")], 700);
    expect(treads).toHaveLength(3 + 1 + 5 + 1);
    expect(treads[0].more).toBe(6);
    expect(treads.filter((t) => t.holds === "stone").map((t) => t.more)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      16,
    ]);
    const phone = stairsOf([...some(9, "cleared"), ...some(21, "open")], 330);
    expect(phone).toHaveLength(1 + 1 + 3 + 1);
    const last = phone[phone.length - 1];
    expect(last.x + last.w).toBeLessThan(330 * 0.71);
  });

  it("is today and the target alone while nothing is in the way", () => {
    expect(stairsOf([], 700).map((t) => t.holds)).toEqual(["today", "target"]);
  });

  it("writes a figure whole or not at all", () => {
    expect(figureFor(80, 8, "h")).toBe("8 h");
    expect(figureFor(60, 1200000, "percentage points")).toBe("1200000");
    expect(figureFor(30, 1200000, "percentage points")).toBe("");
    expect(figureFor(80, undefined, "h")).toBe("");
  });

  it("is drawn for a kata nothing is written in yet, and hidden from readers", () => {
    const item = blankImprovement({ title: "Reviews", method: "kata" }, "improve_1", NOW);
    const { container } = render(<KataStairs item={item} />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(container.innerHTML).not.toMatch(/NaN|undefined|Infinity/);
  });
});

describe("the A3's sheet", () => {
  it("shows what is written in each box, and blank lines in the rest", () => {
    const item = blankImprovement({ title: "Releases", method: "a3" }, "improve_2", NOW);
    const boxes = () =>
      Array.from(document.querySelectorAll("[data-box]")).map((b) => b.getAttribute("data-box"));
    const { rerender } = render(<A3Sheet item={item} analysis={undefined} done={ownStatusOnly} />);
    expect(boxes()).toEqual(Array(7).fill("blank"));
    rerender(
      <A3Sheet
        item={{
          ...item,
          background: "Fixes wait",
          target: { text: "", value: 0, unit: "days" },
          readings: [reading(6, 1), reading(3, 8)],
          steps: [{ id: "s1", text: "Release twice", status: "dropped" }],
        }}
        analysis={undefined}
        done={ownStatusOnly}
      />
    );
    // A dropped countermeasure is no longer what will change; a target of 0 is one.
    expect(boxes()).toEqual(["written", "blank", "written", "blank", "blank", "written", "blank"]);
    expect(document.querySelector("[data-a3-sheet]")).toHaveAttribute("aria-hidden", "true");
  });

  it("draws the readings and the target on one scale", () => {
    const { points, target } = sparkOf([reading(6, 1), reading(5, 2), reading(4, 3)], 2);
    expect(points.map(([x]) => x)).toEqual([4, 59, 114]);
    // 6 at the top, 2 at the bottom, 4 halfway.
    expect(points[0][1]).toBe(5);
    expect(target).toBe(29);
    expect(points[2][1]).toBe(17);
    expect(sparkOf([reading(3, 1), reading(3, 2)], 3)).toEqual({
      points: [
        [4, 17],
        [114, 17],
      ],
      target: 17,
    });
  });
});
