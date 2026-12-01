// @vitest-environment node
import { describe, expect, it } from "vitest";
import { generateQuizPrompts } from "@/lib/ai-prompts/quiz";

/**
 * Quiz's copyable prompts: practice questions on a topic and a short team
 * round, each with a "[topic]" for the person to fill in, the own-words
 * rules, and no workspace data at all.
 */

describe("generateQuizPrompts", () => {
  it("gives the practice-questions and team-round prompts", () => {
    const prompts = generateQuizPrompts();
    expect(prompts.map((p) => p.id)).toEqual(["quiz-practice-questions", "quiz-team-round"]);
    for (const p of prompts) {
      expect(p.title.length).toBeGreaterThan(5);
      expect(p.prompt).toContain("[topic");
      expect(p.prompt).toContain("own words");
      expect(p.prompt).toContain("Scrum Guide");
    }
  });

  it("numbers each prompt's steps in order and carries no data block", () => {
    for (const p of generateQuizPrompts()) {
      const steps = Array.from(p.prompt.matchAll(/^(\d+)\. /gm)).map((m) => Number(m[1]));
      expect(steps).toEqual(steps.map((_, i) => i + 1));
      expect(p.prompt).not.toContain("<user_content>");
    }
  });
});
