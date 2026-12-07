/**
 * The Ice Breaker's AI task, the lite half pages import (no zod; the def,
 * with its schemas, is `icebreaker.ts` and loads on first AI use): the caps,
 * the input builder, the answer without AI, what the page keeps of an
 * answer, and the ref.
 *
 *   icebreaker.prompts  a theme → Would You Rather pairs or Team Spectrum
 *                       line-ups. Without AI: the built-in ones whose tag
 *                       the theme names (else all), skipping what the list
 *                       already holds, starting where the theme says.
 */

import { lazyAiTask } from "../task-ref";
import { hashSeed } from "@/lib/utils/random";
import { shareableText } from "@/lib/realtime/sanitize";
import {
  DECK_TAGS,
  LINEUP_END_MAX,
  LINEUPS,
  RATHER_PAIRS,
  RATHER_SIDE_MAX,
  type DeckPair,
  type DeckTag,
} from "@/lib/icebreaker/decks";
import type { PromptsInput, PromptsOutput } from "./icebreaker";
export type { PromptsInput, PromptsOutput } from "./icebreaker";

/** What the prompts task writes: Would You Rather pairs, or Team Spectrum line-ups. */
export const PROMPT_KINDS = ["rather", "lineup"] as const;
export type PromptKind = (typeof PROMPT_KINDS)[number];

/** The prompts task's caps. */
export const PROMPTS_MAX = {
  themeMin: 2,
  theme: 60,
  count: 12,
  /** Lines already in the list that go with the ask. */
  avoid: 60,
  side: RATHER_SIDE_MAX,
  lineupEnd: LINEUP_END_MAX,
} as const;

/** How many to ask for, unless the person says. */
export const PROMPTS_DEFAULT_COUNT = 6;

// ── icebreaker.prompts ─────────────────────────────────────────────────

/** The words in a theme that pick a tag of the built-in pairs and line-ups. */
const TAG_WORDS: Readonly<Record<DeckTag, RegExp>> = {
  work: /\b(work\w*|office|team\w*|meeting\w*|remote|job\w*|agile|sprint\w*|desk\w*|colleague\w*)\b/i,
  food: /\b(food|eat\w*|lunch\w*|cook\w*|snack\w*|breakfast\w*|dinner\w*|coffee|tea|meal\w*)\b/i,
  travel: /\b(travel\w*|trip\w*|holiday\w*|journey\w*|place\w*|countr\w*|cit(y|ies)|abroad)\b/i,
  tech: /\b(tech\w*|computer\w*|software|code|coding|app\w*|phone\w*|digital|gadget\w*|online)\b/i,
  everyday: /\b(everyday|home|daily|life|weekend\w*|morning\w*|evening\w*|habit\w*)\b/i,
  fun: /\b(fun|funny|silly|play\w*|game\w*|light|playful)\b/i,
};

/** The tags a theme names, in the decks' order. */
export function tagsOfTheme(theme: string): DeckTag[] {
  return DECK_TAGS.filter((tag) => TAG_WORDS[tag].test(theme));
}

const pairKey = (a: string, b: string) =>
  [a, b]
    .map((s) => s.replace(/\s+/g, " ").trim().toLowerCase())
    .sort()
    .join("\u0000");

const rotate = <T>(list: readonly T[], seed: number): T[] => {
  if (list.length === 0) return [];
  const from = seed % list.length;
  return [...list.slice(from), ...list.slice(0, from)];
};

/**
 * Pairs or line-ups without AI: the built-in ones whose tag the theme names
 * (all of them when it names none), skipping what the list already holds,
 * starting at a place the theme picks so two themes get different ones; then
 * the others, if those run short. A list that already holds every built-in
 * one still gets one back (the page then says it's already there).
 */
export function fallbackPrompts({ kind, theme, count, avoid = [] }: PromptsInput): PromptsOutput {
  const deck: readonly DeckPair[] = kind === "rather" ? RATHER_PAIRS : LINEUPS;
  const seed = hashSeed(theme.trim().toLowerCase());
  const skip = new Set(avoid.map((p) => pairKey(p.a, p.b)));
  const fresh = deck.filter((p) => !skip.has(pairKey(p.a, p.b)));
  const tags = tagsOfTheme(theme);
  const matched = tags.length > 0 ? fresh.filter((p) => tags.includes(p.tag)) : fresh;
  const rest = fresh.filter((p) => !matched.includes(p));
  const ordered = [...rotate(matched, seed), ...rotate(rest, seed)];
  const want = Math.max(1, Math.min(PROMPTS_MAX.count, Math.floor(count) || 1));
  const picked = (ordered.length > 0 ? ordered : deck.slice(0, 1)).slice(0, want);
  return { pairs: picked.map((p) => ({ a: p.a, b: p.b })) };
}

export const icebreakerPromptsTask = lazyAiTask<PromptsInput, PromptsOutput>(
  { id: "icebreaker.prompts", toolId: "icebreaker", fallback: fallbackPrompts },
  () => import("./icebreaker").then((m) => m.icebreakerPromptsTask)
);

/**
 * The task's input from the page: the theme as typed, how many, and the
 * list's own lines (the newest 60), each side cut to the cap.
 */
export function promptsInput(
  kind: PromptKind,
  theme: string,
  count: number,
  list: readonly { a: string; b: string }[]
): PromptsInput {
  const side = (s: string) => shareableText(s, PROMPTS_MAX.side);
  return {
    kind,
    theme: shareableText(theme, PROMPTS_MAX.theme),
    count: Math.max(1, Math.min(PROMPTS_MAX.count, Math.floor(count) || 1)),
    avoid: list
      .slice(-PROMPTS_MAX.avoid)
      .map((p) => ({ a: side(p.a), b: side(p.b) }))
      .filter((p) => p.a && p.b),
  };
}

/**
 * What the page offers from an answer: each pair cleaned, a line-up's ends
 * kept to 30 characters (a longer one is left out), and any pair with the
 * same two sides, already in the list or repeated in the answer left out.
 */
export function usablePairs(
  kind: PromptKind,
  pairs: readonly { a: string; b: string }[],
  list: readonly { a: string; b: string }[] = []
): { a: string; b: string }[] {
  const max = kind === "lineup" ? PROMPTS_MAX.lineupEnd : PROMPTS_MAX.side;
  const seen = new Set(list.map((p) => pairKey(p.a, p.b)));
  const out: { a: string; b: string }[] = [];
  for (const p of pairs) {
    const a = shareableText(p.a, Infinity);
    const b = shareableText(p.b, Infinity);
    if (!a || !b || a.length > max || b.length > max) continue;
    if (a.toLowerCase() === b.toLowerCase()) continue;
    const key = pairKey(a, b);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ a, b });
  }
  return out;
}
