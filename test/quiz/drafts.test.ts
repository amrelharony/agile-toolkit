/**
 * lib/quiz/drafts.ts: drafts arrive unchecked with their source, repeats and
 * bad drafts are dropped, nothing goes past the quiz's room, Undo takes back
 * exactly what was added, and the no-AI template can't play until its
 * brackets are filled in.
 */

import { describe, expect, it } from "vitest";
import { isPlayable, playableQuestions, questionProblems } from "@/lib/quiz/bank";
import {
  QUIZ_DRAFT_MAX,
  addDraftQuestions,
  draftQuestionsFor,
  quizDraftTemplate,
  removeDraftQuestions,
  type DraftedQuestion,
} from "@/lib/quiz/drafts";
import { gameFromQuestions } from "@/lib/quiz/game";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import { bank, single, singles } from "./fixtures";

const drafted = (prompt: string, over: Partial<DraftedQuestion> = {}): DraftedQuestion => ({
  kind: "single",
  prompt,
  options: ["Yes", "No"],
  answer: [0],
  ...over,
});

describe("QUIZ_DRAFT_MAX", () => {
  it("caps a draft's topic, count and the questions sent with it", () => {
    expect(QUIZ_DRAFT_MAX).toEqual({ topic: 200, count: 10, existing: 40 });
  });
});

describe("draftQuestionsFor", () => {
  it("gives drafts new ids, checked: false and their source", () => {
    const out = draftQuestionsFor(bank({ questions: [] }), [
      drafted("Is a Sprint a month or less?"),
    ]);
    expect(out.dropped).toBe(0);
    expect(out.questions).toHaveLength(1);
    const q = out.questions[0];
    expect(q.id).toMatch(/^qq_/);
    expect(q).toMatchObject({
      checked: false,
      source: "ai",
      prompt: "Is a Sprint a month or less?",
    });
    expect(
      draftQuestionsFor(bank(), [drafted("New one?")], { source: "typed" }).questions[0].source
    ).toBe("typed");
  });

  it("refuses drafts from play until they are checked", () => {
    const { questions } = draftQuestionsFor(bank({ questions: [] }), [
      drafted("Ready?"),
      drafted("Set?"),
    ]);
    expect(questions.every((q) => !isPlayable(q))).toBe(true);
    expect(playableQuestions({ questions })).toEqual([]);
    expect(gameFromQuestions(questions, { id: "g", title: "t" })).toBeNull();
    expect(isPlayable({ ...questions[0], checked: true })).toBe(true);
  });

  it("drops repeats of the quiz's questions and of each other, by prompt", () => {
    const out = draftQuestionsFor(bank(), [
      drafted(`  ${single.prompt.toUpperCase()} `),
      drafted("Fresh question?"),
      drafted("fresh   QUESTION?"),
    ]);
    expect(out.questions.map((q) => q.prompt)).toEqual(["Fresh question?"]);
    expect(out.dropped).toBe(2);
    expect(out.noRoom).toBe(0);
  });

  it("drops drafts that aren't well formed", () => {
    const out = draftQuestionsFor(bank({ questions: [] }), [
      drafted("No answer?", { answer: [] }),
      drafted("Same options?", { options: ["Yes", "yes"] }),
      drafted("Poll with an answer?", { kind: "poll" }),
      {
        kind: "single",
        prompt: "Broken",
        options: "a,b",
        answer: [0],
      } as unknown as DraftedQuestion,
      drafted("Good?"),
    ]);
    expect(out.questions.map((q) => q.prompt)).toEqual(["Good?"]);
    expect(out.dropped).toBe(4);
  });

  it("tidies spaces in new drafts and keeps an explanation", () => {
    const out = draftQuestionsFor(bank({ questions: [] }), [
      drafted("  Spaced   out? ", { options: [" Yes ", "No"], explain: "  Because.  " }),
    ]);
    expect(out.questions[0]).toMatchObject({
      prompt: "Spaced out?",
      options: ["Yes", "No"],
      explain: "Because.",
    });
  });

  it("keeps within the quiz's room and says how many didn't fit", () => {
    const nearlyFull = bank({ questions: singles(QUIZ_CAPS.bankItems - 1) });
    const out = draftQuestionsFor(nearlyFull, [
      drafted("One?"),
      drafted("Two?"),
      drafted("Three?"),
    ]);
    expect(out.questions.map((q) => q.prompt)).toEqual(["One?"]);
    expect(out).toMatchObject({ dropped: 2, noRoom: 2 });
  });
});

