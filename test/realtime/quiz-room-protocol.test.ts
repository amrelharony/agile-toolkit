import { describe, expect, it } from "vitest";
import {
  QUIZ_BOARD_NAME_MAX,
  QUIZ_REFUSALS,
  QUIZ_ROOM_EVENTS,
  QUIZ_ROOM_LIMITS,
  QUIZ_ROOM_TOOLS,
  QUIZ_SIGNING_DOMAIN,
  boardShows,
  isQuizPick,
  padQuizAnswer,
  quizAnswerAad,
  quizAnswerCiphertextChars,
  quizControlInput,
  quizStateInput,
  readQuizAnswerEnvelope,
  readQuizState,
  readSealedQuizAnswer,
  type QuizStateBody,
} from "@/lib/realtime/quiz-room/protocol";
import { WALL_SIGNING_DOMAIN } from "@/lib/realtime/wall-room/protocol";
import { VISITOR_LIMITS, VISITOR_ROOM_KIND, VISITOR_TOOLS } from "@/lib/realtime/visitor-rooms";
import { QUIZ_BANK_TOOL_IDS } from "@/lib/stores/workspace-types";
import { QUIZ_POLL_MIN_ANSWERS } from "@/lib/quiz/limits";

/**
 * The quiz room's wire protocol: the signed text covers every field in a
 * fixed order, the state reader refuses each bad shape and each phase rule
 * (a question never carries its answer, the board shows only as its mode
 * allows, counts are withheld only for a small poll), and every answer is
 * one size whatever it picks.
 */

const KEY = "A".repeat(87);
const HOST = "host_00000000000";
const ALEX = "alex_00000000000";
const Q1 = "q1_000000000";
const GAME = "game_0000000";
const SECRET = "secret_0123456789abcd";

function body(over: Partial<QuizStateBody> = {}): QuizStateBody {
  return {
    v: 1,
    by: HOST,
    seq: 3,
    tool: "quiz",
    endsAt: 1_900_000_000_000,
    keys: { sig: KEY, ecdh: KEY },
    at: 1_800_000_000_000,
    game: { id: GAME, title: "Scrum basics", of: 5, speed: false, board: "end" },
    phase: "question",
    question: {
      id: Q1,
      n: 1,
      of: 5,
      kind: "single",
      prompt: "Who orders the Product Backlog?",
      options: ["The Product Owner", "The Scrum Master", "The stakeholders"],
    },
    timer: {
      endsAt: 1_800_000_030_000,
      pausedSeconds: 30,
      totalSeconds: 30,
      label: "",
      autoReveal: true,
    },
    here: 4,
    answered: 1,
    reveal: null,
    board: null,
    acks: [],
    nacks: [],
    ...over,
  };
}

const signed = (b: QuizStateBody) => ({ ...b, sig: "s".repeat(86) });
const read = (b: unknown) => readQuizState(b, "quiz");

const reveal = (over: Partial<QuizStateBody> = {}) =>
  body({
    phase: "reveal",
    timer: null,
    reveal: {
      correct: [0],
      counts: [3, 1, 0],
      answered: 4,
      right: 3,
      explain: "The PO orders it.",
    },
    ...over,
  });

describe("quiz room tools", () => {
  it("are the visitor tools whose room kind is quiz, in order", () => {
    expect([...QUIZ_ROOM_TOOLS]).toEqual(
      VISITOR_TOOLS.filter((t) => VISITOR_ROOM_KIND[t] === "quiz")
    );
  });

  it("hold every tool that keeps a quiz bank (a subset: Know Each Other keeps none)", () => {
    for (const t of QUIZ_BANK_TOOL_IDS) expect(QUIZ_ROOM_TOOLS).toContain(t);
    expect(QUIZ_BANK_TOOL_IDS).not.toContain("know-each-other");
  });

  it("signs under a domain of its own, with its own events", () => {
    expect(QUIZ_SIGNING_DOMAIN).not.toBe(WALL_SIGNING_DOMAIN);
    expect(Object.values(QUIZ_ROOM_EVENTS).every((e) => e.startsWith("quiz:"))).toBe(true);
    expect(QUIZ_ROOM_LIMITS.maxPlayers).toBe(VISITOR_LIMITS.maxMembers * 2);
    expect(QUIZ_ROOM_LIMITS.answerBytes).toBe(256);
  });
});

