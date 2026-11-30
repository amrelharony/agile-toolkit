/**
 * lib/quiz/result.ts: a result holds no player names or member ids, and its
 * Markdown says per question what was right and how many picked each
 * option, with a small poll's picks hidden.
 */

import { describe, expect, it } from "vitest";
import { quizResultMarkdown, type QuizRoundResult } from "@/lib/quiz/result";

const result: QuizRoundResult = {
  gameId: "game1",
  tool: "quiz",
  title: "Scrum *basics*",
  closedAt: "2026-11-30T12:00:00.000Z",
  players: 12,
  questions: [
    {
      prompt: "Who orders the Product Backlog?",
      kind: "single",
      options: ["The Product Owner", "The Scrum Master", "The stakeholders"],
      answer: [0],
      answered: 11,
      right: 8,
      counts: [8, 2, 1],
    },
    {
      prompt: "Put these in order.",
      kind: "order",
      options: ["Planning", "Review"],
      answer: [0, 1],
      answered: 10,
      right: 7,
      counts: [7, 9],
    },
    {
      prompt: "Pair or mob?",
      kind: "poll",
      options: ["Pair", "Mob"],
      answer: [],
      answered: 2,
      right: 0,
      counts: null,
    },
    {
      prompt: "Skipped one",
      kind: "single",
      options: ["a", "b"],
      answer: [1],
      answered: 0,
      right: 0,
      counts: null,
      skipped: true,
    },
  ],
};

describe("QuizRoundResult", () => {
  it("has no field for a player's name or member id", () => {
    const keys = new Set<string>(Object.keys(result));
    for (const q of result.questions) Object.keys(q).forEach((k) => keys.add(k));
    for (const k of [
      "name",
      "names",
      "member",
      "members",
      "memberId",
      "by",
      "playerNames",
      "board",
    ]) {
      expect(keys.has(k)).toBe(false);
    }
  });
});

describe("quizResultMarkdown", () => {
  const md = quizResultMarkdown(result);

  it("heads with the title (escaped), the day in British style, players and questions", () => {
    expect(md.startsWith("# Scrum \\*basics\\*\n")).toBe(true);
    expect(md).toContain("30 Nov 2026. 12 players, 4 questions.");
  });

  it("marks the right answer and how many picked each option", () => {
    expect(md).toContain("## 1. Who orders the Product Backlog?");
    expect(md).toContain("- The Product Owner (right answer, 8 picked it)");
    expect(md).toContain("- The Scrum Master (2 picked it)");
    expect(md).toContain("11 answered, 8 fully right.");
  });

  it("gives an order's places and how many put each there", () => {
    expect(md).toContain("- Planning (place 1, 7 put it there)");
    expect(md).toContain("- Review (place 2, 9 put it there)");
  });

  it("keeps a small poll's picks hidden, and says a skipped question was skipped", () => {
    expect(md).toContain("- Pair\n");
    expect(md).toContain("A poll: 2 answers. Fewer than 3 answered, so the picks stay hidden.");
    expect(md).toContain("## 4. Skipped one\n\nSkipped.");
  });

  it("says 1 player, not 1 players", () => {
    expect(quizResultMarkdown({ ...result, players: 1, questions: [] })).toContain(
      "1 player, 0 questions."
    );
  });
});
