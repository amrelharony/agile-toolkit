/**
 * The Management Kit's AI task, the lite half pages import (no zod; the
 * def, with its schemas, is `management-kit.ts` and loads on first AI use):
 * the caps, the input builder, the answer without AI, and the ref.
 *
 * The areas task sends a board's note and its decision areas only: never
 * the board's title or its leader and team labels (they may hold names),
 * and never a round's counts. It never suggests a level: the team votes on
 * that.
 *
 * The behaviours task sends a team value set's agreed values (each name and
 * meaning), the set's note and the lines it already has: never its title,
 * its shortlist's points or counts, nor anyone's sort.
 */

import { lazyAiTask } from "../task-ref";
import { cardWords, stem } from "@/app/(tools)/retro/themes";
import {
  DELEGATION_STARTERS,
  VALUES_DECK,
  ownValueLine,
  valueDef,
} from "@/lib/management-kit/decks";
import {
  MANAGEMENT_KIT_MAX,
  TOOL_TEXT_MAX,
  type DelegationBoard,
  type TeamValueSet,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import type {
  ManagementKitAreasAiInput,
  ManagementKitAreasAiOutput,
  ManagementKitBehavioursAiInput,
  ManagementKitBehavioursAiOutput,
} from "./management-kit";
export type {
  ManagementKitAreasAiInput,
  ManagementKitAreasAiOutput,
  ManagementKitBehavioursAiInput,
  ManagementKitBehavioursAiOutput,
} from "./management-kit";

/** The areas task's caps: a note of 1,000, up to 40 areas there, up to 12 suggested. */
export const MANAGEMENT_KIT_AREAS_CAPS = {
  context: MANAGEMENT_KIT_MAX.boardNote,
  existing: MANAGEMENT_KIT_MAX.areas,
  text: TOOL_TEXT_MAX.short,
  situation: 300,
  areas: 12,
} as const;

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
/** An area as the board compares it (the sectioned kit's lineKey, copied: one line, case ignored). */
const lineKey = (s: string) => oneLine(s).toLowerCase();

/** The input for a board: its note and its areas' text, nothing else. */
export function managementKitAreasInput(
  b: Pick<DelegationBoard, "note" | "areas">
): ManagementKitAreasAiInput {
  return {
    context: cutText((b.note ?? "").trim(), MANAGEMENT_KIT_AREAS_CAPS.context).trim(),
    existing: b.areas
      .slice(0, MANAGEMENT_KIT_AREAS_CAPS.existing)
      .map((a) => cutText(oneLine(a.text), MANAGEMENT_KIT_AREAS_CAPS.text).trim())
      .filter(Boolean),
  };
}

const isText = (v: unknown, min: number, max: number) =>
  typeof v === "string" && v.trim().length >= min && v.trim().length <= max;

/** The schema's checks, without zod: input it would refuse throws. */
function checked(i: ManagementKitAreasAiInput): ManagementKitAreasAiInput {
  const ok =
    typeof i === "object" &&
    i !== null &&
    isText(i.context, 0, MANAGEMENT_KIT_AREAS_CAPS.context) &&
    Array.isArray(i.existing) &&
    i.existing.length <= MANAGEMENT_KIT_AREAS_CAPS.existing &&
    i.existing.every((e) => isText(e, 1, MANAGEMENT_KIT_AREAS_CAPS.text));
  if (!ok) throw new Error("The decision areas need a short note and the board's areas.");
  return i;
}

/** A starter's words: its tags and its own text, stemmed. */
const starterStems = DELEGATION_STARTERS.map(
  (s) => new Set([...s.tags.map((t) => stem(t.toLowerCase())), ...cardWords(s.text).map(stem)])
);

/**
 * Decision areas without AI: our starter list, less the areas the board
 * has (case and spacing ignored), ranked by how many of the note's words
 * meet each starter's words, then in the list's order; the first twelve.
 * Empty once the board holds every starter.
 */
export function managementKitAreasFallback(
  input: ManagementKitAreasAiInput
): ManagementKitAreasAiOutput {
  const i = checked(input);
  const words = new Set(cardWords(i.context).map(stem));
  const have = new Set(i.existing.map(lineKey));
  const areas = DELEGATION_STARTERS.map((s, at) => ({
    s,
    at,
    score: Array.from(starterStems[at]).filter((w) => words.has(w)).length,
  }))
    .filter(({ s }) => !have.has(lineKey(s.text)))
    .sort((a, b) => b.score - a.score || a.at - b.at)
    .slice(0, MANAGEMENT_KIT_AREAS_CAPS.areas)
    .map(({ s }) => ({ text: s.text }));
  return { areas };
}

export const managementKitAreasTask = lazyAiTask<
  ManagementKitAreasAiInput,
  ManagementKitAreasAiOutput
>(
  { id: "management-kit.areas", toolId: "management-kit", fallback: managementKitAreasFallback },
  () => import("./management-kit").then((m) => m.managementKitAreasTask)
);

/* ── management-kit.behaviours ────────────────────────────────────── */

/** The behaviours task's caps: up to 7 agreed values, a note of 1,000, up to 21 lines. */
export const MANAGEMENT_KIT_BEHAVIOURS_CAPS = {
  values: MANAGEMENT_KIT_MAX.teamValues,
  name: MANAGEMENT_KIT_MAX.valueName,
  meaning: MANAGEMENT_KIT_MAX.valueMeaning,
  note: MANAGEMENT_KIT_MAX.setNote,
  existing: MANAGEMENT_KIT_MAX.valueLines,
  text: TOOL_TEXT_MAX.short,
  lines: MANAGEMENT_KIT_MAX.valueLines,
} as const;

/** A set's value: the deck's name and meaning, or the team's own. */
function describeValue(
  id: string,
  custom: TeamValueSet["custom"]
): { name: string; meaning: string } {
  const deck = valueDef(id);
  if (deck) return { name: deck.title, meaning: deck.text };
  const own = custom?.find((c) => c.id === id);
  return { name: own?.name ?? "", meaning: own?.meaning ?? "" };
}

/**
 * The input for a team value set: its agreed values (each name and
 * meaning), its note and the lines it already has. Nothing else: not its
 * title, its points or counts, nor anyone's sort.
 */
export function managementKitBehavioursInput(
  set: Pick<TeamValueSet, "agreed" | "custom" | "note" | "lines">
): ManagementKitBehavioursAiInput {
  const caps = MANAGEMENT_KIT_BEHAVIOURS_CAPS;
  return {
    values: set.agreed
      .slice(0, caps.values)
      .map((id) => describeValue(id, set.custom))
      .map((v) => ({
        name: cutText(oneLine(v.name), caps.name).trim(),
        meaning: cutText(oneLine(v.meaning), caps.meaning).trim(),
      }))
      .filter((v) => v.name),
    note: cutText((set.note ?? "").trim(), caps.note).trim(),
    existing: (set.lines ?? [])
      .slice(0, caps.existing)
      .map((l) => cutText(oneLine(l.text), caps.text).trim())
      .filter(Boolean),
  };
}

/** The behaviours schema's checks, without zod: input it would refuse throws. */
function checkedBehaviours(i: ManagementKitBehavioursAiInput): ManagementKitBehavioursAiInput {
  const caps = MANAGEMENT_KIT_BEHAVIOURS_CAPS;
  const ok =
    typeof i === "object" &&
    i !== null &&
    Array.isArray(i.values) &&
    i.values.length >= 1 &&
    i.values.length <= caps.values &&
    i.values.every(
      (v) =>
        typeof v === "object" &&
        v !== null &&
        isText(v.name, 1, caps.name) &&
        isText(v.meaning, 0, caps.meaning)
    ) &&
    isText(i.note, 0, caps.note) &&
    Array.isArray(i.existing) &&
    i.existing.length <= caps.existing &&
    i.existing.every((e) => isText(e, 1, caps.text));
  if (!ok) throw new Error("What it looks like needs at least one agreed value.");
  return i;
}

/**
 * What each value looks like, without AI: a deck value (matched by name)
 * gives its two "looks like" lines; a value of the team's own gives "We show
 * <name> when we [say what we do].", a line to fill in. Lines the set has
 * already (case and spacing ignored) are left out; 21 at most.
 */
export function managementKitBehavioursFallback(
  input: ManagementKitBehavioursAiInput
): ManagementKitBehavioursAiOutput {
  const i = checkedBehaviours(input);
  const have = new Set(i.existing.map(lineKey));
  const lines: ManagementKitBehavioursAiOutput["lines"] = [];
  for (const v of i.values) {
    const deck = VALUES_DECK.find((d) => lineKey(d.title) === lineKey(v.name));
    const texts = deck ? [...deck.looksLike] : [ownValueLine(v.name)];
    for (const text of texts) {
      if (lines.length >= MANAGEMENT_KIT_BEHAVIOURS_CAPS.lines) break;
      if (have.has(lineKey(text))) continue;
      have.add(lineKey(text));
      lines.push({ value: v.name, text: cutText(text, MANAGEMENT_KIT_BEHAVIOURS_CAPS.text) });
    }
  }
  return { lines };
}

/**
 * The suggestions the page offers: each line whose value names one of the
 * set's agreed values (case ignored), as that value's id; lines for any
 * other value, and empty ones, are dropped.
 */
export function behaviourLinesFor(
  set: Pick<TeamValueSet, "agreed" | "custom">,
  lines: ManagementKitBehavioursAiOutput["lines"]
): { valueId: string; value: string; text: string }[] {
  const byName = new Map(
    set.agreed.map((id) => {
      const d = describeValue(id, set.custom);
      return [lineKey(d.name), { id, name: d.name }] as const;
    })
  );
  return lines.flatMap((l) => {
    const v = byName.get(lineKey(l.value));
    const text = oneLine(l.text);
    return v && text ? [{ valueId: v.id, value: v.name, text }] : [];
  });
}

export const managementKitBehavioursTask = lazyAiTask<
  ManagementKitBehavioursAiInput,
  ManagementKitBehavioursAiOutput
>(
  {
    id: "management-kit.behaviours",
    toolId: "management-kit",
    fallback: managementKitBehavioursFallback,
  },
  () => import("./management-kit").then((m) => m.managementKitBehavioursTask)
);
