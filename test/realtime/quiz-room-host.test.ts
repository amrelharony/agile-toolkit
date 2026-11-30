import { describe, expect, it } from "vitest";
import {
  QUIZ_MAX_SENDERS,
  addSeconds,
  answeredIds,
  applyAnswer,
  boardRows,
  closeQuestion,
  currentQuestion,
  dropPlayer,
  emptyQuiz,
  finishGame,
  openBoard,
  openQuestion,
  quizResult,
  quizView,
  revealQuestion,
  skipQuestion,
  startGame,
  timeIsUp,
  type HostQuiz,
  type QuizAnswerContext,
} from "@/lib/realtime/quiz-room/host";
import { QUIZ_ROOM_LIMITS } from "@/lib/realtime/quiz-room/protocol";
import { displayAnswer, gameFromQuestions, type QuizGame } from "@/lib/quiz/game";
import type { QuizItem } from "@/lib/stores/workspace-types";
import { multi, order, poll, single, singles, truefalse } from "../quiz/fixtures";

/**
 * The quiz host's rules, driven without a channel: every move and every
 * refusal, the grace after time's up, late joins, kicks, the poll floor,
 * and a result that holds no player names and no member ids.
 */

const NOW = 1_800_000_000_000;
const ids = (n: number) => ({
  game: "game_0000000",
  questions: Array.from({ length: n }, (_, i) => `q${String(i).padStart(11, "0")}`),
});
const SECRET_A = "secretA_0123456789abc";
const SECRET_B = "secretB_0123456789abc";
const ALEX = "alex_00000000000";
const BO = "bobby_0000000000";
const CY = "cyrus_0000000000";
const HOST = "host_00000000000";

function game(
  questions: QuizItem[],
  over: Partial<Parameters<typeof gameFromQuestions>[1]> = {}
): QuizGame {
  return gameFromQuestions(questions, {
    id: "tool-game-1",
    title: "Scrum basics",
    seed: 7,
    defaultSeconds: 30,
    ...over,
  })!;
}

function started(questions: QuizItem[] = [single, multi, truefalse, order, poll], over = {}) {
  const g = game(questions, over);
  return startGame(emptyQuiz(), g, ids(g.questions.length), NOW);
}

const everyone = new Set([HOST, ALEX, BO, CY]);
let iid = 0;
function ctx(h: HostQuiz, by: string, pick: number[], over: Partial<QuizAnswerContext> = {}) {
  iid += 1;
  return {
    by,
    iid: `iid_${String(iid).padStart(8, "0")}`,
    intent: { t: "answer" as const, q: h.questionIds[h.index], pick },
    secret: by === BO ? SECRET_B : `${by.slice(0, 5)}_0123456789abcdefg`,
    name: { [ALEX]: "Alex Ng", [BO]: "Bo Li", [CY]: "Alex Ng" }[by] ?? null,
    now: NOW + 5_000,
    admitted: everyone,
    ...over,
  };
}

/** The display pick that is right for the question on screen. */
const rightPick = (h: HostQuiz) => displayAnswer(currentQuestion(h)!);

function answer(h: HostQuiz, by: string, pick: number[], over: Partial<QuizAnswerContext> = {}) {
  const res = applyAnswer(h, ctx(h, by, pick, over));
  return res;
}

describe("starting a game", () => {
  it("takes a snapshot with wire ids and opens the first question with its timer", () => {
    const h = started();
    expect(h.phase).toBe("question");
    expect(h.index).toBe(0);
    expect(h.gameId).toBe("game_0000000");
    expect(h.timer).toMatchObject({ totalSeconds: 30, endsAt: NOW + 30_000 });
    const view = quizView(h, 3);
    expect(view.question).toMatchObject({ id: h.questionIds[0], n: 1, of: 5 });
    expect(view.game).toMatchObject({
      id: "game_0000000",
      title: "Scrum basics",
      of: 5,
      board: "end",
    });
    // The answer never rides in the question.
    expect(Object.keys(view.question!).sort()).toEqual([
      "id",
      "kind",
      "n",
      "of",
      "options",
      "prompt",
    ]);
  });

  it("shares the host's texts cleanly, drops a question with nothing left, and refuses mid-game", () => {
    const hidden: QuizItem = { ...single, id: "qq_hidden01", prompt: "‮‮", options: ["A", "B"] };
    const messy: QuizItem = {
      ...single,
      id: "qq_messy001",
      prompt: "Who  orders\nthe backlog?‏",
      options: ["The PO", "The SM‪"],
    };
    const h = startGame(emptyQuiz(), game([hidden, messy]), ids(2), NOW);
    expect(h.game!.questions).toHaveLength(1);
    expect(h.game!.questions[0].prompt).toBe("Who orders the backlog?");
    expect(h.game!.questions[0].options).toContain("The SM");
    expect(startGame(h, game([single]), ids(1), NOW)).toBe(h);
    expect(startGame(emptyQuiz(), game([single]), { game: "bad", questions: ["x"] }, NOW)).toEqual(
      emptyQuiz()
    );
  });

  it("gives a question with no time limit no timer", () => {
    const h = started([single], { defaultSeconds: 0 });
    expect(h.timer).toBeNull();
    expect(addSeconds(h, 10, NOW)).toBe(h);
    expect(timeIsUp(h, NOW + 999_999)).toBe(false);
  });
});

