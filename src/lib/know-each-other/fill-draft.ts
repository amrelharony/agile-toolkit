/**
 * The fill-in page's draft: what a person has written so far, kept in this
 * tab's sessionStorage (`agile-toolkit:know-each-other:fill`) so a reload
 * doesn't lose it, and nowhere else. It is never synced, never in a backup
 * and never sent: it goes when the tab closes, on "Clear my draft" (with
 * Undo), or with the Your data dialog's clear, which sweeps sessionStorage
 * too (src/lib/utils/clear-local-data.ts).
 *
 * The store keeps a draft per link, under the key of the link it answers
 * (`hashSeed` of the address's fragment), so a new link starts a new draft
 * and opening one never touches another's: going back to the first link
 * finds its draft as it was. It skips hydration at load; the page calls
 * `hydrateFillDraft()` first.
 *
 * Also the draft's rules: what each field may hold (`fillProblems`, in the
 * writer's words) and the reply it makes (`makeFillReply`).
 */

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { hasPlaceholder } from "@/lib/sectioned/model";
import { KNOW_MAX } from "@/lib/stores/workspace-types";
import type { FormErrors } from "@/lib/utils/form";
import {
  replyCodes,
  typedText,
  type FillAsk,
  type KnowReply,
  type KnowReplyAnswer,
  type KnowReplyBranch,
} from "./pack";
import { wordSet } from "./words";

export const FILL_DRAFT_KEY = "agile-toolkit:know-each-other:fill";

/** What a person has written on the fill-in page. Every field is optional but the name. */
export interface FillDraft {
  name: string;
  /** The answer to each user manual prompt, by prompt id. */
  manual: Record<string, string>;
  /** Each personal map branch's things, one per line, by branch id. */
  map: Record<string, string>;
  /** The game facts, in order. */
  facts: string[];
  /** Own words picked from the link's word set (word ids). */
  words: string[];
}

export const EMPTY_FILL_DRAFT: FillDraft = { name: "", manual: {}, map: {}, facts: [], words: [] };

/** A typed field's longest raw text: room for a field's cap with spaces and line breaks to spare. */
const RAW_MAX = 2000;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const rawText = (v: unknown) => (typeof v === "string" ? v.slice(0, RAW_MAX) : "");

function textRecord(v: unknown): Record<string, string> {
  if (!isRecord(v)) return {};
  const out: Record<string, string> = {};
  for (const [k, t] of Object.entries(v).slice(0, KNOW_MAX.prompts)) {
    if (typeof t === "string") out[k] = rawText(t);
  }
  return out;
}

/** A draft read back from this tab's storage (or anything else): every field rebuilt. */
export function normalizeFillDraft(raw: unknown): FillDraft {
  if (!isRecord(raw)) return { ...EMPTY_FILL_DRAFT };
  return {
    name: rawText(raw.name),
    manual: textRecord(raw.manual),
    map: textRecord(raw.map),
    facts: Array.isArray(raw.facts) ? raw.facts.slice(0, KNOW_MAX.facts).map(rawText) : [],
    words: Array.isArray(raw.words)
      ? Array.from(new Set(raw.words.filter((w): w is string => typeof w === "string"))).slice(
          0,
          KNOW_MAX.picks
        )
      : [],
  };
}

/** Whether a draft holds anything at all. */
export function hasFillDraft(d: FillDraft): boolean {
  return (
    d.name.trim() !== "" ||
    Object.values(d.manual).some((t) => t.trim()) ||
    Object.values(d.map).some((t) => t.trim()) ||
    d.facts.some((t) => t.trim()) ||
    d.words.length > 0
  );
}

/** A field's key in the errors: "name", "manual:<id>", "map:<id>", "fact:<n>", or the whole reply's. */
export type FillField =
  | "name"
  | `manual:${string}`
  | `map:${string}`
  | `fact:${number}`
  | "entries";

/** A branch's lines, each cleaned, blanks dropped. */
const mapLines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((l) => typedText(l, RAW_MAX))
    .filter(Boolean);

/** The draft's own words that are in the link's set, each once, at most 4. */
function pickedWords(ask: FillAsk, draft: FillDraft): string[] {
  const words = new Set(wordSet(ask.wordSetId).words.map((w) => w.id));
  return Array.from(new Set(draft.words.filter((w) => words.has(w)))).slice(0, KNOW_MAX.picks);
}

/**
 * What the reply would hold, and why a field can't go as it is: a name
 * (required, at most 80), answers of at most 280, at most 6 things a branch
 * of at most 60 each, facts of at most 120 with no "[brackets]", and at
 * least one thing filled in. Nothing is cut: a field over its cap says so.
 */
