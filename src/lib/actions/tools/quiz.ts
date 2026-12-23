/**
 * Quiz — tool-local actions: the person's quizzes and results, and the live
 * quiz room's verbs (the base's, kept as they are).
 *
 * Category: Performance & Career (tools plan, phase 3)
 * Agent surface: tool.quiz.* (on Quiz's page through its own group, and the
 * room verbs on Know Each Other's and Ice Breaker's pages through
 * PAGE_ACTIONS)
 *
 * The room verbs. Backing store: none. A live quiz lives in the host's tab
 *   (its keys, its channel, who picked what), so these reach it through the
 *   controller the host's room registers (lib/quiz/live), and only in that
 *   browser.
 *
 *   1. room_status     — the live quiz in counts: where the game is, how
 *                        many answered and are here, the time left.
 *   2. next            — start the game, or open the next question after an
 *                        answer or the leaderboard, or finish after the last;
 *                        after a finished game whose results are saved (or
 *                        that has none to save), start the same quiz again
 *                        from its first question with the host's choices.
 *   3. reveal          — close the open question and show its answer.
 *   4. open_board      — show the leaderboard after an answer ("after each
 *                        question" quizzes only).
 *   5. close_question  — stop taking answers to the open question.
 *   6. add_time        — more seconds on the open question's timer.
 *
 * They reach other people's screens, so they're closed to visitors
 * (`visitor: false`), and they hand out counts only: never a player's name,
 * a question, an option or a pick, because Amr's chat goes to an AI service
 * (`liveQuizStatus`). Every answer is `{ ok: true, tool, ...status }` or
 * `{ ok: false, reason }`. Over MCP there is no page, so they say the quiz
 * runs in the host's browser tab.
 *
 * Quiz's own verbs. Backing store: the workspace's quizzes (`quizBanks`,
 *   only `toolId: "quiz"` rows; another tool's quizzes are never listed or
 *   written) and results (`quizRuns`), in the browser store, or over MCP the
 *   user's rows on the server. Every row goes through the tool's readers.
 *
 *   7. list_state      — the built-in sets, the quizzes (how many questions,
 *                        how many play, how many wait to be checked), recent
 *                        results and weak topics, in counts.
 *   8. get_questions   — a few playable questions from a set or a quiz, with
 *                        their answers, so Amr can quiz the person in chat.
 *   9. create_quiz     — a new, empty quiz.
 *  10. add_questions   — Amr's own questions, each arriving unchecked.
 *  11. copy_questions  — copies from a built-in set, each arriving unchecked.
 *  12. remove_question — take a question out of a quiz.
 *
 * Nothing Amr writes is ever checked, and no verb marks a question as
 * checked or starts a room: only the page does. Example quizzes are read but
 * never written ("example"). A quiz that would grow past the row cap is
 * refused ("too_large"). Every answer stays under 6,000 characters.
 *
 * This file reaches no client module and no realtime code: the plain
 * lib/quiz modules (the built-in sets load with a dynamic import), the
 * tool's lib/quiz-tool readers, the server store and zod.
 */

import { z } from "zod";
import { nanoid } from "nanoid";
import { registry } from "../registry";
import {
  countWords,
  detailLine,
  quotedList,
  quotedWords,
  type DetailField,
} from "../confirm-words";
import { serverGetEntity, serverListEntities, serverUpsertEntity } from "../server-store";
import { NO_LIVE_QUIZ, liveQuiz, type LiveQuizControl } from "@/lib/quiz/live";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  ENTITY_ROW_MAX_BYTES,
  QUIZ_BANK_KIND,
  QUIZ_RUN_KIND,
  type QuizBank,
  type QuizItem,
  type QuizRun,
} from "@/lib/stores/workspace-types";
import { playableQuestions, questionProblems, readQuizBank, readQuizBanks } from "@/lib/quiz/bank";
import {
  BUILT_IN_SETS,
  loadBuiltInSet,
  type BuiltInQuestion,
  type BuiltInSet,
} from "@/lib/quiz/banks";
import { draftQuestionsFor } from "@/lib/quiz/drafts";
import { QUIZ_CAPS, QUIZ_ITEM_KINDS } from "@/lib/quiz/limits";
import { builtInLink } from "@/lib/quiz-tool/links";
import { builtInQuestionsFor } from "@/lib/quiz-tool/refs";
import {
  COPY_AT_ONCE,
  copyIntoQuiz,
  holdsBuiltIn,
  type CopyResult,
  practicePool,
  toCheckCount,
  type PracticeQuestion,
} from "@/lib/quiz-tool/pick";
import {
  answerTotals,
  isExampleRun,
  practiceScore,
  readQuizRuns,
  weakTopics,
} from "@/lib/quiz-tool/runs";
import { createRng, shuffle } from "@/lib/utils/random";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";
import { jsonBytes } from "@/lib/utils/json-bytes";

