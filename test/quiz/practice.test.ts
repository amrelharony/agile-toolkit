/**
 * lib/quiz/practice.ts: the practice reducer on the local clock (start,
 * answer, time's up, next, finish), the summary, the result it can save
 * and the feedback line.
 */

import { describe, expect, it } from "vitest";
import { gameFromQuestions, type QuizGame } from "@/lib/quiz/game";
import {
  practiceAnswerOf,
  practiceFeedback,
  practiceInit,
  practiceLimit,
  practiceQuestion,
  practiceReducer,
  practiceResult,
  practiceSummary,
  type PracticeAction,
  type PracticeState,
} from "@/lib/quiz/practice";
import { multi, order, poll, single, truefalse } from "./fixtures";

function game(over: Partial<QuizGame> = {}): QuizGame {
  // Options stay in place, so display indexes are bank indexes (order aside).
  const g = gameFromQuestions([single, multi, truefalse, poll], {
    id: "g1",
    title: "Basics",
    seed: 1,
  })!;
  return { ...g, ...over };
}

const run = (s: PracticeState, ...actions: PracticeAction[]) => actions.reduce(practiceReducer, s);

describe("practiceReducer", () => {
  it("starts on the first question with its clock", () => {
    const s = run(practiceInit(game()), { type: "start", now: 1000 });
    expect(s).toMatchObject({ phase: "question", index: 0, openedAt: 1000, answers: [] });
    expect(practiceQuestion(s)?.id).toBe(single.id);
  });

  it("scores an answer, then moves on with next", () => {
    let s = run(
      practiceInit(game()),
      { type: "start", now: 0 },
      { type: "answer", pick: [0], now: 500 }
    );
    expect(s.phase).toBe("answered");
    expect(practiceAnswerOf(s)).toEqual({
      id: single.id,
      pick: [0],
      fraction: 1,
      right: true,
      points: 1000,
    });
    s = run(s, { type: "next", now: 900 });
    expect(s).toMatchObject({ phase: "question", index: 1, openedAt: 900 });
    expect(practiceAnswerOf(s)).toBeNull();
  });

  it("ignores actions that don't fit the phase", () => {
    const ready = practiceInit(game());
    expect(run(ready, { type: "answer", pick: [0], now: 1 })).toBe(ready);
    expect(run(ready, { type: "next", now: 1 })).toBe(ready);
    const q = run(ready, { type: "start", now: 0 });
    expect(run(q, { type: "next", now: 1 })).toBe(q);
    expect(run(q, { type: "start", now: 5 })).toBe(q);
    const answered = run(q, { type: "answer", pick: [1], now: 1 });
    expect(run(answered, { type: "answer", pick: [0], now: 2 })).toBe(answered);
  });

  it("refuses a pick the question can't take", () => {
    const q = run(practiceInit(game()), { type: "start", now: 0 });
    expect(run(q, { type: "answer", pick: [0, 1], now: 1 })).toBe(q);
    expect(run(q, { type: "answer", pick: [7], now: 1 })).toBe(q);
  });

  it("maps a display pick to the stored order before scoring", () => {
    const g = gameFromQuestions([order], { id: "g2", title: "Order", seed: 4 })!;
    const p = g.questions[0];
    const rightShown = p.answer.map((b) => p.order.indexOf(b));
    const s = run(
      practiceInit(g),
      { type: "start", now: 0 },
      { type: "answer", pick: rightShown, now: 1 }
    );
    expect(practiceAnswerOf(s)).toMatchObject({ right: true, pick: order.answer });
  });

  it("is untimed unless the timer is on, and then times out only a question with a limit", () => {
    const untimed = run(practiceInit(game()), { type: "start", now: 0 });
    expect(practiceLimit(untimed)).toBe(0);
    expect(run(untimed, { type: "timeout", now: 99_000 })).toBe(untimed);

    const timed = run(practiceInit(game(), { timed: true }), { type: "start", now: 0 });
    expect(practiceLimit(timed)).toBe(30);
    const out = run(timed, { type: "timeout", now: 30_000 });
    expect(out.phase).toBe("answered");
    expect(practiceAnswerOf(out)).toEqual({
      id: single.id,
      pick: [],
      fraction: 0,
      right: false,
      points: 0,
      timedOut: true,
    });

    const noLimit = game();
    noLimit.questions[0] = { ...noLimit.questions[0], seconds: 0 };
    const s = run(practiceInit(noLimit, { timed: true }), { type: "start", now: 0 });
    expect(run(s, { type: "timeout", now: 1 })).toBe(s);
  });

  it("adds speed points only when timed and the game has speed on", () => {
    const answer = (g: QuizGame, timed: boolean) =>
      practiceAnswerOf(
        run(
          practiceInit(g, { timed }),
          { type: "start", now: 0 },
          { type: "answer", pick: [0], now: 3_000 }
        )
      )!.points;
    expect(answer(game({ speed: true }), true)).toBe(1000 + Math.round(500 * 0.9));
    expect(answer(game({ speed: true }), false)).toBe(1000);
    expect(answer(game({ speed: false }), true)).toBe(1000);
  });

  it("ends after the last question, or early with finish", () => {
    let s = run(practiceInit(game()), { type: "start", now: 0 });
    for (const pick of [[0], [0, 2], [1], [0]]) {
      s = run(s, { type: "answer", pick, now: 1 }, { type: "next", now: 2 });
    }
    expect(s.phase).toBe("done");
    expect(practiceQuestion(s)).toBeNull();
    const early = run(practiceInit(game()), { type: "start", now: 0 }, { type: "finish" });
    expect(early.phase).toBe("done");
    expect(run(early, { type: "finish" })).toBe(early);
  });
});

