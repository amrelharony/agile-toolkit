// @vitest-environment node
/**
 * The golden test for feedback-studio.summary (the assessment engine's
 * summary task, for feedback about one person from anonymous colleagues):
 * a canned answer reads, a bad one is refused, the fallback answers the
 * sample, and the prompt says who answered without naming anyone and
 * holds nothing the browser didn't send as scores.
 */

import { describe, expect, it } from "vitest";
import { parseAnswer } from "@/lib/ai/parse-answer";
import { buildTaskSystem, buildTaskUser } from "@/lib/ai/run-task.server";
import { assessmentSummaryFallback } from "@/lib/assessments/summary";
import { feedbackStudioSummaryTask } from "@/lib/ai/tasks/feedback-studio";
import { feedbackStudioSummaryPrompt } from "@/lib/ai/tasks/feedback-studio.server";
import {
  feedbackStudioSummaryFallback,
  feedbackStudioSummaryTask as ref,
} from "@/lib/ai/tasks/feedback-studio.lite";

const task = feedbackStudioSummaryTask;

describe("feedback-studio.summary", () => {
  it("is the engine's summary task under Feedback Studio's id", () => {
    expect(task).toMatchObject({
      id: "feedback-studio.summary",
      toolId: "feedback-studio",
      tier: "flash",
      effort: "low",
      maxTokens: 4096,
    });
    expect(task.ownerOnly).toBeUndefined();
    expect(ref.fallback).toBe(task.fallback);
    expect(feedbackStudioSummaryFallback).toBe(assessmentSummaryFallback);
    expect(task.sample).toMatchObject({ audience: "others", responses: 5 });
    expect(task.input.safeParse(task.sample).success).toBe(true);
  });

  it("reads a typical model answer and refuses a broken one", () => {
    const parsed = parseAnswer(
      '{"summary": "Colleagues see clear help; focus is lower.", "focus": [{"dimensionId": "focus", "text": "Name one priority each week."}], "questions": []}',
      task.output
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok)
      expect(parsed.data.focus).toEqual([
        { dimensionId: "focus", text: "Name one priority each week." },
      ]);
    expect(parseAnswer('{"summary": ""}', task.output).ok).toBe(false);
  });

  it("falls back to the engine's summary of the sample", () => {
    const out = task.fallback(task.input.parse(task.sample));
    expect(task.output.safeParse(out).success).toBe(true);
    expect(out.focus.length).toBeGreaterThan(0);
  });

  it("says who answered, never to name anyone, and reads the statements on the server", () => {
    const system = buildTaskSystem(task, feedbackStudioSummaryPrompt);
    expect(system).toContain("Who answered: a person, from anonymous colleagues.");
    expect(system).toContain("Never guess who answered");
    expect(system).toContain("never name anyone");
    const user = buildTaskUser(feedbackStudioSummaryPrompt, task.input.parse(task.sample));
    expect(user).toContain("Answered by 5 people; only the totals are known.");
    expect(user).toContain("People offer help before anyone asks.");
  });
});