const TOOL = "tool.quiz";

/** A room verb's answer: `ok`, and the status or why not. */
type Answer = Record<string, unknown>;

/** What every verb answers over MCP: the room lives in a browser tab. */
export const QUIZ_BROWSER_ONLY =
  "A live quiz runs in the host's browser tab, so Amr can run it only on that page.";

const browserOnly = async (): Promise<Answer> => ({
  ok: false as const,
  reason: QUIZ_BROWSER_ONLY,
});

/** The live quiz's status after `move` (null: done), or why not. */
function withQuiz(move: (q: LiveQuizControl) => string | null): Answer {
  const quiz = typeof window === "undefined" ? null : liveQuiz();
  if (!quiz) return { ok: false as const, reason: NO_LIVE_QUIZ };
  const why = move(quiz);
  if (why !== null) return { ok: false as const, reason: why };
  return { ok: true as const, tool: quiz.kind, ...quiz.status() };
}

// ──────── tool.quiz.room_status ────────
registry.register({
  id: `${TOOL}.room_status`,
  toolId: TOOL,
  name: "room_status",
  category: "read",
  visitor: false,
  description:
    "Live quiz room on the page (Quiz, Know Each Other's Guess the teammate or an Ice Breaker game), in counts only: the quiz's title, where the game is (lobby, question, closed, reveal, board, done), which question of how many, how many answered and how many people are in the room, the seconds left, when the leaderboard shows and whether the results are unsaved. Never a name, a question, an option or a pick.",
  paramsSchema: z.object({}),
  handler: async (): Promise<Answer> => withQuiz(() => null),
  mcpHandler: browserOnly,
});

// ──────── tool.quiz.next ────────
registry.register({
  id: `${TOOL}.next`,
  toolId: TOOL,
  name: "next",
  category: "write",
  visitor: false,
  // At confirm time: a finished game starts again (host-quiz-room.tsx), so the button says so.
  confirmLabel: () =>
    typeof window !== "undefined" && liveQuiz()?.status().phase === "done"
      ? "Start the live quiz again"
      : "Move the live quiz on",
  description:
    "Live quiz: in the lobby, start the game with the host's choices on the page; after a question's answer or the leaderboard, open the next question, or finish after the last; after a finished game whose results are saved, or that has none to save, start the same quiz again from its first question on everyone's screen, with the host's choices. Refused while a question is open or closed but not revealed (reveal it first, or the host skips it on the page), and after the game while its results aren't saved.",
  paramsSchema: z.object({}),
  handler: async (): Promise<Answer> => withQuiz((q) => q.next()),
  mcpHandler: browserOnly,
});

// ──────── tool.quiz.reveal ────────
registry.register({
  id: `${TOOL}.reveal`,
  toolId: TOOL,
  name: "reveal",
  category: "write",
  visitor: false,
  confirmLabel: "Show the answer",
  description:
    "Live quiz: stop taking answers to the open question (if it still takes them), score them, and show its answer and how many picked each option on everyone's screen. A poll answered by fewer than 3 shows no picks.",
  paramsSchema: z.object({}),
  handler: async (): Promise<Answer> => withQuiz((q) => q.reveal()),
  mcpHandler: browserOnly,
});

// ──────── tool.quiz.open_board ────────
registry.register({
  id: `${TOOL}.open_board`,
  toolId: TOOL,
  name: "open_board",
  category: "write",
  visitor: false,
  confirmLabel: "Show the leaderboard",
  description:
    "Live quiz: show the leaderboard (everyone's names and points) after a question's answer. Only in a quiz whose host picked \"After each question\"; one that shows it at the end, or never, refuses.",
  paramsSchema: z.object({}),
  handler: async (): Promise<Answer> => withQuiz((q) => q.openBoard()),
  mcpHandler: browserOnly,
});

