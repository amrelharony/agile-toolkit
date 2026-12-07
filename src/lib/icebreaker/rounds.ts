/**
 * The Ice Breaker games' rounds: Would You Rather pairs as quiz polls, Two
 * Truths and a Lie as one question per teller, and Team Spectrum's points
 * and spread line. Built with the quiz engine (`gameFromQuestions`), so the
 * same games play on one screen and in the live quiz room.
 *
 * Every text the host typed goes through `shareableText` before it reaches
 * a game, so a stray hidden or bidi character is stripped here rather than
 * refused on the phones.
 *
 * Pure: no React, no store, no AI.
 */

import { QUIZ_ID_RE, isPlayable, lineKey, newQuizItemId } from "@/lib/quiz/bank";
import { gameFromQuestions, type QuizGame } from "@/lib/quiz/game";
import { shareableText } from "@/lib/realtime/sanitize";
import type { QuizItem } from "@/lib/stores/workspace-types";
import type { Validation } from "@/lib/utils/form";
import {
  LINEUP_END_MAX,
  LINEUPS,
  RATHER_PAIRS,
  RATHER_SIDE_MAX,
  STATEMENT_MAX,
  STATEMENTS,
  type DeckPair,
} from "./decks";
import { GAME_SESSION_CAPS, type TruthTeller } from "./session";

/* ── Would You Rather ────────────────────────────────────────────────── */

/** The most pairs a game plays, and the fewest; 5 unless the host picks. */
export const RATHER_COUNT = { min: 3, max: 10, default: 5 } as const;
/** Seconds to answer a pair on everyone's phones. */
export const RATHER_LIVE_SECONDS = 20;

/** "Would you rather {a} or {b}?" */
export function ratherPrompt(a: string, b: string): string {
  return `Would you rather ${a} or ${b}?`;
}

/** A pair as a quiz poll: the prompt, its two sides as options, no answer. */
export function ratherItem(
  a: string,
  b: string,
  extra: Partial<Pick<QuizItem, "id" | "checked" | "source" | "tags">> = {}
): QuizItem {
  const left = shareableText(a, RATHER_SIDE_MAX);
  const right = shareableText(b, RATHER_SIDE_MAX);
  return {
    id: extra.id ?? newQuizItemId(),
    kind: "poll",
    prompt: ratherPrompt(left, right),
    options: [left, right],
    answer: [],
    ...(extra.tags ? { tags: extra.tags } : {}),
    ...(extra.checked !== undefined ? { checked: extra.checked } : {}),
    ...(extra.source ? { source: extra.source } : {}),
  };
}

/** The built-in pairs as quiz polls, playable as they are. */
export function builtInRatherItems(): QuizItem[] {
  return RATHER_PAIRS.map((p) => ratherItem(p.a, p.b, { id: p.id, tags: [p.tag] }));
}

/** A pair's two sides, or null when the question isn't a two-option poll. */
export function pairOf(q: Pick<QuizItem, "kind" | "options">): { a: string; b: string } | null {
  return q.kind === "poll" && q.options.length === 2 ? { a: q.options[0], b: q.options[1] } : null;
}

export interface PairDraft {
  a: string;
  b: string;
}

/**
 * A pair to add: both sides filled, each up to 80 characters, different
 * from each other, and not already in the list (ignoring case and spaces,
 * in either order).
 */
export function validateRatherPair(
  draft: PairDraft,
  existing: readonly Pick<QuizItem, "kind" | "options">[]
): Validation<PairDraft, keyof PairDraft> {
  const a = shareableText(draft.a, Infinity);
  const b = shareableText(draft.b, Infinity);
  const errors: Partial<Record<keyof PairDraft, string>> = {};
  if (!a) errors.a = "Write the first choice.";
  else if (a.length > RATHER_SIDE_MAX) errors.a = `Keep it to ${RATHER_SIDE_MAX} characters.`;
  if (!b) errors.b = "Write the second choice.";
  else if (b.length > RATHER_SIDE_MAX) errors.b = `Keep it to ${RATHER_SIDE_MAX} characters.`;
  if (!errors.a && !errors.b) {
    if (lineKey(a) === lineKey(b)) errors.b = "Make the two choices different.";
    else if (existing.some((q) => samePair(pairOf(q), a, b))) {
      errors.b = "That pair is already in the list.";
    }
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, values: { a, b } };
}

/** A pair's key: both sides, ignoring case, spacing and which comes first. */
const pairKey = (a: string, b: string) => [lineKey(a), lineKey(b)].sort().join("\u0000");

const samePair = (p: { a: string; b: string } | null, a: string, b: string) =>
  p !== null && pairKey(p.a, p.b) === pairKey(a, b);

/** Each row once: the first of any that share a key. */
function firstOfEach<T>(rows: readonly T[], keyOf: (row: T) => string): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const key = keyOf(row);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * A game's Would You Rather pairs, each once: a team's copy of a built-in
 * pair (or the same pair in two lists) is left out after the first.
 */