describe("answers", () => {
  it("takes the first answer, names the player from presence, and keeps names apart", () => {
    let h = started();
    const a = answer(h, ALEX, [0]);
    expect("ack" in a).toBe(true);
    h = a.quiz;
    const c = answer(h, CY, [1]);
    h = c.quiz;
    expect(Array.from(h.players.values()).map((p) => p.name)).toEqual(["Alex Ng", "Alex Ng (2)"]);
    expect(answeredIds(h)).toEqual(new Set([ALEX, CY]));
    expect(quizView(h, 3).answered).toBe(2);
  });

  it("refuses a second answer, a bad pick, another question and a resend applied twice", () => {
    let h = started();
    const first = ctx(h, ALEX, [0]);
    h = applyAnswer(h, first).quiz;
    expect(applyAnswer(h, first)).toEqual({ quiz: h, duplicate: true });
    expect(answer(h, ALEX, [1])).toMatchObject({ nack: { why: "already" } });
    expect(answer(h, BO, [7])).toMatchObject({ nack: { why: "bad-answer" } });
    expect(answer(h, BO, [0, 1])).toMatchObject({ nack: { why: "bad-answer" } });
    expect(
      answer(h, BO, [0], { intent: { t: "answer", q: "q99999999999", pick: [0] } })
    ).toMatchObject({ nack: { why: "closed" } });
  });

  it("takes answers until the timer's end plus the grace, then calls them late", () => {
    const h = started();
    const endsAt = h.timer!.endsAt!;
    expect(answer(h, ALEX, [0], { now: endsAt + QUIZ_ROOM_LIMITS.graceMs })).toHaveProperty("ack");
    expect(timeIsUp(h, endsAt + QUIZ_ROOM_LIMITS.graceMs)).toBe(false);
    expect(timeIsUp(h, endsAt + QUIZ_ROOM_LIMITS.graceMs + 1)).toBe(true);
    expect(answer(h, BO, [0], { now: endsAt + QUIZ_ROOM_LIMITS.graceMs + 1 })).toMatchObject({
      nack: { why: "late" },
    });
    // Once the host closed it, an answer to it is late; to anything else, closed.
    const shut = closeQuestion(h);
    expect(shut.timer).toBeNull();
    expect(answer(shut, BO, [0])).toMatchObject({ nack: { why: "late" } });
  });

  it("refuses a member without a seat, a removed one, and an id tied to another tab", () => {
    let h = started();
    expect(answer(h, ALEX, [0], { admitted: new Set([HOST]) })).toMatchObject({
      nack: { why: "not-admitted" },
    });
    expect(answer(h, ALEX, [0], { removed: new Set([ALEX]) })).toMatchObject({
      nack: { why: "not-admitted" },
    });
    h = answer(h, BO, [0]).quiz;
    // Someone else's tab, under Bo's id: refused before anything about the answer is looked at.
    expect(answer(h, BO, [9], { secret: SECRET_A })).toMatchObject({ nack: { why: "not-yours" } });
    // The grab works the other way too: the first secret takes the id.
    const grabbed = answer(started(), ALEX, [0], { secret: SECRET_B }).quiz;
    expect(answer(grabbed, ALEX, [0])).toMatchObject({ nack: { why: "not-yours" } });
  });

  it("refuses a new player once the board is full, and a sender past the tie cap", () => {
    const h0 = started();
    const players = new Map(
      Array.from({ length: QUIZ_ROOM_LIMITS.maxPlayers }, (_, i) => {
        const id = `p${String(i).padStart(15, "0")}`;
        return [id, { id, name: `P${i}`, points: 0, right: 0, gain: 0 }];
      })
    );
    const full = { ...h0, players };
    expect(answer(full, ALEX, [0])).toMatchObject({ nack: { why: "full" } });
    const senders = new Map(
      Array.from({ length: QUIZ_MAX_SENDERS }, (_, i) => [`s${String(i).padStart(15, "0")}`, "x"])
    );
    expect(answer({ ...h0, senders }, ALEX, [0])).toMatchObject({ nack: { why: "full" } });
  });

  it("lets a late joiner answer the open question; what they missed scores nothing", () => {
    let h = started([single, single, single].map((q, i) => ({ ...q, id: `qq_late00${i}` })));
    h = answer(h, ALEX, rightPick(h)).quiz;
    h = revealQuestion(h);
    h = openQuestion(h, NOW + 40_000);
    h = answer(h, BO, rightPick(h), { now: NOW + 41_000 }).quiz;
    h = answer(h, ALEX, rightPick(h), { now: NOW + 41_000 }).quiz;
    h = revealQuestion(h);
    const rows = boardRows(h);
    expect(rows.find((r) => r.id === ALEX)!.points).toBe(2000);
    expect(rows.find((r) => r.id === BO)!.points).toBe(1000);
  });
});

