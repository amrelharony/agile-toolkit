// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  bankPairKey,
  builtInRatherItems,
  distinctLineups,
  distinctPairs,
  distinctStatements,
  lineupPoints,
  pairOf,
  playablePairs,
  ratherGame,
  ratherItem,
  ratherLine,
  splitBankPairKey,
  spreadLine,
  STATEMENT_POINTS,
  truthsGame,
  truthsQuestions,
  validateLineup,
  validateRatherPair,
  validateStatement,
  validateTeller,
} from "@/lib/icebreaker/rounds";
import { answerSentence, displayOptions } from "@/lib/quiz/game";
import type { TruthTeller } from "@/lib/icebreaker/session";

/**
 * The games' rounds: Would You Rather and Two Truths built as quiz games with
 * their options in order, unchecked pairs left out, the host's text cleaned
 * of hidden characters before it reaches a room, and Team Spectrum's spread.
 */

const truths: TruthTeller[] = [
  { teller: "Ana", statements: ["I've lived in Lisbon.", "I can juggle.", "I hate tea."], lie: 2 },
  { teller: "Eli", statements: ["I've run a café.", "I speak Welsh.", "I build kites."], lie: 0 },
];

describe("Would You Rather", () => {
  it("plays the pairs in the order given, sides in order, 20 s each, no board or speed", () => {
    const [a, b, c] = builtInRatherItems();
    const game = ratherGame([c, a, b], { id: "g1", title: "Would You Rather" })!;
    expect(game.questions.map((q) => q.id)).toEqual([c.id, a.id, b.id]);
    for (const q of game.questions) {
      expect(q.kind).toBe("poll");
      expect(displayOptions(q)).toEqual(q.options);
      expect(q.seconds).toBe(20);
      expect(answerSentence(q)).toBe("");
    }
    expect(game).toMatchObject({ speed: false, board: "never" });
  });

  it("leaves unchecked pairs out, and plays at most 10", () => {
    const mine = ratherItem("tea", "coffee", { id: "qq_a" });
    const amr = ratherItem("cats", "dogs", { id: "qq_b", checked: false });
    expect(ratherGame([amr], { id: "g", title: "t" })).toBeNull();
    expect(ratherGame([mine, amr], { id: "g", title: "t" })!.questions.map((q) => q.id)).toEqual([
      "qq_a",
    ]);
    const many = builtInRatherItems();
    expect(ratherGame(many, { id: "g", title: "t" })!.questions).toHaveLength(10);
    expect(playablePairs([{ id: "quiz_1", questions: [mine, amr] }]).map((p) => p.key)).toEqual([
      bankPairKey("quiz_1", "qq_a"),
    ]);
  });

  it("strips a hidden or bidi character from the host's text before it reaches the room", () => {
    const q = ratherItem("a‮ quiet‏ day", "a busy day", { id: "qq_x" });
    expect(q.options).toEqual(["a quiet day", "a busy day"]);
    expect(q.prompt).toBe("Would you rather a quiet day or a busy day?");
    const dirty = { ...q, options: ["x⁦y", "z"], prompt: "?" };
    const game = ratherGame([dirty], { id: "g", title: "t" })!;
    expect(game.questions[0].options).toEqual(["xy", "z"]);
    expect(game.questions[0].prompt).toBe("Would you rather xy or z?");
    expect(pairOf(q)).toEqual({ a: "a quiet day", b: "a busy day" });
  });

  it("checks a new pair: both sides, different, and not already in the list either way round", () => {
    const list = [ratherItem("tea", "coffee", { id: "qq_1" })];
    expect(validateRatherPair({ a: "", b: "" }, list)).toEqual({
      ok: false,
      errors: { a: "Write the first choice.", b: "Write the second choice." },
    });
    expect(validateRatherPair({ a: "Tea", b: " tea " }, list)).toMatchObject({
      errors: { b: "Make the two choices different." },
    });
    expect(validateRatherPair({ a: "COFFEE", b: "Tea" }, list)).toMatchObject({
      errors: { b: "That pair is already in the list." },
    });
    expect(validateRatherPair({ a: "x".repeat(81), b: "y" }, list)).toMatchObject({ ok: false });
    expect(validateRatherPair({ a: " Cats ", b: "Dogs" }, list)).toEqual({
      ok: true,
      values: { a: "Cats", b: "Dogs" },
    });
  });

  it("says the counts, and asks why", () => {
    expect(ratherLine("tea", "coffee", 4, 2)).toBe("tea: 4 · coffee: 2. Anyone want to say why?");
  });

  it("keys a team's pair by its quiz and question", () => {
    expect(splitBankPairKey("quiz_ab/qq_cd")).toEqual({ bankId: "quiz_ab", itemId: "qq_cd" });
    expect(splitBankPairKey("ib_wyr_01")).toBeNull();
    expect(splitBankPairKey("a/b/c")).toBeNull();
  });

  it("plays each pair once: a team's copy of a built-in pair is left out after the first", () => {
    const [built] = builtInRatherItems();
    const { a, b } = pairOf(built)!;
    // The same two sides, the other way round, in another case and spacing.
    const copy = ratherItem(` ${b.toUpperCase()} `, a, { id: "qq_copy" });
    const other = ratherItem("tea", "coffee", { id: "qq_tea" });
    const again = ratherItem("Coffee", "tea", { id: "qq_tea2" });
    const pool = [
      { key: built.id, item: built },
      { key: bankPairKey("quiz_ours", copy.id), item: copy },
      { key: bankPairKey("quiz_ours", other.id), item: other },
      { key: bankPairKey("quiz_more", again.id), item: again },
    ];
    expect(distinctPairs(pool).map((p) => p.key)).toEqual([
      built.id,
      bankPairKey("quiz_ours", other.id),
    ]);
  });
});

