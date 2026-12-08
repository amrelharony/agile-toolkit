/**
 * ADKAR's Lean Change lens (the tools plan's phase 3, P3.10): what was
 * learned about how a change lands (insights), ways it could go (options,
 * each with a value and a cost), and small experiments that move through
 * Getting ready → Trying it → Looking back → Done, each looked back on and
 * kept, adapted or dropped.
 *
 * Pure and server-safe: the page and Amr's verbs add, move and remove items
 * through these, so both refuse the same things in the same words. The
 * stage labels are our own words (the suggestions without AI are in
 * ./lean-templates); the cycle's three names are credited to Jason
 * Little's Lean Change Management (Decision D5).
 */

import {
  ADKAR_ADD_MAX,
  LEAN_CHANGE_DECISIONS,
  LEAN_CHANGE_STAGES,
  type AdkarInitiative,
  type AdkarLeanChange,
  type LeanChangeDecision,
  type LeanChangeExperiment,
  type LeanChangeStage,
} from "@/lib/stores/workspace-types";
import { cleanDay, cleanLine, cleanScore } from "./read";

export { LEAN_CHANGE_DECISIONS, LEAN_CHANGE_STAGES };

export const LEAN_STAGE_LABEL: Record<LeanChangeStage, string> = {
  prepare: "Getting ready",
  introduce: "Trying it",
  review: "Looking back",
  done: "Done",
};

export const LEAN_DECISION_LABEL: Record<LeanChangeDecision, string> = {
  keep: "Keep",
  adapt: "Adapt",
  drop: "Drop",
};

export const LEAN_ITEM_KINDS = ["insight", "option", "experiment"] as const;
export type LeanItemKind = (typeof LEAN_ITEM_KINDS)[number];

/** "insight" → "insight", for sentences. */
export const LEAN_KIND_WORD: Record<LeanItemKind, string> = {
  insight: "insight",
  option: "option",
  experiment: "experiment",
};

/** Decision D5's credit: plain text with a link. */
export const LEAN_CREDIT = {
  text: "The cycle is named as in Jason Little's Lean Change Management (insights, options, experiments); the stage labels and words are our own.",
  href: "https://leanchange.org/",
} as const;

/** Each kind's list cap and line cap. */
export const LEAN_CAPS: Record<LeanItemKind, { items: number; text: number }> = {
  insight: { items: ADKAR_ADD_MAX.insights, text: ADKAR_ADD_MAX.insight },
  option: { items: ADKAR_ADD_MAX.options, text: ADKAR_ADD_MAX.line },
  experiment: { items: ADKAR_ADD_MAX.experiments, text: ADKAR_ADD_MAX.line },
};

/** A line's key for repeats: one line, case ignored (the sectioned kit's `lineKey`, copied). */
export const lineKey = (text: string): string => text.replace(/\s+/g, " ").trim().toLowerCase();

const NONE: AdkarLeanChange = { insights: [], options: [], experiments: [] };

/** An initiative's Lean Change lists, empty when it has none. */
export const leanOf = (i: Pick<AdkarInitiative, "leanChange">): AdkarLeanChange =>
  i.leanChange ?? NONE;

/** The stored list a kind's items go in. */
function listOf(
  lean: AdkarLeanChange,
  kind: LeanItemKind
): readonly { id: string; text: string }[] {
  return kind === "insight" ? lean.insights : kind === "option" ? lean.options : lean.experiments;
}

export type LeanAddProblem = "empty" | "too_long" | "full" | "duplicate";

/** Why `text` can't go in the kind's list, or null. */
export function leanAddProblem(
  lean: AdkarLeanChange,
  kind: LeanItemKind,
  text: string
): LeanAddProblem | null {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "empty";
  if (clean.length > LEAN_CAPS[kind].text) return "too_long";
  const list = listOf(lean, kind);
  if (list.length >= LEAN_CAPS[kind].items) return "full";
  if (list.some((x) => lineKey(x.text) === lineKey(clean))) return "duplicate";
  return null;
}

