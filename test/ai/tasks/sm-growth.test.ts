// @vitest-environment node
/**
 * The golden test for sm-growth.summary (the assessment engine's summary
 * task, for a Scrum Master's check of themselves): a canned answer reads,
 * a bad one is refused, the fallback answers a self-check, and the prompt
 * reads it as one person's own answers.
 */

import { describe, expect, it } from "vitest";
import { parseAnswer } from "@/lib/ai/parse-answer";
import { buildTaskSystem, buildTaskUser } from "@/lib/ai/run-task.server";
import { assessmentSummaryFallback } from "@/lib/assessments/summary";
import { smGrowthSummaryTask } from "@/lib/ai/tasks/sm-growth";
import { smGrowthSummaryPrompt } from "@/lib/ai/tasks/sm-growth.server";
import { smGrowthSummaryFallback, smGrowthSummaryTask as ref } from "@/lib/ai/tasks/sm-growth.lite";

const task = smGrowthSummaryTask;

describe("sm-growth.summary", () => {
  it("is the engine's summary task under Scrum Master Growth's id, on a self-check sample", () => {
    expect(task).toMatchObject({
      id: "sm-growth.summary",
      toolId: "sm-growth",
      tier: "flash",
      effort: "low",
      maxTokens: 4096,
    });
    expect(task.ownerOnly).toBeUndefined();
    expect(ref.fallback).toBe(task.fallback);
    expect(smGrowthSummaryFallback).toBe(assessmentSummaryFallback);
    expect(task.sample).toMatchObject({ audience: "self", responses: 1 });
    expect(task.input.safeParse(task.sample).success).toBe(true);
  });

  it("reads a typical model answer and refuses a broken one", () => {
    const parsed = parseAnswer(
      '{"summary": "Your strongest area is helping others.", "focus": [{"dimensionId": "pace", "text": "Block one quiet hour a day.", "toolId": "retro-actions"}], "questions": ["What drains your week?"]}',
      task.output
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.data.focus[0].toolId).toBe("retro-actions");
    expect(parseAnswer('{"summary": 3, "focus": [], "questions": []}', task.output).ok).toBe(false);
  });

  it("falls back to the engine's summary of a self-check", () => {
    const out = task.fallback(task.input.parse(task.sample));
    expect(task.output.safeParse(out).success).toBe(true);
    expect(out.questions.length).toBeGreaterThan(0);
  });

  it("reads the check as one person's own answers", () => {
    const system = buildTaskSystem(task, smGrowthSummaryPrompt);
    expect(system).toContain("Who answered: a Scrum Master, about themselves.");
    const user = buildTaskUser(smGrowthSummaryPrompt, task.input.parse(task.sample));
    expect(user).toContain("Answered by one person, about themselves.");
    expect(user).not.toContain("people;");
  });
});
