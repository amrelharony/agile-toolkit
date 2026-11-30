/**
 * Know Each Other's settings (`agile-toolkit:know-each-other`, a tool store
 * synced like the others): the three prompt lists (user manual prompts,
 * personal map branches, fact prompts for the game), how many facts a
 * fill-in link asks for, the Johari word set a window starts on, and which
 * parts a fill-in link asks for. No personal data: people's own words live
 * in their `KnowProfile` rows.
 *
 * Every field is rebuilt on the way out (`normalizeKnowSettings`), because a
 * synced, hand-edited or agent-written value can hold anything. Also the
 * prompt list's rules (`validatePrompt`, `addPrompts`), which the page, Amr's
 * `set_prompts` and an accepted suggestion share. Pure and server-safe: the
 * MCP verbs patch the user's stored row through it.
 */

import {
  KNOW_MAX,
  KNOW_PARTS,
  KNOW_WORD_SET_IDS,
  type KnowPart,
  type KnowWordSetId,
} from "@/lib/stores/workspace-types";
import { SECTION_ID_PATTERN, lineKey } from "@/lib/sectioned/model";
import { cutText } from "@/lib/utils/cut-text";
import type { Validation } from "@/lib/utils/form";
import { starterPrompts, promptLine, type KnowPromptLine, type KnowPromptPart } from "./prompts";
import { DEFAULT_WORD_SET } from "./words";

export type { KnowPromptLine, KnowPromptPart } from "./prompts";

export const KNOW_STORE = "know-each-other";
/** Where the settings live: the browser's key, and the synced row's store_key. */
export const KNOW_STORE_KEY = `agile-toolkit:${KNOW_STORE}`;

/** Facts a fill-in link asks for by default (0 to KNOW_MAX.facts). */
export const DEFAULT_FACTS_ASKED = 2;

export interface KnowSettings {
  manualPrompts: KnowPromptLine[];
  mapBranches: KnowPromptLine[];
  factPrompts: KnowPromptLine[];
  /** 0 to KNOW_MAX.facts. */
  factsAsked: number;
  wordSetId: KnowWordSetId;
  /** Which parts a fill-in link asks for, in KNOW_PARTS order. */
  linkParts: KnowPart[];
}

/** Which settings key holds a part's list. */
export const PROMPT_LIST_KEY = {
  manual: "manualPrompts",
  map: "mapBranches",
  facts: "factPrompts",
} as const satisfies Record<KnowPromptPart, keyof KnowSettings>;

/** The most a part's list holds: 10 prompts, 8 branches, 10 fact prompts. */
export function promptListMax(part: KnowPromptPart): number {
  return part === "map" ? KNOW_MAX.branches : KNOW_MAX.prompts;
}

/** What a part's list holds, for sentences: "prompts", "branches", "fact prompts". */
export const PROMPT_NOUN = {
  manual: { one: "prompt", many: "prompts" },
  map: { one: "branch", many: "branches" },
  facts: { one: "fact prompt", many: "fact prompts" },
} as const satisfies Record<KnowPromptPart, { one: string; many: string }>;

/** "This list is full (10 prompts)." */
export function listFullText(part: KnowPromptPart): string {
  return `This list is full (${promptListMax(part)} ${PROMPT_NOUN[part].many}).`;
}

