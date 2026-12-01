/**
 * Training Planner's words for the 4Cs: each part's name, what it means (in
 * our own words), the starting split of a module's minutes, and the tools a
 * part may link to, with one use line each for Amr's prompt.
 *
 * The four part names are the method's terms (credited in TRAINING_CREDIT);
 * every meaning, idea and line here is our own. No activity name or text
 * from the method's book is used.
 *
 * Pure and server-safe: no React, no store, no zod. The idea catalog
 * (./ideas) is the page's alone; this small module is what the model, the
 * verbs, the AI task and the next steps share.
 */

import { FOUR_CS, type FourC } from "@/lib/stores/workspace-types";

/** Each part's name, as the page, the export and Amr say it. */
export const FOUR_C_LABEL: Readonly<Record<FourC, string>> = {
  connections: "Connections",
  concepts: "Concepts",
  practice: "Concrete practice",
  conclusions: "Conclusions",
};

/** What each part is for, in one line of our own. */
export const FOUR_C_MEANING: Readonly<Record<FourC, string>> = {
  connections: "People connect with each other and with what they already know.",
  concepts: "The new idea, short and clear, with people doing something with it.",
  practice: "People try it on a real example and help each other.",
  conclusions: "People sum up what they learned and what they'll do next.",
};

/**
 * The starting split of a module's minutes over the four parts, in FOUR_CS
 * order: our own rule of thumb (practice gets the most), which the page
 * calls "a starting split you can change".
 */
export const DEFAULT_SPLIT: readonly number[] = [15, 25, 45, 15];

/**
 * The tools a part may link to: the idea catalog's distinct tool ids
 * (test/training/ideas.test.ts pins the two equal), and the only ids Amr's
 * drafts may name. Each opens the tool's own page.
 */
export const TRAINING_TOOL_IDS = [
  "card-decks",
  "example-mapping",
  "facilitator-timers",
  "icebreaker",
  "liberating-structures",
  "picker",
  "planning-poker",
  "quick-vote",
  "quiz",
  "retro",
  "scrum-guide",
  "team-mixer",
] as const;
export type TrainingToolId = (typeof TRAINING_TOOL_IDS)[number];

const TOOL_SET: ReadonlySet<string> = new Set(TRAINING_TOOL_IDS);

/** Whether `id` is one of the tools a part may link to. */
export function isTrainingToolId(id: unknown): id is TrainingToolId {
  return typeof id === "string" && TOOL_SET.has(id);
}

/** What each tool is good for in a session, one line each (Amr's prompt reads these). */
export const TRAINING_TOOL_USES: Readonly<Record<TrainingToolId, string>> = {
  "card-decks": "question and prompt cards drawn at random",
  "example-mapping": "mapping a story's rules, examples and open questions",
  "facilitator-timers": "a big countdown for a break or a timed task",
  icebreaker: "a short warm-up game",
  "liberating-structures": "small-group formats where everyone takes part, such as 1-2-4-All",
  picker: "picking people at random",
  "planning-poker": "estimating real backlog items together",
  "quick-vote": "a quick anonymous poll of the room",
  quiz: "a short quiz on the key points",
  retro: "a short look back on a shared board",
  "scrum-guide": "reading the Scrum Guide together",
  "team-mixer": "mixing people into new small groups",
};

/**
 * The ROTI's five answers, 0 first, as Quick Vote's ROTI format words them
 * (test/training/model.test.ts pins the two equal), for Log a session's
 * counts without loading Quick Vote's formats.
 */
export const ROTI_POINT_LABELS: readonly string[] = [
  "0: A waste of my time",
  "1: Less than I gave",
  "2: About what I gave",
  "3: More than I gave",
  "4: Far more than I gave",
];

/** The 4Cs' credit line (Decision D5), shown under the plan and in the export. */
export const TRAINING_CREDIT = {
  text: "The 4Cs come from Sharon Bowman's Training from the Back of the Room. The ideas and words here are our own.",
  url: "https://bowperson.com/",
} as const;

/** The four parts in order, each with its name: for lists that need both. */
export const FOUR_C_PARTS: readonly { c: FourC; label: string }[] = FOUR_CS.map((c) => ({
  c,
  label: FOUR_C_LABEL[c],
}));