export function fillProblems(
  ask: FillAsk,
  draft: FillDraft
): { errors: FormErrors<FillField>; reply: Omit<KnowReply, "id"> } {
  const errors: FormErrors<FillField> = {};
  const host = ask.host ?? "the facilitator";
  const name = typedText(draft.name, RAW_MAX);
  if (!name) errors.name = `Enter your name, so ${host} knows whose answers these are.`;
  else if (name.length > KNOW_MAX.name) {
    errors.name = `Keep your name to ${KNOW_MAX.name} characters.`;
  }
  const manual: KnowReplyAnswer[] = [];
  if (ask.parts.includes("manual")) {
    for (const q of ask.manual) {
      const text = typedText(draft.manual[q.id] ?? "", RAW_MAX);
      if (!text) continue;
      if (text.length > KNOW_MAX.answer) {
        errors[`manual:${q.id}`] = `Keep this answer to ${KNOW_MAX.answer} characters.`;
      } else manual.push({ headId: q.id, label: q.label, text });
    }
  }
  const map: KnowReplyBranch[] = [];
  if (ask.parts.includes("map")) {
    for (const b of ask.map) {
      const lines = mapLines(draft.map[b.id] ?? "");
      if (lines.length === 0) continue;
      if (lines.length > KNOW_MAX.branchItems) {
        errors[`map:${b.id}`] = `Put up to ${KNOW_MAX.branchItems} things on a branch.`;
      } else if (lines.some((l) => l.length > KNOW_MAX.mapItem)) {
        errors[`map:${b.id}`] = `Keep each thing to ${KNOW_MAX.mapItem} characters.`;
      } else map.push({ headId: b.id, label: b.label, items: lines });
    }
  }
  const facts: string[] = [];
  if (ask.parts.includes("facts")) {
    for (let i = 0; i < ask.facts; i++) {
      const text = typedText(draft.facts[i] ?? "", RAW_MAX);
      if (!text) continue;
      if (text.length > KNOW_MAX.fact) {
        errors[`fact:${i}`] = `Keep each fact to ${KNOW_MAX.fact} characters.`;
      } else if (hasPlaceholder(text)) {
        errors[`fact:${i}`] = "Take out the [brackets].";
      } else facts.push(text);
    }
  }
  const picks = ask.parts.includes("words") ? pickedWords(ask, draft) : [];
  const reply: Omit<KnowReply, "id"> = {
    name: name.slice(0, KNOW_MAX.name),
    ...(manual.length > 0 ? { manual } : {}),
    ...(map.length > 0 ? { map } : {}),
    ...(facts.length > 0 ? { facts } : {}),
    ...(picks.length > 0 ? { words: { setId: ask.wordSetId, picks } } : {}),
  };
  const empty = !reply.manual && !reply.map && !reply.facts && !reply.words;
  const fieldErrors = Object.keys(errors).some((k) => k !== "name");
  if (empty && !fieldErrors)
    errors.entries = "Fill in at least one thing before you make your reply.";
  return { errors, reply };
}

export type FillReply =
  | { ok: true; reply: KnowReply; codes: string[] }
  | { ok: false; errors: FormErrors<FillField>; problem?: string };

/** The reply and its code (or codes) under the id given, or why it can't be made yet. */
export function makeFillReply(ask: FillAsk, draft: FillDraft, id: string): FillReply {
  const { errors, reply } = fillProblems(ask, draft);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  const full: KnowReply = { id, ...reply };
  const made = replyCodes(full);
  if (!made.ok) return { ok: false, errors: {}, problem: made.problem };
  return { ok: true, reply: full, codes: made.codes };
}

/* ── The store ──────────────────────────────────────────────────────── */

/**
 * How many links' drafts one tab keeps. Far more than anyone answers in one
 * tab; past it, the draft changed longest ago goes, so storage stays small.
 */
export const FILL_DRAFTS_MAX = 10;

/** One link's draft: the link it answers (`hashSeed` of its fragment) and what's written. */
export interface FillDraftEntry {
  packKey: number;
  draft: FillDraft;
}

interface FillDraftState {
  /** A draft per link, the one changed last at the end; at most FILL_DRAFTS_MAX. */
  drafts: FillDraftEntry[];
}

const isPackKey = (v: unknown): v is number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0;

/** Drafts read back from this tab's storage: each rebuilt, each link once (its last), at most FILL_DRAFTS_MAX. */
export function normalizeFillDrafts(raw: unknown): FillDraftEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: FillDraftEntry[] = [];
  for (const e of raw.slice(-FILL_DRAFTS_MAX * 2)) {
    if (!isRecord(e) || !isPackKey(e.packKey)) continue;
    const packKey = e.packKey;
    const at = out.findIndex((x) => x.packKey === packKey);
    if (at >= 0) out.splice(at, 1);
    out.push({ packKey, draft: normalizeFillDraft(e.draft) });
  }
  return out.slice(-FILL_DRAFTS_MAX);
}

/** The draft kept for the link `packKey`, or null when there's none. */
export function fillDraftFor(drafts: readonly FillDraftEntry[], packKey: number): FillDraft | null {
  return drafts.find((e) => e.packKey === packKey)?.draft ?? null;
}

export const useFillDraft = create<FillDraftState>()(
  persist((): FillDraftState => ({ drafts: [] }), {
    name: FILL_DRAFT_KEY,
    storage: createJSONStorage(() => sessionStorage),
    skipHydration: true,
    merge: (persisted, current) => ({
      ...current,
      drafts: normalizeFillDrafts(isRecord(persisted) ? persisted.drafts : undefined),
    }),
  })
);

/** Read back this tab's drafts, once. */
export async function hydrateFillDraft(): Promise<void> {
  const p = useFillDraft.persist;
  if (!p || p.hasHydrated()) return;
  try {
    await p.rehydrate();
  } catch {
    /* storage blocked: the draft lives in memory only */
  }
}

/** Whether a draft holds not even a space: what Clear my draft leaves. */
const isEmptyDraft = (d: FillDraft) =>
  d.name === "" &&
  Object.values(d.manual).every((t) => t === "") &&
  Object.values(d.map).every((t) => t === "") &&
  d.facts.every((t) => t === "") &&
  d.words.length === 0;

/**
 * Change the draft for the link `packKey`; drafts for other links stay as
 * they are. A draft left empty (Clear my draft) is taken out of storage.
 */
export function setFillDraft(packKey: number, fn: (d: FillDraft) => FillDraft): void {
  const { drafts } = useFillDraft.getState();
  const draft = normalizeFillDraft(fn(fillDraftFor(drafts, packKey) ?? EMPTY_FILL_DRAFT));
  const others = drafts.filter((e) => e.packKey !== packKey);
  useFillDraft.setState({
    drafts: isEmptyDraft(draft) ? others : [...others, { packKey, draft }].slice(-FILL_DRAFTS_MAX),
  });
}
