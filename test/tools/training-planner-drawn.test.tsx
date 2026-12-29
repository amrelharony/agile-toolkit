import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { Timeline } from "@/app/(tools)/training-planner/plan-checks";
import { planLine } from "@/app/(tools)/training-planner/plan-line";
import { SessionMarks } from "@/app/(tools)/training-planner/sessions";
import { FOUR_CS, type TrainingDelivery, type TrainingPlan } from "@/lib/stores/workspace-types";

/** Where the plan's drawings put things: the line of the day, and a session's marks. */

const mod = (id: string, minutes: number[], breakAfter?: number) => ({
  id,
  title: id,
  parts: FOUR_CS.map((c, i) => ({ c, minutes: minutes[i] ?? 0, activity: "" })),
  ...(breakAfter ? { breakAfter } : {}),
});
const plan = (modules: ReturnType<typeof mod>[], extra: Partial<TrainingPlan> = {}) =>
  ({ id: "p", title: "Plan", objectives: [], modules, ...extra }) as unknown as TrainingPlan;

describe("the plan's line", () => {
  it("makes each module as long as its minutes, with the breaks between", () => {
    const line = planLine(plan([mod("a", [10, 10, 10, 10], 20), mod("b", [0, 0, 40, 0], 15)]));
    expect(line?.blocks).toEqual([
      expect.objectContaining({ id: "a", at: 0, share: 0.4 }),
      { id: "b", at: 0.6, share: 0.4, parts: [{ c: "practice", minutes: 40 }] },
    ]);
    // The break after the last module isn't one.
    expect(line?.breaks).toEqual([{ after: "a", at: 0.4, share: 0.2 }]);
    expect(line).toMatchObject({ limit: null, over: false });
  });

  it("is as long as the time you have while the plan fits in it", () => {
    const line = planLine(plan([mod("a", [0, 0, 60, 0])], { minutes: 120 }));
    expect(line?.blocks[0].share).toBe(0.5);
    expect(line).toMatchObject({ limit: 1, over: false });
  });

  it("stands the flag inside the line once the plan runs over", () => {
    const line = planLine(plan([mod("a", [0, 0, 120, 0])], { minutes: 90 }));
    expect(line).toMatchObject({ limit: 0.75, over: true });
    expect(line?.blocks[0].share).toBe(1);
  });

  it("has nothing to draw without a minute", () => {
    expect(planLine(plan([]))).toBeNull();
    expect(planLine(plan([mod("a", [0, 0, 0, 0])], { minutes: 60 }))).toBeNull();
  });

  it("marks the hours of the clock from the plan's start, past midnight too", () => {
    const two = [mod("a", [0, 0, 60, 0]), mod("b", [0, 0, 60, 0])];
    const hours = (extra: Partial<TrainingPlan>) =>
      planLine(plan(two, extra))?.marks.flatMap((m) => (m.label ? [[m.label, m.at]] : []));
    expect(hours({ startTime: "09:30" })).toEqual([
      ["09:30", 0],
      ["10:00", 0.25],
      ["11:00", 0.75],
    ]);
    expect(hours({ startTime: "23:00" })).toEqual([
      ["23:00", 0],
      ["00:00", 0.5],
    ]);
    // An hour right after the start would stand on its time.
    expect(hours({ startTime: "09:55" })).toEqual([
      ["09:55", 0],
      ["11:00", 65 / 120],
    ]);
    expect(hours({})).toEqual([]);
  });

  it("writes fewer hours the longer the plan, so none stands on another", () => {
    for (const long of [120, 300, 600, 960, 1500, 3000, 9000]) {
      const at = planLine(plan([mod("a", [0, 0, long, 0])], { startTime: "09:05" }))!
        .marks.filter((m) => m.label)
        .map((m) => m.at);
      expect(at.length).toBeGreaterThan(1);
      const gaps = at.slice(1).map((place, i) => place - at[i]);
      expect(Math.min(...gaps)).toBeGreaterThanOrEqual(0.09);
    }
  });

  it("paints the time past the end of what you have, and only that", () => {
    const strip = (minutes: number) =>
      render(<Timeline plan={plan([mod("a", [0, 0, 120, 0])], { minutes })} />).container;
    expect(strip(90).querySelector<HTMLElement>("[data-over]")?.style.left).toBe("75%");
    expect(strip(120).querySelector("[data-over]")).toBeNull();
  });

  it("draws a block for each module with minutes, numbered as in the list", () => {
    const { container } = render(
      <Timeline plan={plan([mod("a", [5]), mod("b", []), mod("c", [5, 5])])} />
    );
    const blocks = Array.from(container.querySelectorAll("[data-block]"));
    expect(blocks.map((b) => b.getAttribute("data-block"))).toEqual(["1", "3"]);
  });
});

describe("a session's marks", () => {
  const marks = (extra: Partial<TrainingDelivery>) => {
    const session = { id: "s", date: "2026-12-01", source: "typed", ...extra } as TrainingDelivery;
    const { container } = render(<SessionMarks session={session} />);
    return {
      heads: container.querySelector("[data-tally]")?.getAttribute("data-tally") ?? null,
      meter: container.querySelector<HTMLElement>(".meter-fill")?.style.width ?? null,
    };
  };

  it("draws no ROTI while fewer than three have answered", () => {
    expect(marks({ people: 2, roti: [0, 0, 0, 1, 1] })).toEqual({ heads: "2/2", meter: null });
    expect(marks({})).toEqual({ heads: null, meter: null });
  });

  it("fills the scale to the average, from none of it to all of it", () => {
    expect(marks({ roti: [3, 0, 0, 0, 0] }).meter).toBe("0%");
    expect(marks({ roti: [0, 0, 4, 0, 0] }).meter).toBe("50%");
    expect(marks({ roti: [0, 0, 0, 0, 5] }).meter).toBe("100%");
  });

  it("counts heads up to twenty", () => {
    expect(marks({ people: 64 }).heads).toBe("20/20");
  });
});
