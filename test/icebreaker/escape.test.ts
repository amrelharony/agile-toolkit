// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ESCAPE_LOCK_IDS,
  clueCardsMarkdown,
  cluesByLock,
  dealClues,
  escapeChain,
} from "@/lib/icebreaker/escape-clues";
import {
  ESCAPE_HINTS_PER_LOCK,
  escapeGame,
  escapeHints,
  escapeLockItems,
  escapeResultFrom,
} from "@/lib/icebreaker/escape-locks";
import { questionProblems } from "@/lib/quiz/bank";
import type { QuizRoundResult } from "@/lib/quiz/result";
import { practiceInit, practiceReducer } from "@/lib/quiz/practice";
import { displayAnswer } from "@/lib/quiz/game";

/**
 * Escape the Release (P3.9 B2): the clues dealt so every fragment goes out
 * once, every seat holds some and no seat a whole lock; each lock solved by
 * its clues to exactly its answer; two hints a lock; the game and its
 * result in counts, from the room or from one screen; and the answers kept
 * out of the half a phone loads.
 */

const chain = escapeChain("stuck-release");
const items = escapeLockItems("stuck-release");
const answerOf = (id: string) => {
  const q = items.find((x) => x.id === id)!;
  return q.answer.map((i) => q.options[i]);
};

describe("dealing the clues", () => {
  it.each([2, 3, 4, 5, 6, 7, 8])("deals for %i players", (players) => {
    const seats = dealClues(chain, players);
    expect(seats).toHaveLength(players);
    const all = seats.flat().map((c) => c.n);
    expect(all.sort((a, b) => a - b)).toEqual(chain.fragments.map((_, i) => i + 1));
    for (const seat of seats) {
      expect(seat.length).toBeGreaterThan(0);
      for (const group of cluesByLock(seat)) {
        const ofLock = chain.fragments.filter((f) => f.lock === group.lock.id).length;
        expect(group.clues.length).toBeLessThan(ofLock);
      }
    }
  });

  it("deals nothing outside 2 to 8 players", () => {
    expect(dealClues(chain, 1)).toEqual([]);
    expect(dealClues(chain, 9)).toEqual([]);
  });

  it("prints one clue card a player", () => {
    const md = clueCardsMarkdown(chain, 3);
    expect(md.match(/^## /gm)).toHaveLength(3);
    expect(md).toContain("## The stuck release: player 2");
    expect(md).toContain("No peeking at the other cards.");
  });
});

describe("the locks", () => {
  it("are four playable questions, each answer unique", () => {
    expect(items.map((q) => q.id)).toEqual([...ESCAPE_LOCK_IDS]);
    expect(items.map((q) => q.kind)).toEqual(["order", "single", "single", "single"]);
    for (const q of items) {
      expect(questionProblems(q), q.id).toEqual([]);
      expect(new Set(q.options.map((o) => o.toLowerCase())).size).toBe(q.options.length);
    }
  });

  it("solve from their clues to exactly their answers", () => {
    // Lock 1: every order of the five that fits the clues.
    const names = ["Ana", "Ben", "Chloe", "Dev", "Eli"];
    const perms = (xs: string[]): string[][] =>
      xs.length <= 1
        ? [xs]
        : xs.flatMap((x, i) =>
            perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])
          );
    const fits = perms(names).filter(
      (p) =>
        p[0] === "Ana" &&
        p[4] === "Dev" &&
        p.indexOf("Ben") === p.indexOf("Eli") + 1 &&
        p[1] !== "Chloe"
    );
    expect(fits).toEqual([answerOf("lock-1")]);

    // Lock 2: over the limits, in all (blocked cards count).
    const over = [5 - 3, Math.max(0, 2 - 2), 3 - 2].reduce((a, b) => a + b, 0);
    expect(answerOf("lock-2")).toEqual([String(over)]);

    // Lock 3: the one day work remaining went up.
    const remaining = [40, 34, 37, 30, 22];
    const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
    const grew = days.filter((_, i) => i > 0 && remaining[i] > remaining[i - 1]);
    expect(answerOf("lock-3")).toEqual(grew);

    // The final lock: second speaker's initial, the count, the day's first three letters.
    const code = `${fits[0][1][0]}${over}${grew[0].slice(0, 3).toUpperCase()}`;
    expect(answerOf("lock-4")).toEqual([code]);
  });

  it("has two hints a lock, each its own", () => {
    for (const id of ESCAPE_LOCK_IDS) {
      const hints = escapeHints("stuck-release", id);
      expect(hints).toHaveLength(ESCAPE_HINTS_PER_LOCK);
      expect(new Set(hints).size).toBe(2);
      for (const h of hints) expect(h.length).toBeGreaterThan(10);
    }
  });
});

