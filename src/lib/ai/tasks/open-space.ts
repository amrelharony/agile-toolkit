/**
 * Open Space's AI task, the def (prompt in open-space.server.ts; pages
 * import `open-space.lite.ts`, which holds the fallback, the input builder,
 * the fitter and the answer's reader):
 *
 *   open-space.proceedings  the theme and each session's title, notes and
 *                           actions → a summary of up to 800 characters, up
 *                           to 6 themes (each naming its sessions) and up
 *                           to 15 actions, each for one session
 *
 * Conveners and owners are never sent. Sessions travel by short ids
 * ("s1"…), most wanted first; the page reads the answer against the event
 * (unknown ids and actions a session already holds are dropped), and the
 * person keeps what they want, each with Undo. Fallback: a summary only.
 */

import { z } from "zod";
import { defineAiTask } from "../define-task";
import { PROCEEDINGS_MAX, openSpaceProceedingsFallback } from "./open-space.lite";

export {
  PROCEEDINGS_MAX,
  fitProceedingsInput,
  openSpaceProceedingsFallback,
  proceedingsAskFor,
  proceedingsFallback,
  readProceedings,
} from "./open-space.lite";

const Line = (max: number) => z.string().trim().max(max);

const input = z.object({
  theme: Line(PROCEEDINGS_MAX.theme).min(1),
  sessions: z
    .array(
      z.object({
        id: Line(PROCEEDINGS_MAX.id).min(1),
        title: Line(PROCEEDINGS_MAX.title).min(1),
        notes: z.array(Line(PROCEEDINGS_MAX.note).min(1)).max(PROCEEDINGS_MAX.notes),
        actions: z.array(Line(PROCEEDINGS_MAX.action).min(1)).max(PROCEEDINGS_MAX.actions),
      })
    )
    .min(1)
    .max(PROCEEDINGS_MAX.sessions),
});

const output = z.object({
  summary: Line(PROCEEDINGS_MAX.summary).min(1),
  themes: z
    .array(
      z.object({
        name: Line(PROCEEDINGS_MAX.themeName).min(1),
        sessionIds: z.array(Line(PROCEEDINGS_MAX.id).min(1)).max(PROCEEDINGS_MAX.sessions),
      })
    )
    .max(PROCEEDINGS_MAX.themes)
    .optional(),
  actions: z
    .array(
      z.object({
        sessionId: Line(PROCEEDINGS_MAX.id).min(1),
        text: Line(PROCEEDINGS_MAX.action).min(1),
      })
    )
    .max(PROCEEDINGS_MAX.suggested)
    .optional(),
});

export type ProceedingsInput = z.infer<typeof input>;
export type ProceedingsOutput = z.infer<typeof output>;

export const openSpaceProceedingsTask = defineAiTask({
  id: "open-space.proceedings",
  toolId: "open-space",
  tier: "full",
  effort: "low",
  maxTokens: 6144,
  input,
  output,
  fallback: openSpaceProceedingsFallback,
  sample: {
    theme: "What would make our platform easier to build on?",
    sessions: [
      {
        id: "s1",
        title: "Self-service test environments",
        notes: [
          "Teams wait two days for an environment today.",
          "Templates for the three most common stacks would cover most requests.",
        ],
        actions: ["Draft the three templates"],
      },
      {
        id: "s2",
        title: "Docs nobody can find",
        notes: ["Search the wiki and the repo docs from one place."],
        actions: [],
      },
      {
        id: "s3",
        title: "Paved road for new services",
        notes: [],
        actions: [],
      },
    ],
  },
});
