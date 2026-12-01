/**
 * Scrum Guide & Patterns' AI task, the server half: the instructions, with
 * the toolkit's 31 Scrum patterns (their ids and names from scrumbook.org's
 * index, and our own summaries and symptoms), and the user message. The
 * browser sends no prompt and no catalog: only the problem and the ids of
 * the patterns already marked. The runner adds the scope rule, the
 * guardrail and the JSON shape, and wraps `user()` in `<user_content>`.
 */

import "server-only";
import { defineAiPrompt } from "../define-task";
import { SCRUM_PATTERN_CATALOG } from "@/lib/scrum-patterns/catalog";
import { SCRUM_PATTERNS_INDEX } from "@/lib/scrum-patterns/ids";
import { MATCH_MAX } from "@/lib/scrum-patterns/match";
import { matchPatternsTask } from "./scrum-guide";

const NAMES = new Map(SCRUM_PATTERNS_INDEX.map((p) => [p.id, p.name]));

/** One line per pattern: its id, its name, our summary and the troubles it helps with. */
export const PATTERN_LIST = SCRUM_PATTERN_CATALOG.map(
  (c) =>
    `- ${c.id} | ${NAMES.get(c.id) ?? c.id} | ${c.summary} | Helps when: ${c.symptoms.join("; ")}`
).join("\n");

export const matchPatternsPrompt = defineAiPrompt(matchPatternsTask, {
  system: [
    "You help a Scrum Team find known Scrum patterns for a problem it keeps hitting.",
    `Pick at most ${MATCH_MAX} patterns from the list below, best fit first, using only the ids listed.`,
    "For each, give its id as patternId and a reason as why: one plain sentence that ties the pattern to the problem as described.",
    "Leave out every id under Already marked. If none of the patterns fits, answer with an empty list rather than force one.",
    "Plain words: no Markdown, no emoji, and no names of people even if the problem has some.",
    "",
    "Patterns (id | name | summary | helps when):",
    PATTERN_LIST,
  ].join("\n"),
  user: ({ problem, skip }) =>
    [`Problem: ${problem}`, `Already marked: ${skip.length > 0 ? skip.join(", ") : "none"}`].join(
      "\n"
    ),
});
