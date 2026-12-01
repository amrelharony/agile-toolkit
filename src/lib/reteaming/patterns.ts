/**
 * Reteaming's five patterns: each one's name, when to use it, and a starter
 * checklist, all in our own words; plus the lines every pattern can use. The
 * pattern names are as in Heidi Helfand's Dynamic Reteaming (the credit
 * below); the descriptions and checklists are ours.
 *
 * Pure and server-safe, with no zod: the page, the model, Amr's verbs and
 * the checklist task's no-AI answer (`reteaming.lite.ts`) all read it.
 */

import type { ReteamingPattern, ReteamingWhen } from "@/lib/stores/workspace-types";

/** A checklist line a pattern starts with: its words and when it's done. */
export interface PatternLine {
  text: string;
  when: ReteamingWhen;
}

export interface PatternDef {
  id: ReteamingPattern;
  /** As the pattern cards, the list and the export name it. */
  name: string;
  /** When to use it, one sentence. */
  useWhen: string;
  /** The starter checklist, in the order it's added. */
  lines: readonly PatternLine[];
}

export const PATTERNS: readonly PatternDef[] = [
  {
    id: "one-by-one",
    name: "One by one",
    useWhen: "Someone joins or leaves a team, or one person moves from one team to another.",
    lines: [
      { text: "Tell the team who is coming or going, and why", when: "before" },
      { text: "Agree who helps the newcomer through their first weeks", when: "before" },
      { text: "Hand over the work the person leaving looks after", when: "before" },
      {
        text: "Walk through how the team works: its board, meetings and agreements",
        when: "day",
      },
      { text: "Pair the newcomer on real work in their first week", when: "after" },
      { text: "Ask the newcomer what surprised them after two weeks", when: "after" },
    ],
  },
  {
    id: "grow-and-split",
    name: "Grow and split",
    useWhen: "A team has grown too big to work as one, so it becomes two smaller teams.",
    lines: [
      { text: "Agree what each new team will own", when: "before" },
      { text: "Decide who goes where together with the people involved", when: "before" },
      { text: "Tell other teams and stakeholders who to ask from now on", when: "before" },
      { text: "Split the board and the backlog between the two teams", when: "day" },
      { text: "Set up each team's own meetings and chat channels", when: "day" },
      { text: "Hold a first retrospective in each new team", when: "after" },
      { text: "Write a fresh working agreement in each team", when: "after" },
    ],
  },
  {
    id: "isolation",
    name: "Isolation",
    useWhen:
      "A small group steps away from its team to work on something new or urgent, away from the usual work.",
    lines: [
      { text: "Agree the group's goal and when it comes back or carries on", when: "before" },
      { text: "Choose who picks up the group's usual work while it's away", when: "before" },
      { text: "Give the group a space and a board of its own", when: "day" },
      { text: "Share what the group learned with the team it left", when: "after" },
      { text: "Decide whether the group becomes a team of its own", when: "after" },
    ],
  },
  {
    id: "merge",
    name: "Merging",
    useWhen: "Two teams work on the same thing, or are too small alone, so they become one team.",
    lines: [
      { text: "Agree one purpose for the merged team", when: "before" },
      {
        text: "Compare how each team works today: meetings, tools and what done means",
        when: "before",
      },
      { text: "Combine the two boards and backlogs into one", when: "day" },
      { text: "Run a kickoff so everyone starts as one team", when: "day" },
      { text: "Write one working agreement together", when: "after" },
      { text: "Check after a month that nobody still feels like a guest", when: "after" },
    ],
  },
  {
    id: "switch",
    name: "Switching",
    useWhen:
      "People swap between teams to share what they know, grow their skills or have a change.",
    lines: [
      { text: "Ask each person who switches what they want to learn", when: "before" },
      { text: "Note what each person knows that the team they leave will miss", when: "before" },
      { text: "Hand over open work before the switch", when: "day" },
      { text: "Set a time to talk about how the switch is going", when: "after" },
      { text: "Let the teams share what they picked up from each other", when: "after" },
    ],
  },
];

/** Lines any change can use, after the pattern's own. */
export const COMMON_LINES: readonly PatternLine[] = [
  { text: "Tell everyone affected before the news reaches them another way", when: "before" },
  { text: "Update who owns which parts of the product", when: "before" },
  { text: "Update the team page, chat groups and access rights", when: "day" },
  { text: "See how the new teams are doing a few weeks later", when: "after" },
];

/** When a line is done, as the checklist names it. */
export const WHEN_LABELS: Readonly<Record<ReteamingWhen, string>> = {
  before: "Before",
  day: "On the day",
  after: "After",
};

/** The pattern with this id, or the first (One by one) for anything else. */
export function patternOf(id: unknown): PatternDef {
  return PATTERNS.find((p) => p.id === id) ?? PATTERNS[0];
}

/** The credit line, as plain text with a link (Decision D5). */
export const RETEAMING_CREDIT = {
  text: "The five patterns are named as in Heidi Helfand's Dynamic Reteaming; the descriptions and checklists are our own.",
  url: "https://www.heidihelfand.com/",
} as const;

/** A line's text for comparing: one line, lower case (lib/sectioned/model.ts `lineKey`, copied so this module needs no sectioned kit). */
export const lineKey = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * The pattern's lines, then the common lines, without any whose text is
 * already in `existing` (ignoring case and spacing), at most `max`.
 */
export function suggestedLines(
  pattern: unknown,
  existing: readonly { text: string }[],
  max: number
): PatternLine[] {
  const seen = new Set(existing.map((l) => lineKey(l.text)));
  const out: PatternLine[] = [];
  for (const line of [...patternOf(pattern).lines, ...COMMON_LINES]) {
    if (out.length >= max) break;
    const key = lineKey(line.text);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(line);
  }
  return out;
}