describe("revealing and scoring", () => {
  it("scores single questions, sets gains, and counts picks per option", () => {
    let h = started([single]);
    const right = rightPick(h)[0];
    const wrong = (right + 1) % 3;
    h = answer(h, ALEX, [right]).quiz;
    h = answer(h, BO, [wrong]).quiz;
    h = revealQuestion(h);
    expect(h.phase).toBe("reveal");
    expect(h.reveal).toMatchObject({ correct: [right], answered: 2, right: 1 });
    expect(h.reveal!.counts![right]).toBe(1);
    expect(h.reveal!.counts![wrong]).toBe(1);
    expect(h.reveal!.explain).toBe(single.explain);
    const rows = boardRows(h);
    expect(rows[0]).toMatchObject({ id: ALEX, points: 1000, gain: 1000, rank: 1 });
    expect(rows[1]).toMatchObject({ id: BO, points: 0, gain: 0, rank: 2 });
  });

  it("adds speed points only with speed on and a time limit, from the host's own clock", () => {
    let h = started([single], { speed: true });
    h = answer(h, ALEX, rightPick(h), { now: NOW + 15_000 }).quiz;
    h = revealQuestion(h);
    expect(boardRows(h)[0].points).toBe(1000 + 250);
    let off = started([single], { speed: true, defaultSeconds: 0 });
    off = answer(off, ALEX, rightPick(off), { now: NOW + 1 }).quiz;
    expect(boardRows(revealQuestion(off))[0].points).toBe(1000);
  });

  it("gives partial credit on multi and order, and counts an order's right places", () => {
    let h = started([multi]);
    const [a] = rightPick(h);
    h = answer(h, ALEX, [a]).quiz;
    h = revealQuestion(h);
    expect(boardRows(h)[0].points).toBe(500);
    expect(h.reveal!.right).toBe(0);

    let o = started([order]);
    const correct = rightPick(o);
    const swapped = [correct[1], correct[0], correct[2], correct[3]];
    o = answer(o, ALEX, correct).quiz;
    o = answer(o, BO, swapped).quiz;
    o = revealQuestion(o);
    expect(o.reveal!.right).toBe(1);
    expect(o.reveal!.counts![correct[0]]).toBe(1);
    expect(o.reveal!.counts![correct[2]]).toBe(2);
    expect(boardRows(o).find((r) => r.id === BO)!.points).toBe(500);
  });

  it("keeps a small poll's picks hidden, and shows them from three answers", () => {
    let p = started([poll]);
    p = answer(p, ALEX, [0]).quiz;
    p = answer(p, BO, [1]).quiz;
    const small = revealQuestion(p);
    expect(small.reveal).toMatchObject({ correct: [], counts: null, answered: 2, right: 0 });
    expect(small.results[0].counts).toBeNull();
    const big = revealQuestion(answer(p, CY, [0]).quiz);
    expect(big.reveal!.counts).not.toBeNull();
    expect(boardRows(big).every((r) => r.points === 0)).toBe(true);
  });

  it("keeps the result's options and counts in bank order, whatever the players saw", () => {
    const shuffled = started([{ ...single, options: ["A one", "B two", "C three", "D four"] }], {
      shuffleOptions: true,
      seed: 3,
    });
    const q = currentQuestion(shuffled)!;
    let h = shuffled;
    // Everyone picks what they see first.
    h = answer(h, ALEX, [0]).quiz;
    h = answer(h, BO, [0]).quiz;
    h = revealQuestion(h);
    const r = h.results[0];
    expect(r.options).toEqual(["A one", "B two", "C three", "D four"]);
    expect(r.answer).toEqual([0]);
    expect(r.counts![q.order[0]]).toBe(2);
  });

  it("closes an open question on the way to the reveal, and refuses a second reveal", () => {
    const h = revealQuestion(started());
    expect(h.timer).toBeNull();
    expect(revealQuestion(h)).toBe(h);
    expect(closeQuestion(h)).toBe(h);
  });
});