describe("practiceSummary", () => {
  it("counts graded questions only, and lists the missed ones by id", () => {
    let s = run(practiceInit(game()), { type: "start", now: 0 });
    for (const pick of [[0], [0], [0], [1]]) {
      s = run(s, { type: "answer", pick, now: 1 }, { type: "next", now: 2 });
    }
    // single right; multi half right; true/false wrong; the poll doesn't count.
    expect(practiceSummary(s)).toEqual({
      right: 1,
      of: 3,
      points: 1500,
      missed: [multi.id, truefalse.id],
      left: 0,
    });
  });

  it("says how many questions were never reached", () => {
    const s = run(
      practiceInit(game()),
      { type: "start", now: 0 },
      { type: "answer", pick: [0], now: 1 },
      { type: "finish" }
    );
    expect(practiceSummary(s)).toMatchObject({ right: 1, of: 1, left: 3 });
  });
});

describe("practiceResult", () => {
  it("is a practice result for one player, with no names, and unreached questions skipped", () => {
    const done = run(
      practiceInit(game()),
      { type: "start", now: 0 },
      { type: "answer", pick: [2], now: 1 },
      { type: "next", now: 2 },
      { type: "answer", pick: [0, 2], now: 3 },
      { type: "finish" }
    );
    const r = practiceResult(done, "2026-11-30T12:00:00.000Z");
    expect(r).toMatchObject({ gameId: "g1", tool: "practice", title: "Basics", players: 1 });
    expect(r.questions[0]).toMatchObject({ answered: 1, right: 0, counts: [0, 0, 1] });
    expect(r.questions[1]).toMatchObject({ answered: 1, right: 1, counts: [1, 0, 1, 0] });
    expect(r.questions[2]).toMatchObject({ answered: 0, right: 0, counts: null, skipped: true });
    expect(JSON.stringify(r)).not.toMatch(/"name"/);
  });

  it("counts an order by options put in their right place, and hides a lone poll's pick", () => {
    const g = gameFromQuestions([order, poll], { id: "g3", title: "t", seed: 2 })!;
    const p = g.questions[0];
    // Display pick that puts the stored options in the order 0, 1, 3, 2.
    const pick = [0, 1, 3, 2].map((b) => p.order.indexOf(b));
    const s = run(
      practiceInit(g),
      { type: "start", now: 0 },
      { type: "answer", pick, now: 1 },
      { type: "next", now: 2 },
      { type: "answer", pick: [0], now: 3 },
      { type: "next", now: 4 }
    );
    const r = practiceResult(s, "2026-11-30T12:00:00.000Z");
    expect(r.questions[0].counts).toEqual([1, 1, 0, 0]);
    expect(r.questions[1]).toMatchObject({ kind: "poll", answered: 1, counts: null });
  });
});

describe("practiceFeedback", () => {
  const g = game();
  const [qSingle, qMulti, , qPoll] = g.questions;

  it("says right with the points", () => {
    expect(
      practiceFeedback(qSingle, { id: "x", pick: [0], fraction: 1, right: true, points: 1000 })
    ).toBe("Right. Plus 1,000 points.");
  });

  it("says partly right, not quite and time's up with the right answer", () => {
    expect(
      practiceFeedback(qMulti, { id: "x", pick: [0], fraction: 0.5, right: false, points: 500 })
    ).toBe("Partly right. Plus 500 points. The right answers were A and C.");
    expect(
      practiceFeedback(qSingle, { id: "x", pick: [1], fraction: 0, right: false, points: 0 })
    ).toBe("Not quite. The answer was A, The Product Owner.");
    expect(
      practiceFeedback(qSingle, {
        id: "x",
        pick: [],
        fraction: 0,
        right: false,
        points: 0,
        timedOut: true,
      })
    ).toBe("Time's up. The answer was A, The Product Owner.");
  });

  it("says a poll has no right answer", () => {
    expect(
      practiceFeedback(qPoll, { id: "x", pick: [0], fraction: 0, right: false, points: 0 })
    ).toBe("Thanks. A poll has no right answer.");
  });
});
