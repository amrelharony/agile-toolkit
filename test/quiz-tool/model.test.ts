// @vitest-environment node
/**
 * Quiz's own modules (lib/quiz-tool) and its Markdown: the run reader
 * (old or bad rows normalised), a practice game as a run, weak topics and
 * team misses, the practice pool and its seeded game, copies from a
 * built-in set (cut to the room left), the closeness check against the
 * Guide, the quiz and question forms, the built-in links, and the exports.
 * And what the page loads with it: no built-in set, no Guide text, no AI
 * task and no runner until they're used.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { QuizBank, QuizItem, QuizRun } from "@/lib/stores/workspace-types";
import { gameFromQuestions, displayAnswer } from "@/lib/quiz/game";
import { practiceInit, practiceReducer, type PracticeState } from "@/lib/quiz/practice";
import { loadBuiltInSet, type BuiltInQuestion } from "@/lib/quiz/banks";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import { dayText, percentText, plural } from "@/lib/quiz-tool/format";
import {
  answerTotals,
  isExampleRun,
  practiceScore,
  readQuizRun,
  readQuizRuns,
  runFromPractice,
  teamMisses,
  weakTopics,
} from "@/lib/quiz-tool/runs";
import {
  COPY_AT_ONCE,
  copyIntoQuiz,
  holdsBuiltIn,
  practiceGame,
  practicePool,
  readyLine,
  removeQuestions,
  topicsOf,
} from "@/lib/quiz-tool/pick";
import {
  GUIDE_RUN_WORDS,
  closeToGuide,
  guideShingles,
  guideWords,
} from "@/lib/quiz-tool/closeness";
import {
  FILL_BRACKETS_FIRST,
  blankQuestion,
  draftOf,
  questionChanged,
  questionValues,
  rightOrder,
  tagsFrom,
  validateQuiz,
  validateQuizQuestion,
} from "@/lib/quiz-tool/form";
import { builtInLink, patternHref } from "@/lib/quiz-tool/links";
import { builtInQuestionsFor, builtInSetOf } from "@/lib/quiz-tool/refs";
import { quizRunsToMarkdown, quizToMarkdown, runScoreText } from "@/app/(tools)/quiz/markdown";
import { exampleId } from "@/lib/utils/example-id";
import { bank as fixtureBank, multi, order, poll, single, truefalse } from "../quiz/fixtures";

const AT = "2026-11-28T10:00:00.000Z";

const run = (over: Partial<QuizRun> & Pick<QuizRun, "id">): QuizRun => ({
  source: { builtInId: "scrum-guide" },
  title: "The Scrum Guide",
  mode: "practice",
  day: "2026-11-28",
  finishedAt: AT,
  questions: [{ prompt: "Q", answered: 1, right: 1 }],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

describe("format", () => {
  it("words counts, days and shares the British way", () => {
    expect(plural(1, "question")).toBe("1 question");
    expect(plural(3, "question")).toBe("3 questions");
    expect(dayText("2026-11-30")).toBe("30 Nov 2026");
    expect(dayText("not a day")).toBe("");
    expect(percentText(2, 3)).toBe("67%");
    expect(percentText(1, 0)).toBe("–");
  });
});

describe("readQuizRuns", () => {
  it("keeps a good run as it is, and drops what isn't one", () => {
    const good = run({ id: "qrun_good0001" });
    expect(readQuizRun(good)).toEqual(good);
    expect(readQuizRun(null)).toBeNull();
    expect(readQuizRun({ ...good, id: "bad id!" })).toBeNull();
    expect(readQuizRun({ ...good, mode: "party" })).toBeNull();
    expect(readQuizRun({ ...good, source: { nothing: 1 } })).toBeNull();
    expect(readQuizRun({ ...good, questions: [{ prompt: "" }] })).toBeNull();
  });

  it("clamps counts (right never above answered), cuts text and the list, and mends a missing day", () => {
    const read = readQuizRun({
      id: "qrun_messy001",
      source: { quizId: "quiz_1" },
      title: "x".repeat(300),
      mode: "live",
      finishedAt: AT,
      players: 500,
      questions: [
        ...Array.from({ length: 60 }, (_, i) => ({
          prompt: `Question ${i} ${"y".repeat(300)}`,
          topic: "z".repeat(50),
          answered: 3.7,
          right: 9,
        })),
      ],
    })!;
    expect(read.day).toBe("2026-11-28");
    expect(read.title).toHaveLength(QUIZ_CAPS.title);
    expect(read.players).toBe(99);
    expect(read.questions).toHaveLength(QUIZ_CAPS.gameItems);
    expect(read.questions[0]).toMatchObject({ answered: 3, right: 3 });
    expect(read.questions[0].prompt).toHaveLength(QUIZ_CAPS.prompt);
    expect(read.questions[0].topic).toHaveLength(QUIZ_CAPS.tag);
  });

  it("lists each id once, newest first", () => {
    const older = run({ id: "qrun_a", finishedAt: "2026-11-01T10:00:00.000Z", day: "2026-11-01" });
    const newer = run({ id: "qrun_b" });
    expect(
      readQuizRuns([older, newer, { ...older, title: "dup" }, "junk"]).map((r) => r.id)
    ).toEqual(["qrun_b", "qrun_a"]);
    expect(readQuizRuns("nope")).toEqual([]);
  });

  it("knows example runs, by their own id or the quiz they played", () => {
    expect(isExampleRun(run({ id: exampleId("r") }))).toBe(true);
    expect(isExampleRun(run({ id: "qrun_x", source: { quizId: exampleId("q") } }))).toBe(true);
    expect(isExampleRun(run({ id: "qrun_x" }))).toBe(false);
  });

  it("scores practice and team runs", () => {
    const p = run({
      id: "qrun_p",
      questions: [
        { prompt: "a", answered: 1, right: 1 },
        { prompt: "b", answered: 1, right: 0 },
        { prompt: "c", answered: 0, right: 0, skipped: true },
      ],
    });
    expect(practiceScore(p)).toEqual({ right: 1, of: 2 });
    expect(runScoreText(p)).toBe("1 of 2 right");
    const live = run({
      id: "qrun_l",
      mode: "live",
      players: 12,
      questions: [
        { prompt: "a", answered: 12, right: 3 },
        { prompt: "b", answered: 10, right: 9 },
      ],
    });
    expect(answerTotals(live)).toEqual({ right: 12, answered: 22 });
    expect(runScoreText(live)).toBe("12 players, 55% right");
    expect(teamMisses(live).map((q) => q.prompt)).toEqual(["a"]);
    expect(teamMisses(p)).toEqual([]);
  });
});

/** Answer every question of a practice game: right when `right(q)`, else wrong. */
function played(
  questions: QuizItem[],
  right: (q: Pick<QuizItem, "id">) => boolean,
  stopAfter = Infinity
): PracticeState {
  const game = gameFromQuestions(questions, { id: "g", title: "Practice", seed: 1 })!;
  let s = practiceReducer(practiceInit(game), { type: "start", now: 0 });
  for (let i = 0; i < game.questions.length && i < stopAfter; i++) {
    const q = game.questions[i];
    const pick = right(q)
      ? displayAnswer(q)
      : q.kind === "order"
        ? displayAnswer(q).slice().reverse()
        : [displayAnswer(q).length === 1 && displayAnswer(q)[0] === 0 ? 1 : 0];
    s = practiceReducer(s, { type: "answer", pick, now: 10 });
    s = practiceReducer(s, { type: "next", now: 20 });
  }
  if (s.phase !== "done") s = practiceReducer(s, { type: "finish" });
  return s;
}