describe("moving on", () => {
  it("opens the next question only after a reveal or the board, and not past the last", () => {
    let h = started([single, truefalse]);
    expect(openQuestion(h, NOW)).toBe(h);
    h = revealQuestion(h);
    h = openQuestion(h, NOW + 60_000);
    expect(h).toMatchObject({ phase: "question", index: 1, openedAt: NOW + 60_000 });
    expect(h.answers.size).toBe(0);
    h = revealQuestion(h);
    expect(openQuestion(h, NOW)).toBe(h);
    h = finishGame(h, NOW + 120_000);
    expect(h).toMatchObject({ phase: "done", endedAt: NOW + 120_000 });
  });

  it("skips with no scores, then opens the next one, or ends the game after the last", () => {
    let h = started([single, truefalse]);
    h = answer(h, ALEX, rightPick(h)).quiz;
    h = skipQuestion(h, NOW + 10_000);
    expect(h).toMatchObject({ phase: "question", index: 1 });
    expect(h.results[0]).toMatchObject({ skipped: true, right: 0, counts: null });
    expect(boardRows(h)[0].points).toBe(0);
    h = skipQuestion(closeQuestion(h), NOW + 20_000);
    expect(h).toMatchObject({ phase: "done", endedAt: NOW + 20_000 });
    expect(h.results).toHaveLength(2);
    expect(skipQuestion(revealQuestion(started()), NOW)).toMatchObject({ phase: "reveal" });
  });

  it("shows the board after a reveal only when the game shows it after each question", () => {
    const each = revealQuestion(started([single, truefalse], { board: "each" }));
    const onBoard = openBoard(each);
    expect(onBoard.phase).toBe("board");
    expect(quizView(onBoard, 2).board).toEqual(boardRows(onBoard));
    expect(quizView(each, 2).board).toBeNull();
    const end = revealQuestion(started([single, truefalse], { board: "end" }));
    expect(openBoard(end)).toBe(end);
    expect(quizView(finishGame(end, NOW), 2).board).not.toBeNull();
    const never = finishGame(revealQuestion(started([single], { board: "never" })), NOW);
    expect(quizView(never, 2).board).toBeNull();
  });

  it("counts a question still open at the end as skipped", () => {
    let h = started([single, truefalse]);
    h = answer(h, ALEX, rightPick(h)).quiz;
    h = finishGame(h, NOW + 5_000);
    expect(h.results).toEqual([expect.objectContaining({ skipped: true })]);
    expect(finishGame(h, NOW + 9_000)).toBe(h);
    expect(finishGame(emptyQuiz(), NOW)).toEqual(emptyQuiz());
  });

  it("adds time to an open, timed question only", () => {
    const h = started();
    const more = addSeconds(h, 10, NOW + 5_000);
    expect(more.timer!.endsAt).toBe(NOW + 40_000);
    expect(addSeconds(closeQuestion(h), 10, NOW)).toEqual(closeQuestion(h));
  });

  it("starts again from nothing after a finished game, keeping who is tied to which tab", () => {
    let h = started([single]);
    h = answer(h, ALEX, rightPick(h)).quiz;
    h = finishGame(revealQuestion(h), NOW + 60_000);
    const again = startGame(h, game([truefalse]), ids(1), NOW + 100_000);
    expect(again.players.size).toBe(0);
    expect(again.results).toEqual([]);
    expect(again.endedAt).toBeNull();
    expect(again.senders).toBe(h.senders);
    expect(answer(again, ALEX, [0], { secret: SECRET_B })).toMatchObject({
      nack: { why: "not-yours" },
    });
  });
});