describe("the game", () => {
  it("plays the locks in order with no clock, no speed and no board, the order lock shuffled", () => {
    const game = escapeGame("stuck-release", { id: "g1", title: "Escape the Release" });
    expect(game.questions.map((q) => q.id)).toEqual([...ESCAPE_LOCK_IDS]);
    expect(game).toMatchObject({ speed: false, board: "never" });
    expect(game.questions.every((q) => q.seconds === 0)).toBe(true);
    const order = game.questions[0];
    expect(order.order).not.toEqual([0, 1, 2, 3, 4]);
    // Numbers and days keep their order.
    expect(game.questions[1].order).toEqual([0, 1, 2, 3, 4, 5]);
    expect(game.questions[2].order).toEqual([0, 1, 2, 3, 4]);
  });

  it("counts a room's result by lock, a skipped lock as none", () => {
    const result: QuizRoundResult = {
      gameId: "g1",
      tool: "icebreaker",
      title: "Escape the Release",
      closedAt: "2026-12-01T10:15:00.000Z",
      players: 5,
      questions: items.map((q, i) => ({
        prompt: q.prompt,
        kind: q.kind,
        options: q.options,
        answer: q.answer,
        answered: 5,
        right: [4, 5, 0, 2][i],
        counts: null,
        ...(i === 2 ? { skipped: true as const } : {}),
      })),
    };
    expect(escapeResultFrom("stuck-release", { room: result })).toEqual({
      right: [4, 5, 0, 2],
      answered: [5, 5, 0, 5],
    });
  });

  it("counts a run on one screen: 1 answered a lock reached, 1 right when right", () => {
    const game = escapeGame("stuck-release", { id: "g1", title: "Escape" });
    let s = practiceReducer(practiceInit(game), { type: "start", now: 0 });
    // Lock 1 right, lock 2 wrong, then finish early.
    s = practiceReducer(s, { type: "answer", pick: displayAnswer(game.questions[0]), now: 1 });
    s = practiceReducer(s, { type: "next", now: 2 });
    const wrong = game.questions[1].order.findIndex((b) => b !== game.questions[1].answer[0]);
    s = practiceReducer(s, { type: "answer", pick: [wrong], now: 3 });
    s = practiceReducer(s, { type: "finish" });
    expect(escapeResultFrom("stuck-release", { screen: s })).toEqual({
      right: [1, 0, 0, 0],
      answered: [1, 1, 0, 0],
    });
  });
});

describe("what a phone loads", () => {
  it("holds no answer or hint in escape-clues.ts", () => {
    const text = readFileSync(
      path.join(process.cwd(), "src/lib/icebreaker/escape-clues.ts"),
      "utf8"
    );
    expect(text).not.toMatch(/\banswer\s*:/);
    for (const code of items[3].options) expect(text).not.toContain(code);
    expect(text).not.toContain(answerOf("lock-1").join(", "));
    for (const id of ESCAPE_LOCK_IDS) {
      for (const hint of escapeHints("stuck-release", id)) expect(text).not.toContain(hint);
    }
  });
});