describe("quizStateInput", () => {
  it("changes when any field changes", () => {
    const base = quizStateInput(body());
    const variants: Partial<QuizStateBody>[] = [
      { seq: 4 },
      { at: 1_800_000_000_001 },
      { endsAt: 1_900_000_000_001 },
      { game: { id: GAME, title: "Other", of: 5, speed: false, board: "end" } },
      { game: { id: GAME, title: "Scrum basics", of: 5, speed: true, board: "end" } },
      { game: { id: GAME, title: "Scrum basics", of: 5, speed: false, board: "each" } },
      { phase: "closed" },
      { question: { ...body().question!, prompt: "Changed?" } },
      { question: { ...body().question!, options: ["A", "B", "C"] } },
      { timer: { ...body().timer!, totalSeconds: 31 } },
      { timer: { ...body().timer!, autoReveal: false } },
      { timer: null },
      { here: 5 },
      { answered: 2 },
      { reveal: { correct: [0], counts: [1, 0, 0], answered: 1, right: 1 } },
      { board: [{ id: ALEX, name: "Alex", points: 10, gain: 10, rank: 1 }] },
      { acks: ["iid_00000001"] },
      { nacks: [{ iid: "iid_00000001", why: "late" }] },
      { keys: { sig: KEY, ecdh: "B".repeat(87) } },
    ];
    for (const v of variants) expect(quizStateInput(body(v)), JSON.stringify(v)).not.toBe(base);
  });

  it("puts the domain and event first, and signs kicks and ends under the same domain", () => {
    const parsed = JSON.parse(quizStateInput(body())) as unknown[];
    expect(parsed.slice(0, 2)).toEqual([QUIZ_SIGNING_DOMAIN, QUIZ_ROOM_EVENTS.state]);
    const kick = JSON.parse(
      quizControlInput(QUIZ_ROOM_EVENTS.kick, { v: 1, by: HOST, id: ALEX })
    ) as unknown[];
    expect(kick.slice(0, 2)).toEqual([QUIZ_SIGNING_DOMAIN, QUIZ_ROOM_EVENTS.kick]);
  });
});

