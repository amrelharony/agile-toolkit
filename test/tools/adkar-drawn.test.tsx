/**
 * ADKAR's drawings, where a place, a length or a number of blocks is worked out
 * from what was scored: the group's stacks, the change curve, Kotter's stairs,
 * the options' square, the stages' plates and the strip of days.
 */
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  CURVE_HEIGHT,
  CurvePicture,
  curvePlace,
  hopsOf,
  printsAt,
  steepness,
} from "@/app/(tools)/adkar/components/curve-picture";
import { KotterStairs, stepBox } from "@/app/(tools)/adkar/components/kotter-stairs";
import { OptionsMap, optionDots } from "@/app/(tools)/adkar/components/options-map";
import {
  LIMIT_AT,
  ScoreTowers,
  stackHeight,
  stackStates,
} from "@/app/(tools)/adkar/components/score-towers";
import { PLATE, platePath } from "@/app/(tools)/adkar/components/stage-plates";
import { StageStrip, pieceShares } from "@/app/(tools)/adkar/components/stage-strip";
import { CHANGE_CURVE_STAGES } from "@/lib/adkar/curve";
import { BARRIER_MAX, type StageDuration } from "@/lib/adkar/model";
import type {
  AdkarGroup,
  ChangeCurveReading,
  ChangeCurveStage,
  LeanChangeOption,
} from "@/lib/stores/workspace-types";

const group = (scores: AdkarGroup["scores"]): AdkarGroup => ({ id: "g", name: "Support", scores });
const readings = (...stages: ChangeCurveStage[]): ChangeCurveReading[] =>
  stages.map((stage, k) => ({ id: `r${k}`, stage, on: "2026-12-01", source: "typed" }));
const option = (id: string, value: number | null, cost: number | null) =>
  ({ id, text: id, value, cost }) as LeanChangeOption;

describe("a group's stacks", () => {
  it("stops at the first score that doesn't rise above the limit", () => {
    expect(stackStates({ awareness: 5, desire: 3, knowledge: 4, ability: 5 })).toEqual([
      "clear",
      "barrier",
      "waiting",
      "waiting",
      "waiting",
    ]);
    expect(
      stackStates({ awareness: 4, desire: 4, knowledge: 4, ability: 4, reinforcement: 5 })
    ).toEqual(["clear", "clear", "clear", "clear", "clear"]);
  });

  it("asks for the first score that is missing, and never calls it fine", () => {
    expect(stackStates({ awareness: 5, knowledge: 2 })).toEqual([
      "clear",
      "asked",
      "waiting",
      "open",
      "open",
    ]);
    expect(stackStates({})[0]).toBe("asked");
    expect(stackStates(undefined)[0]).toBe("asked");
  });

  it("rules the limit between the last block of a barrier and the first above it", () => {
    expect(LIMIT_AT).toBeLessThanOrEqual(stackHeight(BARRIER_MAX));
    expect(LIMIT_AT).toBeGreaterThan(stackHeight(BARRIER_MAX - 1));
  });

  it("piles as many blocks as the score, and only a dashed one for none", () => {
    const { container } = render(
      <ScoreTowers group={group({ awareness: 5, desire: 2, knowledge: 1 })} />
    );
    const stacks = Array.from(container.querySelectorAll("[data-towers] svg:not(.ink-art)"));
    expect(stacks.map((s) => s.querySelectorAll("g").length)).toEqual([5, 2, 1, 0, 0]);
    expect(stacks[3].querySelector("[stroke-dasharray]")).not.toBeNull();
    // One barrier, on Desire.
    expect(container.querySelectorAll("svg.ink-art")).toHaveLength(1);
  });
});

describe("the stages' plates", () => {
  it("cuts the row in five, each point reaching into the next plate's notch", () => {
    const wide = 640;
    const cell = (wide - (PLATE.tip - PLATE.gap)) / 5;
    const xs = (d: string) =>
      (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number).filter((_, i) => !(i % 2));
    [0, 1, 2, 3, 4].forEach((k) => {
      const x = xs(platePath(k, wide));
      expect(Math.min(...x)).toBeCloseTo(k * cell + 1, 0);
      expect(Math.max(...x)).toBeCloseTo((k + 1) * cell - PLATE.gap - 1 + PLATE.tip, 0);
    });
    expect(Math.max(...xs(platePath(4, wide)))).toBeLessThanOrEqual(wide);
  });
});

