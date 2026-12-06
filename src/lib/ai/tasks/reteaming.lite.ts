/**
 * Reteaming's AI task, the lite half pages import (no zod; the def, with
 * its schemas, is `reteaming.ts` and loads on first AI use).
 *
 * `reteaming.checklist` suggests checklist lines for a change. Its input is
 * the change's title, pattern and reason, its teams' names and sizes before
 * and after, how many people move, and the checklist so far
 * (RETEAMING_AI_SENDS says so beside the button). It never holds the
 * people's labels, roles, the lines' owners or the notes.
 */

import { lazyAiTask } from "../task-ref";
import { movesOf, teamSizes } from "@/lib/reteaming/model";
import { suggestedLines } from "@/lib/reteaming/patterns";
import type { Reteaming } from "@/lib/stores/workspace-types";
import type { ReteamingChecklistInput, ReteamingChecklistOutput } from "./reteaming";
export type { ReteamingChecklistInput, ReteamingChecklistOutput } from "./reteaming";

/** At most this many lines come back. */
export const RETEAMING_CHECKLIST_MAX_ITEMS = 10;
/** A team's size as sent: 0 to 99. */
export const RETEAMING_SIZE_MAX = 99;

const size = (n: number) => Math.min(RETEAMING_SIZE_MAX, Math.max(0, Math.round(n)));

/** The task's input for a change: nothing about who the people are. */
export function reteamingChecklistInputFor(r: Reteaming): ReteamingChecklistInput {
  return {
    title: r.title,
    pattern: r.pattern,
    ...(r.why?.trim() ? { why: r.why } : {}),
    teams: teamSizes(r).map((s) => ({
      name: s.team,
      before: size(s.before),
      after: size(s.after),
    })),
    moves: movesOf(r).length,
    existing: r.checklist.map((c) => ({ text: c.text, when: c.when })),
  };
}

/**
 * The answer without AI: the pattern's starter lines, then the lines every
 * change can use, without any already on the checklist, at most 10.
 */
export const reteamingChecklistFallback = (
  input: ReteamingChecklistInput
): ReteamingChecklistOutput => ({
  items: suggestedLines(input.pattern, input.existing ?? [], RETEAMING_CHECKLIST_MAX_ITEMS).map(
    (l) => ({ text: l.text, when: l.when })
  ),
});

export const reteamingChecklistTask = lazyAiTask<ReteamingChecklistInput, ReteamingChecklistOutput>(
  { id: "reteaming.checklist", toolId: "reteaming", fallback: reteamingChecklistFallback },
  () => import("./reteaming").then((m) => m.reteamingChecklistTask)
);