describe("readQuizState", () => {
  it("reads a question, a reveal, a board and the lobby", () => {
    expect(read(signed(body()))).toMatchObject({ phase: "question", answered: 1 });
    expect(read(signed(reveal()))).toMatchObject({ reveal: { correct: [0] } });
    expect(
      read(
        signed(
          body({
            phase: "done",
            question: null,
            timer: null,
            board: [{ id: ALEX, name: "Alex (2)", points: 1500, gain: 0, rank: 1 }],
          })
        )
      )
    ).toMatchObject({ board: [{ name: "Alex (2)" }] });
    expect(
      read(signed(body({ phase: "lobby", game: null, question: null, timer: null, answered: 0 })))
    ).toMatchObject({ phase: "lobby", game: null });
  });

  it("refuses the wrong tool, a bad head and a state over the size cap", () => {
    expect(readQuizState(signed(body()), "icebreaker")).toBeNull();
    expect(read({ ...signed(body()), v: 2 })).toBeNull();
    expect(read({ ...signed(body()), sig: "x" })).toBeNull();
    const big = body({ acks: [] });
    expect(
      read({ ...signed(big), padding: "x".repeat(QUIZ_ROOM_LIMITS.maxStateChars) })
    ).toBeNull();
  });

  it("never takes a question outside question, closed and reveal, nor without one there", () => {
    expect(read(signed(body({ phase: "board", timer: null })))).toBeNull();
    expect(read(signed(body({ phase: "lobby", timer: null })))).toBeNull();
    expect(read(signed(body({ question: null, timer: null })))).toBeNull();
    // A game in play always has its header.
    expect(read(signed(body({ game: null })))).toBeNull();
  });

  it("refuses a question that doesn't fit its game or its kind", () => {
    const q = body().question!;
    expect(read(signed(body({ question: { ...q, n: 6 } })))).toBeNull();
    expect(read(signed(body({ question: { ...q, of: 4 } })))).toBeNull();
    expect(read(signed(body({ question: { ...q, options: ["Only one"] } })))).toBeNull();
    expect(read(signed(body({ question: { ...q, options: Array(7).fill("x") } })))).toBeNull();
    expect(read(signed(body({ question: { ...q, options: ["A", "B‮"] } })))).toBeNull();
    expect(read(signed(body({ question: { ...q, pickMax: 2 } })))).toBeNull();
    expect(read(signed(body({ question: { ...q, kind: "multi" } })))).toBeNull();
    expect(read(signed(body({ question: { ...q, kind: "multi", pickMax: 3 } })))).toBeNull();
    expect(read(signed(body({ question: { ...q, kind: "multi", pickMax: 2 } })))).not.toBeNull();
    expect(read(signed(body({ question: { ...q, kind: "truefalse" } })))).toBeNull();
    expect(read(signed(body({ question: { ...q, id: "short" } })))).toBeNull();
    // The answer never rides in a question.
    expect(read(signed(body({ question: { ...q, answer: [0] } as never })))).not.toBeNull();
    expect(
      JSON.stringify(read(signed(body({ question: { ...q, answer: [0] } as never }))))
    ).not.toContain('"answer"');
  });

  it("takes a timer only while a question is open", () => {
    expect(read(signed(body({ phase: "closed" })))).toBeNull();
    expect(read(signed(body({ phase: "closed", timer: null })))).not.toBeNull();
    expect(read(signed(reveal({ timer: body().timer })))).toBeNull();
  });

  it("takes a reveal only in reveal, with a right answer valid for the kind", () => {
    expect(read(signed(body({ reveal: reveal().reveal })))).toBeNull();
    expect(read(signed(reveal({ reveal: null })))).toBeNull();
    const r = reveal().reveal!;
    expect(read(signed(reveal({ reveal: { ...r, correct: [3] } })))).toBeNull();
    expect(read(signed(reveal({ reveal: { ...r, correct: [0, 1] } })))).toBeNull();
    expect(read(signed(reveal({ reveal: { ...r, correct: [] } })))).toBeNull();
    expect(read(signed(reveal({ reveal: { ...r, right: 5 } })))).toBeNull();
    const order = { ...body().question!, kind: "order" as const };
    const orderReveal = (correct: number[]) =>
      read(
        signed(
          reveal({ question: order, reveal: { correct, counts: [1, 1, 1], answered: 2, right: 1 } })
        )
      );
    expect(orderReveal([2, 0, 1])).not.toBeNull();
    expect(orderReveal([2, 0])).toBeNull();
    expect(orderReveal([2, 2, 1])).toBeNull();
    const multi = { ...body().question!, kind: "multi" as const, pickMax: 2 };
    const multiReveal = (correct: number[]) =>
      read(
        signed(
          reveal({ question: multi, reveal: { correct, counts: [1, 1, 1], answered: 2, right: 1 } })
        )
      );
    expect(multiReveal([0, 2])).not.toBeNull();
    expect(multiReveal([2, 0])).toBeNull();
    expect(multiReveal([0, 1, 2])).toBeNull();
  });

  it("withholds counts only for a poll with fewer than the minimum answers", () => {
    const poll = { ...body().question!, kind: "poll" as const };
    const pollReveal = (counts: number[] | null, answered: number) =>
      read(signed(reveal({ question: poll, reveal: { correct: [], counts, answered, right: 0 } })));
    expect(pollReveal(null, QUIZ_POLL_MIN_ANSWERS - 1)).not.toBeNull();
    expect(pollReveal(null, QUIZ_POLL_MIN_ANSWERS)).toBeNull();
    expect(pollReveal([2, 1, 0], 3)).not.toBeNull();
    expect(
      read(
        signed(
          reveal({
            question: poll,
            reveal: { correct: [0], counts: [2, 1, 0], answered: 3, right: 0 },
          })
        )
      )
    ).toBeNull();
    // A graded question always shows its counts.
    expect(
      read(signed(reveal({ reveal: { correct: [0], counts: null, answered: 1, right: 1 } })))
    ).toBeNull();
    // As long as the options, none above the answers.
    expect(
      read(signed(reveal({ reveal: { correct: [0], counts: [1, 0], answered: 1, right: 1 } })))
    ).toBeNull();
    expect(
      read(signed(reveal({ reveal: { correct: [0], counts: [5, 0, 0], answered: 4, right: 1 } })))
    ).toBeNull();
  });

  it("carries the board only as the board mode allows", () => {
    const rows = [{ id: ALEX, name: "Alex", points: 1000, gain: 1000, rank: 1 }];
    const at = (
      board: "each" | "end" | "never",
      phase: "board" | "done" | "reveal",
      withRows: boolean
    ) =>
      read(
        signed(
          body({
            game: { id: GAME, title: "Quiz", of: 5, speed: false, board },
            phase,
            timer: null,
            question: phase === "reveal" ? body().question : null,
            reveal: phase === "reveal" ? reveal().reveal : null,
            board: withRows ? rows : null,
          })
        )
      );
    expect(boardShows("each", "board")).toBe(true);
    expect(at("each", "board", true)).not.toBeNull();
    expect(at("each", "done", true)).not.toBeNull();
    expect(at("each", "reveal", true)).toBeNull();
    expect(at("each", "board", false)).toBeNull();
    expect(at("end", "board", true)).toBeNull();
    expect(at("end", "done", true)).not.toBeNull();
    expect(at("never", "done", true)).toBeNull();
    expect(at("never", "done", false)).not.toBeNull();
  });

  it("refuses a board row that isn't one", () => {
    const done = (board: unknown) =>
      read({ ...signed(body({ phase: "done", question: null, timer: null })), board });
    const row = { id: ALEX, name: "Alex", points: 10, gain: 10, rank: 1 };
    expect(done([row])).not.toBeNull();
    expect(done([row, row])).toBeNull();
    expect(done([{ ...row, id: "nope" }])).toBeNull();
    expect(done([{ ...row, name: "x".repeat(QUIZ_BOARD_NAME_MAX + 1) }])).toBeNull();
    expect(done([{ ...row, points: -1 }])).toBeNull();
    expect(done([{ ...row, rank: 0 }])).toBeNull();
    expect(done(Array.from({ length: QUIZ_ROOM_LIMITS.maxPlayers + 1 }, () => row))).toBeNull();
  });

  it("refuses bad acks and nacks", () => {
    expect(read(signed(body({ acks: ["short"] })))).toBeNull();
    expect(read({ ...signed(body()), nacks: [{ iid: "iid_00000001", why: "nope" }] })).toBeNull();
    for (const why of QUIZ_REFUSALS) {
      expect(read(signed(body({ nacks: [{ iid: "iid_00000001", why }] })))).not.toBeNull();
    }
  });
});