// ──────── tool.quiz.close_question ────────
registry.register({
  id: `${TOOL}.close_question`,
  toolId: TOOL,
  name: "close_question",
  category: "write",
  visitor: false,
  confirmLabel: "Close the question",
  description:
    "Live quiz: stop taking answers to the open question now. Its answer stays hidden until reveal.",
  paramsSchema: z.object({}),
  handler: async (): Promise<Answer> => withQuiz((q) => q.closeQuestion()),
  mcpHandler: browserOnly,
});

// ──────── tool.quiz.add_time ────────
registry.register({
  id: `${TOOL}.add_time`,
  toolId: TOOL,
  name: "add_time",
  category: "write",
  visitor: false,
  confirmLabel: ({ seconds }) => `Add ${seconds ?? 10} seconds`,
  description:
    "Live quiz: more seconds on the open question's timer (10 unless given, at most 120). Refused for a question with no time limit or once it has closed.",
  paramsSchema: z.object({
    seconds: z.number().int().min(1).max(120).optional().describe("Seconds to add (default 10)."),
  }),
  handler: async (params): Promise<Answer> => withQuiz((q) => q.addSeconds(params.seconds ?? 10)),
  mcpHandler: browserOnly,
});

/* ══ Quiz's own verbs: quizzes and results ══════════════════════════════ */

const ws = () => useWorkspaceStore.getState();

type Out = Record<string, unknown>;

/** The most characters a verb's answer holds (the tests check 5,500 at the caps). */
export const QUIZ_RESULT_CHARS = 5500;

/** Where the quizzes and results live: the browser, or the user's rows on the server. */
interface QuizStore {
  banks(): Promise<unknown[]>;
  runs(): Promise<unknown[]>;
  bank(id: string): Promise<unknown>;
  put(bank: QuizBank): Promise<void>;
}

const browserStore: QuizStore = {
  banks: async () => ws().quizBanks ?? [],
  runs: async () => ws().quizRuns ?? [],
  bank: async (id) => (ws().quizBanks ?? []).find((b) => b && b.id === id) ?? null,
  put: async (bank) => ws().upsertQuizBank(bank),
};

function serverStore(userId: string): QuizStore {
  return {
    banks: () => serverListEntities<QuizBank>(userId, QUIZ_BANK_KIND),
    runs: () => serverListEntities<QuizRun>(userId, QUIZ_RUN_KIND),
    bank: (id) => serverGetEntity<QuizBank>(userId, QUIZ_BANK_KIND, id),
    put: async (bank) => {
      await serverUpsertEntity<QuizBank>(userId, QUIZ_BANK_KIND, bank);
    },
  };
}

const short = (s: string, max = 80) => (s.length > max ? `${cutText(s, max - 1).trimEnd()}…` : s);

/** One of Quiz's own quizzes (never another tool's), read, or null. */
async function quizOf(store: QuizStore, quizId: string): Promise<QuizBank | null> {
  const bank = readQuizBank(await store.bank(quizId));
  return bank && bank.toolId === "quiz" ? bank : null;
}

const NOT_FOUND_QUIZ = "No quiz with that id in Quiz (see list_state).";
const EXAMPLE_QUIZ =
  "That's an example quiz, which Amr doesn't change. Make a quiz of your own with create_quiz.";
const TOO_LARGE =
  "This quiz is too big to save. Shorten or remove some questions on the page. Nothing was saved.";
const FULL = `This quiz is full: it holds ${QUIZ_CAPS.bankItems} questions.`;

/* ── tool.quiz.list_state ────────────────────────────────────────────── */

