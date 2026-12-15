/**
 * tool.quiz.* — Quiz's own verbs, in the browser and over MCP:
 *
 *   1. registration — two reads and four writes, each with an MCP handler,
 *      none kept from visitors (the room verbs stay closed to them).
 *   2. list_state — the built-in sets, Quiz's own quizzes (never another
 *      tool's) in counts, recent results, weak topics; under its size cap.
 *   3. get_questions — playable questions only (never a draft or a poll),
 *      with their links; under its size cap at the caps.
 *   4. create_quiz, add_questions, copy_questions, remove_question —
 *      nothing Amr writes is ever checked; the example is never written;
 *      a full quiz, an unknown id and a repeat are refused with `added:
 *      false`; over MCP they are the user's rows.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { QuizBank, QuizItem, QuizRun } from "@/lib/stores/workspace-types";

const server = vi.hoisted(() => ({ rows: new Map<string, { id: string }>() }));

vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  const key = (kind: string, id: string) => `${kind}/${id}`;
  return {
    ...actual,
    serverListEntities: vi.fn(async (_u: string, kind: string) =>
      Array.from(server.rows.entries())
        .filter(([k]) => k.startsWith(`${kind}/`))
        .map(([, v]) => v)
    ),
    serverGetEntity: vi.fn(
      async (_u: string, kind: string, id: string) => server.rows.get(key(kind, id)) ?? null
    ),
    serverUpsertEntity: vi.fn(async (_u: string, kind: string, e: { id: string }) => {
      server.rows.set(key(kind, e.id), e);
    }),
  };
});

import { registry } from "@/lib/actions/registry";
import { QUIZ_RESULT_CHARS } from "@/lib/actions/tools/quiz";
import "@/lib/actions/tools/quiz";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { QUIZ_BANK_KIND, QUIZ_RUN_KIND } from "@/lib/stores/workspace-types";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import { exampleId } from "@/lib/utils/example-id";

const ctx = (source: "agent" | "mcp" = "agent") => ({
  userId: "u",
  source,
  squadProfileIds: [] as string[],
});
const run = async <T = Record<string, unknown>>(
  verb: string,
  params: Record<string, unknown> = {},
  onServer = false
) => {
  const a = registry.get(`tool.quiz.${verb}`)!;
  const handler = onServer ? (a.mcpHandler ?? a.handler) : a.handler;
  return (await handler(a.paramsSchema.parse(params), ctx(onServer ? "mcp" : "agent"))) as T;
};

const AT = "2026-11-28T10:00:00.000Z";
const q = (id: string, over: Partial<QuizItem> = {}): QuizItem => ({
  id,
  kind: "single",
  prompt: `Question ${id}?`,
  options: ["Yes", "No"],
  answer: [0],
  ...over,
});
const quiz = (over: Partial<QuizBank> & Pick<QuizBank, "id">): QuizBank => ({
  toolId: "quiz",
  title: "Our Definition of Done",
  questions: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const result = (over: Partial<QuizRun> & Pick<QuizRun, "id">): QuizRun => ({
  source: { builtInId: "scrum-guide" },
  title: "The Scrum Guide",
  mode: "practice",
  day: "2026-11-28",
  finishedAt: AT,
  questions: [{ prompt: "Q", topic: "Artifacts", answered: 1, right: 0 }],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

const ws = () => useWorkspaceStore.getState();
const stored = (id: string) => (ws().quizBanks ?? []).find((b) => b.id === id)!;
const NEW_QUESTION = {
  kind: "single",
  prompt: "Who reviews our code?",
  options: ["Someone else", "Nobody"],
  answer: [0],
  explain: "A second pair of eyes.",
  tags: ["Reviews", " reviews "],
};

beforeEach(() => {
  server.rows.clear();
  useWorkspaceStore.setState({ quizBanks: [], quizRuns: [] });
});

describe("tool.quiz — registration", () => {
  it("has two reads and four writes, each over MCP too, and none kept from visitors", () => {
    const reads = ["list_state", "get_questions"];
    const writes = ["create_quiz", "add_questions", "copy_questions", "remove_question"];
    for (const verb of [...reads, ...writes]) {
      const a = registry.get(`tool.quiz.${verb}`);
      expect(a?.mcpHandler, verb).toBeTypeOf("function");
      expect(a?.visitor, verb).not.toBe(false);
      expect(a?.category, verb).toBe(reads.includes(verb) ? "read" : "write");
    }
    // The room verbs are untouched: still closed to visitors.
    expect(registry.get("tool.quiz.next")?.visitor).toBe(false);
  });
});

describe("tool.quiz.list_state", () => {
  it("lists the built-in sets, Quiz's own quizzes in counts, recent results and weak topics", async () => {
    useWorkspaceStore.setState({
      quizBanks: [
        quiz({
          id: "quiz_dod",
          questions: [
            q("qq_1"),
            q("qq_2", { checked: false, source: "ai" }),
            q("qq_3", { prompt: "[fill]" }),
          ],
        }),
        quiz({ id: "quiz_ice", toolId: "icebreaker", title: "Party game" }),
        quiz({ id: exampleId("quiz-dod"), title: "Example" }),
      ],
      quizRuns: [
        result({
          id: "qrun_1",
          questions: Array.from({ length: 4 }, (_, i) => ({
            prompt: `A${i}`,
            topic: "Artifacts",
            answered: 1,
            right: 0,
          })),
        }),
        result({
          id: "qrun_2",
          mode: "live",
          players: 12,
          questions: [{ prompt: "a", answered: 12, right: 9 }],
        }),
      ],
    });
    const out = await run<{
      builtIn: { id: string; questions: number }[];
      quizzes: Record<string, unknown>[];
      recent: Record<string, unknown>[];
      weakTopics: Record<string, unknown>[];
      moreQuizzes: number;
    }>("list_state");
    expect(out.builtIn.map((s) => s.id)).toEqual([
      "scrum-guide",
      "scrum-in-practice",
      "product-ownership",
      "flow",
      "scrum-patterns",
    ]);
    expect(out.quizzes.map((b) => b.id).sort()).toEqual([exampleId("quiz-dod"), "quiz_dod"].sort());
    expect(out.quizzes.find((b) => b.id === "quiz_dod")).toMatchObject({
      questions: 3,
      playable: 1,
      toCheck: 1,
      example: false,
    });
    expect(out.recent.find((r) => r.id === "qrun_2")).toMatchObject({
      mode: "live",
      players: 12,
      right: 9,
    });
    expect(out.weakTopics).toEqual([{ topic: "Artifacts", asked: 4, right: 0 }]);
    expect(JSON.stringify(out)).not.toContain("Party game");
  });

  it("stays under its size at the caps, saying how many quizzes it left out", async () => {
    const long = "x".repeat(QUIZ_CAPS.title);
    useWorkspaceStore.setState({
      quizBanks: Array.from({ length: 30 }, (_, i) =>
        quiz({ id: `quiz_${String(i).padStart(4, "0")}`, title: long })
      ),
      quizRuns: Array.from({ length: 12 }, (_, i) => result({ id: `qrun_${i}`, title: long })),
    });
    const out = await run<{ quizzes: unknown[]; moreQuizzes: number }>("list_state");
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(QUIZ_RESULT_CHARS);
    expect(out.quizzes.length + out.moreQuizzes).toBe(30);
    expect(out.moreQuizzes).toBeGreaterThan(0);
  });
});

describe("tool.quiz.get_questions", () => {
  it("hands out playable questions from a built-in set, with their answers and Guide links", async () => {
    const out = await run<{ found: true; questions: Record<string, unknown>[]; more: boolean }>(
      "get_questions",
      { builtInId: "scrum-guide", count: 5 }
    );
    expect(out.found).toBe(true);
    expect(out.questions).toHaveLength(5);
    expect(out.more).toBe(true);
    for (const x of out.questions) {
      expect(x.id).toMatch(/^scrum-guide-\d{2}$/);
      expect(x.link).toMatch(/^\/scrum-guide#sg-/);
      expect(Array.isArray(x.answer)).toBe(true);
    }
  });

  it("never hands out a draft, a question with brackets or a poll, and filters by topic", async () => {
    useWorkspaceStore.setState({
      quizBanks: [
        quiz({
          id: "quiz_dod",
          questions: [
            q("qq_ready", { tags: ["Reviews"] }),
            q("qq_draft", { checked: false, source: "ai", tags: ["Reviews"] }),
            q("qq_brackets", { prompt: "Who [does what]?", tags: ["Reviews"] }),
            q("qq_poll", { kind: "poll", answer: [], tags: ["Reviews"] }),
            q("qq_other", { tags: ["Quality"] }),
          ],
        }),
      ],
    });
    const out = await run<{ questions: { id: string; link: unknown }[] }>("get_questions", {
      quizId: "quiz_dod",
      topic: "reviews",
      count: 5,
    });
    expect(out.questions.map((x) => x.id)).toEqual(["qq_ready"]);
    expect(out.questions[0].link).toBeNull();
    expect(await run("get_questions", { quizId: "quiz_dod", topic: "Nothing here" })).toMatchObject(
      { found: false, reason: "nothing_playable" }
    );
  });

  it("links a quiz's copy of a built-in question to where to read more", async () => {
    useWorkspaceStore.setState({
      quizBanks: [
        quiz({
          id: "quiz_c",
          questions: [q("qq_copy", { ref: "scrum-guide-03", source: "bank", checked: true })],
        }),
      ],
    });
    const out = await run<{ questions: { link: string }[] }>("get_questions", { quizId: "quiz_c" });
    expect(out.questions[0].link).toMatch(/^\/scrum-guide#sg-/);
  });

  it("refuses when it can't tell what to read, and never reads another tool's quiz", async () => {
    useWorkspaceStore.setState({
      quizBanks: [quiz({ id: "quiz_ice", toolId: "icebreaker", questions: [q("qq_1")] })],
    });
    expect(await run("get_questions", {})).toMatchObject({ found: false, reason: "pick_one" });
    expect(await run("get_questions", { builtInId: "nope" })).toMatchObject({
      found: false,
      reason: "not_found",
    });
    expect(await run("get_questions", { quizId: "quiz_ice" })).toMatchObject({
      found: false,
      reason: "not_found",
    });
  });

  it("stays under its size with questions at their caps", async () => {
    const big = "語".repeat(QUIZ_CAPS.prompt);
    useWorkspaceStore.setState({
      quizBanks: [
        quiz({
          id: "quiz_big",
          questions: Array.from({ length: 6 }, (_, i) =>
            q(`qq_big${i}`, {
              prompt: `${i}${big}`.slice(0, QUIZ_CAPS.prompt),
              options: Array.from(
                { length: QUIZ_CAPS.maxOptions },
                (_, j) => `${j}${"語".repeat(QUIZ_CAPS.option - 1)}`
              ),
              answer: [0],
              explain: "語".repeat(QUIZ_CAPS.explain),
            })
          ),
        }),
      ],
    });
    const out = await run<{ questions: unknown[]; more: boolean }>("get_questions", {
      quizId: "quiz_big",
      count: 5,
    });
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(QUIZ_RESULT_CHARS);
    expect(out.questions.length).toBeGreaterThan(0);
    expect(out.more).toBe(true);
  });
});

describe("tool.quiz writes", () => {
  it("creates an empty quiz of Quiz's own", async () => {
    const out = await run<{ created: true; quizId: string }>("create_quiz", {
      title: "  Retro   basics ",
      about: "For new joiners.",
    });
    expect(out.created).toBe(true);
    expect(stored(out.quizId)).toMatchObject({
      toolId: "quiz",
      title: "Retro basics",
      about: "For new joiners.",
      questions: [],
    });
  });

  it("adds Amr's questions as drafts to check, never checked, skipping repeats and bad ones", async () => {
    useWorkspaceStore.setState({ quizBanks: [quiz({ id: "quiz_dod", questions: [q("qq_1")] })] });
    const out = await run<{ added: number; skipped: number; ids: string[] }>("add_questions", {
      quizId: "quiz_dod",
      questions: [
        NEW_QUESTION,
        { ...NEW_QUESTION, prompt: "who reviews  our code?" },
        { kind: "single", prompt: "Bad?", options: ["a", "b"], answer: [7] },
        { ...NEW_QUESTION, prompt: "Who merges?", checked: true },
      ],
    });
    expect(out).toMatchObject({ added: 2, skipped: 2 });
    const added = stored("quiz_dod").questions.slice(1);
    expect(added).toHaveLength(2);
    for (const x of added) expect(x).toMatchObject({ checked: false, source: "ai" });
    expect(added[0].tags).toEqual(["Reviews"]);
    expect(stored("quiz_dod").updatedAt).not.toBe(AT);
  });

  it("refuses with added: false when nothing fits, for an unknown, example or full quiz", async () => {
    const full = Array.from({ length: QUIZ_CAPS.bankItems }, (_, i) => q(`qq_f${i}`));
    useWorkspaceStore.setState({
      quizBanks: [
        quiz({ id: "quiz_full", questions: full }),
        quiz({ id: exampleId("quiz-dod") }),
        quiz({ id: "quiz_ice", toolId: "icebreaker" }),
      ],
    });
    const add = (quizId: string) => run("add_questions", { quizId, questions: [NEW_QUESTION] });
    expect(await add("quiz_full")).toMatchObject({ added: false, reason: "full", skipped: 1 });
    expect(await add(exampleId("quiz-dod"))).toMatchObject({ added: false, reason: "example" });
    expect(await add("quiz_ice")).toMatchObject({ added: false, reason: "not_found" });
    expect(await add("quiz_none")).toMatchObject({ added: false, reason: "not_found" });
    expect(
      await run("add_questions", {
        quizId: exampleId("quiz-dod"),
        questions: [NEW_QUESTION],
      })
    ).toMatchObject({ added: false });
    expect(stored(exampleId("quiz-dod")).questions).toEqual([]);
  });

  it("copies built-in questions as drafts to check, skipping what the quiz holds", async () => {
    useWorkspaceStore.setState({ quizBanks: [quiz({ id: "quiz_dod" })] });
    const first = await run<{ added: number; ids: string[] }>("copy_questions", {
      quizId: "quiz_dod",
      builtInId: "scrum-guide",
      questionIds: ["scrum-guide-01", "scrum-guide-02", "nope"],
    });
    expect(first).toMatchObject({ added: 2, skipped: 1 });
    const copies = stored("quiz_dod").questions;
    expect(copies[0]).toMatchObject({ ref: "scrum-guide-01", source: "bank", checked: false });
    expect(
      await run("copy_questions", {
        quizId: "quiz_dod",
        builtInId: "scrum-guide",
        questionIds: ["scrum-guide-01"],
      })
    ).toMatchObject({ added: false, reason: "invalid" });
    const rest = await run<{ added: number }>("copy_questions", {
      quizId: "quiz_dod",
      builtInId: "scrum-guide",
    });
    expect(rest.added).toBe(18);
    expect(await run("copy_questions", { quizId: "quiz_dod", builtInId: "nope" })).toMatchObject({
      added: false,
      reason: "not_found",
    });
  });

  it("removes a question, and refuses an unknown one or the example", async () => {
    useWorkspaceStore.setState({
      quizBanks: [
        quiz({ id: "quiz_dod", questions: [q("qq_1"), q("qq_2")] }),
        quiz({ id: exampleId("quiz-dod"), questions: [q("qq_1")] }),
      ],
    });
    expect(await run("remove_question", { quizId: "quiz_dod", questionId: "qq_1" })).toEqual({
      removed: true,
    });
    expect(stored("quiz_dod").questions.map((x) => x.id)).toEqual(["qq_2"]);
    expect(await run("remove_question", { quizId: "quiz_dod", questionId: "qq_1" })).toMatchObject({
      removed: false,
      reason: "not_found",
    });
    expect(
      await run("remove_question", { quizId: exampleId("quiz-dod"), questionId: "qq_1" })
    ).toMatchObject({ removed: false, reason: "example" });
  });
});

describe("tool.quiz confirm cards", () => {
  const detail = (verb: string, p: Record<string, unknown>) => {
    const action = registry.get(`tool.quiz.${verb}`)!;
    return action.confirmDetail!(action.paramsSchema.parse(p) as never);
  };
  const full = () => Array.from({ length: QUIZ_CAPS.bankItems }, (_, i) => q(`qq_f${i}`));

  it("names the quiz and the question remove_question takes out", async () => {
    useWorkspaceStore.setState({
      quizBanks: [
        quiz({ id: "quiz_dod", questions: [q("qq_1", { prompt: "Who reviews our code?" })] }),
        quiz({ id: exampleId("quiz-dod"), questions: [q("qq_1")] }),
      ],
    });
    expect(await detail("remove_question", { quizId: "quiz_dod", questionId: "qq_1" })).toBe(
      "Quiz: “Our Definition of Done” · Question: “Who reviews our code?”"
    );
    // remove_question would refuse: the card falls back to its own reading.
    expect(await detail("remove_question", { quizId: "quiz_dod", questionId: "qq_9" })).toBeNull();
    expect(await detail("remove_question", { quizId: "quiz_no", questionId: "qq_1" })).toBeNull();
    expect(
      await detail("remove_question", { quizId: exampleId("quiz-dod"), questionId: "qq_1" })
    ).toBeNull();
  });

  it("names the quiz and quotes the first questions add_questions adds, never a repeat", async () => {
    useWorkspaceStore.setState({
      quizBanks: [
        quiz({ id: "quiz_dod", questions: [q("qq_1", { prompt: "Who merges?" })] }),
        quiz({ id: "quiz_full", questions: full() }),
      ],
    });
    const questions = [
      { ...NEW_QUESTION, prompt: "who merges?" },
      NEW_QUESTION,
      { ...NEW_QUESTION, prompt: "Who deploys?" },
      { ...NEW_QUESTION, prompt: "Who tests?" },
    ];
    expect(await detail("add_questions", { quizId: "quiz_dod", questions })).toBe(
      "Quiz: “Our Definition of Done” · Questions: “Who reviews our code?”, “Who deploys?” and 1 more"
    );
    // add_questions would refuse: nothing goes in, or the quiz is full, unknown or an example.
    const bad = { kind: "single", prompt: "Bad?", options: ["a", "b"], answer: [7] };
    expect(await detail("add_questions", { quizId: "quiz_dod", questions: [bad] })).toBeNull();
    expect(
      await detail("add_questions", { quizId: "quiz_full", questions: [NEW_QUESTION] })
    ).toBeNull();
    expect(
      await detail("add_questions", { quizId: "quiz_no", questions: [NEW_QUESTION] })
    ).toBeNull();
  });

  it("names the quiz and the built-in set copy_questions copies from, and how much", async () => {
    useWorkspaceStore.setState({
      quizBanks: [
        quiz({ id: "quiz_dod" }),
        quiz({ id: "quiz_two", title: "Scrum basics" }),
        quiz({ id: "quiz_full", questions: full() }),
        quiz({ id: exampleId("quiz-dod") }),
      ],
    });
    // Without questionIds: the whole set, or what the quiz doesn't hold yet.
    expect(await detail("copy_questions", { quizId: "quiz_dod", builtInId: "scrum-guide" })).toBe(
      "Quiz: “Our Definition of Done” · Built-in set: The Scrum Guide · All 20 questions"
    );
    await run("copy_questions", {
      quizId: "quiz_two",
      builtInId: "scrum-guide",
      questionIds: ["scrum-guide-01", "scrum-guide-02"],
    });
    expect(await detail("copy_questions", { quizId: "quiz_two", builtInId: "scrum-guide" })).toBe(
      "Quiz: “Scrum basics” · Built-in set: The Scrum Guide · 18 of its 20 questions"
    );
    // With questionIds: the first quoted, by their words.
    expect(
      await detail("copy_questions", {
        quizId: "quiz_dod",
        builtInId: "scrum-guide",
        questionIds: ["scrum-guide-01", "nope", "scrum-guide-02"],
      })
    ).toBe(
      "Quiz: “Our Definition of Done” · Built-in set: The Scrum Guide · Questions: “How does the 2020 Scrum Guide describe…”, “Scrum rests on empiricism and on which…”"
    );
    // copy_questions would refuse: the card falls back to its own reading.
    const refused = [
      { quizId: "quiz_two", builtInId: "scrum-guide", questionIds: ["scrum-guide-01"] },
      { quizId: "quiz_dod", builtInId: "nope" },
      { quizId: "quiz_full", builtInId: "flow" },
      { quizId: exampleId("quiz-dod"), builtInId: "flow" },
      { quizId: "quiz_no", builtInId: "flow" },
    ];
    for (const p of refused) expect(await detail("copy_questions", p), p.quizId).toBeNull();
  });
});

describe("tool.quiz over MCP", () => {
  it("reads and writes the user's rows on the server, never the browser store", async () => {
    server.rows.set(`${QUIZ_BANK_KIND}/quiz_srv`, quiz({ id: "quiz_srv", questions: [q("qq_1")] }));
    server.rows.set(`${QUIZ_RUN_KIND}/qrun_srv`, result({ id: "qrun_srv" }));
    const state = await run<{ quizzes: { id: string }[]; recent: { id: string }[] }>(
      "list_state",
      {},
      true
    );
    expect(state.quizzes.map((b) => b.id)).toEqual(["quiz_srv"]);
    expect(state.recent.map((r) => r.id)).toEqual(["qrun_srv"]);

    const made = await run<{ quizId: string }>("create_quiz", { title: "Server quiz" }, true);
    expect(server.rows.get(`${QUIZ_BANK_KIND}/${made.quizId}`)).toMatchObject({ toolId: "quiz" });
    expect(ws().quizBanks).toEqual([]);

    expect(
      await run("add_questions", { quizId: "quiz_srv", questions: [NEW_QUESTION] }, true)
    ).toMatchObject({ added: 1 });
    const row = server.rows.get(`${QUIZ_BANK_KIND}/quiz_srv`) as QuizBank;
    expect(row.questions[1]).toMatchObject({ checked: false, source: "ai" });
    expect(await run("get_questions", { quizId: "quiz_srv" }, true)).toMatchObject({ found: true });
  });
});
