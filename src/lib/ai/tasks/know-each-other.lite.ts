/**
 * Know Each Other's AI task, the lite half pages import (no zod; the def,
 * with its schemas, is `know-each-other.ts` and loads on first AI use): the
 * caps, the input builder, the answer without AI, and the ref.
 *
 * The task sends only prompt wording: the theme typed beside the button
 * and the prompts already in one list (the facilitator's own wording),
 * never anyone's answers, facts or names.
 */

import { lazyAiTask } from "../task-ref";
import { KNOW_MAX } from "@/lib/stores/workspace-types";
import { lineKey } from "@/lib/sectioned/model";
import { cutText } from "@/lib/utils/cut-text";
import { hashSeed } from "@/lib/utils/random";
import {
  KNOW_PROMPT_PARTS,
  promptBank,
  type KnowBankLine,
  type KnowPromptLine,
  type KnowPromptPart,
} from "@/lib/know-each-other/prompts";
import type { KnowPromptsAiInput, KnowPromptsAiOutput } from "./know-each-other";
export type { KnowPromptsAiInput, KnowPromptsAiOutput } from "./know-each-other";

/** The task's caps: a theme of 60, up to 10 prompts asked for or already in the list. */
export const KNOW_PROMPTS_CAPS = {
  theme: 60,
  count: KNOW_MAX.prompts,
  existing: KNOW_MAX.prompts,
  label: KNOW_MAX.promptLabel,
  text: KNOW_MAX.promptText,
} as const;

/** How many suggestions a press asks for, at most. */
export const KNOW_PROMPTS_ASK = 6;

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * The input for a part's list: the theme (one line, cut to 60), as many
 * suggestions as the list has room for (1 to 6), and the list's own lines.
 */
export function knowPromptsInput(
  part: KnowPromptPart,
  theme: string,
  list: readonly KnowPromptLine[],
  room: number
): KnowPromptsAiInput {
  return {
    part,
    theme: cutText(oneLine(theme), KNOW_PROMPTS_CAPS.theme).trim(),
    count: Math.max(1, Math.min(KNOW_PROMPTS_ASK, Math.floor(room))),
    existing: list
      .slice(0, KNOW_PROMPTS_CAPS.existing)
      .map((p) => ({ label: p.label, text: p.text })),
  };
}

const isText = (v: unknown, max: number) => typeof v === "string" && v.trim().length <= max;

/** The schema's checks, without zod: input it would refuse throws. */
function checked(i: KnowPromptsAiInput): KnowPromptsAiInput {
  const ok =
    (KNOW_PROMPT_PARTS as readonly unknown[]).includes(i?.part) &&
    isText(i.theme, KNOW_PROMPTS_CAPS.theme) &&
    Number.isInteger(i.count) &&
    i.count >= 1 &&
    i.count <= KNOW_PROMPTS_CAPS.count &&
    Array.isArray(i.existing) &&
    i.existing.length <= KNOW_PROMPTS_CAPS.existing &&
    i.existing.every(
      (e) =>
        typeof e === "object" &&
        e !== null &&
        isText(e.label, KNOW_PROMPTS_CAPS.label) &&
        isText(e.text, KNOW_PROMPTS_CAPS.text)
    );
  if (!ok) throw new Error("Know Each Other's prompts need a part, a short theme and a count.");
  return i;
}

/** What separates a theme's words (built at run time: the `u` flag is beyond the TypeScript target). */
const NOT_WORD = new RegExp("[^\\p{L}\\p{N}]+", "u");

/** The theme's words, lower case, for matching a bank line's tags. */
function themeWords(theme: string): string[] {
  return theme
    .toLowerCase()
    .split(NOT_WORD)
    .filter((w) => w.length >= 2);
}

/** How many of a line's tags the theme names (a tag of two words needs both). */
function score(line: KnowBankLine, words: readonly string[]): number {
  const have = new Set(words);
  return line.tags.filter((tag) => tag.split(" ").every((w) => have.has(w))).length;
}

/**
 * Prompts without AI: the part's bank, the lines whose tags the theme names
 * most first, each group turned by the theme (so two themes start in
 * different places), less the lines the list already has (by label or
 * question, case and spaces ignored), cut to the count. Never empty: with
 * every line used, the bank's first.
 */
export function fallbackKnowPrompts(input: KnowPromptsAiInput): KnowPromptsAiOutput {
  const i = checked(input);
  const bank = promptBank(i.part);
  const words = themeWords(i.theme);
  const turn = hashSeed(oneLine(i.theme).toLowerCase());
  const groups = new Map<number, KnowBankLine[]>();
  for (const line of bank) {
    const s = score(line, words);
    groups.set(s, [...(groups.get(s) ?? []), line]);
  }
  const ordered = Array.from(groups.keys())
    .sort((a, b) => b - a)
    .flatMap((s) => {
      const g = groups.get(s) ?? [];
      const from = g.length > 0 ? turn % g.length : 0;
      return [...g.slice(from), ...g.slice(0, from)];
    });
  const labels = new Set(i.existing.map((e) => lineKey(e.label)));
  const texts = new Set(i.existing.map((e) => lineKey(e.text)));
  const fresh = ordered.filter((l) => !labels.has(lineKey(l.label)) && !texts.has(lineKey(l.text)));
  const items = (fresh.length > 0 ? fresh : bank.slice(0, 1))
    .slice(0, i.count)
    .map(({ label, text }) => ({ label, text }));
  return { items };
}

export const knowPromptsTask = lazyAiTask<KnowPromptsAiInput, KnowPromptsAiOutput>(
  { id: "know-each-other.prompts", toolId: "know-each-other", fallback: fallbackKnowPrompts },
  () => import("./know-each-other").then((m) => m.knowPromptsTask)
);