async function listState(store: QuizStore): Promise<Out> {
  const [rawBanks, rawRuns] = await Promise.all([store.banks(), store.runs()]);
  const quizzes = readQuizBanks(rawBanks, "quiz").sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt)
  );
  const runs = readQuizRuns(rawRuns);
  const builtIn = BUILT_IN_SETS.map((s) => ({
    id: s.id,
    title: s.title,
    questions: s.count,
    topics: s.topics,
  }));
  const quizRows = quizzes.slice(0, 20).map((b) => ({
    id: b.id,
    title: short(b.title),
    questions: b.questions.length,
    playable: playableQuestions(b).length,
    toCheck: toCheckCount(b),
    example: isExampleId(b.id),
    updatedAt: b.updatedAt,
  }));
  const recent = runs.slice(0, 10).map((r) => {
    const score = r.mode === "practice" ? practiceScore(r) : null;
    return {
      id: r.id,
      title: short(r.title),
      mode: r.mode,
      day: r.day,
      questions: score ? score.of : r.questions.filter((q) => !q.skipped).length,
      right: score ? score.right : answerTotals(r).right,
      ...(r.players !== undefined ? { players: r.players } : {}),
      ...(isExampleRun(r) ? { example: true } : {}),
    };
  });
  const out = {
    builtIn,
    quizzes: quizRows,
    moreQuizzes: quizzes.length - quizRows.length,
    recent,
    weakTopics: weakTopics(runs, { limit: 5 }).map((t) => ({
      topic: t.topic,
      asked: t.asked,
      right: t.right,
    })),
  };
  // Keep the answer short: the oldest results go first, then the least recent quizzes.
  while (JSON.stringify(out).length > QUIZ_RESULT_CHARS && out.recent.length > 0) {
    out.recent.pop();
  }
  while (JSON.stringify(out).length > QUIZ_RESULT_CHARS && out.quizzes.length > 0) {
    out.quizzes.pop();
    out.moreQuizzes++;
  }
  return out;
}

registry.register({
  id: `${TOOL}.list_state`,
  toolId: TOOL,
  name: "list_state",
  category: "read",
  description:
    "Read Quiz: the built-in question sets ({id, title, questions, topics}), the person's own quizzes, most recently changed first ({id, title, questions, playable: how many can be played, toCheck: drafts waiting for the person to mark them as checked on the page, example, updatedAt}; moreQuizzes counts the ones left out), recent results, newest first ({id, title, mode: practice, live or screen, day, questions, right, players}: for practice, right is the questions answered right; live or on one screen, right is the right answers in all, and players is the players or teams), and weak practice topics ({topic, asked, right}). Counts only: never a name. Read questions with get_questions; change a quiz with workspace.quiz_bank.*.",
  paramsSchema: z.object({}),
  handler: async () => listState(browserStore),
  mcpHandler: async (_params, ctx) => listState(serverStore(ctx.userId)),
});

/* ── tool.quiz.get_questions ─────────────────────────────────────────── */

const GetQuestionsParams = z.object({
  builtInId: z
    .string()
    .max(64)
    .optional()
    .describe("A built-in set's id (list_state's builtIn). Give this or quizId."),
  quizId: z
    .string()
    .max(64)
    .optional()
    .describe("One of the person's quizzes. Give this or builtInId."),
  topic: z
    .string()
    .max(QUIZ_CAPS.tag)
    .optional()
    .describe("Only questions on this topic (a built-in topic, or a quiz question's tag)."),
  count: z
    .number()
    .int()
    .min(1)
    .max(5)
    .optional()
    .describe("How many questions, 1 to 5 (default 3)."),
});

/** A question as get_questions hands it out: its words, its answer, and where to read more. */
function questionOut(q: QuizItem, built: BuiltInQuestion | undefined): Out {
  const link = built ? builtInLink(built) : null;
  return {
    id: q.id,
    kind: q.kind,
    prompt: q.prompt,
    options: q.options,
    answer: q.answer,
    explain: q.explain ?? null,
    link: link ? link.href : null,
  };
}

