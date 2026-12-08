/**
 * Refinement's AI task, the def (the prompt is in refinement.server.ts;
 * pages import `refinement.lite.ts`, which holds the caps, the input
 * builder and the fallback):
 *
 *   refinement.suggest_teams  a multi-team session's teams (name, and the
 *                             team map's purpose and areas) and up to 30
 *                             stories with no likely team (a ref, the
 *                             title, up to 3 tags) → for each story it can
 *                             place, a likely team, up to two others it
 *                             also needs, and why
 *
 * The fallback needs no model: the words a story shares with each team.
 * Nothing in the input names a person: no owners, notes or acceptance
 * criteria. The person accepts what fits; accepted picks go through the
 * session's own write, with Undo.
 */

import { z } from "zod";
import { defineAiTask, type SchemaOf } from "../define-task";
import { STORY_REF_RE, SUGGEST_TEAMS_AI as CAP, suggestTeamsFallback } from "./refinement.lite";

export { STORY_REF_RE, SUGGEST_TEAMS_AI, suggestTeamsFallback } from "./refinement.lite";

const Line = (max: number) => z.string().trim().max(max);
const Ref = z.string().trim().max(3).regex(STORY_REF_RE);

const input = z.object({
  teams: z
    .array(
      z.object({
        name: Line(CAP.team).min(1),
        purpose: Line(CAP.purpose).optional(),
        areas: z.array(Line(CAP.area).min(1)).max(CAP.areas).optional(),
      })
    )
    .min(CAP.minTeams)
    .max(CAP.teams),
  stories: z
    .array(
      z.object({
        ref: Ref,
        title: Line(CAP.title).min(1),
        tags: z.array(Line(CAP.tag).min(1)).max(CAP.tags).optional(),
      })
    )
    .min(1)
    .max(CAP.stories),
});

const output = z.object({
  picks: z
    .array(
      z.object({
        story: Ref,
        team: Line(CAP.team).min(1),
        also: z.array(Line(CAP.team).min(1)).max(CAP.also).optional(),
        why: Line(CAP.why).optional(),
      })
    )
    .max(CAP.stories),
});

export type SuggestTeamsInput = SchemaOf<typeof input>;
export type SuggestTeamsOutput = SchemaOf<typeof output>;

export const refinementSuggestTeamsTask = defineAiTask({
  id: "refinement.suggest_teams",
  toolId: "refinement",
  tier: "flash",
  effort: "low",
  maxTokens: 4096,
  input,
  output,
  fallback: suggestTeamsFallback,
  sample: {
    teams: [
      {
        name: "Payments",
        purpose: "Card payments, refunds and payouts.",
        areas: ["Card checkout", "Refunds"],
      },
      { name: "Mobile app", purpose: "The banking app on phones and tablets.", areas: ["Login"] },
      { name: "Data", areas: ["Statements", "Spending insights"] },
    ],
    stories: [
      { ref: "s1", title: "Refund a card payment from the app", tags: ["refunds"] },
      { ref: "s2", title: "Export statements as PDF" },
      { ref: "s3", title: "Biometric login on tablets", tags: ["login"] },
    ],
  },
});