/** A refusal in words, for the page and for Amr's `message`. */
export function leanAddText(problem: LeanAddProblem, kind: LeanItemKind): string {
  const word = LEAN_KIND_WORD[kind];
  switch (problem) {
    case "empty":
      return `Write the ${word} first.`;
    case "too_long":
      return `Keep it to ${LEAN_CAPS[kind].text} characters.`;
    case "full":
      return `This change already has ${LEAN_CAPS[kind].items} ${word}s. Remove one to add another.`;
    case "duplicate":
      return `That ${word} is already on the list.`;
  }
}

export interface NewLeanItem {
  text: string;
  /** Options. */
  value?: number;
  cost?: number;
  /** Experiments. */
  expect?: string;
  optionId?: string;
}

/**
 * The initiative with a new item at the end of its kind's list: an insight
 * dated `today`, an option with its value and cost, an experiment at
 * Getting ready. Check `leanAddProblem` first: this only cleans and caps.
 */
export function withLeanItem(
  i: AdkarInitiative,
  kind: LeanItemKind,
  fields: NewLeanItem,
  id: string,
  today: string
): AdkarInitiative {
  const lean = leanOf(i);
  const text = cleanLine(fields.text, LEAN_CAPS[kind].text) ?? "";
  if (kind === "insight") {
    const on = cleanDay(today);
    return {
      ...i,
      leanChange: { ...lean, insights: [...lean.insights, { id, text, ...(on ? { on } : {}) }] },
    };
  }
  if (kind === "option") {
    const value = cleanScore(fields.value);
    const cost = cleanScore(fields.cost);
    return {
      ...i,
      leanChange: {
        ...lean,
        options: [
          ...lean.options,
          {
            id,
            text,
            ...(value !== undefined ? { value } : {}),
            ...(cost !== undefined ? { cost } : {}),
          },
        ],
      },
    };
  }
  const expect = cleanLine(fields.expect, ADKAR_ADD_MAX.line);
  const optionId =
    fields.optionId && lean.options.some((o) => o.id === fields.optionId)
      ? fields.optionId
      : undefined;
  const experiment: LeanChangeExperiment = {
    id,
    text,
    ...(optionId ? { optionId } : {}),
    ...(expect ? { expect } : {}),
    stage: "prepare",
  };
  return { ...i, leanChange: { ...lean, experiments: [...lean.experiments, experiment] } };
}

/** The initiative without one item (unchanged when it isn't there). */
export function withoutLeanItem(
  i: AdkarInitiative,
  kind: LeanItemKind,
  id: string
): AdkarInitiative {
  const lean = leanOf(i);
  if (kind === "insight") {
    return { ...i, leanChange: { ...lean, insights: lean.insights.filter((x) => x.id !== id) } };
  }
  if (kind === "option") {
    return {
      ...i,
      leanChange: {
        ...lean,
        options: lean.options.filter((x) => x.id !== id),
        // An experiment that tried it stays, without the link.
        experiments: lean.experiments.map((e) => {
          if (e.optionId !== id) return e;
          const rest = { ...e };
          delete rest.optionId;
          return rest;
        }),
      },
    };
  }
  return {
    ...i,
    leanChange: { ...lean, experiments: lean.experiments.filter((x) => x.id !== id) },
  };
}

/**
 * Undo for `withoutLeanItem`: the item back at `index` (or at the end),
 * unless one with its id is already there; an option's experiments
 * (`linked`, by id) get their link back.
 */
