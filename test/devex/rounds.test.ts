import { describe, expect, it } from "vitest";
import { generateDevexPrompts } from "@/lib/ai-prompts/devex-survey";
import { devexChangeText, readDevexSurvey } from "@/lib/devex/rounds";
import type { DevexResponse } from "@/lib/stores/workspace-types";

const round = (date: string, flow: number[], load: number[] = flow.map(() => 3)): DevexResponse[] =>
  flow.map((flowState, i) => ({
    id: `${date}-${i}`,
    respondent: "",
    date,
    flowState,
    feedbackLoops: 3,
    cognitiveLoad: load[i],
  }));

describe("readDevexSurvey", () => {
  it("reads the latest round, not every answer ever given", () => {
    const r = readDevexSurvey([
      ...round("2026-03-02", [1, 2, 1, 2, 2]),
      ...round("2026-06-01", [2, 2, 1, 2, 1]),
      ...round("2026-09-01", [4, 4, 5, 4, 4]),
    ])!;
    expect(r.rounds).toHaveLength(3);
    expect(r.latest.averages.flowState).toBeCloseTo(4.2);
    expect(r.changes?.flowState.reading).toBe("better");
    expect(devexChangeText(r, "flowState")).toBe("Better than 1.6 last round");
  });

  it("a rise in cognitive load is worse", () => {
    const r = readDevexSurvey([
      ...round("2026-06-01", [3, 3, 3, 3, 3], [2, 2, 1, 2, 2]),
      ...round("2026-09-01", [3, 3, 3, 3, 3], [4, 5, 4, 4, 4]),
    ])!;
    expect(devexChangeText(r, "cognitiveLoad")).toBe("Worse than 1.8 last round");
    expect(devexChangeText(r, "flowState")).toBe("3.0 last round, no clear change");
  });

  it("does not call half a point on five mixed answers a change", () => {
    const r = readDevexSurvey([
      ...round("2026-06-01", [2, 3, 4, 3, 2]),
      ...round("2026-09-01", [3, 4, 4, 2, 4]),
    ])!;
    expect(r.changes?.flowState.by).toBeCloseTo(0.6);
    expect(r.changes?.flowState.reading).toBe("unclear");
  });

  it("says when a round has too few answers", () => {
    const r = readDevexSurvey([
      ...round("2026-06-01", [1, 1, 1]),
      ...round("2026-09-01", [5, 5, 5, 5, 5]),
    ])!;
    expect(devexChangeText(r, "flowState")).toBe("1.0 last round, too few answers to compare");
  });

  it("splits by a ten-day gap, and by the month when answers trickle in", () => {
    const days = (n: number, step: number) =>
      Array.from({ length: n }, (_, i) =>
        new Date(Date.UTC(2026, 0, 1 + i * step)).toISOString().slice(0, 10)
      ).flatMap((d) => round(d, [3]));
    expect(readDevexSurvey(days(3, 9))!.rounds).toHaveLength(1);
    expect(readDevexSurvey(days(3, 10))!.rounds).toHaveLength(3);
    expect(readDevexSurvey(days(62, 1))!.rounds.map((r) => r.answers)).toEqual([31, 31]);
  });

  it("leaves out answers without a real date, and has nothing to say without any", () => {
    expect(readDevexSurvey(round("", [3]))).toBeNull();
    const r = readDevexSurvey(round("2026-09-01", [3]))!;
    expect(r.changes).toBeNull();
    expect(devexChangeText(r, "flowState")).toBe("First round");
  });
});

describe("the DevEx prompts", () => {
  it("counts one answer as one answer", () => {
    const prompt = (n: number) => {
      const responses = round(
        "2026-09-01",
        Array.from({ length: n }, () => 4)
      );
      const averages = { avgFlow: 4, avgFeedback: 3, avgCognitive: 3 };
      const reading = readDevexSurvey(responses);
      return generateDevexPrompts({ responses, ...averages, reading })[0].prompt;
    };
    expect(prompt(1)).toContain("Latest round (2026-09-01 to 2026-09-01, 1 answer):");
    expect(prompt(2)).toContain("2 answers):");
  });
});