async function getQuestions(
  store: QuizStore,
  params: z.infer<typeof GetQuestionsParams>
): Promise<Out> {
  if (Boolean(params.builtInId) === Boolean(params.quizId)) {
    return {
      found: false,
      reason: "pick_one",
      message: "Give a built-in set's id or a quiz's id, one of them.",
    };
  }
  let questions: readonly PracticeQuestion[] = [];
  let builtIns = new Map<string, BuiltInQuestion>();
  if (params.builtInId) {
    const set = await loadBuiltInSet(params.builtInId);
    if (!set)
      return { found: false, reason: "not_found", message: "No built-in set with that id." };
    questions = set.questions;
    builtIns = new Map(set.questions.map((q) => [q.id, q]));
  } else {
    const bank = await quizOf(store, params.quizId ?? "");
    if (!bank) return { found: false, reason: "not_found", message: NOT_FOUND_QUIZ };
    questions = bank.questions;
  }
  const pool = shuffle(practicePool(questions, params.topic), createRng());
  if (pool.length === 0) {
    return {
      found: false,
      reason: "nothing_playable",
      message: params.topic
        ? "No question on that topic can be played yet."
        : "No question here can be played yet: drafts wait for the person to check them on the page.",
    };
  }
  const picked = pool.slice(0, params.count ?? 3);
  if (params.quizId) builtIns = await builtInQuestionsFor(picked.map((q) => q.ref));
  const out: { found: true; questions: Out[]; more: boolean } = {
    found: true,
    questions: [],
    more: pool.length > picked.length,
  };
  for (const q of picked) {
    const row = questionOut(q, builtIns.get(params.builtInId ? q.id : (q.ref ?? "")));
    if (JSON.stringify({ ...out, questions: [...out.questions, row] }).length > QUIZ_RESULT_CHARS) {
      out.more = true;
      break;
    }
    out.questions.push(row);
  }
  return out;
}

registry.register({
  id: `${TOOL}.get_questions`,
  toolId: TOOL,
  name: "get_questions",
  category: "read",
  description:
    "Get 1 to 5 playable questions, picked at random, from a built-in set (builtInId) or one of the person's quizzes (quizId), optionally on one topic, so you can quiz the person in chat: ask each prompt with its options lettered, wait for their answer, then say whether it was right and give the explanation. Only playable questions come back (never a draft that isn't checked yet, never a poll). Returns {found: true, questions: {id, kind, prompt, options, answer: the right options' indexes (for order, the options' right order), explain, link: where to read more, or null}[], more}, or {found: false, reason: 'pick_one' | 'not_found' | 'nothing_playable', message}.",
  paramsSchema: GetQuestionsParams,
  handler: async (params) => getQuestions(browserStore, params),
  mcpHandler: async (params, ctx) => getQuestions(serverStore(ctx.userId), params),
});

/* ── tool.quiz.create_quiz ───────────────────────────────────────────── */

const CreateQuizParams = z.object({
  title: z.string().trim().min(1).max(QUIZ_CAPS.title),
  about: z.string().max(QUIZ_CAPS.about).optional(),
});

async function createQuiz(
  store: QuizStore,
  params: z.infer<typeof CreateQuizParams>
): Promise<Out> {
  const at = new Date().toISOString();
  const about = params.about?.trim();
  const bank: QuizBank = {
    id: `quiz_${nanoid(8)}`,
    toolId: "quiz",
    title: params.title.replace(/\s+/g, " ").trim(),
    ...(about ? { about } : {}),
    questions: [],
    createdAt: at,
    updatedAt: at,
  };
  await store.put(bank);
  return { created: true, quizId: bank.id };
}

registry.register({
  id: `${TOOL}.create_quiz`,
  toolId: TOOL,
  name: "create_quiz",
  category: "write",
  confirmLabel: "Make a new quiz",
  description:
    "Make a new, empty quiz in Quiz: a title (at most 120 characters) and an optional line about it. Fill it with add_questions or copy_questions. Returns {created: true, quizId}.",
  paramsSchema: CreateQuizParams,
  handler: async (params) => createQuiz(browserStore, params),
  mcpHandler: async (params, ctx) => createQuiz(serverStore(ctx.userId), params),
});

/* ── tool.quiz.add_questions ─────────────────────────────────────────── */

const NewQuestion = z.object({
  kind: z
    .enum(QUIZ_ITEM_KINDS)
    .describe(
      "single (one right option), multi (some but not all right), truefalse, order (options written in the right order) or poll (no right answer; plays only live)."
    ),
  prompt: z.string().max(QUIZ_CAPS.prompt),
  options: z
    .array(z.string().max(QUIZ_CAPS.option))
    .min(QUIZ_CAPS.minOptions)
    .max(QUIZ_CAPS.maxOptions)
    .describe('All different. truefalse: exactly ["True", "False"]. order: in the right order.'),
  answer: z
    .array(z.number().int().min(0))
    .max(QUIZ_CAPS.maxOptions)
    .describe(
      "The right options' indexes: one for single and truefalse, some but not all for multi, every index in order for order, none for a poll."
    ),
  explain: z
    .string()
    .max(QUIZ_CAPS.explain)
    .optional()
    .describe("One plain sentence: why the answer is right."),
  tags: z.array(z.string().max(QUIZ_CAPS.tag)).max(QUIZ_CAPS.tags).optional().describe("Topics."),
});