export function distinctPairs<T extends { item: Pick<QuizItem, "id" | "kind" | "options"> }>(
  rows: readonly T[]
): T[] {
  return firstOfEach(rows, ({ item }) => {
    const p = pairOf(item);
    return p ? pairKey(p.a, p.b) : `id:${item.id}`;
  });
}

/**
 * The live game of Would You Rather: the pairs in the order given (the page
 * shuffled them), sides in their order, 20 seconds each, no speed points,
 * no leaderboard, at most 10. Only playable pairs (checked) go in.
 */
export function ratherGame(
  pairs: readonly QuizItem[],
  opts: { id: string; title: string }
): QuizGame | null {
  return gameFromQuestions(pairs.map(cleanPoll), {
    id: opts.id,
    title: opts.title,
    shuffleQuestions: false,
    shuffleOptions: false,
    defaultSeconds: RATHER_LIVE_SECONDS,
    speed: false,
    board: "never",
    max: RATHER_COUNT.max,
  });
}

/** A pair's texts cleaned for the room, its id kept. */
function cleanPoll(q: QuizItem): QuizItem {
  const pair = pairOf(q);
  if (!pair) return q;
  const clean = ratherItem(pair.a, pair.b, { id: q.id });
  return { ...q, prompt: clean.prompt, options: clean.options };
}

/** "{a}: x · {b}: y. Anyone want to say why?" */
export function ratherLine(a: string, b: string, x: number, y: number): string {
  return `${a}: ${x} · ${b}: ${y}. Anyone want to say why?`;
}

/* ── Two Truths and a Lie ────────────────────────────────────────────── */

/** "First", "Second", "Third": how the page names the statements. */
export const STATEMENT_ORDINALS = ["First", "Second", "Third"] as const;

/** Seconds to answer a teller's question on everyone's phones. */
export const TRUTHS_LIVE_SECONDS = 30;

/** "{teller}: which one is the lie?" */
export function truthsPrompt(teller: string): string {
  return `${teller}: which one is the lie?`;
}

/**
 * A statement as an option: cleaned, without one closing full stop, so the
 * reveal ("The answer was C, …") ends on a single one.
 */
export function statementOption(statement: string): string {
  return shareableText(statement, GAME_SESSION_CAPS.statement).replace(/\s*\.$/, "");
}

export interface TellerDraft {
  teller: string;
  statements: [string, string, string];
  /** "" until picked. */
  lie: "" | "0" | "1" | "2";
}

export type TellerField = "teller" | "s0" | "s1" | "s2" | "lie";

/** A teller to add: a name, three different statements (each up to 120), and the lie picked. */
export function validateTeller(
  draft: TellerDraft,
  tellers: readonly Pick<TruthTeller, "teller">[] = []
): Validation<TruthTeller, TellerField> {
  const errors: Partial<Record<TellerField, string>> = {};
  const teller = shareableText(draft.teller, Infinity);
  if (!teller) errors.teller = "Write the teller's name.";
  else if (teller.length > GAME_SESSION_CAPS.teller) {
    errors.teller = `Keep the name to ${GAME_SESSION_CAPS.teller} characters.`;
  } else if (tellers.some((t) => lineKey(t.teller) === lineKey(teller))) {
    errors.teller = `${teller} is already a teller.`;
  }
  const statements = draft.statements.map((s) => shareableText(s, Infinity));
  const keys = new Set<string>();
  statements.forEach((s, i) => {
    const field = `s${i}` as TellerField;
    if (!statementOption(s)) {
      errors[field] = `Write the ${STATEMENT_ORDINALS[i].toLowerCase()} statement.`;
    } else if (s.length > GAME_SESSION_CAPS.statement) {
      errors[field] = `Keep it to ${GAME_SESSION_CAPS.statement} characters.`;
    } else if (keys.has(lineKey(statementOption(s)))) {
      errors[field] = "Make each statement different.";
    }
    keys.add(lineKey(statementOption(s)));
  });
  if (draft.lie === "") errors.lie = "Pick which statement is the lie.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    values: {
      teller,
      statements: statements as [string, string, string],
      lie: Number(draft.lie) as 0 | 1 | 2,
    },
  };
}

/** One `single` question per teller: the three statements, the lie the answer. */
export function truthsQuestions(truths: readonly TruthTeller[]): QuizItem[] {
  return truths.map((t, i) => {
    const teller = shareableText(t.teller, GAME_SESSION_CAPS.teller);
    return {
      id: `ib_truth_${i + 1}`,
      kind: "single",
      prompt: truthsPrompt(teller),
      options: t.statements.map(statementOption),
      answer: [t.lie],
    };
  });
}

/** The Two Truths game: one question per teller, in order, 30 seconds each, the board at the end. */
export function truthsGame(
  truths: readonly TruthTeller[],
  opts: { id: string; title: string }
): QuizGame | null {
  return gameFromQuestions(truthsQuestions(truths), {
    id: opts.id,
    title: opts.title,
    shuffleQuestions: false,
    shuffleOptions: false,
    defaultSeconds: TRUTHS_LIVE_SECONDS,
    speed: false,
    board: "end",
  });
}

/* ── Team Spectrum ───────────────────────────────────────────────────── */

