/** What the sprint review prompt says about points: a sprint nobody committed to didn't promise 0. */
import { describe, expect, it } from "vitest";
import { generateSprintReviewPrompts } from "@/lib/ai-prompts/sprint-review";

const velocityOf = (committed: number, completed: number) => {
  const [summary] = generateSprintReviewPrompts({
    sprintName: "PAY Sprint 2",
    sprintNumber: 0,
    features: [],
    feedbackItems: [],
    checklistItems: [{ label: "Demo data prepared", checked: true }],
    committed,
    completed,
  });
  return summary.prompt.split("## Velocity")[1].split("##")[0].trim();
};

describe("the sprint review prompt's points", () => {
  it("are what was done, and no completion, when no commitment was recorded", () => {
    // It said "Committed: 0 pts | Completed: 0 pts | Completion: 0%" for this sprint.
    expect(velocityOf(0, 10)).toBe("Completed: 10 pts; no commitment was recorded.");
  });

  it("aren't given as 0 when nothing was recorded", () => {
    expect(velocityOf(0, 0)).toBe("No points were recorded.");
  });

  it("are measured against the commitment there is", () => {
    expect(velocityOf(20, 18)).toBe("Committed: 20 pts | Completed: 18 pts | Completion: 90%");
    expect(velocityOf(20, 0)).toBe("Committed: 20 pts | Completed: 0 pts | Completion: 0%");
  });
});