const AddQuestionsParams = z.object({
  quizId: z.string().min(1).max(64),
  questions: z.array(NewQuestion).min(1).max(10),
});

/** Tags as a question keeps them: trimmed, blanks and repeats (any case) dropped, at most 5. */
function cleanTags(tags: readonly string[] | undefined): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const t of tags ?? []) {
    const tag = t.replace(/\s+/g, " ").trim();
    if (!tag || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    out.push(tag);
    if (out.length >= QUIZ_CAPS.tags) break;
  }
  return out;
}

/** The answer when nothing was added. */
function refusal(reason: string, skipped: number, message: string): Out {
  return { added: false, skipped, reason, message };
}

/** A grown quiz stamped as saveGrown saves it. */
const stamped = (bank: QuizBank): QuizBank => ({ ...bank, updatedAt: new Date().toISOString() });

/** Whether a grown quiz still fits its row (saveGrown refuses one that doesn't). */
const fitsRow = (bank: QuizBank) => jsonBytes(stamped(bank)) <= ENTITY_ROW_MAX_BYTES;

/** Save a grown quiz, or say it's too big. */
async function saveGrown(
  store: QuizStore,
  bank: QuizBank,
  added: QuizItem[],
  skipped: number
): Promise<Out> {
  if (!fitsRow(bank)) return refusal("too_large", skipped + added.length, TOO_LARGE);
  await store.put(stamped(bank));
  return { added: added.length, skipped, ids: added.map((q) => q.id) };
}

/**
 * The quiz with add_questions' questions in, and the ones that went in (a
 * repeat, one that isn't well formed and any past the quiz's room are left
 * out; noRoom counts the last). Shared with its confirm line, so the card
 * names what the write adds.
 */
function planAdd(
  bank: QuizBank,
  questions: z.infer<typeof AddQuestionsParams>["questions"]
): { next: QuizBank; added: QuizItem[]; noRoom: number } {
  let next = bank;
  const added: QuizItem[] = [];
  let noRoom = 0;
  for (const q of questions) {
    const drafted = draftQuestionsFor(next, [q], { source: "ai" });
    const item = drafted.questions[0];
    if (!item) {
      noRoom += drafted.noRoom;
      continue;
    }
    const tags = cleanTags(q.tags);
    const tagged: QuizItem = tags.length > 0 ? { ...item, tags } : item;
    const kept = questionProblems(tagged).length === 0 ? tagged : item;
    next = { ...next, questions: [...next.questions, kept] };
    added.push(kept);
  }
  return { next, added, noRoom };
}

/** A quiz Amr may write, or null: one of Quiz's own, not an example. */
async function writableQuiz(store: QuizStore, quizId: string): Promise<QuizBank | null> {
  const bank = await quizOf(store, quizId);
  return bank && !isExampleId(bank.id) ? bank : null;
}

async function addQuestions(
  store: QuizStore,
  params: z.infer<typeof AddQuestionsParams>
): Promise<Out> {
  const total = params.questions.length;
  const bank = await quizOf(store, params.quizId);
  if (!bank) return refusal("not_found", total, NOT_FOUND_QUIZ);
  if (isExampleId(bank.id)) return refusal("example", total, EXAMPLE_QUIZ);
  const { next, added, noRoom } = planAdd(bank, params.questions);
  if (added.length === 0) {
    return noRoom > 0
      ? refusal("full", total, FULL)
      : refusal(
          "invalid",
          total,
          "None of these could be added: each was already in the quiz, or not a well-formed question (one right option for single and truefalse, some but not all for multi, every option in order for order)."
        );
  }
  return saveGrown(store, next, added, total - added.length);
}

/**
 * add_questions' confirm card line: the quiz by its title, then the first
 * questions that go in, quoted ("“Who reviews our code?” and 2 more"). It
 * reads add_questions' own plan; null, for the arguments read one by one,
 * when add_questions would refuse (an unknown or example quiz, nothing that
 * goes in, or a quiz too big to save).
 */
