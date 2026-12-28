/**
 * A number typed in a text box reads the same in every tool: "2,5" is two
 * and a half, "1,200" is twelve hundred and Arabic digits are digits. Most
 * refused all three, and one count of 2,5 was saved as 25.
 */

import { validateVelocities } from "@/app/(tools)/release-planner/velocity-source";
import { validateCounts as validatePyramid } from "@/app/(tools)/test-pyramid/forms";
import { readNumberBox } from "@/components/collab/vote-room/number-answer-form";
import { describe, expect, it } from "vitest";
import { EMPTY_STAGE, validateStage } from "@/app/(tools)/value-stream/form";
import { validateCriterion } from "@/app/(tools)/weighted-decision/criteria-panel";
import { positionError, validateScope } from "@/app/(tools)/hill-chart/form";
import { validateHeadcount } from "@/app/(tools)/icebreaker/sizes";
import { validatePeople } from "@/app/(tools)/liberating-structures/filters";
import { validateCount } from "@/app/(tools)/picker/forms";
import { parseInterest } from "@/app/(tools)/tech-debt/debt-form";
import { validateCounts } from "@/lib/experiments/model";
import { settingsDraft, settingsOf, validateThresholds } from "@/lib/health-dashboard/settings";
import { validateNumberRange } from "@/lib/picker/randomizers";
import { scoreInputError, weightError } from "@/lib/weighted/model";

const values = <T>(v: { ok: true; values: T } | { ok: false; errors: unknown }): T => {
  if (!v.ok) throw new Error(JSON.stringify(v.errors));
  return v.values;
};

describe("a decimal comma", () => {
  it("is the point", () => {
    expect(parseInterest("2,5")).toEqual({ value: 2.5 });
    expect(scoreInputError("7,5")).toBeNull();
    expect(weightError("1,5")).toBeNull();
    const criterion = { name: "Cost", weight: "1,5", low: "", high: "" };
    expect(values(validateCriterion(criterion, [])).weight).toBe(1.5);
    const stage = { ...EMPTY_STAGE, name: "Review", processTime: "0,5", leadTime: "2,5" };
    expect(values(validateStage({ ...stage, completeAccurate: "87,5" }))).toMatchObject({
      processTime: 0.5,
      leadTime: 2.5,
      completeAccurate: 87.5,
    });
  });

  it("is a percentage limit on the Health Dashboard", () => {
    const draft = { ...settingsDraft(settingsOf()), "predictability.green": "80,5" };
    expect(values(validateThresholds(draft)).thresholds.predictability.green).toBe(80.5);
  });

  it("is never taken out of a whole number: 2,5 people are not 25", () => {
    expect(validateHeadcount("2,5").error).toMatch(/whole number/);
    expect(validatePeople("2,5").error).toMatch(/whole number/);
    expect(positionError("2,5")).toMatch(/whole number/);
    const counts = { aVisitors: "2,5", aConversions: "1", bVisitors: "100", bConversions: "1" };
    expect(validateCounts(counts)).toMatchObject({
      errors: { aVisitors: "Enter a whole number." },
    });
  });
});

describe("thousands marks and Arabic digits", () => {
  it("are read in whole-number boxes", () => {
    expect(validatePeople("1,200").value).toBe(1200);
    expect(validateHeadcount("٢٥").value).toBe(25);
    expect(validateCount("١٢", 100)).toEqual({ ok: true, values: 12 });
    expect(validateNumberRange({ min: "١", max: "1,000" } as never)).toMatchObject({ ok: true });
    const scope = { title: "Login", position: "٤٠", storyId: "", epicId: "", note: "" };
    expect(values(validateScope(scope)).position).toBe(40);
    const pyramid = { unit: "1,200", integration: "٣٠٠", e2e: "40", description: "" };
    expect(values(validatePyramid(pyramid))).toEqual({ unit: 1200, integration: 300, e2e: 40 });
    expect(validateVelocities("١٨، ٢٢, 0")).toEqual({ ok: true, values: [18, 22, 0] });
  });

  it("are read in a live number round, up to the most it takes", () => {
    expect(readNumberBox("1,200", 5000)).toBe(1200);
    expect(readNumberBox("1,200", 10)).toBe(1.2);
    expect(readNumberBox("١٢", 100)).toBe(12);
    expect(readNumberBox("١٢٫٥", 100)).toBe(12.5);
  });
});
