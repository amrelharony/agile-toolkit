/**
 * ADKAR's AI task, the lite half pages import (no zod; the def, with its
 * schemas, is `adkar.ts` and loads on the first AI use): the caps, what
 * Ask Amr sends for one initiative, the answer without AI, and the ref.
 *
 *   adkar.lean_options  a change, its groups' barriers and places on the
 *                       change curve, the Kotter steps not done yet and its
 *                       Lean Change lists → up to 8 options or experiments
 *
 * The input never holds the owner, any note or any date (ADKAR_AI_SENDS
 * says so beside the button).
 */

import { lazyAiTask } from "../task-ref";
import type { AdkarElement, AdkarInitiative } from "@/lib/stores/workspace-types";
import { ELEMENT_LABEL, barrierPoint, stageIndex } from "@/lib/adkar/model";
import { KOTTER_LABEL, kotterChecked, kotterGaps } from "@/lib/adkar/kotter";
import { CURVE_LABEL, latestReading } from "@/lib/adkar/curve";
import { leanOf, lineKey } from "@/lib/adkar/lean-change";
import { LEAN_TEMPLATES, type LeanTemplate } from "@/lib/adkar/lean-templates";
import type { LeanOptionsInput, LeanOptionsOutput } from "./adkar";
export type { LeanOptionsInput, LeanOptionsOutput } from "./adkar";

/** The input's caps (the def's schema holds the same numbers). */
export const LEAN_OPTIONS_INPUT_MAX = {
  name: 120,
  description: 1000,
  barriers: 10,
  group: 120,
  kotterGaps: 8,
  curve: 10,
  insights: 20,
  insight: 300,
  options: 12,
  option: 200,
  experiments: 12,
  experiment: 200,
  learned: 200,
} as const;

/** The answer's caps. */
export const LEAN_OPTIONS_OUTPUT_MAX = { items: 8, text: 200, expect: 200, why: 160 } as const;

/** One line, cut to `max` with "…" when it was longer. */
function cut(text: string | undefined, max: number): string {
  const one = (text ?? "").replace(/\s+/g, " ").trim();
  return one.length > max ? `${one.slice(0, Math.max(0, max - 1)).trimEnd()}…` : one;
}

/**
 * What Ask Amr sends for `i`: its name, description and stage, each
 * group's barrier (by name) and latest place on the change curve, the
 * Kotter steps not done yet (once any step is checked), and its insights,
 * options and experiments (with what was learned). Never the owner, a
 * note or a date.
 */
export function leanOptionsInputFor(i: AdkarInitiative): LeanOptionsInput {
  const I = LEAN_OPTIONS_INPUT_MAX;
  const groups = i.groups ?? [];
  const lean = leanOf(i);
  return {
    name: cut(i.name, I.name),
    description: cut(i.description, I.description),
    stage: i.currentStage,
    barriers: groups
      .flatMap((g) => {
        const b = barrierPoint(g.scores);
        return b.element && b.score !== undefined
          ? [{ group: cut(g.name, I.group), element: b.element, score: b.score }]
          : [];
      })
      .slice(0, I.barriers),
    kotterGaps: kotterChecked(i.kotter) ? kotterGaps(i.kotter).slice(0, I.kotterGaps) : [],
    curve: groups
      .flatMap((g) => {
        const r = latestReading(g.curve);
        return r ? [{ group: cut(g.name, I.group), stage: r.stage }] : [];
      })
      .slice(0, I.curve),
    insights: lean.insights.slice(0, I.insights).map((x) => cut(x.text, I.insight)),
    options: lean.options.slice(0, I.options).map((x) => cut(x.text, I.option)),
    experiments: lean.experiments.slice(0, I.experiments).map((e) => ({
      text: cut(e.text, I.experiment),
      stage: e.stage,
      ...(e.learned ? { learned: cut(e.learned, I.learned) } : {}),
    })),
  };
}

/** Why Ask Amr can't run for `i` yet, or null. */
export function leanOptionsBlocker(i: AdkarInitiative): string | null {
  return i.name.trim() ? null : "Name the change first.";
}

type Item = LeanOptionsOutput["items"][number];

/**
 * Options and experiments without AI, from LEAN_TEMPLATES: the ones for
 * the earliest barrier, the first Kotter step not done and the first
 * group's latest place on the change curve, then lines that fit any
 * change, leaving out any already in Options or Experiments (case
 * ignored), at most 8. Throws without a name, as the schema refuses that.
 */
export function leanOptionsFallback(input: LeanOptionsInput): LeanOptionsOutput {
  if (!input.name?.trim()) throw new Error("Name the change first.");
  const O = LEAN_OPTIONS_OUTPUT_MAX;
  const why = (text: string) => cut(text, O.why);
  const picks: { t: LeanTemplate; why: string }[] = [];

  const barrier = [...(input.barriers ?? [])].sort(
    (a, b) => stageIndex(a.element as AdkarElement) - stageIndex(b.element as AdkarElement)
  )[0];
  if (barrier) {
    for (const t of LEAN_TEMPLATES.barrier[barrier.element as AdkarElement] ?? []) {
      picks.push({
        t,
        why: why(`${ELEMENT_LABEL[barrier.element]} is ${barrier.group}'s barrier.`),
      });
    }
  }
  const gap = input.kotterGaps?.[0];
  if (gap && LEAN_TEMPLATES.kotter[gap]) {
    picks.push({ t: LEAN_TEMPLATES.kotter[gap], why: why(`Not done yet: ${KOTTER_LABEL[gap]}.`) });
  }
  const place = input.curve?.[0];
  if (place && LEAN_TEMPLATES.curve[place.stage]) {
    picks.push({
      t: LEAN_TEMPLATES.curve[place.stage],
      why: why(`${place.group} is at ${CURVE_LABEL[place.stage]} on the change curve.`),
    });
  }
  for (const t of LEAN_TEMPLATES.general) picks.push({ t, why: "Fits most changes." });

  const taken = new Set([
    ...(input.options ?? []).map(lineKey),
    ...(input.experiments ?? []).map((e) => lineKey(e.text)),
  ]);
  const items: Item[] = [];
  for (const { t, why: reason } of picks) {
    const key = lineKey(t.text);
    if (taken.has(key)) continue;
    taken.add(key);
    items.push({
      kind: t.kind,
      text: cut(t.text, O.text),
      ...(t.expect ? { expect: cut(t.expect, O.expect) } : {}),
      why: reason,
    });
    if (items.length >= O.items) break;
  }
  return { items };
}

export const adkarLeanOptionsTask = lazyAiTask<LeanOptionsInput, LeanOptionsOutput>(
  { id: "adkar.lean_options", toolId: "adkar", fallback: leanOptionsFallback },
  () => import("./adkar").then((m) => m.adkarLeanOptionsTask)
);
