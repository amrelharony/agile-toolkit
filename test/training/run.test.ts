// @vitest-environment node
/**
 * A training module's run (src/lib/training/run.ts): its steps (only parts
 * with minutes, the activity as the hint), and how a stored run reads back:
 * kept only when it is this page's, with unique, well-formed steps and an
 * index in range.
 */

import { describe, expect, it } from "vitest";
import { FOUR_CS, type TrainingModule } from "@/lib/stores/workspace-types";
import { NO_TRAINING_RUN, moduleSteps, normalizeTrainingRun, runTitle } from "@/lib/training/run";

const trainingModule: TrainingModule = {
  id: "m1",
  title: "The events",
  parts: FOUR_CS.map((c, i) => ({
    c,
    minutes: [5, 0, 30, 10][i],
    activity: c === "practice" ? `Plan a real Sprint. ${"x".repeat(300)}` : `Do ${c}`,
  })),
};

const good = {
  planId: "tplan_a",
  moduleId: "m1",
  run: {
    owner: "/training-planner",
    title: "The events",
    steps: moduleSteps(trainingModule),
    index: 1,
    finished: false,
  },
};

describe("a module's steps", () => {
  it("runs only the parts with minutes, each hint cut to 200", () => {
    const steps = moduleSteps(trainingModule);
    expect(steps.map((s) => s.id)).toEqual(["m1:connections", "m1:practice", "m1:conclusions"]);
    expect(steps.map((s) => s.label)).toEqual(["Connections", "Concrete practice", "Conclusions"]);
    expect(steps.map((s) => s.seconds)).toEqual([300, 1800, 600]);
    expect(steps[1].hint?.length).toBeLessThanOrEqual(200);
    expect(runTitle({ ...trainingModule, title: "  " })).toBe("Training module");
  });
});

describe("a stored run", () => {
  it("keeps a good run", () => {
    expect(normalizeTrainingRun(good)).toEqual(good);
  });

  it.each([
    ["nothing", null],
    ["another page's run", { ...good, run: { ...good.run, owner: "/squad-session" } }],
    [
      "duplicate step ids",
      { ...good, run: { ...good.run, steps: [good.run.steps[0], good.run.steps[0]] } },
    ],
    [
      "seconds under a minute",
      { ...good, run: { ...good.run, steps: [{ ...good.run.steps[0], seconds: 30 }], index: 0 } },
    ],
    [
      "seconds over four hours",
      {
        ...good,
        run: { ...good.run, steps: [{ ...good.run.steps[0], seconds: 14_401 }], index: 0 },
      },
    ],
    [
      "a fractional second",
      { ...good, run: { ...good.run, steps: [{ ...good.run.steps[0], seconds: 90.5 }], index: 0 } },
    ],
    [
      "a long label",
      {
        ...good,
        run: { ...good.run, steps: [{ ...good.run.steps[0], label: "x".repeat(81) }], index: 0 },
      },
    ],
    [
      "a long hint",
      {
        ...good,
        run: { ...good.run, steps: [{ ...good.run.steps[0], hint: "x".repeat(201) }], index: 0 },
      },
    ],
    ["an index out of range", { ...good, run: { ...good.run, index: 3 } }],
    ["a negative index", { ...good, run: { ...good.run, index: -1 } }],
    ["no steps", { ...good, run: { ...good.run, steps: [], index: 0 } }],
    ["no plan", { ...good, planId: "" }],
  ])("reads %s as no run", (_name, raw) => {
    expect(normalizeTrainingRun(raw)).toEqual(NO_TRAINING_RUN);
  });
});