describe("runFromPractice", () => {
  const base = {
    id: "qrun_new00001",
    source: { builtInId: "scrum-guide" },
    title: "The Scrum Guide",
    finishedAt: AT,
    day: "2026-11-28",
  };

  it("keeps counts per question with their topics and Guide parts, polls left out, unplayed ones skipped", () => {
    const s = played([single, multi, truefalse, poll], (q) => q.id !== multi.id, 2);
    const r = runFromPractice(s, {
      ...base,
      meta: (id) => (id === single.id ? { topic: "Roles", guideRef: "product-owner" } : undefined),
    })!;
    expect(r.mode).toBe("practice");
    expect(r.questions).toHaveLength(3);
    expect(r.questions.every((q) => q.answered <= 1 && q.right <= q.answered)).toBe(true);
    expect(r.questions.filter((q) => q.skipped)).toHaveLength(1);
    const first = r.questions.find((q) => q.prompt === single.prompt);
    if (first && !first.skipped)
      expect(first).toMatchObject({ topic: "Roles", guideRef: "product-owner" });
    expect(JSON.stringify(r)).not.toMatch(/Product Owner"|options/);
  });

  it("saves nothing when nothing graded was put to the player", () => {
    const s = played([single, multi], () => true, 0);
    expect(runFromPractice(s, base)).toBeNull();
  });
});

describe("weakTopics", () => {
  const q = (topic: string, right: boolean) => ({
    prompt: `${topic}?`,
    topic,
    answered: 1,
    right: right ? 1 : 0,
  });

  it("names topics asked 4 times or more with under 60% right, weakest first, from recent practice", () => {
    const runs = [
      run({
        id: "qrun_1",
        questions: [
          q("Artifacts", false),
          q("Artifacts", true),
          q("Events", true),
          q("Events", true),
        ],
      }),
      run({
        id: "qrun_2",
        source: { quizId: "quiz_mine" },
        finishedAt: "2026-11-29T10:00:00.000Z",
        questions: [
          q("Artifacts", false),
          q("artifacts ", false),
          q("Events", false),
          q("Events", true),
        ],
      }),
    ];
    // Artifacts: 1 of 4 right (weak); Events: 3 of 4 (not weak). The newest run names it.
    expect(weakTopics(runs)).toEqual([
      { topic: "Artifacts", asked: 4, right: 1, practice: "quiz_mine" },
    ]);
  });

  it("leaves example runs and runs on example quizzes out unless asked", () => {
    const runs = [
      run({
        id: exampleId("r1"),
        questions: [
          q("Artifacts", false),
          q("Artifacts", false),
          q("Artifacts", false),
          q("Artifacts", true),
        ],
      }),
    ];
    expect(weakTopics(runs)).toEqual([]);
    expect(weakTopics(runs, { includeExamples: true })).toHaveLength(1);
    const onExample = [{ ...runs[0], id: "qrun_x", source: { quizId: exampleId("q") } }];
    expect(weakTopics(onExample)).toEqual([]);
  });

  it("reads only the last 10 practice runs, and never a team run", () => {
    const old = run({
      id: "qrun_old",
      finishedAt: "2026-10-01T10:00:00.000Z",
      questions: [q("Old", false), q("Old", false), q("Old", false), q("Old", false)],
    });
    const recent = Array.from({ length: 10 }, (_, i) =>
      run({
        id: `qrun_r${i}`,
        finishedAt: `2026-11-${String(10 + i).padStart(2, "0")}T10:00:00.000Z`,
      })
    );
    expect(weakTopics([old, ...recent])).toEqual([]);
    const live = run({
      id: "qrun_live",
      mode: "live",
      questions: [{ prompt: "x", topic: "Live", answered: 9, right: 0 }],
    });
    expect(weakTopics([live])).toEqual([]);
  });
});

describe("the practice pool and game", () => {
  const withDraft: QuizItem = { ...single, id: "qq_draft001", prompt: "A draft?", checked: false };
  const tagged = (q: QuizItem, tags: string[]): QuizItem => ({ ...q, tags });

  it("plays only playable questions, never a poll, on the topic picked", () => {
    const pool = practicePool([
      tagged(single, ["Roles"]),
      tagged(multi, ["Events"]),
      poll,
      withDraft,
    ]);
    expect(pool.map((q) => q.id)).toEqual([single.id, multi.id]);
    expect(
      practicePool([tagged(single, ["Roles"]), tagged(multi, ["Events"])], "roles").map((q) => q.id)
    ).toEqual([single.id]);
    expect(
      topicsOf([
        tagged(single, ["Roles"]),
        tagged(multi, ["roles", "Events"]),
        tagged(withDraft, ["Drafts"]),
      ])
    ).toEqual(["Roles", "Events"]);
  });

  it("repeats a game with the same seed, cuts it to the count, and times every question with a timer", () => {
    const pool = [single, multi, truefalse, order];
    const a = practiceGame(pool, { id: "a", title: "T", seed: 7, count: 0, timer: 0 })!;
    const b = practiceGame(pool, { id: "b", title: "T", seed: 7, count: 0, timer: 0 })!;
    expect(a.questions.map((q) => q.id)).toEqual(b.questions.map((q) => q.id));
    expect(
      practiceGame(pool, { id: "c", title: "T", seed: 7, count: 5, timer: 0 })!.questions
    ).toHaveLength(4);
    const two = practiceGame(pool.slice(0, 2), {
      id: "d",
      title: "T",
      seed: 1,
      count: 5,
      timer: 0,
    })!;
    expect(two.questions).toHaveLength(2);
    const timed = practiceGame([{ ...single, seconds: 10 }], {
      id: "e",
      title: "T",
      seed: 1,
      count: 0,
      timer: 60,
    })!;
    expect(timed.questions[0].seconds).toBe(60);
    expect(timed.speed).toBe(false);
    expect(practiceGame([poll], { id: "f", title: "T", seed: 1, count: 0, timer: 0 })).toBeNull();
  });

  it("says how many of a quiz's questions are ready, only when some aren't", () => {
    expect(readyLine(fixtureBank())).toBe("");
    const b = fixtureBank({ questions: [single, withDraft, { ...multi, checked: false }] });
    expect(readyLine(b)).toBe("1 of 3 questions is ready");
    expect(readyLine(fixtureBank({ questions: [single, multi, withDraft] }))).toBe(
      "2 of 3 questions are ready"
    );
  });
});

describe("copies from a built-in set", () => {
  let set: BuiltInQuestion[] = [];
  const empty = (n = 0): QuizBank =>
    fixtureBank({
      questions: Array.from({ length: n }, (_, i) => ({
        ...single,
        id: `qq_fill${i}`,
        prompt: `Filler ${i}?`,
      })),
    });

  it("copies with new ids, the built-in id as ref and its topic as a tag, checked as asked", async () => {
    set = (await loadBuiltInSet("scrum-guide"))!.questions;
    const r = copyIntoQuiz(empty(), set.slice(0, 2), { checked: true });
    expect(r.added).toHaveLength(2);
    expect(r.added[0]).toMatchObject({
      ref: set[0].id,
      source: "bank",
      checked: true,
      tags: [set[0].topic],
    });
    expect(r.added[0].id).not.toBe(set[0].id);
    expect(r.bank.questions).toHaveLength(2);
    expect(copyIntoQuiz(empty(), set.slice(0, 1), { checked: false }).added[0].checked).toBe(false);
    expect(
      removeQuestions(
        r.bank,
        r.added.map((q) => q.id)
      ).questions
    ).toEqual([]);
  });

  it("skips what the quiz holds, and cuts to the room left and 20 at once", () => {
    const first = copyIntoQuiz(empty(), set.slice(0, 1), { checked: true });
    expect(holdsBuiltIn(first.bank, set[0])).toBe(true);
    const again = copyIntoQuiz(first.bank, set.slice(0, 3), { checked: true });
    expect(again).toMatchObject({ repeated: 1, noRoom: 0 });
    expect(again.added).toHaveLength(2);
    const nearlyFull = copyIntoQuiz(empty(QUIZ_CAPS.bankItems - 2), set.slice(0, 5), {
      checked: true,
    });
    expect(nearlyFull.added).toHaveLength(2);
    expect(nearlyFull.noRoom).toBe(3);
    expect(copyIntoQuiz(empty(), set, { checked: true }).added).toHaveLength(COPY_AT_ONCE);
  });

  it("links a built-in question to its Guide part or its pattern", async () => {
    expect(builtInLink(set[0])).toMatchObject({
      label: "Read it in the Scrum Guide",
      href: `/scrum-guide#sg-${set[0].guideRef}`,
    });
    const patterns = (await loadBuiltInSet("scrum-patterns"))!.questions;
    const p = patterns[0];
    expect(builtInLink(p)?.href).toBe(patternHref(p.patternId!));
    expect(builtInLink(p)?.label).toMatch(/^Read about \S/);
    expect(builtInLink({})).toBeNull();
    expect(builtInSetOf("scrum-guide-03")).toBe("scrum-guide");
    expect(builtInSetOf("nope-03")).toBeNull();
    const found = await builtInQuestionsFor(["scrum-guide-03", "flow-01", undefined, "junk"]);
    expect(found.get("scrum-guide-03")?.prompt).toBe(set[2].prompt);
    expect(found.has("flow-01")).toBe(true);
  });
});

describe("closeToGuide", () => {
  const guide = [
    "The Product Owner is also accountable for effective Product Backlog management, which includes:",
    "Scrum is founded on empiricism and lean thinking.",
  ].join("\n");
  const shingles = guideShingles(guide);

  it("normalises the one way: case, curly apostrophes and punctuation", () => {
    expect(guideWords("It’s the Team’s  Sprint-Goal, OK?")).toEqual([
      "it's",
      "the",
      "team's",
      "sprintgoal",
      "ok",
    ]);
  });

  it("flags a question that shares 8 words in a row with the Guide, in any of its words", () => {
    const close = {
      prompt: "Who is accountable?",
      options: [
        "The PRODUCT OWNER is also accountable for effective Product Backlog management",
        "Nobody",
      ],
    };
    expect(closeToGuide(close, shingles)).toBe(true);
    // Exactly 8 words in a row is close; 7 isn't.
    expect(
      closeToGuide(
        { prompt: "Is Scrum founded on empiricism and lean thinking?", options: ["a", "b"] },
        shingles
      )
    ).toBe(false);
    expect(
      closeToGuide(
        { prompt: "Yes: scrum is founded on empiricism and lean thinking", options: ["a", "b"] },
        shingles
      )
    ).toBe(true);
    expect(
      closeToGuide(
        { ...single, explain: "Ordering the backlog is the Product Owner's call." },
        shingles
      )
    ).toBe(false);
    expect(closeToGuide(close, new Set())).toBe(false);
    expect(GUIDE_RUN_WORDS).toBe(8);
  });
});

describe("the forms", () => {
  it("checks a quiz's title and about text", () => {
    expect(validateQuiz({ title: "  ", about: "" })).toEqual({
      ok: false,
      errors: { title: "Give the quiz a title." },
    });
    expect(validateQuiz({ title: "x".repeat(121), about: "" }).ok).toBe(false);
    expect(validateQuiz({ title: " Our  DoD ", about: "" })).toEqual({
      ok: true,
      values: { title: "Our DoD" },
    });
  });

  it("words the engine's rules on the field each is about", () => {
    const d = {
      ...blankQuestion(),
      prompt: "Who orders the backlog?",
      options: ["Same", "same", "Other"],
    };
    const r = validateQuizQuestion(d);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.options).toBe("Two options are the same.");
      expect(r.errors.answer).toBe("Pick the right answer.");
    }
    const brackets = validateQuizQuestion({
      ...d,
      options: ["[Right]", "Wrong", "Other"],
      answer: [0],
    });
    expect(brackets).toEqual({ ok: false, errors: { options: FILL_BRACKETS_FIRST } });
  });

  it("settles each kind's answer: true or false's options, an order's own order, a poll's none", () => {
    const tf = questionValues({ ...blankQuestion("truefalse"), prompt: "Q?", answer: [1] });
    expect(tf).toMatchObject({ options: ["True", "False"], answer: [1] });
    const ord = validateQuizQuestion({
      ...blankQuestion("order"),
      prompt: "Order?",
      options: ["a", "b", "c"],
    });
    expect(ord).toMatchObject({ ok: true, values: { answer: [0, 1, 2] } });
    const p = validateQuizQuestion({
      ...blankQuestion("poll"),
      prompt: "Pick?",
      options: ["a", "b"],
      answer: [0],
    });
    expect(p).toMatchObject({ ok: true, values: { answer: [] } });
    const m = validateQuizQuestion({
      ...blankQuestion("multi"),
      prompt: "Which?",
      options: ["a", "b"],
      answer: [0, 1],
    });
    expect(m).toMatchObject({ ok: false, errors: { answer: "Leave at least one option wrong." } });
    expect(tagsFrom(" Roles, roles ,, Events ")).toEqual(["Roles", "Events"]);
  });

  it("reads an order question's right order from its answer, not from how the options are stored", () => {
    const shuffled: QuizItem = { ...order, answer: [2, 0, 3, 1] };
    const right = ["Sprint Review", "Sprint Planning", "Sprint Retrospective", "Daily Scrum"];
    expect(rightOrder(shuffled)).toEqual(right);
    expect(rightOrder(order)).toEqual(order.options);
    expect(rightOrder(single)).toEqual(single.options);
    // The form starts from the right order, and saving it unchanged isn't a change.
    const d = draftOf(shuffled);
    expect(d.options).toEqual(right);
    const saved = questionValues(d);
    expect(saved).toMatchObject({ options: right, answer: [0, 1, 2, 3] });
    expect(questionChanged(saved, shuffled)).toBe(false);
    expect(questionChanged({ ...saved, options: right.slice().reverse() }, shuffled)).toBe(true);
    expect(questionChanged({ ...questionValues(draftOf(single)), answer: [1] }, single)).toBe(true);
  });
});

