/**
 * Quiz fixtures shared by the lib/quiz tests: one well-formed question of
 * each kind, and a quiz holding them.
 */

import type { QuizBank, QuizItem } from "@/lib/stores/workspace-types";

export const single: QuizItem = {
  id: "qq_single01",
  kind: "single",
  prompt: "Who orders the Product Backlog?",
  options: ["The Product Owner", "The Scrum Master", "The stakeholders"],
  answer: [0],
  explain: "Ordering the backlog is the Product Owner's call.",
};

export const multi: QuizItem = {
  id: "qq_multi001",
  kind: "multi",
  prompt: "Which of these are Scrum events?",
  options: ["Sprint Review", "Backlog grooming party", "Daily Scrum", "Status meeting"],
  answer: [0, 2],
};

export const truefalse: QuizItem = {
  id: "qq_tf000001",
  kind: "truefalse",
  prompt: "True or false: a Sprint can be longer than a month.",
  options: ["True", "False"],
  answer: [1],
};

export const order: QuizItem = {
  id: "qq_order001",
  kind: "order",
  prompt: "Put these in the order they happen in a Sprint.",
  options: ["Sprint Planning", "Daily Scrum", "Sprint Review", "Sprint Retrospective"],
  answer: [0, 1, 2, 3],
};

export const poll: QuizItem = {
  id: "qq_poll0001",
  kind: "poll",
  prompt: "Would you rather pair or mob?",
  options: ["Pair", "Mob"],
  answer: [],
};

export const ALL_KINDS: QuizItem[] = [single, multi, truefalse, order, poll];

export function bank(over: Partial<QuizBank> = {}): QuizBank {
  return {
    id: "quiz_bank0001",
    toolId: "quiz",
    title: "Scrum basics",
    questions: ALL_KINDS.map((q) => ({ ...q })),
    createdAt: "2026-11-30T09:00:00.000Z",
    updatedAt: "2026-11-30T09:00:00.000Z",
    ...over,
  };
}

/** `n` distinct well-formed single questions. */
export function singles(n: number, over: Partial<QuizItem> = {}): QuizItem[] {
  return Array.from({ length: n }, (_, i) => ({
    ...single,
    id: `qq_s${String(i).padStart(7, "0")}`,
    prompt: `Question number ${i + 1}?`,
    ...over,
  }));
}
