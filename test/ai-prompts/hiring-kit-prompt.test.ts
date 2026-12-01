// @vitest-environment node
import { describe, expect, it } from "vitest";
import { generateHiringKitPrompts } from "@/lib/ai-prompts/hiring-kit";
import { buildExample } from "@/app/(tools)/hiring-kit/example";
import type { HiringPlan } from "@/lib/stores/workspace-types";

/**
 * The Hiring Kit's copyable prompts (lib/ai-prompts/hiring-kit): the plan
 * as data inside <user_content>, with its competencies, questions and
 * stages, and never an interviewer's name (planted ones included) or any
 * candidate field.
 */

const [example] = buildExample(new Date("2026-11-30T09:00:00.000Z"));

describe("generateHiringKitPrompts", () => {
  const prompts = generateHiringKitPrompts(example);

  it("reviews fairness, designs a work sample and briefs the interviewers", () => {
    expect(prompts.map((p) => p.title)).toEqual([
      "Review the questions for fairness",
      "Design a work sample for this role",
      "Brief the interviewers",
    ]);
    for (const p of prompts) {
      expect(p.prompt).toContain("<user_content>");
      expect(p.prompt).toContain("Role: Scrum Master, payments team");
      expect(p.prompt).toContain("- Facilitation (weight 3 of 3)");
      expect(p.prompt).toContain(example.questions[0].text);
      expect(p.prompt).toContain("- Panel interview: 60 minutes, 5 questions, 2 interviewers");
    }
  });

  it("says 1 question and 1 interviewer, not 1 questions", () => {
    const one: HiringPlan = {
      ...example,
      stages: [
        { ...example.stages[0], questionIds: [example.questions[0].id], interviewers: ["Sam"] },
      ],
    };
    const [first] = generateHiringKitPrompts(one);
    expect(first.prompt).toContain(
      `- ${example.stages[0].name}: ${example.stages[0].minutes} minutes, 1 question, 1 interviewer`
    );
    expect(first.prompt).not.toContain("1 interviewers");
    for (const p of prompts) {
      expect(p.prompt).not.toMatch(/\b1 (questions|interviewers|minutes)\b/);
    }
  });

  it("holds no interviewer's name, even planted ones", () => {
    const planted: HiringPlan = {
      ...example,
      stages: example.stages.map((s) => ({
        ...s,
        interviewers: ["Zelda Quartermain", "Bartholomew Nkemelu"],
      })),
    };
    for (const p of generateHiringKitPrompts(planted)) {
      expect(p.prompt).not.toContain("Zelda");
      expect(p.prompt).not.toContain("Bartholomew");
      expect(p.prompt).not.toContain("Priya");
      expect(p.prompt).not.toMatch(/candidate'?s? (code|label|note|score)/i);
    }
  });

  it("says when the plan has nothing yet", () => {
    const [first] = generateHiringKitPrompts({
      ...example,
      competencies: [],
      questions: [],
      stages: [],
    });
    expect(first.prompt).toContain("Competencies and questions:\n(none yet)");
    expect(first.prompt).toContain("Interview stages:\n(none yet)");
  });
});