describe("kicks, the view and the result", () => {
  it("takes a removed player off the board and out of the question on screen", () => {
    let h = started();
    h = answer(h, ALEX, [0]).quiz;
    h = answer(h, BO, [0]).quiz;
    const after = dropPlayer(h, BO);
    expect(Array.from(after.players.keys())).toEqual([ALEX]);
    expect(answeredIds(after)).toEqual(new Set([ALEX]));
    expect(after.senders!.has(BO)).toBe(true);
    expect(dropPlayer(after, BO)).toBe(after);
  });

  it("shares counts only: no picks, and who answered stays on the host", () => {
    let h = started();
    h = answer(h, ALEX, [0]).quiz;
    const view = quizView(h, 3);
    expect(view).toMatchObject({ here: 3, answered: 1, reveal: null, board: null });
    expect(JSON.stringify(view)).not.toContain(ALEX);
    expect(JSON.stringify(view)).not.toContain("Alex");
    expect(quizView(h, 999).here).toBe(QUIZ_ROOM_LIMITS.maxPlayers);
  });

  it("makes a result with no player names and no member ids", () => {
    let h = started([single, poll]);
    h = answer(h, ALEX, rightPick(h)).quiz;
    h = answer(h, CY, [0]).quiz;
    h = revealQuestion(h);
    h = openQuestion(h, NOW + 50_000);
    h = answer(h, BO, [0], { now: NOW + 51_000 }).quiz;
    h = finishGame(revealQuestion(h), NOW + 90_000);
    expect(quizResult(emptyQuiz(), "quiz", "2026-11-30T10:00:00.000Z")).toBeNull();
    const r = quizResult(h, "quiz", "2026-11-30T10:00:00.000Z")!;
    expect(r).toMatchObject({
      gameId: "tool-game-1",
      tool: "quiz",
      title: "Scrum basics",
      players: 3,
    });
    expect(r.questions.map((q) => q.answered)).toEqual([2, 1]);
    const text = JSON.stringify(r);
    for (const planted of [ALEX, BO, CY, "Alex Ng", "Bo Li", HOST, "iid_", "q0000"]) {
      expect(text).not.toContain(planted);
    }
  });

  it("dates the result when the game ended, not when it is saved", () => {
    let h = started([single, truefalse]);
    h = answer(h, ALEX, rightPick(h)).quiz;
    h = revealQuestion(h);
    // Mid-game, the caller's time stands in.
    expect(quizResult(h, "quiz", "2026-11-30T23:55:00.000Z")!.closedAt).toBe(
      "2026-11-30T23:55:00.000Z"
    );
    const ended = finishGame(h, NOW + 70_000);
    // Saved the next day: still the time it finished.
    expect(quizResult(ended, "quiz", "2026-12-01T00:10:00.000Z")!.closedAt).toBe(
      new Date(NOW + 70_000).toISOString()
    );
    const skippedOut = skipQuestion(openQuestion(h, NOW + 80_000), NOW + 95_000);
    expect(skippedOut.phase).toBe("done");
    expect(quizResult(skippedOut, "quiz", "2026-12-01T00:10:00.000Z")!.closedAt).toBe(
      new Date(NOW + 95_000).toISOString()
    );
  });

  it("starts from an empty lobby", () => {
    expect(quizView(emptyQuiz(), 0)).toEqual({
      game: null,
      phase: "lobby",
      question: null,
      timer: null,
      here: 0,
      answered: 0,
      reveal: null,
      board: null,
    });
  });
});

describe("many singles", () => {
  it("plays every question of a long game", () => {
    let h = started(singles(12));
    for (let i = 0; i < 12; i++) {
      h = revealQuestion(answer(h, ALEX, rightPick(h), { now: (h.openedAt ?? NOW) + 1 }).quiz);
      if (i < 11) h = openQuestion(h, NOW + (i + 1) * 60_000);
    }
    h = finishGame(h, NOW + 13 * 60_000);
    expect(boardRows(h)[0].points).toBe(12_000);
    expect(quizResult(h, "quiz", "2026-11-30T10:00:00.000Z")!.questions).toHaveLength(12);
  });
});
