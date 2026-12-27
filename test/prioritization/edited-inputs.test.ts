import { describe, expect, it } from "vitest";
import { editedInputs } from "@/lib/prioritization/edited-inputs";
import type { Values } from "@/lib/prioritization/methods";

describe("editedInputs", () => {
  const rice: Values = { reach: 100, reachPeriod: "quarter", impact: 1, confidence: 80, effort: 2 };

  it("saves a reach with the period it was typed beside, whatever another tab picked since", () => {
    const now: Values = { ...rice, reachPeriod: "month", effort: 5 };
    expect(editedInputs(now, rice, { ...rice, reach: 900 })).toEqual({
      ...rice,
      reach: 900,
      effort: 5,
    });
  });

  it("keeps another tab's reach and period when this form changed neither", () => {
    const now: Values = { ...rice, reach: 40, reachPeriod: "week" };
    expect(editedInputs(now, rice, { ...rice, effort: 7 })).toEqual({ ...now, effort: 7 });
  });

  it("saves a moved date with the profile it belongs to", () => {
    const cod: Values = {
      perWeekUsd: 100,
      durationWeeks: 4,
      urgency: "fixed_date",
      fixedDate: "2027-02-01",
    };
    const now: Values = { perWeekUsd: 250, durationWeeks: 4, urgency: "standard" };
    expect(editedInputs(now, cod, { ...cod, fixedDate: "2027-03-01" })).toEqual({
      perWeekUsd: 250,
      durationWeeks: 4,
      urgency: "fixed_date",
      fixedDate: "2027-03-01",
    });
  });
});
