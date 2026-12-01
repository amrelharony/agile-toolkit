/**
 * Quiz's results (`QuizRun`, workspace-types): the reader every page,
 * verb and next step goes through, a practice game as a run, and what the
 * runs say (scores, the topics to practise again, what most of a team
 * missed).
 *
 * A run holds counts only: per question its prompt, topic, how many
 * answered and how many got it right. Never a name, a pick or an option.
 * Polls never reach a run from practice (practice leaves them out).
 *
 * Example runs, and runs on an example quiz, never count towards weak
 * topics or next steps (`isExampleRun`).
 *
 * Pure and server-safe: no React, no store, no zod.
 */

import { nanoid } from "nanoid";
import {
  QUIZ_RUN_MODES,
  type QuizRun,
  type QuizRunMode,
  type QuizRunQuestion,
} from "@/lib/stores/workspace-types";
import { QUIZ_ID_RE } from "@/lib/quiz/bank";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import type { PracticeState } from "@/lib/quiz/practice";
import { cutText } from "@/lib/utils/cut-text";
import { isExampleId } from "@/lib/utils/example-id";

/** A run's id: "qrun_" + nanoid(8), as the workspace.quiz_run CRUD mints them. */
export function newQuizRunId(): string {
  return `qrun_${nanoid(8)}`;
}

/** The most characters a run question's `guideRef` may have. */
export const QUIZ_RUN_GUIDE_REF_MAX = 40;

/** A run's `players` (live) or teams (one screen): 1 to 99. */
export const QUIZ_RUN_PLAYERS_MAX = 99;

/** The most a run question's counts may be. */
export const QUIZ_RUN_COUNT_MAX = 999;

/** How a run's mode reads on the page and in the Markdown. */
export const QUIZ_RUN_MODE_LABEL: Readonly<Record<QuizRunMode, string>> = {
  practice: "Practice",
  live: "Live",
  screen: "One screen",
};

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

const whole = (v: unknown, max: number): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : 0;

const isMode = (v: unknown): v is QuizRunMode =>
  typeof v === "string" && (QUIZ_RUN_MODES as readonly string[]).includes(v);

function readSource(raw: unknown): QuizRun["source"] | null {
  const o = obj(raw);
  if (!o) return null;
  if (typeof o.quizId === "string" && o.quizId && o.quizId.length <= 64) {
    return { quizId: o.quizId };
  }
  if (typeof o.builtInId === "string" && o.builtInId && o.builtInId.length <= 64) {
    return { builtInId: o.builtInId };
  }
  return null;
}

function readRunQuestion(raw: unknown): QuizRunQuestion | null {
  const o = obj(raw);
  if (!o || typeof o.prompt !== "string" || !o.prompt.trim()) return null;
  const answered = whole(o.answered, QUIZ_RUN_COUNT_MAX);
  const q: QuizRunQuestion = {
    prompt: cutText(o.prompt, QUIZ_CAPS.prompt),
    answered,
    right: Math.min(answered, whole(o.right, QUIZ_RUN_COUNT_MAX)),
  };
  if (typeof o.topic === "string" && o.topic.trim()) q.topic = cutText(o.topic, QUIZ_CAPS.tag);
  if (typeof o.guideRef === "string" && o.guideRef && o.guideRef.length <= QUIZ_RUN_GUIDE_REF_MAX) {
    q.guideRef = o.guideRef;
  }
  if (o.skipped === true) q.skipped = true;
  return q;
}

/**
 * One stored run made safe to read, or null when it isn't one: no id, no
 * source, an unknown mode or no question left. Counts are clamped
 * (`right` never above `answered`), text cut to its caps, and the list to
 * `QUIZ_CAPS.gameItems`.
 */