export const KNOW_SETTINGS_INITIAL: KnowSettings = {
  manualPrompts: starterPrompts("manual").map(promptLine),
  mapBranches: starterPrompts("map").map(promptLine),
  factPrompts: starterPrompts("facts").map(promptLine),
  factsAsked: DEFAULT_FACTS_ASKED,
  wordSetId: DEFAULT_WORD_SET,
  linkParts: [...KNOW_PARTS],
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** One line, single spaces, cut to `max` (never through a character). */
export const cleanLine = (raw: unknown, max: number): string =>
  typeof raw === "string" ? cutText(raw.replace(/\s+/g, " ").trim(), max).trim() : "";

/**
 * A part's list as stored: each line with an id of the kit's shape and a
 * label and question that aren't blank once cut; the first of a repeated id
 * or label (case and spaces ignored); at most the part's cap. Anything that
 * isn't a list reads as the starter list; an empty list stays empty.
 */
export function normalizePromptList(raw: unknown, part: KnowPromptPart): KnowPromptLine[] {
  if (!Array.isArray(raw)) return starterPrompts(part).map(promptLine);
  const out: KnowPromptLine[] = [];
  const ids = new Set<string>();
  const labels = new Set<string>();
  for (const r of raw) {
    if (out.length >= promptListMax(part)) break;
    if (!isRecord(r)) continue;
    const id = typeof r.id === "string" ? r.id : "";
    if (!SECTION_ID_PATTERN.test(id) || ids.has(id)) continue;
    const label = cleanLine(r.label, KNOW_MAX.promptLabel);
    const text = cleanLine(r.text, KNOW_MAX.promptText);
    if (!label || !text || labels.has(lineKey(label))) continue;
    ids.add(id);
    labels.add(lineKey(label));
    out.push({ id, label, text });
  }
  return out;
}

/** The settings, clean, whatever was stored. */
export function normalizeKnowSettings(raw: unknown): KnowSettings {
  const r = isRecord(raw) ? raw : {};
  const asked = r.factsAsked;
  const parts = Array.isArray(r.linkParts)
    ? KNOW_PARTS.filter((p) => (r.linkParts as unknown[]).includes(p))
    : [...KNOW_PARTS];
  return {
    manualPrompts: normalizePromptList(r.manualPrompts, "manual"),
    mapBranches: normalizePromptList(r.mapBranches, "map"),
    factPrompts: normalizePromptList(r.factPrompts, "facts"),
    factsAsked:
      typeof asked === "number" && Number.isInteger(asked) && asked >= 0 && asked <= KNOW_MAX.facts
        ? asked
        : DEFAULT_FACTS_ASKED,
    wordSetId: (KNOW_WORD_SET_IDS as readonly unknown[]).includes(r.wordSetId)
      ? (r.wordSetId as KnowWordSetId)
      : DEFAULT_WORD_SET,
    linkParts: parts,
  };
}

/** A part's list in the settings. */
export function promptsOf(settings: KnowSettings, part: KnowPromptPart): KnowPromptLine[] {
  return settings[PROMPT_LIST_KEY[part]];
}

/** The settings with a part's list replaced (clean). */
export function withPrompts(
  settings: KnowSettings,
  part: KnowPromptPart,
  list: readonly KnowPromptLine[]
): KnowSettings {
  return { ...settings, [PROMPT_LIST_KEY[part]]: normalizePromptList(list, part) };
}

export interface PromptDraft {
  label: string;
  text: string;
}

/**
 * Check a prompt typed for a part's list: a label (1 to 40, not one the
 * list has already, case and spaces ignored) and a question (1 to 160), and
 * room in the list for a new one. `editingId` is the prompt being edited:
 * its own label doesn't count, and it needs no room.
 */
export function validatePrompt(
  draft: PromptDraft,
  list: readonly KnowPromptLine[],
  part: KnowPromptPart,
  editingId?: string
): Validation<PromptDraft, keyof PromptDraft> {
  const label = cleanLine(draft.label, KNOW_MAX.promptLabel);
  const text = cleanLine(draft.text, KNOW_MAX.promptText);
  const errors: Partial<Record<keyof PromptDraft, string>> = {};
  const others = list.filter((p) => p.id !== editingId);
  if (!label) errors.label = "Give it a short label.";
  else if (others.some((p) => lineKey(p.label) === lineKey(label))) {
    errors.label = `This list already has “${label}”.`;
  } else if (!editingId && list.length >= promptListMax(part)) {
    errors.label = listFullText(part);
  }
  if (!text) errors.text = "Write the question.";
  return Object.keys(errors).length > 0
    ? { ok: false, errors }
    : { ok: true, values: { label, text } };
}

export interface AddedPrompts {
  list: KnowPromptLine[];
  added: KnowPromptLine[];
  skipped: number;
  /** Every index (into the items) that didn't go in. */
  skippedAt: number[];
  /** Of those, the ones left out because the list was full. */
  fullAt: number[];
  /** Of those, the ones whose label or question the list (or an earlier item) already has. */
  repeatAt: number[];
}

/**
 * New prompts at the end of a part's list, each with an id from `makeId`:
 * a blank line is skipped, and so is anything past the list's cap, and one
 * whose label or question the list already has, or an earlier item has
 * (case and spaces ignored). Each skipped index says why: `fullAt` or
 * `repeatAt` (a blank one is in `skippedAt` only).
 */
export function addPrompts(
  list: readonly KnowPromptLine[],
  items: readonly PromptDraft[],
  part: KnowPromptPart,
  makeId: () => string
): AddedPrompts {
  const next = [...list];
  const added: KnowPromptLine[] = [];
  const labels = new Set(list.map((p) => lineKey(p.label)));
  const texts = new Set(list.map((p) => lineKey(p.text)));
  const skippedAt: number[] = [];
  const fullAt: number[] = [];
  const repeatAt: number[] = [];
  items.forEach((item, at) => {
    const label = cleanLine(item.label, KNOW_MAX.promptLabel);
    const text = cleanLine(item.text, KNOW_MAX.promptText);
    const why =
      !label || !text
        ? "blank"
        : next.length >= promptListMax(part)
          ? "full"
          : labels.has(lineKey(label)) || texts.has(lineKey(text))
            ? "repeat"
            : null;
    if (why) {
      skippedAt.push(at);
      if (why === "full") fullAt.push(at);
      if (why === "repeat") repeatAt.push(at);
      return;
    }
    const line = { id: makeId(), label, text };
    labels.add(lineKey(label));
    texts.add(lineKey(text));
    next.push(line);
    added.push(line);
  });
  return { list: next, added, skipped: skippedAt.length, skippedAt, fullAt, repeatAt };
}

/**
 * What to say after accepting suggestions left some out: the list is full,
 * or already has prompts like them. Null when nothing was left out for
 * either reason.
 */
export function skippedPromptsText(
  part: KnowPromptPart,
  r: Pick<AddedPrompts, "fullAt" | "repeatAt">
): string | null {
  if (r.fullAt.length > 0) return listFullText(part);
  const n = r.repeatAt.length;
  if (n === 0) return null;
  const noun = PROMPT_NOUN[part];
  return n === 1
    ? `The list already has a ${noun.one} like this one.`
    : `The list already has ${noun.many} like ${n} of these.`;
}

/**
 * Why a removed prompt can't go back into its list (Remove's Undo): the
 * list has its label again, or is full again. Putting it back then would
 * drop the newer prompt when the list is read, so the Undo says this
 * instead. Null when it can go back.
 */
export function restorePromptProblem(
  list: readonly KnowPromptLine[],
  line: KnowPromptLine,
  part: KnowPromptPart
): string | null {
  const twin = list.find((p) => p.id !== line.id && lineKey(p.label) === lineKey(line.label));
  if (twin) return `Couldn't bring back “${line.label}”: the list has “${twin.label}” again.`;
  if (list.length >= promptListMax(part)) {
    return `Couldn't bring back “${line.label}”: this list is full (${promptListMax(part)} ${PROMPT_NOUN[part].many}). Remove one first.`;
  }
  return null;
}

/** Whether a line is already in the list, by its label or its question. */
export function inPromptList(
  list: readonly KnowPromptLine[],
  line: { label: string; text: string }
): boolean {
  return list.some(
    (p) => lineKey(p.label) === lineKey(line.label) || lineKey(p.text) === lineKey(line.text)
  );
}