export type SpectrumKind = "lineup" | "statement";

/** A statement's five points, from one end to the other. */
export const STATEMENT_POINTS = [
  "Disagree",
  "Somewhat disagree",
  "Not sure",
  "Somewhat agree",
  "Agree",
] as const;

/** A line-up's five points: "{a}", "Closer to {a}", "In between", "Closer to {b}", "{b}". */
export function lineupPoints(a: string, b: string): string[] {
  return [a, `Closer to ${a}`, "In between", `Closer to ${b}`, b];
}

/** "{a} or {b}?" */
export function lineupPrompt(a: string, b: string): string {
  return `${a} or ${b}?`;
}

/** How to play a spectrum round, said once on the page. */
export const SPECTRUM_HOW =
  "Stand in a row from one end to the other, or hold up one to five fingers.";

/**
 * What the spread says: "Most people are at {point}." when one point holds
 * more than half, else "The team is split."; then "Anyone want to say
 * why?". Null when nobody was counted.
 */
export function spreadLine(counts: readonly number[], points: readonly string[]): string | null {
  const clean = counts.map((c) => (Number.isFinite(c) && c > 0 ? Math.floor(c) : 0));
  const total = clean.reduce((s, c) => s + c, 0);
  if (total === 0) return null;
  const top = clean.indexOf(Math.max(...clean));
  const head = clean[top] * 2 > total ? `Most people are at ${points[top]}.` : "The team is split.";
  return `${head} Anyone want to say why?`;
}

export interface LineupDraft {
  a: string;
  b: string;
}

/** A line-up to add: two different ends, each up to 30 characters, not already in the list. */
export function validateLineup(
  draft: LineupDraft,
  existing: readonly { a: string; b: string }[]
): Validation<LineupDraft, keyof LineupDraft> {
  const a = shareableText(draft.a, Infinity);
  const b = shareableText(draft.b, Infinity);
  const errors: Partial<Record<keyof LineupDraft, string>> = {};
  if (!a) errors.a = "Write one end.";
  else if (a.length > LINEUP_END_MAX) errors.a = `Keep it to ${LINEUP_END_MAX} characters.`;
  if (!b) errors.b = "Write the other end.";
  else if (b.length > LINEUP_END_MAX) errors.b = `Keep it to ${LINEUP_END_MAX} characters.`;
  if (!errors.a && !errors.b) {
    if (lineKey(a) === lineKey(b)) errors.b = "Make the two ends different.";
    else if (existing.some((x) => samePair(x, a, b)))
      errors.b = "That line-up is already in the list.";
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, values: { a, b } };
}

/** A statement to add: up to 120 characters, not already in the list. */
export function validateStatement(
  draft: { text: string },
  existing: readonly { text: string }[]
): Validation<{ text: string }, "text"> {
  const text = shareableText(draft.text, Infinity);
  if (!text) return { ok: false, errors: { text: "Write the statement." } };
  if (text.length > STATEMENT_MAX) {
    return { ok: false, errors: { text: `Keep it to ${STATEMENT_MAX} characters.` } };
  }
  if (existing.some((x) => lineKey(x.text) === lineKey(text))) {
    return { ok: false, errors: { text: "That statement is already in the list." } };
  }
  return { ok: true, values: { text } };
}

/* ── What a game draws from ──────────────────────────────────────────── */

/** A game's line-ups, each once (either end first): a team's copy of a built-in one is left out. */
export function distinctLineups<T extends { a: string; b: string }>(rows: readonly T[]): T[] {
  return firstOfEach(rows, (r) => pairKey(r.a, r.b));
}

/** A game's statements, each once (ignoring case and spacing). */
export function distinctStatements<T extends { text: string }>(rows: readonly T[]): T[] {
  return firstOfEach(rows, (r) => lineKey(r.text));
}

/** A built-in line-up by its id. */
export function builtInLineup(id: string): DeckPair | undefined {
  return LINEUPS.find((x) => x.id === id);
}

/** A built-in statement by its id. */
export function builtInStatement(id: string): { id: string; text: string } | undefined {
  return STATEMENTS.find((x) => x.id === id);
}

/** A bag key for a team's pair: "{quizId}/{questionId}" (built-in pairs use their own id). */
export function bankPairKey(bankId: string, itemId: string): string {
  return `${bankId}/${itemId}`;
}

/** The quiz and question ids in a bank pair's key, or null for a built-in pair's. */
export function splitBankPairKey(key: string): { bankId: string; itemId: string } | null {
  const [bankId, itemId, ...rest] = key.split("/");
  return rest.length === 0 && itemId && QUIZ_ID_RE.test(bankId) && QUIZ_ID_RE.test(itemId)
    ? { bankId, itemId }
    : null;
}

/** The playable pairs of a team's lists, each with its bag key. */
export function playablePairs(
  banks: readonly { id: string; questions: QuizItem[] }[]
): { key: string; item: QuizItem }[] {
  return banks.flatMap((b) =>
    b.questions
      .filter((q) => isPlayable(q) && pairOf(q))
      .map((q) => ({ key: bankPairKey(b.id, q.id), item: q }))
  );
}
