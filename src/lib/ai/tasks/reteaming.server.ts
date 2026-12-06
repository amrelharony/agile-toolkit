/**
 * Reteaming's AI task, the server half: the instructions and the change as
 * data. Server-only, so the prompt never reaches the browser. The runner
 * adds the scope rule, the guardrail and the JSON-shape line, and wraps
 * `user()` in `<user_content>` tags.
 */

import "server-only";
import { defineAiPrompt } from "../define-task";
import { reteamingChecklistTask } from "./reteaming";

const WHEN: Record<string, string> = { before: "before", day: "on the day", after: "after" };

export const reteamingChecklistPrompt = defineAiPrompt(reteamingChecklistTask, {
  system: [
    "You help a Scrum Master plan a change to who is in which team: someone joining or leaving, a team splitting in two, a small group stepping away, two teams merging, or people switching teams.",
    "Suggest up to 10 checklist lines that would help this change go well and help the new teams settle, each with when it's done:",
    '"before" the change, on the "day" it happens, or "after" it.',
    "Each line is one short, concrete action in plain words, at most 160 characters, starting with a verb.",
    "Never repeat a line that is already on the checklist, or one that means the same.",
    "Never invent names, people, dates or numbers that weren't given.",
  ].join(" "),
  user: (i) =>
    [
      `Change: ${i.title}`,
      `Pattern: ${i.pattern}`,
      i.why ? `Why: ${i.why}` : "",
      i.teams.length > 0
        ? `Teams (people before → after):\n${i.teams
            .map((t) => `- ${t.name}: ${t.before} → ${t.after}`)
            .join("\n")}`
        : "",
      `People who move: ${i.moves}`,
      i.existing.length > 0
        ? `Already on the checklist:\n${i.existing
            .map((l) => `- (${WHEN[l.when] ?? l.when}) ${l.text}`)
            .join("\n")}`
        : "The checklist is empty.",
    ]
      .filter(Boolean)
      .join("\n"),
});
