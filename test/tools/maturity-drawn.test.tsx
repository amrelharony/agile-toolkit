import { describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { textWidth } from "@/lib/charts/chart-text";
import { MATURITY_DIMENSIONS } from "@/lib/constants/maturity-model";
import { DIMENSION_ART } from "@/lib/ink/drawings/options/maturity";
import { LevelStairs, placeOnStairs, stairsLayout } from "@/app/(tools)/maturity/level-stairs";
import { LevelSteps } from "@/app/(tools)/maturity/level-steps";
import { LevelWeb, layoutWeb } from "@/app/(tools)/maturity/level-web";

/** Maturity's drawings say what the scores say: nothing, the lowest, the highest and past the end. */

const NAMES = MATURITY_DIMENSIONS.map((d) => d.name);
const PLATFORM = [
  "Golden paths",
  "Internal Developer Platform",
  "Runbook hygiene",
  "On-call maturity",
  "Self-service provisioning",
  "Observability defaults",
  "Deployment automation",
  "Cognitive load reduction",
];
const LINE = 14;

describe("the big stairs", () => {
  it("put the team at its exact average, on the step its level names", () => {
    expect(placeOnStairs(1)).toBeCloseTo(0.1);
    expect(placeOnStairs(2.25)).toBeCloseTo(0.35);
    expect(placeOnStairs(5)).toBeCloseTo(0.9);
    for (let average = 1; average <= 5; average += 0.125) {
      const step = Math.floor(placeOnStairs(average) * 5) + 1;
      expect(step).toBe(Math.min(5, Math.round(average)));
    }
  });

  it("keep a level outside the scale on the stairs", () => {
    expect(placeOnStairs(0)).toBeCloseTo(0.1);
    expect(placeOnStairs(9)).toBeCloseTo(0.9);
  });

  it("rise from left to right on a phone and on a wide page", () => {
    for (const width of [320, 860]) {
      const { tops, height } = stairsLayout(width);
      expect(tops).toEqual([...tops].sort((a, b) => b - a));
      expect(tops[4]).toBeGreaterThan(36); // the flag's height
      expect(tops[0]).toBeLessThan(height);
    }
  });

  it("have nobody on them, and no flag, before the first assessment", () => {
    const { container } = render(
      <LevelStairs level={null} average={null} target={4}>
        Not assessed
      </LevelStairs>
    );
    expect(container.querySelector("[data-stairs]")).toHaveAttribute("data-stairs", "0");
    expect(container.querySelector("[data-average]")).toBeNull();
    expect(container.querySelector("[data-flag]")).toBeNull();
  });

  it("flag the target, without the word once the team is there", () => {
    const { container, rerender } = render(
      <LevelStairs level={2} average={2.25} target={4}>
        31%
      </LevelStairs>
    );
    expect(container.querySelector("[data-flag='4']")).toHaveTextContent("Target");
    rerender(
      <LevelStairs level={4} average={4} target={4}>
        75%
      </LevelStairs>
    );
    expect(container.querySelector("[data-flag='4']")).toHaveTextContent("");
  });

  it("put the flag's word where the next step leaves it room", () => {
    const flag = (width: number) => {
      const boxes = vi
        .spyOn(HTMLElement.prototype, "getBoundingClientRect")
        .mockReturnValue(new DOMRect(0, 0, width, 100));
      const { container, unmount } = render(
        <LevelStairs level={2} average={2.25} target={4}>
          31%
        </LevelStairs>
      );
      const { left, right } = container.querySelector<HTMLElement>("[data-flag='4']")!.style;
      unmount();
      boxes.mockRestore();
      return left ? "after the flag" : right && "before it";
    };
    expect([860, 414].map(flag)).toEqual(["after the flag", "before it"]);
  });
});

describe("the small stairs", () => {
  const steps = (level: number | null, next = false, target?: number) =>
    render(<LevelSteps level={level} next={next} target={target} />).container.querySelector(
      "[data-steps]"
    )!;

  it("reach the level, and stay five", () => {
    expect(steps(null)).toHaveAttribute("data-steps", "0");
    expect(steps(1)).toHaveAttribute("data-steps", "1");
    expect(steps(5)).toHaveAttribute("data-steps", "5");
    expect(steps(8)).toHaveAttribute("data-steps", "5");
    expect(steps(Number.NaN)).toHaveAttribute("data-steps", "0");
  });

  it("draw the next step only where there is one", () => {
    expect(steps(2, true).querySelectorAll(".ink-tone-accent")).toHaveLength(2);
    expect(steps(5, true).querySelectorAll(".ink-tone-accent")).toHaveLength(0);
    expect(steps(null, true).querySelectorAll(".ink-tone-accent")).toHaveLength(0);
  });

  it("carry the target's flag", () => {
    expect(steps(2, true, 4)).toHaveAttribute("data-flag", "4");
    expect(steps(2)).not.toHaveAttribute("data-flag");
  });
});

describe("the web of levels", () => {
  /** The box round a name and the line kept free under it. */
  const boxes = (names: string[], width: number, note?: string) =>
    layoutWeb(names, width, note).labels.map((l) => {
      const lines = [...l.lines, ...(note ? [note] : [])];
      const w = Math.max(...lines.map((t) => textWidth(t)));
      const left = l.anchor === "start" ? l.x : l.anchor === "end" ? l.x - w : l.x - w / 2;
      return { left, right: left + w, top: l.y - 10, bottom: l.y + (lines.length - 1) * LINE + 2 };
    });

  it.each([
    ["Maturity", NAMES, undefined],
    ["Platform Maturity", PLATFORM, "(not assessed)"],
  ] as const)("keeps %s's names apart and on the page at any width", (_, names, note) => {
    for (const width of [312, 330, 342, 366, 420, 480, 560, 640, 812, 1100]) {
      const all = boxes([...names], width, note);
      const { height } = layoutWeb([...names], width, note);
      all.forEach((a, i) => {
        expect(a.left, `${names[i]} at ${width}`).toBeGreaterThanOrEqual(0);
        expect(a.right, `${names[i]} at ${width}`).toBeLessThanOrEqual(width);
        expect(a.top, `${names[i]} at ${width}`).toBeGreaterThanOrEqual(0);
        expect(a.bottom, `${names[i]} at ${width}`).toBeLessThanOrEqual(height);
        all.slice(i + 1).forEach((b, k) => {
          const apart =
            a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
          expect(apart, `${names[i]} and ${names[i + 1 + k]} at ${width}`).toBe(true);
        });
      });
    }
  });

  it("draws each point at its level, and none without one", () => {
    const { container } = render(
      <LevelWeb
        aim={3}
        axes={[
          { name: "Up", level: 5, tip: "Up: 5" },
          { name: "Right", level: 1, tip: "Right: 1" },
          { name: "Down", level: null, tip: "Down" },
          { name: "Left", level: 9, tip: "Left: 9" },
        ]}
      />
    );
    const { cx, cy, radius } = layoutWeb(["Up", "Right", "Down", "Left"], 560);
    const points = Array.from(container.querySelectorAll("[data-point]"));
    expect(points).toHaveLength(3);
    const at = points.map((p) => [Number(p.getAttribute("cx")), Number(p.getAttribute("cy"))]);
    expect(at[0][1]).toBeCloseTo(cy - radius);
    expect(at[1][0]).toBeCloseTo(cx + radius / 5);
    // A stored 9 can't leave the web.
    expect(at[2][0]).toBeCloseTo(cx - radius);
    expect(container.querySelector("[data-aim]")).toHaveAttribute("data-aim", "3");
  });

  it("draws only the web while nothing is scored", () => {
    const { container } = render(
      <LevelWeb axes={NAMES.map((name) => ({ name, level: null, tip: name }))} />
    );
    expect(container.querySelector("[data-series]")).toBeNull();
    expect(container.querySelectorAll("[data-point]")).toHaveLength(0);
    expect(container.querySelectorAll("[data-axis]")).toHaveLength(8);
  });
});

it("every dimension has its picture", () => {
  for (const d of MATURITY_DIMENSIONS) expect(DIMENSION_ART[d.id], d.id).toBeDefined();
});
