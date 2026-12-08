// @vitest-environment node
/**
 * The golden test for sm-growth.summary (the assessment engine's summary
 * task, for a Scrum Master's check of themselves): a canned answer reads,
 * a bad one is refused, the fallback answers a self-check, and the prompt
 * reads it as one person's own answers.
 */

import { describe, expect, it } from "vitest";
import { TOOL_AI_BODY_BUDGET } from "@/lib/ai/contract";
import { parseAnswer } from "@/lib/ai/parse-answer";
import { buildTaskSystem, buildTaskUser } from "@/lib/ai/run-task.server";
import { loadInstrument } from "@/lib/assessments/catalog";
import { ASSESSMENT_NEXT_TOOLS } from "@/lib/assessments/next-tools";
import { scoreRound } from "@/lib/assessments/score";
import {
  ASSESSMENT_SUMMARY_MAX,
  assessmentSummaryFallback,
  assessmentSummaryInputFor,
} from "@/lib/assessments/summary";
import { jsonBytes } from "@/lib/utils/json-bytes";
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

  it("reads a real sm-competency check: scores only, focus on its areas, the fallback from its bands", async () => {
    const inst = (await loadInstrument("sm-competency"))!;
    // Events rated low, Helping the Product Owner lowest, the rest Usually.
    const value = (id: string) => (id.startsWith("prod-") ? 1 : id.startsWith("evt-") ? 2 : 3);
    const round = {
      instrumentId: inst.id,
      version: inst.version,
      responses: 1,
      minN: 1,
      counts: Object.fromEntries(
        inst.items.map((i) => {
          const row = [0, 0, 0, 0, 0];
          row[value(i.id) - 1] = 1;
          return [i.id, row];
        })
      ),
    };
    const input = assessmentSummaryInputFor(inst, scoreRound(inst, round), { audience: "self" });
    expect(task.input.safeParse(input).success).toBe(true);
    expect(input.dimensions.map((d) => d.id)).toEqual(inst.dimensions.map((d) => d.id));
    // Scores, bands and the bands' ideas only: no statement text, no name, no note.
    expect(JSON.stringify(input)).not.toContain(inst.items[0].text);
    const out = task.fallback(input);
    expect(task.output.safeParse(out).success).toBe(true);
    expect(out.focus[0].dimensionId).toBe("product");
    const ids = new Set(inst.dimensions.map((d) => d.id));
    for (const f of out.focus) {
      expect(ids.has(f.dimensionId)).toBe(true);
      if (f.toolId) expect(ASSESSMENT_NEXT_TOOLS).toContain(f.toolId);
    }
    const parsed = parseAnswer(
      JSON.stringify({
        summary: "You run events well and could help the Product Owner more.",
        focus: [
          { dimensionId: "product", text: "Pair weekly on the backlog.", toolId: "refinement" },
        ],
        questions: ["Where does the backlog get stuck?"],
      }),
      task.output
    );
    expect(parsed.ok).toBe(true);
  });

  it("fits the largest input in the body budget, in 3-byte text", () => {
    const text = (n: number) => "€".repeat(n);
    const largest = {
      instrumentId: "a".repeat(ASSESSMENT_SUMMARY_MAX.id),
      version: ASSESSMENT_SUMMARY_MAX.version,
      audience: "self" as const,
      responses: 1,
      scale: { min: 1, max: 5 },
      dimensions: Array.from({ length: ASSESSMENT_SUMMARY_MAX.dimensions }, (_, i) => ({
        id: `${"d".repeat(ASSESSMENT_SUMMARY_MAX.id - 3)}${String(i).padStart(3, "0")}`,
        label: text(ASSESSMENT_SUMMARY_MAX.label),
        score: 2.75,
        band: text(ASSESSMENT_SUMMARY_MAX.band),
        next: text(ASSESSMENT_SUMMARY_MAX.next),
        toolId: "retro" as const,
        delta: -1.25,
      })),
      items: Array.from({ length: ASSESSMENT_SUMMARY_MAX.items }, (_, i) => ({
        id: `${"i".repeat(ASSESSMENT_SUMMARY_MAX.id - 3)}${String(i).padStart(3, "0")}`,
        dimensionId: `${"d".repeat(ASSESSMENT_SUMMARY_MAX.id - 3)}000`,
        mean: 2.75,
      })),
      compare: "previous" as const,
    };
    expect(task.input.safeParse(largest).success).toBe(true);
    expect(jsonBytes({ task: task.id, input: largest })).toBeLessThan(TOOL_AI_BODY_BUDGET);
  });

  it("reads the check as one person's own answers", () => {
    const system = buildTaskSystem(task, smGrowthSummaryPrompt);
    expect(system).toContain("Who answered: a Scrum Master, about themselves.");
    const user = buildTaskUser(smGrowthSummaryPrompt, task.input.parse(task.sample));
    expect(user).toContain("Answered by one person, about themselves.");
    expect(user).not.toContain("people;");
  });
});
