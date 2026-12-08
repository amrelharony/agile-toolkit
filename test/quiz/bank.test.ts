/**
 * lib/quiz/bank.ts: what makes a question well formed, which questions
 * play (never an unchecked draft, never one with "[…]" left), and the
 * reader every stored quiz goes through.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  QUIZ_BANK_TOOLS,
  QUIZ_ID_RE,
  QUIZ_QUESTION_PROBLEMS,
  TRUE_FALSE_OPTIONS,
  hasPlaceholder,
  isPlayable,
  lineKey,
  newQuizItemId,
  playableQuestions,
  questionHasPlaceholder,
  questionProblemText,
  questionProblems,
  questionRoomLeft,
  readQuizBank,
  readQuizBanks,
  readQuizItem,
} from "@/lib/quiz/bank";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import {
  hasPlaceholder as sectionedHasPlaceholder,
  lineKey as sectionedLineKey,
} from "@/lib/sectioned/model";
import { QUIZ_BANK_TOOL_IDS, type QuizItem } from "@/lib/stores/workspace-types";
import { ALL_KINDS, bank, multi, order, poll, single, singles, truefalse } from "./fixtures";

describe("the copied one-liners", () => {
  it("lineKey agrees with the sectioned kit's", () => {
    for (const s of ["", "  Sprint   Goal ", "SPRINT goal", "a\tb\nc", "Ünïcode  Ä", " x "]) {
      expect(lineKey(s)).toBe(sectionedLineKey(s));
    }
  });

  it("hasPlaceholder agrees with the sectioned kit's", () => {
    for (const s of [
      "[who]",
      "[ ]",
      "no brackets",
      "[a\nb]",
      "e.g. [the topic] here",
      "[[x]]",
      "[٣]",
    ]) {
      expect(hasPlaceholder(s)).toBe(sectionedHasPlaceholder(s));
    }
  });

  it("doesn't import the sectioned model (the CRUD reaches this file)", () => {
    const src = readFileSync(path.resolve(__dirname, "../../src/lib/quiz/bank.ts"), "utf8");
    const imports = (src.match(/from\s+"[^"]+"/g) ?? []).join("\n");
    expect(imports).not.toMatch(/lib\/sectioned/);
    expect(imports).not.toMatch(/"zod"/);
    expect(imports).not.toMatch(/"react"/);
    expect(imports).not.toMatch(/lib\/realtime/);
    expect(imports).not.toMatch(/lib\/ai/);
  });
});

describe("no workspace-types at run time", () => {
  const dir = path.resolve(__dirname, "../../src/lib/quiz");
  const files = ["bank", "game", "score", "result", "drafts", "practice", "live"];

  it("keeps the quiz tools equal to workspace-types' QUIZ_BANK_TOOL_IDS", () => {
    expect([...QUIZ_BANK_TOOLS]).toEqual([...QUIZ_BANK_TOOL_IDS]);
  });

  it.each(files)(
    "lib/quiz/%s.ts imports only types from workspace-types (/join reaches the quiz views)",
    (f) => {
      const src = readFileSync(path.join(dir, `${f}.ts`), "utf8");
      const statements =
        src.match(/import\s[^;]*?from\s+"@\/lib\/stores\/workspace-types";/g) ?? [];
      for (const s of statements) expect(s).toMatch(/^import type\s/);
    }
  );
});

describe("newQuizItemId", () => {
  it("is qq_ plus 8 characters, and fits the id rule", () => {
    const id = newQuizItemId();
    expect(id).toMatch(/^qq_[A-Za-z0-9_-]{8}$/);
    expect(QUIZ_ID_RE.test(id)).toBe(true);
    expect(newQuizItemId()).not.toBe(id);
  });
});

describe("questionProblems", () => {
  it("finds nothing wrong with a well-formed question of each kind", () => {
    for (const q of ALL_KINDS) expect(questionProblems(q)).toEqual([]);
  });

  it("words every problem for people", () => {
    for (const p of QUIZ_QUESTION_PROBLEMS) {
      expect(questionProblemText(p)).toMatch(/^[A-Z].*\.$/);
    }
    expect(questionProblemText("answer-none")).toBe("Pick the right answer.");
    expect(questionProblemText("options-same")).toBe("Two options are the same.");
  });

  it("needs a prompt within its cap", () => {
    expect(questionProblems({ ...single, prompt: "   " })).toContain("prompt-empty");
    expect(questionProblems({ ...single, prompt: "x".repeat(QUIZ_CAPS.prompt) })).toEqual([]);
    expect(questionProblems({ ...single, prompt: "x".repeat(QUIZ_CAPS.prompt + 1) })).toContain(
      "prompt-long"
    );
  });

  it("needs 2 to 6 options, none empty, none too long, none the same", () => {
    expect(questionProblems({ ...single, options: ["Only"] })).toContain("options-few");
    expect(questionProblems({ ...single, options: ["a", "b", "c", "d", "e", "f", "g"] })).toContain(
      "options-many"
    );
    expect(questionProblems({ ...single, options: ["a", " "] })).toContain("option-empty");
    expect(
      questionProblems({ ...single, options: ["a", "b".repeat(QUIZ_CAPS.option + 1)] })
    ).toContain("option-long");
    expect(questionProblems({ ...single, options: ["Sprint goal", "  sprint   GOAL "] })).toContain(
      "options-same"
    );
  });

  it("holds true or false to exactly True and False", () => {
    expect(TRUE_FALSE_OPTIONS).toEqual(["True", "False"]);
    expect(questionProblems({ ...truefalse, options: ["Yes", "No"] })).toContain(
      "truefalse-options"
    );
    expect(questionProblems({ ...truefalse, options: ["False", "True"] })).toContain(
      "truefalse-options"
    );
  });

  it("checks the answer for each kind", () => {
    expect(questionProblems({ ...single, answer: [] })).toContain("answer-none");
    expect(questionProblems({ ...single, answer: [0, 1] })).toContain("answer-one");
    expect(questionProblems({ ...single, answer: [3] })).toContain("answer-bad");
    expect(questionProblems({ ...single, answer: [0.5] })).toContain("answer-bad");
    expect(questionProblems({ ...truefalse, answer: [0, 1] })).toContain("answer-one");
    // A multi has at least one right and at least one wrong option.
    expect(questionProblems({ ...multi, answer: [0, 1, 2, 3] })).toContain("answer-all");
    expect(questionProblems({ ...multi, answer: [0, 0] })).toContain("answer-bad");
    expect(questionProblems({ ...multi, answer: [1] })).toEqual([]);
    // An order is a permutation of every option.
    expect(questionProblems({ ...order, answer: [0, 1, 2] })).toContain("answer-order");
    expect(questionProblems({ ...order, answer: [0, 1, 1, 2] })).toContain("answer-order");
    expect(questionProblems({ ...order, answer: [3, 1, 0, 2] })).toEqual([]);
    // A poll has none.
    expect(questionProblems({ ...poll, answer: [0] })).toContain("answer-poll");
  });

  it("caps the explanation, the tags and the time limit", () => {
    expect(questionProblems({ ...single, explain: "x".repeat(QUIZ_CAPS.explain + 1) })).toContain(
      "explain-long"
    );
    expect(questionProblems({ ...single, tags: ["a", "b", "c", "d", "e", "f"] })).toContain(
      "tags-many"
    );
    expect(questionProblems({ ...single, tags: ["x".repeat(QUIZ_CAPS.tag + 1)] })).toContain(
      "tag-bad"
    );
    expect(questionProblems({ ...single, tags: [" "] })).toContain("tag-bad");
    expect(questionProblems({ ...single, seconds: 45 as never })).toContain("seconds");
    expect(questionProblems({ ...single, seconds: 0 })).toEqual([]);
  });

  it("refuses an unknown kind", () => {
    expect(questionProblems({ ...single, kind: "essay" as never })).toContain("kind");
  });

  it("doesn't count a placeholder as a problem", () => {
    const template = { ...single, options: ["[The right statement]", "[A wrong one]"] };
    expect(questionProblems(template)).toEqual([]);
    expect(questionHasPlaceholder(template)).toBe(true);
    expect(questionHasPlaceholder({ ...single, explain: "[Why]" })).toBe(true);
    expect(questionHasPlaceholder(single)).toBe(false);
  });
});

describe("isPlayable and playableQuestions", () => {
  it("plays a question typed by hand (no checked flag) or checked", () => {
    expect(isPlayable(single)).toBe(true);
    expect(isPlayable({ ...single, checked: true })).toBe(true);
  });

  it("never plays a draft that hasn't been checked", () => {
    expect(isPlayable({ ...single, checked: false, source: "ai" })).toBe(false);
    expect(isPlayable({ ...single, checked: false, source: "bank" })).toBe(false);
  });

  it("never plays a question with a [placeholder] or a problem", () => {
    expect(isPlayable({ ...single, prompt: "Which is true about [the topic]?" })).toBe(false);
    expect(isPlayable({ ...single, answer: [] })).toBe(false);
  });

  it("keeps the playable ones in the quiz's order", () => {
    const b = bank({
      questions: [
        single,
        { ...multi, checked: false },
        truefalse,
        { ...order, prompt: "[x]" },
        poll,
      ],
    });
    expect(playableQuestions(b).map((q) => q.id)).toEqual([single.id, truefalse.id, poll.id]);
  });

  it("says how much room a quiz has left", () => {
    expect(questionRoomLeft(bank())).toBe(QUIZ_CAPS.bankItems - 5);
    expect(questionRoomLeft(bank({ questions: singles(QUIZ_CAPS.bankItems) }))).toBe(0);
  });
});

describe("readQuizItem", () => {
  it("reads a well-formed question as it is, text untrimmed", () => {
    const q: QuizItem = {
      ...single,
      prompt: "  Who orders the backlog?  ",
      tags: ["roles"],
      seconds: 20,
    };
    expect(readQuizItem(q)).toEqual(q);
  });

  it("keeps ref up to 80 characters, and drops a longer one", () => {
    expect(readQuizItem({ ...single, ref: "scrum-guide-07" })?.ref).toBe("scrum-guide-07");
    expect(readQuizItem({ ...single, ref: "x".repeat(80) })?.ref).toHaveLength(80);
    expect(readQuizItem({ ...single, ref: "x".repeat(81) })).not.toHaveProperty("ref");
  });

  it("reads a checked flag that isn't true as unchecked, and leaves an absent one absent", () => {
    expect(readQuizItem({ ...single, checked: "yes" })?.checked).toBe(false);
    expect(readQuizItem({ ...single, checked: null })?.checked).toBe(false);
    expect(readQuizItem({ ...single, checked: true })?.checked).toBe(true);
    expect(readQuizItem(single)).not.toHaveProperty("checked");
  });

  it("drops what isn't a question", () => {
    expect(readQuizItem(null)).toBeNull();
    expect(readQuizItem({ ...single, id: "" })).toBeNull();
    expect(readQuizItem({ ...single, id: "has space" })).toBeNull();
    expect(readQuizItem({ ...single, kind: "essay" })).toBeNull();
    expect(readQuizItem({ ...single, options: "a,b" })).toBeNull();
    expect(readQuizItem({ ...single, options: ["a", 2] })).toBeNull();
    expect(readQuizItem({ ...single, answer: ["0"] })).toBeNull();
    expect(readQuizItem({ ...single, answer: [] })).toBeNull();
  });

  it("cuts long text to its caps, tidies tags and drops unknown fields", () => {
    const q = readQuizItem({
      ...single,
      explain: "y".repeat(QUIZ_CAPS.explain + 50),
      tags: ["roles", "Roles", " ", "a", "b", "c", "d", "e"],
      seconds: 45,
      source: "robot",
      sourceRef: { tool: "retro", id: "c1", extra: 1 },
      junk: true,
    });
    expect(q?.explain).toHaveLength(QUIZ_CAPS.explain);
    expect(q?.tags).toEqual(["roles", "a", "b", "c", "d"]);
    expect(q).not.toHaveProperty("seconds");
    expect(q).not.toHaveProperty("source");
    expect(q?.sourceRef).toEqual({ tool: "retro", id: "c1" });
    expect(q).not.toHaveProperty("junk");
  });
});

describe("readQuizBank", () => {
  it("reads a well-formed quiz as it is", () => {
    const b = bank({ about: "For new joiners", defaultSeconds: 20, speed: true, board: "each" });
    expect(readQuizBank(b)).toEqual(b);
  });

  it("refuses a toolId outside the quiz tools (Know Each Other keeps none)", () => {
    expect(readQuizBank(bank({ toolId: "icebreaker" }))?.toolId).toBe("icebreaker");
    expect(readQuizBank({ ...bank(), toolId: "know-each-other" })).toBeNull();
    expect(readQuizBank({ ...bank(), toolId: "retro" })).toBeNull();
    expect(readQuizBank({ ...bank(), toolId: undefined })).toBeNull();
  });

  it("refuses what isn't a quiz", () => {
    expect(readQuizBank(null)).toBeNull();
    expect(readQuizBank([])).toBeNull();
    expect(readQuizBank({ ...bank(), id: 7 })).toBeNull();
  });

  it("drops bad questions and repeated ids, keeping the rest in order", () => {
    const b = readQuizBank({
      ...bank(),
      questions: [
        single,
        { kind: "essay" },
        { ...multi, answer: [9] },
        { ...single, prompt: "Again?" },
        order,
      ],
    });
    expect(b?.questions.map((q) => q.id)).toEqual([single.id, order.id]);
  });

  it("cuts the questions to the quiz's cap and the text to its caps", () => {
    const b = readQuizBank({
      ...bank(),
      title: "t".repeat(QUIZ_CAPS.title + 9),
      about: "a".repeat(QUIZ_CAPS.about + 9),
      questions: singles(QUIZ_CAPS.bankItems + 5),
    });
    expect(b?.questions).toHaveLength(QUIZ_CAPS.bankItems);
    expect(b?.title).toHaveLength(QUIZ_CAPS.title);
    expect(b?.about).toHaveLength(QUIZ_CAPS.about);
  });

  it("names an untitled quiz, and drops bad settings", () => {
    const b = readQuizBank({
      ...bank(),
      title: " ",
      about: 5,
      defaultSeconds: 7,
      speed: "yes",
      board: "always",
      questions: "none",
    });
    expect(b?.title).toBe("Untitled quiz");
    expect(b?.questions).toEqual([]);
    for (const key of ["about", "defaultSeconds", "speed", "board"])
      expect(b).not.toHaveProperty(key);
  });

  it("keeps each question's ref and checked flag", () => {
    const b = readQuizBank(
      bank({ questions: [{ ...single, ref: "scrum-guide-01", checked: false, source: "bank" }] })
    );
    expect(b?.questions[0]).toMatchObject({
      ref: "scrum-guide-01",
      checked: false,
      source: "bank",
    });
  });
});

describe("readQuizBanks", () => {
  it("keeps one tool's quizzes, read and without repeats", () => {
    const rows = [
      bank({ id: "quiz_a" }),
      bank({ id: "quiz_b", toolId: "icebreaker" }),
      { id: "quiz_c", toolId: "know-each-other", title: "Facts", questions: [] },
      bank({ id: "quiz_a", title: "A copy" }),
      "junk",
    ];
    expect(readQuizBanks(rows, "quiz").map((b) => b.id)).toEqual(["quiz_a"]);
    expect(readQuizBanks(rows, "icebreaker").map((b) => b.id)).toEqual(["quiz_b"]);
    expect(readQuizBanks(undefined, "quiz")).toEqual([]);
  });
});
