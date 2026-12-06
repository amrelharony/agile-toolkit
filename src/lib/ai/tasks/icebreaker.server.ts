/**
 * The Ice Breaker's AI prompts (server half). The runner adds the agile-only
 * scope rule, the guardrail and the JSON-shape line, and wraps `user()` in
 * `<user_content>` tags: the theme and the list's lines are the team's own
 * text, so they are data.
 */

import "server-only";
import { defineAiPrompt } from "../define-task";
import { PROMPTS_MAX, WORDS_MAX, icebreakerPromptsTask, icebreakerWordsTask } from "./icebreaker";

export const icebreakerPromptsPrompt = defineAiPrompt(icebreakerPromptsTask, {
  system: [
    "You write light warm-up prompts for team meetings, on a theme the facilitator gives.",
    `For kind "rather", write Would You Rather pairs: two choices, each a short phrase of at most ${PROMPTS_MAX.side} characters in lower case that finishes "Would you rather …", such as a: "work from a café every day", b: "work from a cabin in the woods".`,
    `For kind "lineup", write line-ups for a team spectrum: two opposite ends a person can stand between, each of at most ${PROMPTS_MAX.lineupEnd} characters in sentence case, such as a: "Early bird", b: "Night owl".`,
    "Write exactly the number asked for, each pair different from the others and from the lines already in the list.",
    "Keep every line work-safe, kind and fun to answer aloud. Never touch bodies, looks, health, money worries, politics, religion, alcohol or anyone in the room, and never ask anyone to reveal something private.",
    "Plain words, no names of real people or companies, no emoji, no numbering.",
  ].join(" "),
  user: ({ kind, theme, count, avoid }) =>
    [
      `Kind: ${kind}`,
      `Theme: ${theme}`,
      `Number to write: ${count}`,
      ...(avoid && avoid.length > 0
        ? ["Already in the list:", ...avoid.map((p) => `- ${p.a} / ${p.b}`)]
        : []),
    ].join("\n"),
});

export const icebreakerWordsPrompt = defineAiPrompt(icebreakerWordsTask, {
  system: [
    "You write short words and phrases for light team warm-up games, on a theme the facilitator gives.",
    `Each item is at most ${WORDS_MAX.word} characters.`,
    `For purpose "bingo", write what people are likely to say or see in that kind of meeting, as bingo squares, such as "Can you hear me now?" or "Blocker".`,
    `For purpose "draw", write things anyone can sketch in a minute, such as "Coffee break" or "Kanban board".`,
    "Write exactly the number asked for, each different from the others and from the words already in the list.",
    "Keep every item work-safe and kind. Never touch bodies, looks, health, money worries, politics, religion, alcohol or anyone in the room.",
    "Plain words in sentence case, no names of real people or companies, no emoji, no numbering.",
  ].join(" "),
  user: ({ purpose, theme, count, avoid }) =>
    [
      `Purpose: ${purpose}`,
      `Theme: ${theme}`,
      `Number to write: ${count}`,
      ...(avoid && avoid.length > 0 ? ["Already in the list:", ...avoid.map((w) => `- ${w}`)] : []),
    ].join("\n"),
});
