/**
 * Open Space's AI prompt (the server half of tasks/open-space.ts). The
 * runner adds the scope rule, the guardrail and the JSON shape, and wraps
 * `user()` in <user_content> tags.
 */

import "server-only";
import { defineAiPrompt } from "../define-task";
import { PROCEEDINGS_MAX, openSpaceProceedingsTask } from "./open-space";

export const openSpaceProceedingsPrompt = defineAiPrompt(openSpaceProceedingsTask, {
  system: [
    "You draft the proceedings of an open space event: a large group set its own agenda around one theme, and each session kept notes and actions.",
    `Write a short summary in plain words, at most ${PROCEEDINGS_MAX.summary} characters, of what the sessions found and what happens next.`,
    `Name up to ${PROCEEDINGS_MAX.themes} themes that run across the sessions, each in a few words, with the ids of the sessions it covers, exactly as given.`,
    `Suggest up to ${PROCEEDINGS_MAX.suggested} actions the notes point to that the sessions haven't written down yet, each for one session by its id, starting with a verb.`,
    "Use only what the notes and actions say. Invent no names, dates, numbers or decisions, and never say who said what. Sentence case, no jargon.",
  ].join(" "),
  user: ({ theme, sessions }) =>
    [
      `Theme: ${theme}`,
      "Sessions (most wanted first):",
      ...sessions.flatMap((s) => [
        `${s.id} | ${s.title}`,
        ...s.notes.map((n) => `  note: ${n}`),
        ...s.actions.map((a) => `  action: ${a}`),
      ]),
    ].join("\n"),
});