describe("answers", () => {
  const utf8 = (s: string) => new TextEncoder().encode(s).length;

  it("pads every answer to one size, whatever it picks", () => {
    const sizes = [[0], [5], [0, 1, 2, 3, 4, 5], [3, 1]].map((pick) =>
      utf8(padQuizAnswer({ t: "answer", q: Q1, pick }, SECRET)!)
    );
    expect(new Set(sizes)).toEqual(new Set([QUIZ_ROOM_LIMITS.answerBytes]));
    expect(quizAnswerCiphertextChars()).toBe(Math.ceil(((256 + 16) * 4) / 3));
  });

  it("needs a tab secret and a pick it can carry", () => {
    expect(padQuizAnswer({ t: "answer", q: Q1, pick: [0] }, "short")).toBeNull();
    expect(padQuizAnswer({ t: "answer", q: Q1, pick: [] }, SECRET)).toBeNull();
    expect(padQuizAnswer({ t: "answer", q: Q1, pick: [6] }, SECRET)).toBeNull();
    expect(padQuizAnswer({ t: "answer", q: "short", pick: [0] }, SECRET)).toBeNull();
    expect(isQuizPick([0, 0])).toBe(false);
    expect(isQuizPick([1.5])).toBe(false);
    expect(isQuizPick([0, 1, 2, 3, 4, 5, 0])).toBe(false);
  });

  it("reads back a sealed answer and its secret, and nothing else", () => {
    const plain = padQuizAnswer({ t: "answer", q: Q1, pick: [2, 0] }, SECRET)!;
    expect(readSealedQuizAnswer(plain)).toEqual({
      intent: { t: "answer", q: Q1, pick: [2, 0] },
      secret: SECRET,
    });
    const pad = (json: string) => json + " ".repeat(256 - utf8(json));
    expect(readSealedQuizAnswer(pad(JSON.stringify({ t: "answer", q: Q1, pick: [0] })))).toBeNull();
    expect(
      readSealedQuizAnswer(pad(JSON.stringify({ t: "answer", q: Q1, pick: [0], s: SECRET, x: 1 })))
    ).toBeNull();
    expect(
      readSealedQuizAnswer(pad(JSON.stringify({ t: "post", q: Q1, pick: [0], s: SECRET })))
    ).toBeNull();
    expect(
      readSealedQuizAnswer(pad(JSON.stringify({ t: "answer", q: Q1, pick: [0, 0], s: SECRET })))
    ).toBeNull();
    expect(readSealedQuizAnswer(plain.trimEnd())).toBeNull();
    expect(readSealedQuizAnswer(pad("not json"))).toBeNull();
  });

  it("reads an envelope only at the one ciphertext length", () => {
    const env = {
      v: 1,
      by: ALEX,
      iid: "iid_00000001",
      epk: KEY,
      iv: "I".repeat(16),
      ct: "C".repeat(quizAnswerCiphertextChars()),
    };
    expect(readQuizAnswerEnvelope(env)).toEqual(env);
    expect(readQuizAnswerEnvelope({ ...env, ct: `${env.ct}AAAA` })).toBeNull();
    expect(readQuizAnswerEnvelope({ ...env, ct: env.ct.slice(4) })).toBeNull();
    expect(readQuizAnswerEnvelope({ ...env, by: "nope" })).toBeNull();
    expect(readQuizAnswerEnvelope({ ...env, iid: "x" })).toBeNull();
  });

  it("binds each answer to its sender and request id", () => {
    expect(quizAnswerAad(ALEX, "iid_00000001")).not.toBe(quizAnswerAad(HOST, "iid_00000001"));
    expect(quizAnswerAad(ALEX, "iid_00000001")).not.toBe(quizAnswerAad(ALEX, "iid_00000002"));
    expect(quizAnswerAad(ALEX, "iid_00000001")).toContain("quiz-answer:v1");
  });
});