describe("the change curve", () => {
  it("sets the stages side by side at even steps, the low point lowest", () => {
    for (const wide of [260, 560, 900]) {
      const at = CHANGE_CURVE_STAGES.map((s) => curvePlace(s, wide));
      const step = at[1][0] - at[0][0];
      at.slice(1).forEach((p, k) => expect(p[0] - at[k][0]).toBeCloseTo(step));
      expect(at[0][0]).toBeGreaterThanOrEqual(24);
      expect(at[6][0]).toBeLessThanOrEqual(wide - 24);
      expect(Math.max(...at.map((p) => p[1]))).toBe(curvePlace("low", wide)[1]);
      expect(curvePlace("low", wide)[1]).toBeLessThan(CURVE_HEIGHT);
    }
  });

  it("shows every print there is room for and counts the rest", () => {
    expect(printsAt(0, 560)).toEqual({ shown: 0, more: 0 });
    expect(printsAt(3, 560)).toEqual({ shown: 3, more: 0 });
    for (const wide of [260, 560, 900]) {
      const { shown, more } = printsAt(23, wide);
      expect(shown + more).toBe(23);
      expect(shown).toBeLessThanOrEqual(10);
    }
  });

  it("keeps prints beside each other under a way that falls or climbs", () => {
    for (const wide of [260, 560]) {
      expect(steepness("resisting", wide)).toBeGreaterThan(0);
      expect(steepness("deciding", wide)).toBeLessThan(0);
      expect(Math.abs(steepness("low", wide))).toBeLessThan(0.1);
    }
  });

  it("joins stages read one after another, once each way", () => {
    expect(hopsOf(readings("low"))).toEqual([]);
    expect(hopsOf(readings("low", "low", "trying", "low", "trying"))).toEqual([
      { from: "low", to: "trying" },
      { from: "trying", to: "low" },
    ]);
  });

  it("stands the group at its latest stage and leaves prints at the ones before", () => {
    const { container } = render(
      <CurvePicture curve={readings("resisting", "frustrated", "frustrated", "trying")} />
    );
    expect(container.querySelector("[data-now]")?.getAttribute("data-now")).toBe("trying");
    const prints = Array.from(container.querySelectorAll("[data-stage]"), (g) =>
      g.getAttribute("data-prints")
    );
    expect(prints).toEqual(["0", "1", "2", "0", "0", "0", "0"]);
    expect(container.innerHTML).not.toMatch(/NaN|undefined/);
  });
});

describe("Kotter's stairs", () => {
  it("rises by the same at each step, all on one ground", () => {
    const boxes = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => stepBox(k, 560));
    boxes.slice(1).forEach((b, k) => {
      expect(b.x).toBeCloseTo(boxes[k].x + boxes[k].w);
      expect(b.h - boxes[k].h).toBe(boxes[1].h - boxes[0].h);
      expect(b.y + b.h).toBe(boxes[0].y + boxes[0].h);
    });
  });

  it("shows each step's state, with nothing checked and with all of it done", () => {
    const { container, rerender } = render(<KotterStairs kotter={undefined} />);
    const states = () =>
      container.querySelector("[data-stairs]")?.getAttribute("data-stairs")?.split(" ");
    expect(states()).toEqual(Array(8).fill("not-yet"));
    rerender(
      <KotterStairs kotter={{ urgency: { status: "done" }, vision: { status: "partly" } }} />
    );
    expect(states()?.slice(0, 4)).toEqual(["done", "not-yet", "partly", "not-yet"]);
  });
});

describe("the options' square", () => {
  it("stands each option in the middle of its scores", () => {
    const [a, b] = optionDots([option("a", 5, 1), option("b", 3, 3)]);
    expect(a).toMatchObject({ n: 1, left: 10, bottom: 90 });
    expect(b).toMatchObject({ n: 2, left: 50, bottom: 50 });
  });

  it("leaves out one without both scores, and keeps the others' numbers", () => {
    const dots = optionDots([option("a", 4, null), option("b", null, 2), option("c", 4, 2)]);
    expect(dots.map((d) => d.n)).toEqual([3]);
    const { container } = render(<OptionsMap dots={[]} />);
    expect(container.querySelectorAll("[data-option-dot]")).toHaveLength(0);
  });

  it("sets those with the same scores beside each other in their square, none over another", () => {
    const square = (n: number) =>
      optionDots(Array.from({ length: n }, (_, k) => option(`o${k}`, 3, 3)));
    for (const n of [2, 3, 4]) {
      const dots = square(n);
      dots.forEach((a, i) => {
        // The square of 3 and 3 goes from 40 to 60%.
        expect(Math.abs(a.left - 50)).toBeLessThanOrEqual(5);
        expect(Math.abs(a.bottom - 50)).toBeLessThanOrEqual(5);
        dots.slice(i + 1).forEach((b) => {
          expect(Math.max(Math.abs(a.left - b.left), Math.abs(a.bottom - b.bottom))).toBe(10);
        });
      });
    }
  });

  it("counts those a full square has no room for", () => {
    const dots = optionDots(Array.from({ length: 12 }, (_, k) => option(`o${k}`, 5, 5)));
    expect(dots).toHaveLength(12);
    const { container } = render(<OptionsMap dots={dots} />);
    const drawn = Array.from(container.querySelectorAll("[data-option-dot]"), (e) => e.textContent);
    expect(drawn).toEqual(["1", "2", "3", "+9"]);
  });
});

describe("the strip of days", () => {
  const piece = (days: number, to: string | null = "2026-12-02"): StageDuration =>
    ({ stage: "awareness", from: "2026-12-01", to, days }) as StageDuration;

  it("gives each stage its days, and a day's sliver to one that changed at once", () => {
    expect(pieceShares([piece(14), piece(0), piece(28, null)])).toEqual([14, 1, 28]);
    const { container } = render(<StageStrip durations={[piece(14), piece(12, null)]} />);
    expect(container.textContent).toBe("1412");
  });

  it("isn't drawn for no history, or one too long for a phone", () => {
    expect(render(<StageStrip durations={[]} />).container.innerHTML).toBe("");
    const long = Array.from({ length: 10 }, () => piece(2));
    expect(render(<StageStrip durations={long} />).container.innerHTML).toBe("");
  });
});