export function readQuizRun(raw: unknown): QuizRun | null {
  const o = obj(raw);
  if (!o || typeof o.id !== "string" || !QUIZ_ID_RE.test(o.id)) return null;
  if (!isMode(o.mode)) return null;
  const source = readSource(o.source);
  if (!source) return null;
  const questions: QuizRunQuestion[] = [];
  for (const q of Array.isArray(o.questions) ? o.questions : []) {
    if (questions.length >= QUIZ_CAPS.gameItems) break;
    const read = readRunQuestion(q);
    if (read) questions.push(read);
  }
  if (questions.length === 0) return null;
  const finishedAt = typeof o.finishedAt === "string" ? o.finishedAt : "";
  const day =
    typeof o.day === "string" && DAY_RE.test(o.day)
      ? o.day
      : DAY_RE.test(finishedAt.slice(0, 10))
        ? finishedAt.slice(0, 10)
        : "";
  if (!day) return null;
  const updatedAt = typeof o.updatedAt === "string" ? o.updatedAt : finishedAt;
  const run: QuizRun = {
    id: o.id,
    source,
    title:
      typeof o.title === "string" && o.title.trim()
        ? cutText(o.title, QUIZ_CAPS.title)
        : "Untitled quiz",
    mode: o.mode,
    day,
    finishedAt: finishedAt || `${day}T00:00:00.000Z`,
    questions,
    createdAt: typeof o.createdAt === "string" ? o.createdAt : updatedAt,
    updatedAt,
  };
  if (typeof o.players === "number" && Number.isFinite(o.players) && o.players >= 1) {
    run.players = Math.min(QUIZ_RUN_PLAYERS_MAX, Math.floor(o.players));
  }
  return run;
}

/** Every stored run, read, each id once, newest first. */
export function readQuizRuns(raw: unknown): QuizRun[] {
  if (!Array.isArray(raw)) return [];
  const out: QuizRun[] = [];
  const ids = new Set<string>();
  for (const row of raw) {
    const run = readQuizRun(row);
    if (!run || ids.has(run.id)) continue;
    ids.add(run.id);
    out.push(run);
  }
  return out.sort((a, b) => b.finishedAt.localeCompare(a.finishedAt) || a.id.localeCompare(b.id));
}

/** The quiz or built-in set a run played: its id. */
export function runSourceId(run: Pick<QuizRun, "source">): string {
  return "quizId" in run.source ? run.source.quizId : run.source.builtInId;
}

/** Whether a run is example data: its own id, or the quiz it played. */
export function isExampleRun(run: Pick<QuizRun, "id" | "source">): boolean {
  return isExampleId(run.id) || ("quizId" in run.source && isExampleId(run.source.quizId));
}

/** A practice run's score: questions fully right, of those put to the player (skipped ones left out). */
export function practiceScore(run: Pick<QuizRun, "questions">): { right: number; of: number } {
  const asked = run.questions.filter((q) => !q.skipped);
  return { right: asked.filter((q) => q.right > 0).length, of: asked.length };
}

/** Across a run: how many answers there were, and how many were right. */
export function answerTotals(run: Pick<QuizRun, "questions">): { right: number; answered: number } {
  let right = 0;
  let answered = 0;
  for (const q of run.questions) {
    if (q.skipped) continue;
    right += q.right;
    answered += q.answered;
  }
  return { right, answered };
}

/** What a played question needs for a run: its topic and Scrum Guide part, if it has them. */
export interface RunQuestionMeta {
  topic?: string;
  guideRef?: string;
}

/**
 * A finished practice game as a run (mode "practice", no players): per
 * question played, answered and right as 0 or 1 (a question whose time
 * ran out was put to the player but not answered), and every question
 * never reached marked skipped. Polls are left out. Null when nothing
 * graded was put to the player (they finished straight away).
 */
