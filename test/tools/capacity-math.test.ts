import { describe, expect, it } from "vitest";
import { appliedDaysOff, effectiveHours, planCapacity } from "@/lib/sprints/capacity";
import { generateCapacityPrompts } from "@/lib/ai-prompts/capacity-planner";

const config = { sprintDays: 10, hoursPerDay: 8, focusFactor: 0.8, ceremonyOverhead: 15 };

describe("capacity maths", () => {
  it("works a person's effective hours out as the planner always has", () => {
    // 9 working days × 80% × 8 h × 0.8 focus × 85% after ceremonies
    expect(effectiveHours({ availability: 80, daysOff: 1 }, config)).toBeCloseTo(39.168, 3);
    expect(effectiveHours({ availability: 100, daysOff: 12 }, config)).toBe(0);
  });

  it("sums the plan and rounds for display", () => {
    const summary = planCapacity({
      members: [
        { id: "m1", name: "Ann", role: "Dev", availability: 80, daysOff: 1 },
        { id: "m2", name: "Bob", role: "QA", availability: 100, daysOff: 0 },
      ],
      config: { ...config, pointsCommitted: "" },
    });
    expect(summary.perMember.map((m) => m.effectiveHours)).toEqual([39.2, 54.4]);
    expect(summary.totalHours).toBe(93.6);
    expect(summary.avgAvailability).toBe(90);
    expect(summary.totalDaysOff).toBe(1);
  });

  it("counts only the days off that fall in a sprint shorter than them", () => {
    // Audit V3 T008: 2 days off in a 1-day sprint take 1 day, and the total says 1.
    const plan = {
      members: [
        { id: "m1", name: "Ana", role: "Dev", availability: 50, daysOff: 2 },
        { id: "m2", name: "Bo", role: "QA", availability: 100, daysOff: 0.5 },
      ],
      config: { ...config, sprintDays: 1, pointsCommitted: "" },
    };
    expect(appliedDaysOff(plan.members[0], plan.config)).toBe(1);
    expect(appliedDaysOff(plan.members[1], plan.config)).toBe(0.5);
    expect(planCapacity(plan).totalDaysOff).toBe(1.5);
    expect(planCapacity(plan).perMember[0].effectiveHours).toBe(0);
    // The AI prompt reads the same days and hours, never negative ones.
    const [prompt] = generateCapacityPrompts(plan);
    expect(prompt.prompt).toContain("| Ana | Dev | 50 | 1 | 0 | — |");
    expect(prompt.prompt).toContain("| Bo | QA | 100 | 0.5 | 2.7 | — |");
    expect(prompt.prompt).toContain("Total Effective Hours: 2.7");
  });
});
