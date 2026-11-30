/**
 * lib/quiz/game.ts: a game from a quiz's questions. Only playable questions
 * join; true or false never moves; an order question is never shown in its
 * right order; and picks map between the display and the stored order.
 */

import { describe, expect, it } from "vitest";
import {
  QUIZ_OPTION_LETTERS,
  answerSentence,
  bankPick,
  displayAnswer,
  displayOptions,
  gameFromQuestions,
  isValidPick,
  optionLetter,
  pickMaxOf,
  shownPick,
  shownQuestion,
  type QuizPlayQuestion,
} from "@/lib/quiz/game";
import { QUIZ_CAPS, QUIZ_DEFAULT_BOARD, QUIZ_DEFAULT_SECONDS } from "@/lib/quiz/limits";
import type { QuizItem } from "@/lib/stores/workspace-types";
import { ALL_KINDS, multi, order, poll, single, singles, truefalse } from "./fixtures";

const base = { id: "game1", title: "Scrum basics" };

function play(q: QuizItem, orderOf: number[], seconds = 30): QuizPlayQuestion {
  return { ...q, order: orderOf, seconds };
}

describe("gameFromQuestions", () => {
  it("keeps the questions in order with the defaults", () => {
    const g = gameFromQuestions(ALL_KINDS, { ...base, seed: 1 });
    expect(g).not.toBeNull();
    expect(g!.questions.map((q) => q.id)).toEqual(ALL_KINDS.map((q) => q.id));
    expect(g!).toMatchObject({
      id: "game1",
      title: "Scrum basics",
      speed: false,
      autoReveal: true,
    });
    expect(g!.board).toBe(QUIZ_DEFAULT_BOARD);
  });

  it("refuses unchecked drafts and questions with [brackets]", () => {
    const g = gameFromQuestions(
      [
        { ...single, checked: false, source: "ai" },
        { ...multi, prompt: "Which of [these]?" },
        truefalse,
      ],
      base
    );
    expect(g!.questions.map((q) => q.id)).toEqual([truefalse.id]);
    expect(gameFromQuestions([{ ...single, checked: false }], base)).toBeNull();
    expect(gameFromQuestions([], base)).toBeNull();
  });

  it("plays a repeated id once", () => {
    const g = gameFromQuestions([single, { ...single, prompt: "Again?" }], base);
    expect(g!.questions).toHaveLength(1);
  });

  it("cuts to max, never past the game cap", () => {
    expect(gameFromQuestions(singles(12), { ...base, max: 5 })!.questions).toHaveLength(5);
    expect(gameFromQuestions(singles(QUIZ_CAPS.bankItems), base)!.questions).toHaveLength(
      QUIZ_CAPS.gameItems
    );
    expect(gameFromQuestions(singles(3), { ...base, max: 0 })!.questions).toHaveLength(1);
  });

  it("settles each question's time limit: its own, the quiz's, else the default", () => {
    const g = gameFromQuestions([{ ...single, seconds: 10 }, { ...multi, seconds: 0 }, truefalse], {
      ...base,
      defaultSeconds: 60,
    })!;
    expect(g.questions.map((q) => q.seconds)).toEqual([10, 0, 60]);
    expect(gameFromQuestions([truefalse], base)!.questions[0].seconds).toBe(QUIZ_DEFAULT_SECONDS);
  });

  it("repeats itself from the same seed, and shuffles with a different one", () => {
    const opts = { ...base, shuffleQuestions: true, shuffleOptions: true };
    const a = gameFromQuestions(singles(20), { ...opts, seed: "try again" })!;
    const b = gameFromQuestions(singles(20), { ...opts, seed: "try again" })!;
    expect(b).toEqual(a);
    const orders = new Set(
      Array.from({ length: 6 }, (_, i) =>
        gameFromQuestions(singles(20), { ...opts, seed: i })!
          .questions.map((q) => q.id)
          .join()
      )
    );
    expect(orders.size).toBeGreaterThan(1);
  });

  it("never moves true or false, even with options shuffled", () => {
    for (let seed = 0; seed < 30; seed++) {
      const g = gameFromQuestions([truefalse], { ...base, seed, shuffleOptions: true })!;
      expect(g.questions[0].order).toEqual([0, 1]);
    }
  });

  it("leaves options in place unless asked to shuffle them", () => {
    expect(gameFromQuestions([multi], { ...base, seed: 3 })!.questions[0].order).toEqual([
      0, 1, 2, 3,
    ]);
  });

  it("always shuffles an order question, and never shows it in its right order", () => {
    const twoStep: QuizItem = { ...order, options: ["First", "Second"], answer: [0, 1] };
    const backwards: QuizItem = { ...order, answer: [3, 2, 1, 0] };
    for (let seed = 0; seed < 200; seed++) {
      for (const q of [order, twoStep, backwards]) {
        const p = gameFromQuestions([q], { ...base, seed })!.questions[0];
        expect([...p.order].sort()).toEqual(q.answer.slice().sort());
        expect(p.order).not.toEqual(q.answer);
      }
    }
  });
});