describe("the Markdown", () => {
  it("exports a quiz's playable questions, lettered, with the answers and why", () => {
    const b = fixtureBank({
      about: "For new joiners.",
      questions: [
        single,
        order,
        poll,
        { ...multi, checked: false },
        { ...truefalse, prompt: "[fill] me" },
      ],
    });
    const md = quizToMarkdown(b, { answers: true });
    expect(md).toContain("# Scrum basics");
    expect(md).toContain("## 1. Who orders the Product Backlog?");
    expect(md).toContain("A. The Product Owner (answer)");
    expect(md).toContain("Why: Ordering the backlog is the Product Owner's call.");
    expect(md).toContain("The options are in the right order.");
    expect(md).toContain("A poll: no right answer.");
    expect(md).not.toContain("Which of these are Scrum events?");
    expect(md).toContain("2 questions still to check.");
    const hidden = quizToMarkdown(b, { answers: false });
    expect(hidden).not.toContain("(answer)");
    expect(hidden).not.toContain("Why:");
    expect(quizToMarkdown(null, { answers: true })).toContain("No quiz yet.");
  });

  it("lists an order question in its answer's order, which isn't always the stored order", () => {
    const shuffled: QuizItem = { ...order, answer: [2, 0, 3, 1] };
    const md = quizToMarkdown(fixtureBank({ questions: [shuffled] }), { answers: true });
    expect(md).toContain(
      "A. Sprint Review\nB. Sprint Planning\nC. Sprint Retrospective\nD. Daily Scrum\n\nThe options are in the right order."
    );
  });

  it("exports results as a table and the weak topics, with no names", () => {
    const runs = [
      run({
        id: "qrun_live",
        mode: "live",
        players: 12,
        title: "Team | quiz",
        questions: [{ prompt: "a", answered: 12, right: 6 }],
      }),
      run({ id: "qrun_p" }),
    ];
    const md = quizRunsToMarkdown(runs, { today: "2026-12-01" });
    expect(md).toContain("Exported 1 Dec 2026.");
    expect(md).toContain("| 28 Nov 2026 | Team \\| quiz | Live | 1 | 12 players, 50% right |");
    expect(md).toContain("| 28 Nov 2026 | The Scrum Guide | Practice | 1 | 1 of 1 right |");
    expect(md).toContain("## Weak topics");
    expect(quizRunsToMarkdown([], { today: "2026-12-01" })).toContain("No results yet.");
  });
});

