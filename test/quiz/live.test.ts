/**
 * lib/quiz/live.ts: the live quiz Amr's room verbs reach. Its status is
 * counts only: a host view full of names, prompts and picks gives a status
 * holding none of them. One controller at a time, and a stale unregister
 * never drops a newer one.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  NO_LIVE_QUIZ,
  liveQuiz,
  liveQuizStatus,
  registerLiveQuiz,
  type LiveQuizControl,
} from "@/lib/quiz/live";

const PLANTED = [
  "Priya Raman",
  "Jonas Okafor",
  "Who orders the Product Backlog?",
  "The Product Owner",
  "m_secret01",
];

/** A host's view as Q2's host might hold it: counts, plus names, the question and picks. */
const hostView = {
  title: "Friday quiz",
  phase: "question",
  question: 3,
  of: 10,
  answered: 2,
  people: 5,
  secondsLeft: 12.6,
  board: "each",
  unsaved: false,
  players: [
    { id: "m_secret01", name: "Priya Raman", points: 2000 },
    { id: "m_secret02", name: "Jonas Okafor", points: 1000 },
  ],
  question_: {
    prompt: "Who orders the Product Backlog?",
    options: ["The Product Owner", "The team"],
  },
  picks: { m_secret01: [0] },
  names: ["Priya Raman", "Jonas Okafor"],
};

function control(over: Partial<LiveQuizControl> = {}): LiveQuizControl {
  return {
    kind: "quiz",
    status: () => liveQuizStatus(hostView),
    next: () => null,
    reveal: () => null,
    openBoard: () => null,
    closeQuestion: () => null,
    addSeconds: () => null,
    ...over,
  };
}

afterEach(() => {
  // Leave no controller behind for the next test.
  const c = liveQuiz();
  if (c) registerLiveQuiz(c)();
});

describe("liveQuizStatus", () => {
  it("copies counts only: none of the planted names, prompts, options or ids", () => {
    const status = liveQuizStatus(hostView);
    const text = JSON.stringify(status);
    for (const planted of PLANTED) expect(text).not.toContain(planted);
    expect(Object.keys(status).sort()).toEqual(
      [
        "answered",
        "board",
        "of",
        "people",
        "phase",
        "question",
        "secondsLeft",
        "title",
        "unsaved",
      ].sort()
    );
    expect(status).toEqual({
      title: "Friday quiz",
      phase: "question",
      question: 3,
      of: 10,
      answered: 2,
      people: 5,
      secondsLeft: 12,
      board: "each",
      unsaved: false,
    });
  });

  it("reads a bad view safely: the lobby, whole counts, the default board", () => {
    expect(
      liveQuizStatus({
        title: 7,
        phase: "dancing",
        question: 4,
        of: -2,
        answered: "3",
        people: NaN,
        secondsLeft: undefined,
        board: "sometimes",
        unsaved: "yes",
      })
    ).toEqual({
      title: "",
      phase: "lobby",
      question: 0,
      of: 0,
      answered: 0,
      people: 0,
      secondsLeft: null,
      board: "end",
      unsaved: false,
    });
  });

  it("never says a question past the last", () => {
    expect(liveQuizStatus({ ...hostView, question: 14 }).question).toBe(10);
  });
});

describe("registerLiveQuiz", () => {
  it("has nothing live until a host registers, and the verbs' refusal is ready", () => {
    expect(liveQuiz()).toBeNull();
    expect(NO_LIVE_QUIZ).toBe("No live quiz is open on this page.");
  });

  it("hands out the registered control, and unregisters it", () => {
    const c = control();
    const off = registerLiveQuiz(c);
    expect(liveQuiz()).toBe(c);
    off();
    expect(liveQuiz()).toBeNull();
  });

  it("keeps a newer control when an older one unregisters", () => {
    const offOld = registerLiveQuiz(control());
    const newer = control({ kind: "icebreaker" });
    registerLiveQuiz(newer);
    offOld();
    expect(liveQuiz()).toBe(newer);
  });
});

describe("the module", () => {
  it("imports no React, realtime or AI code", () => {
    const src = readFileSync(path.resolve(__dirname, "../../src/lib/quiz/live.ts"), "utf8");
    const imports = src.match(/from\s+"[^"]+"/g) ?? [];
    expect(imports.filter((i) => /react|realtime|@\/lib\/ai|@\/components/.test(i))).toEqual([]);
  });
});
