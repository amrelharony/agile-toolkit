/**
 * Scrum Guide & Patterns' AI task, the def: read a problem a team keeps
 * hitting and suggest up to five Scrum patterns from the toolkit's 31, best
 * first, each with one plain reason tied to the problem. Patterns already
 * marked (any status) are left out. The page drops an unknown, a skipped or
 * a repeated pattern (lib/scrum-patterns/match `cleanMatches`), and nothing
 * is marked until the person picks one. Without AI, the problem's words are
 * matched against the patterns' symptoms (`matchPatternsFallback`, through
 * `scrum-guide.lite.ts`, which the page imports). The prompt, with the list
 * of patterns in our own words, lives in `scrum-guide.server.ts`.
 */

import { z } from "zod";
import { defineAiTask } from "../define-task";
import {
  MATCH_ID_MAX,
  MATCH_PROBLEM_MAX,
  MATCH_SKIP_MAX,
  matchPatternsFallback,
} from "./scrum-guide.lite";
import { MATCH_MAX, MATCH_WHY_MAX } from "@/lib/scrum-patterns/match";

export {
  MATCH_ID_MAX,
  MATCH_PROBLEM_MAX,
  MATCH_SKIP_MAX,
  matchPatternsFallback,
  matchPatternsInput,
} from "./scrum-guide.lite";

const input = z.object({
  problem: z.string().trim().min(1).max(MATCH_PROBLEM_MAX),
  skip: z.array(z.string().max(MATCH_ID_MAX)).max(MATCH_SKIP_MAX),
});

const output = z.object({
  matches: z
    .array(
      z.object({
        patternId: z.string().trim().min(1).max(MATCH_ID_MAX),
        why: z.string().trim().min(1).max(MATCH_WHY_MAX),
      })
    )
    .max(MATCH_MAX),
});

export type MatchPatternsInput = z.infer<typeof input>;
export type MatchPatternsOutput = z.infer<typeof output>;

export const matchPatternsTask = defineAiTask({
  id: "scrum-guide.match_patterns",
  toolId: "scrum-guide",
  tier: "flash",
  effort: "low",
  maxTokens: 4096,
  input,
  output,
  fallback: matchPatternsFallback,
  sample: {
    problem: "Urgent requests from support keep breaking into the sprint and we miss the goal.",
    skip: [],
  },
});