export function withLeanItemBack(
  i: AdkarInitiative,
  kind: LeanItemKind,
  item: { id: string },
  index: number,
  linked: readonly string[] = []
): AdkarInitiative {
  const lean = leanOf(i);
  const put = <T extends { id: string }>(list: readonly T[]): T[] => {
    if (list.some((x) => x.id === item.id)) return [...list];
    const at = Math.max(0, Math.min(index, list.length));
    return [...list.slice(0, at), item as unknown as T, ...list.slice(at)];
  };
  if (kind === "insight") return { ...i, leanChange: { ...lean, insights: put(lean.insights) } };
  if (kind === "experiment") {
    return { ...i, leanChange: { ...lean, experiments: put(lean.experiments) } };
  }
  const back = new Set(linked);
  return {
    ...i,
    leanChange: {
      ...lean,
      options: put(lean.options),
      experiments: lean.experiments.map((e) =>
        back.has(e.id) && !e.optionId ? { ...e, optionId: item.id } : e
      ),
    },
  };
}

/** The initiative with one option's value or cost set (null clears it). */
export function withOptionScores(
  i: AdkarInitiative,
  id: string,
  patch: { value?: number | null; cost?: number | null }
): AdkarInitiative {
  const lean = leanOf(i);
  return {
    ...i,
    leanChange: {
      ...lean,
      options: lean.options.map((o) => {
        if (o.id !== id) return o;
        const next = { ...o };
        for (const key of ["value", "cost"] as const) {
          if (!(key in patch)) continue;
          const v = cleanScore(patch[key]);
          if (v === undefined) delete next[key];
          else next[key] = v;
        }
        return next;
      }),
    },
  };
}

export interface ExperimentPatch {
  stage?: LeanChangeStage;
  /** null or blank clears it. */
  learned?: string | null;
  decision?: LeanChangeDecision | null;
  reviewOn?: string | null;
  expect?: string | null;
}

/**
 * The initiative with one experiment moved or noted. Its first move to
 * Trying it dates `startedOn` (today); a `reviewOn` that isn't a real day
 * leaves the stored one.
 */
export function withExperiment(
  i: AdkarInitiative,
  id: string,
  patch: ExperimentPatch,
  today: string
): AdkarInitiative {
  const lean = leanOf(i);
  return {
    ...i,
    leanChange: {
      ...lean,
      experiments: lean.experiments.map((e) => {
        if (e.id !== id) return e;
        const next: LeanChangeExperiment = { ...e };
        if (patch.stage && (LEAN_CHANGE_STAGES as readonly string[]).includes(patch.stage)) {
          next.stage = patch.stage;
          if (patch.stage !== "prepare" && !next.startedOn) {
            const started = cleanDay(today);
            if (started) next.startedOn = started;
          }
        }
        for (const key of ["learned", "expect"] as const) {
          if (!(key in patch)) continue;
          const max = key === "learned" ? ADKAR_ADD_MAX.note : ADKAR_ADD_MAX.line;
          const v = cleanLine(patch[key], max);
          if (v) next[key] = v;
          else delete next[key];
        }
        if ("decision" in patch) {
          if (
            patch.decision &&
            (LEAN_CHANGE_DECISIONS as readonly string[]).includes(patch.decision)
          )
            next.decision = patch.decision;
          else delete next.decision;
        }
        if ("reviewOn" in patch) {
          if (!patch.reviewOn) delete next.reviewOn;
          else {
            const day = cleanDay(patch.reviewOn);
            if (day) next.reviewOn = day;
          }
        }
        return next;
      }),
    },
  };
}

/** Whether an experiment is past its Look back on day and not done. */
export const isOverdue = (e: LeanChangeExperiment, today: string): boolean =>
  e.stage !== "done" && Boolean(e.reviewOn) && Boolean(today) && (e.reviewOn as string) < today;

/** The experiments past their Look back on day and not done, the longest waiting first. */
export function overdueExperiments(
  lean: AdkarLeanChange | undefined,
  today: string
): LeanChangeExperiment[] {
  return (lean?.experiments ?? [])
    .filter((e) => isOverdue(e, today))
    .sort((a, b) => ((a.reviewOn as string) < (b.reviewOn as string) ? -1 : 1));
}

/** Whether the initiative has anything in Lean Change. */
export const hasLeanChange = (i: Pick<AdkarInitiative, "leanChange">): boolean => {
  const l = leanOf(i);
  return l.insights.length + l.options.length + l.experiments.length > 0;
};