async function addQuestionsDetail(params: z.infer<typeof AddQuestionsParams>) {
  const bank = await writableQuiz(browserStore, params.quizId);
  if (!bank) return null;
  const { next, added } = planAdd(bank, params.questions);
  if (added.length === 0 || !fitsRow(next)) return null;
  return detailLine([
    ["Quiz", quotedWords(bank.title)],
    ["Questions", quotedList(added.map((q) => q.prompt))],
  ]);
}

registry.register({
  id: `${TOOL}.add_questions`,
  toolId: TOOL,
  name: "add_questions",
  category: "write",
  confirmLabel: "Add these questions to the quiz",
  confirmDetail: addQuestionsDetail,
  description:
    "Add 1 to 10 of your own questions to one of the person's quizzes. Each arrives as a draft to check (source 'ai', unchecked): it can't be played until the person marks it as checked on the page, which Amr never does. A question already in the quiz (same prompt), one that isn't well formed and any past the quiz's 80 are skipped. Write in your own words; never copy the Scrum Guide's sentences. Returns {added: n, skipped, ids}, or {added: false, skipped, reason: 'not_found' | 'example' | 'full' | 'invalid' | 'too_large', message} when none was added.",
  paramsSchema: AddQuestionsParams,
  handler: async (params) => addQuestions(browserStore, params),
  mcpHandler: async (params, ctx) => addQuestions(serverStore(ctx.userId), params),
});

/* ── tool.quiz.copy_questions ────────────────────────────────────────── */

const CopyQuestionsParams = z.object({
  quizId: z.string().min(1).max(64),
  builtInId: z.string().min(1).max(64).describe("A built-in set's id (list_state's builtIn)."),
  questionIds: z
    .array(z.string().max(64))
    .max(COPY_AT_ONCE)
    .optional()
    .describe(
      `Which of the set's questions (ids such as scrum-guide-03). Left out: the first ${COPY_AT_ONCE} the quiz doesn't hold yet.`
    ),
});

/**
 * What copy_questions copies from a built-in set into the quiz: the
 * questions asked for that the set holds (or, with none asked, the first
 * the quiz doesn't hold yet) and the copy itself. Shared with its confirm
 * line, so the card names what the write copies.
 */
function planCopy(
  bank: QuizBank,
  set: BuiltInSet,
  questionIds: readonly string[] | undefined
): { picked: BuiltInQuestion[]; unknown: number; result: CopyResult<QuizBank> } {
  const byId = new Map(set.questions.map((q) => [q.id, q]));
  const picked = questionIds
    ? questionIds.flatMap((id) => {
        const q = byId.get(id);
        return q ? [q] : [];
      })
    : set.questions.filter((q) => !holdsBuiltIn(bank, q)).slice(0, COPY_AT_ONCE);
  const unknown = questionIds ? questionIds.length - picked.length : 0;
  return { picked, unknown, result: copyIntoQuiz(bank, picked, { checked: false }) };
}

async function copyQuestions(
  store: QuizStore,
  params: z.infer<typeof CopyQuestionsParams>
): Promise<Out> {
  const asked = params.questionIds?.length ?? COPY_AT_ONCE;
  const bank = await quizOf(store, params.quizId);
  if (!bank) return refusal("not_found", asked, NOT_FOUND_QUIZ);
  if (isExampleId(bank.id)) return refusal("example", asked, EXAMPLE_QUIZ);
  const set = await loadBuiltInSet(params.builtInId);
  if (!set) return refusal("not_found", asked, "No built-in set with that id (see list_state).");
  const { picked, unknown, result } = planCopy(bank, set, params.questionIds);
  const skipped = unknown + result.repeated + result.noRoom;
  if (result.added.length === 0) {
    if (result.noRoom > 0) return refusal("full", skipped, FULL);
    return refusal(
      "invalid",
      skipped,
      picked.length === 0
        ? "None of those questions is in that set, or the quiz holds the whole set already."
        : "Every one of those questions is already in the quiz."
    );
  }
  return saveGrown(store, result.bank, result.added, skipped);
}

