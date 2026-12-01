/**
 * Quiz's writes to the workspace, in one place: read a quiz fresh from the
 * store (through the engine's reader), change it, and refuse a change that
 * would make the row too big to save. Store writes stamp nothing, so every
 * change here stamps `updatedAt`.
 */

import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { ENTITY_ROW_MAX_BYTES, type QuizBank } from "@/lib/stores/workspace-types";
import { readQuizBank } from "@/lib/quiz/bank";
import { jsonBytes } from "@/lib/utils/json-bytes";

const ws = () => useWorkspaceStore.getState();

export const nowIso = () => new Date().toISOString();

/** What a page says when a change would make a quiz too big to save. */
export const QUIZ_TOO_BIG =
  "This quiz is too big to save. Shorten or remove some questions. Nothing was saved.";

/** One of Quiz's own quizzes as the store holds it now, read, or null. */
export function readQuizNow(id: string): QuizBank | null {
  const bank = readQuizBank((ws().quizBanks ?? []).find((b) => b && b.id === id));
  return bank && bank.toolId === "quiz" ? bank : null;
}

export type QuizWrite = { ok: true; bank: QuizBank } | { ok: false; message: string | null };

/**
 * Change a quiz: `fn` gets it fresh and the time, and returns the new quiz
 * (stamped by `fn`), or null or the same object for no change. A quiz that
 * has gone, or would pass the row cap, isn't written.
 */
export function writeQuiz(
  id: string,
  fn: (cur: QuizBank, at: string) => QuizBank | null
): QuizWrite {
  const cur = readQuizNow(id);
  if (!cur) return { ok: false, message: "This quiz isn't here any more." };
  const next = fn(cur, nowIso());
  if (!next || next === cur) return { ok: false, message: null };
  if (jsonBytes(next) > ENTITY_ROW_MAX_BYTES) return { ok: false, message: QUIZ_TOO_BIG };
  ws().upsertQuizBank(next);
  return { ok: true, bank: next };
}

/** Whether a quiz fits the row cap, checked before a change that grows it. */
export function quizFits(bank: QuizBank): boolean {
  return jsonBytes(bank) <= ENTITY_ROW_MAX_BYTES;
}

/** Put a quiz back as it was (an Undo), whatever happened to it since. */
export function restoreQuiz(bank: QuizBank): void {
  ws().upsertQuizBank(bank);
}
