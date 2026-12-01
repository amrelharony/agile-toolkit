/**
 * Scrum Guide & Patterns' AI task, the lite half the Patterns panel imports
 * (no zod; the def, with its schemas, is `scrum-guide.ts` and loads on first
 * AI use). `scrum-guide.match_patterns` reads a problem in the person's own
 * words and the patterns already marked, and suggests Scrum patterns that
 * fit, each with a reason. Without AI, the same words are matched against
 * the patterns' symptoms (lib/scrum-patterns/match, which Amr's
 * find_patterns uses too).
 *
 * Only the Patterns panel imports this module: it loads the pattern catalog.
 */

import { lazyAiTask } from "../task-ref";
import { cutText } from "@/lib/utils/cut-text";
import { matchPatterns } from "@/lib/scrum-patterns/match";
import type { MatchPatternsInput, MatchPatternsOutput } from "./scrum-guide";

export type { MatchPatternsInput, MatchPatternsOutput } from "./scrum-guide";

/** The problem's length at most. */
export const MATCH_PROBLEM_MAX = 1000;
/** Patterns left out at most: every mark (TOOL_LIST_MAX.patternMarks). */
export const MATCH_SKIP_MAX = 40;
/** A left-out pattern's id at most. */
export const MATCH_ID_MAX = 60;

/** The task's input: the problem cut to its cap, and the patterns already marked, once each. */
export function matchPatternsInput(problem: string, marked: readonly string[]): MatchPatternsInput {
  return {
    problem: cutText(problem.trim(), MATCH_PROBLEM_MAX),
    skip: Array.from(new Set(marked))
      .filter((id) => id.length > 0 && id.length <= MATCH_ID_MAX)
      .slice(0, MATCH_SKIP_MAX),
  };
}

/** Patterns without AI: the problem's words against each pattern's symptoms, name and summary. */
export const matchPatternsFallback = ({
  problem,
  skip,
}: MatchPatternsInput): MatchPatternsOutput => ({
  matches: matchPatterns(problem, skip),
});

export const matchPatternsTask = lazyAiTask<MatchPatternsInput, MatchPatternsOutput>(
  { id: "scrum-guide.match_patterns", toolId: "scrum-guide", fallback: matchPatternsFallback },
  () => import("./scrum-guide").then((m) => m.matchPatternsTask)
);