describe("what the page loads with it", () => {
  const dir = path.resolve(__dirname, "../../src/app/(tools)/quiz");
  /** The modules the page imports statically, with no dynamic import between. */
  const PAGE = [
    "quiz-client.tsx",
    "practise-tab.tsx",
    "quizzes-tab.tsx",
    "quiz-view.tsx",
    "question-row.tsx",
    "question-form.tsx",
    "quiz-form.tsx",
    "results-tab.tsx",
    "markdown.ts",
    "example.ts",
    "store.ts",
  ];
  const statics = (file: string) =>
    Array.from(
      readFileSync(path.join(dir, file), "utf8").matchAll(
        /^import\s+(?!type\b)[^;]*?from\s+"([^"]+)"/gm
      )
    ).map((m) => m[1]);

  it("loads no built-in set, Guide text, id list, AI task, runner, room or panel until they're used", () => {
    for (const file of PAGE) {
      for (const spec of statics(file)) {
        expect(spec, `${file}: ${spec}`).not.toMatch(
          /lib\/quiz\/banks\/(?!index$)|scrum-guide\/(guide-2020|ids)|scrum-patterns\/ids|lib\/ai\/tasks|components\/quiz\/practice-runner|components\/collab\/quiz-room|quiz-tool\/links|^\.\/(practice-run|copy-panel|draft-panel|live-tab|screen-run)$/
        );
      }
    }
    // The Live quiz tab loads on first use, and the room and the runner only when used.
    for (const spec of statics("live-tab.tsx")) {
      expect(spec, `live-tab.tsx: ${spec}`).not.toMatch(
        /lib\/quiz\/banks\/(?!index$)|lib\/ai|components\/ai|components\/quiz\/practice-runner|components\/collab\/quiz-room|^\.\/(practice-run|screen-run)$/
      );
    }
    const lib = readFileSync(
      path.resolve(__dirname, "../../src/lib/quiz-tool/closeness.ts"),
      "utf8"
    );
    expect(lib).not.toMatch(/^import\s+(?!type\b)[^;]*scrum-guide/m);
    expect(lib).toMatch(/import\("@\/lib\/scrum-guide\/guide-2020"\)/);
  });
});