describe("display and bank order", () => {
  // Bank options: 0 Sprint Review, 1 grooming party, 2 Daily Scrum, 3 status.
  const q = play(multi, [2, 0, 3, 1]);

  it("lists the options as players see them", () => {
    expect(displayOptions(q)).toEqual([
      "Daily Scrum",
      "Sprint Review",
      "Status meeting",
      "Backlog grooming party",
    ]);
  });

  it("gives the right answer in display indexes, lowest first", () => {
    expect(displayAnswer(q)).toEqual([0, 1]);
    expect(displayAnswer(play(poll, [1, 0]))).toEqual([]);
  });

  it("keeps an order question's right order in display indexes", () => {
    const o = play(order, [2, 0, 3, 1]);
    // Right order (bank) 0,1,2,3 sits at display 1,3,0,2.
    expect(displayAnswer(o)).toEqual([1, 3, 0, 2]);
  });

  it("maps a pick to bank indexes and back", () => {
    expect(bankPick(q, [1, 0])).toEqual([0, 2]);
    expect(shownPick(q, [0, 2])).toEqual([0, 1]);
    const o = play(order, [2, 0, 3, 1]);
    expect(bankPick(o, [1, 3, 0, 2])).toEqual([0, 1, 2, 3]);
    expect(shownPick(o, [0, 1, 2, 3])).toEqual([1, 3, 0, 2]);
  });

  it("refuses a pick the question can't take", () => {
    expect(bankPick(q, [])).toBeNull();
    expect(bankPick(q, [4])).toBeNull();
    expect(bankPick(q, [0, 0])).toBeNull();
    expect(bankPick(q, [0, 1, 2, 3])).toBeNull(); // a multi takes all but one at most
    expect(bankPick(play(single, [0, 1, 2]), [0, 1])).toBeNull();
    expect(bankPick(play(order, [0, 1, 2, 3]), [0, 1, 2])).toBeNull();
    expect(bankPick(play(poll, [0, 1]), [1])).toEqual([1]);
  });

  it("caps a multi's picks at all but one option", () => {
    expect(pickMaxOf(multi)).toBe(3);
    expect(pickMaxOf(single)).toBe(1);
    expect(pickMaxOf(order)).toBe(4);
    expect(isValidPick(multi, [0, 1, 2])).toBe(true);
    expect(isValidPick(multi, [0, 1, 2, 3])).toBe(false);
    expect(isValidPick(single, [1.5])).toBe(false);
  });
});

describe("the shown question", () => {
  it("carries the display options, never the answer", () => {
    const shown = shownQuestion(play(multi, [2, 0, 3, 1]), 2, 10);
    expect(shown).toEqual({
      id: multi.id,
      n: 2,
      of: 10,
      kind: "multi",
      prompt: multi.prompt,
      options: ["Daily Scrum", "Sprint Review", "Status meeting", "Backlog grooming party"],
      pickMax: 3,
    });
    expect(shown).not.toHaveProperty("answer");
    expect(shownQuestion(play(single, [0, 1, 2]), 1, 1)).not.toHaveProperty("pickMax");
  });

  it("letters options A to F", () => {
    expect(QUIZ_OPTION_LETTERS).toEqual(["A", "B", "C", "D", "E", "F"]);
    expect(optionLetter(0)).toBe("A");
    expect(optionLetter(5)).toBe("F");
  });

  it("says the right answer by its display letters", () => {
    expect(answerSentence(play(single, [2, 0, 1]))).toBe("The answer was B, The Product Owner.");
    expect(answerSentence(play(multi, [2, 0, 3, 1]))).toBe("The right answers were A and B.");
    expect(answerSentence(play(order, [2, 0, 3, 1]))).toBe("The right order is B, D, A and C.");
    expect(answerSentence(play(poll, [0, 1]))).toBe("");
  });
});