describe("addDraftQuestions and removeDraftQuestions", () => {
  it("adds accepted drafts at the end, unchecked, and Undo takes exactly them back", () => {
    const b = bank();
    const { questions } = draftQuestionsFor(b, [drafted("Add me?"), drafted("And me?")]);
    const { bank: next, added } = addDraftQuestions(b, [
      { ...questions[0], checked: true },
      questions[1],
    ]);
    expect(added.map((q) => q.prompt)).toEqual(["Add me?", "And me?"]);
    expect(added.every((q) => q.checked === false)).toBe(true);
    expect(next.questions.slice(-2).map((q) => q.id)).toEqual(added.map((q) => q.id));
    expect(removeDraftQuestions(next, added)).toEqual(b);
  });

  it("leaves out a draft that now repeats a question or no longer fits", () => {
    const b = bank();
    const { questions } = draftQuestionsFor(b, [drafted("Late?")]);
    const withSame = {
      ...b,
      questions: [...b.questions, { ...single, id: "qq_typed001", prompt: "late?" }],
    };
    expect(addDraftQuestions(withSame, questions).added).toEqual([]);
    const full = bank({ questions: singles(QUIZ_CAPS.bankItems) });
    const out = addDraftQuestions(full, questions);
    expect(out.added).toEqual([]);
    expect(out.bank).toBe(full);
  });

  it("returns the same quiz when there's nothing to undo", () => {
    const b = bank();
    expect(removeDraftQuestions(b, [{ id: "qq_nothere" }])).toBe(b);
  });
});

describe("quizDraftTemplate", () => {
  it("gives three well-formed questions, cycling the kinds asked for", () => {
    const t = quizDraftTemplate("our Definition of Done", ["single", "order"]);
    expect(t.map((q) => q.kind)).toEqual(["single", "order", "single"]);
    for (const q of t) expect(questionProblems(q)).toEqual([]);
    expect(t[0].prompt).toContain("our Definition of Done");
  });

  it("never repeats a prompt, so the drafts survive the repeat filter", () => {
    for (const kind of ["single", "multi", "truefalse", "order"] as const) {
      const t = quizDraftTemplate("flow", [kind]);
      expect(new Set(t.map((q) => q.prompt)).size).toBe(3);
      expect(
        draftQuestionsFor(bank({ questions: [] }), t, { source: "typed" }).questions
      ).toHaveLength(3);
    }
  });

  it("can't be played, even once checked, until its brackets are filled in", () => {
    const { questions } = draftQuestionsFor(
      bank({ questions: [] }),
      quizDraftTemplate("flow", ["single", "multi", "truefalse"])
    );
    expect(questions.map((q) => isPlayable({ ...q, checked: true }))).toEqual([
      false,
      false,
      false,
    ]);
  });

  it("drafts single questions when no kind (or only a poll) is asked for", () => {
    expect(quizDraftTemplate("flow", []).map((q) => q.kind)).toEqual([
      "single",
      "single",
      "single",
    ]);
    expect(quizDraftTemplate("flow", ["poll"]).map((q) => q.kind)).toEqual([
      "single",
      "single",
      "single",
    ]);
  });

  it("keeps every prompt within its cap at the longest topic", () => {
    for (const kind of ["single", "multi", "truefalse", "order"] as const) {
      for (const q of quizDraftTemplate("w".repeat(QUIZ_DRAFT_MAX.topic), [kind])) {
        expect(q.prompt.length).toBeLessThanOrEqual(QUIZ_CAPS.prompt);
        expect(questionProblems(q)).toEqual([]);
      }
    }
    expect(quizDraftTemplate("  ", ["single"])[0].prompt).toContain("[the topic]");
  });
});