export function runFromPractice(
  s: PracticeState,
  opts: {
    id: string;
    source: QuizRun["source"];
    title: string;
    finishedAt: string;
    day: string;
    meta?: (questionId: string) => RunQuestionMeta | undefined;
  }
): QuizRun | null {
  const byId = new Map(s.answers.map((a) => [a.id, a]));
  const questions: QuizRunQuestion[] = [];
  let asked = 0;
  for (const q of s.game.questions) {
    if (q.kind === "poll" || questions.length >= QUIZ_CAPS.gameItems) continue;
    const a = byId.get(q.id);
    const meta = opts.meta?.(q.id);
    const row: QuizRunQuestion = {
      prompt: cutText(q.prompt, QUIZ_CAPS.prompt),
      answered: a && !a.timedOut ? 1 : 0,
      right: a && !a.timedOut && a.right ? 1 : 0,
    };
    if (meta?.topic?.trim()) row.topic = cutText(meta.topic, QUIZ_CAPS.tag);
    if (meta?.guideRef && meta.guideRef.length <= QUIZ_RUN_GUIDE_REF_MAX) {
      row.guideRef = meta.guideRef;
    }
    if (!a) row.skipped = true;
    else asked++;
    questions.push(row);
  }
  if (asked === 0) return null;
  return {
    id: opts.id,
    source: opts.source,
    title: cutText(opts.title, QUIZ_CAPS.title) || "Practice",
    mode: "practice",
    day: opts.day,
    finishedAt: opts.finishedAt,
    questions,
    createdAt: opts.finishedAt,
    updatedAt: opts.finishedAt,
  };
}

/* ── What the runs say ───────────────────────────────────────────────── */

/** How many recent practice runs weak topics read. */
export const WEAK_TOPIC_RUNS = 10;
/** A topic needs at least this many questions asked to be called weak. */
export const WEAK_TOPIC_MIN_ASKED = 4;
/** …and fewer than this share right. */
export const WEAK_TOPIC_BELOW = 0.6;

export interface WeakTopic {
  topic: string;
  asked: number;
  right: number;
  /** The quiz or built-in set of the newest run that asked it, to practise it again. */
  practice: string;
}

/**
 * Topics to practise again: from the last `WEAK_TOPIC_RUNS` practice runs,
 * the topics asked `WEAK_TOPIC_MIN_ASKED` times or more with under 60%
 * right, weakest first. Example runs (and runs on an example quiz) count
 * only with `includeExamples`.
 */
export function weakTopics(
  runs: readonly QuizRun[],
  opts: { includeExamples?: boolean; limit?: number } = {}
): WeakTopic[] {
  const recent = runs
    .filter((r) => r.mode === "practice" && (opts.includeExamples || !isExampleRun(r)))
    .slice()
    .sort((a, b) => b.finishedAt.localeCompare(a.finishedAt))
    .slice(0, WEAK_TOPIC_RUNS);
  const byKey = new Map<string, WeakTopic>();
  for (const run of recent) {
    for (const q of run.questions) {
      if (q.skipped || !q.topic) continue;
      const key = q.topic.trim().toLowerCase();
      const t = byKey.get(key) ?? {
        topic: q.topic.trim(),
        asked: 0,
        right: 0,
        practice: runSourceId(run),
      };
      t.asked++;
      if (q.right > 0) t.right++;
      byKey.set(key, t);
    }
  }
  return Array.from(byKey.values())
    .filter((t) => t.asked >= WEAK_TOPIC_MIN_ASKED && t.right / t.asked < WEAK_TOPIC_BELOW)
    .sort(
      (a, b) =>
        a.right / a.asked - b.right / b.asked || b.asked - a.asked || a.topic.localeCompare(b.topic)
    )
    .slice(0, opts.limit ?? 5);
}

/** A team question needs this many answers before "most missed it" means anything. */
export const TEAM_MISS_MIN_ANSWERS = 3;

/**
 * The questions most of a team missed in a live or one-screen run: 3 or
 * more answers, under half of them right. Empty for a practice run.
 */
export function teamMisses(run: QuizRun): QuizRunQuestion[] {
  if (run.mode === "practice") return [];
  return run.questions.filter(
    (q) => !q.skipped && q.answered >= TEAM_MISS_MIN_ANSWERS && q.right / q.answered < 0.5
  );
}