/**
 * copy_questions' confirm card line: the quiz by its title, the built-in
 * set by its name, then the questions copied: the first quoted when they
 * were picked, or, with none picked, how many of the set ("All 20
 * questions", "18 of its 20 questions"). It reads copy_questions' own plan;
 * null, for the arguments read one by one, when copy_questions would refuse.
 */
async function copyQuestionsDetail(params: z.infer<typeof CopyQuestionsParams>) {
  const bank = await writableQuiz(browserStore, params.quizId);
  const set = bank ? await loadBuiltInSet(params.builtInId) : null;
  if (!bank || !set) return null;
  const { added, bank: next } = planCopy(bank, set, params.questionIds).result;
  if (added.length === 0 || !fitsRow(next)) return null;
  const all = set.questions.length;
  const fields: DetailField[] = [
    ["Quiz", quotedWords(bank.title)],
    ["Built-in set", set.title],
  ];
  if (params.questionIds) fields.push(["Questions", quotedList(added.map((q) => q.prompt))]);
  else if (added.length === all) fields.push([`All ${countWords(all, "question")}`, ""]);
  else fields.push([`${added.length} of its ${countWords(all, "question")}`, ""]);
  return detailLine(fields);
}

registry.register({
  id: `${TOOL}.copy_questions`,
  toolId: TOOL,
  name: "copy_questions",
  category: "write",
  confirmLabel: "Copy these questions into the quiz",
  confirmDetail: copyQuestionsDetail,
  description: `Copy up to ${COPY_AT_ONCE} questions from a built-in set into one of the person's quizzes. Copies Amr makes arrive as drafts to check (source 'bank', unchecked), like add_questions: the person marks them as checked on the page before they play. Questions the quiz already holds and any past its 80 are skipped. Returns {added: n, skipped, ids}, or {added: false, skipped, reason: 'not_found' | 'example' | 'full' | 'invalid' | 'too_large', message} when none was added.`,
  paramsSchema: CopyQuestionsParams,
  handler: async (params) => copyQuestions(browserStore, params),
  mcpHandler: async (params, ctx) => copyQuestions(serverStore(ctx.userId), params),
});

/* ── tool.quiz.remove_question ───────────────────────────────────────── */

const RemoveQuestionParams = z.object({
  quizId: z.string().min(1).max(64),
  questionId: z.string().min(1).max(64),
});

async function removeQuestion(
  store: QuizStore,
  params: z.infer<typeof RemoveQuestionParams>
): Promise<Out> {
  const bank = await quizOf(store, params.quizId);
  if (!bank) return { removed: false, reason: "not_found", message: NOT_FOUND_QUIZ };
  if (isExampleId(bank.id)) return { removed: false, reason: "example", message: EXAMPLE_QUIZ };
  if (!bank.questions.some((q) => q.id === params.questionId)) {
    return {
      removed: false,
      reason: "not_found",
      message: "No question with that id in this quiz.",
    };
  }
  await store.put({
    ...bank,
    questions: bank.questions.filter((q) => q.id !== params.questionId),
    updatedAt: new Date().toISOString(),
  });
  return { removed: true };
}

/**
 * remove_question's confirm card line: the quiz by its title and the
 * question by its words. Null, for the arguments read one by one, when
 * remove_question would refuse (an unknown or example quiz, or a question
 * it doesn't hold).
 */
async function removeQuestionDetail(params: z.infer<typeof RemoveQuestionParams>) {
  const bank = await writableQuiz(browserStore, params.quizId);
  const question = bank?.questions.find((q) => q.id === params.questionId);
  if (!bank || !question) return null;
  return detailLine([
    ["Quiz", quotedWords(bank.title)],
    ["Question", quotedWords(question.prompt)],
  ]);
}

registry.register({
  id: `${TOOL}.remove_question`,
  toolId: TOOL,
  name: "remove_question",
  category: "write",
  confirmLabel: "Remove this question from the quiz",
  confirmDetail: removeQuestionDetail,
  description:
    "Take one question out of one of the person's quizzes. A live quiz already running plays its own copy, so a removal never reaches it. Returns {removed: true}, or {removed: false, reason: 'not_found' | 'example', message}.",
  paramsSchema: RemoveQuestionParams,
  handler: async (params) => removeQuestion(browserStore, params),
  mcpHandler: async (params, ctx) => removeQuestion(serverStore(ctx.userId), params),
});