describe("Two Truths and a Lie", () => {
  it("asks one question per teller, statements in order, the lie the answer", () => {
    const qs = truthsQuestions(truths);
    expect(qs.map((q) => q.prompt)).toEqual([
      "Ana: which one is the lie?",
      "Eli: which one is the lie?",
    ]);
    // Options drop a closing full stop, so the reveal ends on one.
    const options = truths.map((t) => t.statements.map((s) => s.replace(/\.$/, "")));
    expect(qs[0]).toMatchObject({ kind: "single", answer: [2], options: options[0] });
    const game = truthsGame(truths, { id: "g", title: "Two Truths and a Lie" })!;
    expect(game.questions.map((q) => displayOptions(q))).toEqual(options);
    expect(game).toMatchObject({ board: "end", speed: false });
    expect(game.questions.every((q) => q.seconds === 30)).toBe(true);
    expect(answerSentence(game.questions[0])).toBe("The answer was C, I hate tea.");
  });

  it("cleans the tellers' text for the room", () => {
    const [q] = truthsQuestions([{ teller: "An‮a", statements: ["one⁧", "two", "three"], lie: 1 }]);
    expect(q.prompt).toBe("Ana: which one is the lie?");
    expect(q.options).toEqual(["one", "two", "three"]);
  });

  it("checks a teller: a new name, three different statements and the lie", () => {
    const empty = validateTeller({ teller: "", statements: ["", "", ""], lie: "" });
    expect(empty.ok).toBe(false);
    if (!empty.ok) {
      expect(Object.keys(empty.errors).sort()).toEqual(["lie", "s0", "s1", "s2", "teller"]);
    }
    expect(
      validateTeller({ teller: "Ana", statements: ["a", "A.", "."], lie: "1" }, truths)
    ).toMatchObject({
      errors: {
        teller: "Ana is already a teller.",
        s1: "Make each statement different.",
        s2: "Write the third statement.",
      },
    });
    expect(validateTeller({ teller: "Bo", statements: ["a", "b", "c"], lie: "1" })).toEqual({
      ok: true,
      values: { teller: "Bo", statements: ["a", "b", "c"], lie: 1 },
    });
  });
});

describe("Team Spectrum", () => {
  it("names five points for a line-up and for a statement", () => {
    expect(lineupPoints("Early bird", "Night owl")).toEqual([
      "Early bird",
      "Closer to Early bird",
      "In between",
      "Closer to Night owl",
      "Night owl",
    ]);
    expect(STATEMENT_POINTS).toHaveLength(5);
  });

  it("says where most people are, or that the team is split", () => {
    const pts = [...STATEMENT_POINTS];
    expect(spreadLine([0, 0, 0, 0, 0], pts)).toBeNull();
    expect(spreadLine([0, 1, 0, 5, 1], pts)).toBe(
      "Most people are at Somewhat agree. Anyone want to say why?"
    );
    expect(spreadLine([3, 0, 0, 0, 3], pts)).toBe("The team is split. Anyone want to say why?");
    expect(spreadLine([2, 2, 0, 0, 0], pts)).toBe("The team is split. Anyone want to say why?");
  });

  it("checks new line-ups and statements", () => {
    const lineups = [{ a: "Tea", b: "Coffee" }];
    expect(validateLineup({ a: "coffee", b: "TEA" }, lineups)).toMatchObject({
      errors: { b: "That line-up is already in the list." },
    });
    expect(validateLineup({ a: "x".repeat(31), b: "y" }, lineups)).toMatchObject({ ok: false });
    expect(validateLineup({ a: "Cats", b: "Dogs" }, lineups)).toEqual({
      ok: true,
      values: { a: "Cats", b: "Dogs" },
    });
    expect(validateStatement({ text: "" }, [])).toMatchObject({ ok: false });
    expect(validateStatement({ text: "Deadlines help." }, [{ text: "deadlines  help." }])).toEqual({
      ok: false,
      errors: { text: "That statement is already in the list." },
    });
  });

  it("plays each line-up and statement once, the first kept", () => {
    expect(
      distinctLineups([
        { id: "ib_lu_03", a: "Call", b: "Message" },
        { id: "own_1", a: "message", b: "CALL" },
        { id: "own_2", a: "Tea", b: "Coffee" },
      ]).map((r) => r.id)
    ).toEqual(["ib_lu_03", "own_2"]);
    expect(
      distinctStatements([
        { id: "ib_st_01", text: "Every meeting needs an agenda." },
        { id: "own_1", text: "every  meeting needs an AGENDA." },
        { id: "own_2", text: "Maps beat apps." },
      ]).map((r) => r.id)
    ).toEqual(["ib_st_01", "own_2"]);
  });
});
