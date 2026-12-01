/**
 * The Management Kit's AI task, the lite half pages import (no zod; the
 * def, with its schemas, is `management-kit.ts` and loads on first AI use):
 * the caps, the input builder, the answer without AI, and the ref.
 *
 * The areas task sends a board's note and its decision areas only: never
 * the board's title or its leader and team labels (they may hold names),
 * and never a round's counts. It never suggests a level: the team votes on
 * that.
 */

import { lazyAiTask } from "../task-ref";
import { cardWords, stem } from "@/app/(tools)/retro/themes";
import { DELEGATION_STARTERS } from "@/lib/management-kit/decks";
import {
  MANAGEMENT_KIT_MAX,
  TOOL_TEXT_MAX,
  type DelegationBoard,
} from "@/lib/stores/workspace-types";
import { cutText } from "@/lib/utils/cut-text";
import type { ManagementKitAreasAiInput, ManagementKitAreasAiOutput } from "./management-kit";
export type { ManagementKitAreasAiInput, ManagementKitAreasAiOutput } from "./management-kit";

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
