/**
 * The Management Kit's decks, every word our own (never Management 3.0's
 * cards or PDFs): the seven delegation levels and the starter decision
 * areas. The Motivators and Values tabs add their decks here.
 *
 * The levels show the method's own words (Tell … Delegate) beside our
 * meanings, the owner's default (Decision D17 g, MK-4); `plain` and
 * `meaning` hold the words without the term, so a "no" there changes
 * `label` and `short` only.
 *
 * Pure and server-safe: the page, Amr's verbs, the live round and the AI
 * task's answer without AI all read it.
 */

import type { DelegationLevel } from "@/lib/stores/workspace-types";

export interface DelegationLevelDef {
  value: DelegationLevel;
  /** The method's word for the level. */
  term: string;
  /** The level as a live round's answer: "5 Advise: team decides after advice" (at most 40). */
  label: string;
  /** The same without the method's word: "5 Team decides after advice". */
  plain: string;
  /** The chip on a board's row: "5 Advise". */
  short: string;
  /** What the level means, in a sentence. */
  meaning: string;
}

/** The seven levels, from the leader deciding alone to the team's own call. */
export const DELEGATION_LEVELS: readonly DelegationLevelDef[] = [
  {
    value: 1,
    term: "Tell",
    label: "1 Tell: the leader decides alone",
    plain: "1 The leader decides alone",
    short: "1 Tell",
    meaning: "The leader decides and lets the team know.",
  },
  {
    value: 2,
    term: "Sell",
    label: "2 Sell: leader decides, then explains",
    plain: "2 Leader decides, then explains",
    short: "2 Sell",
    meaning: "The leader decides, then explains why to bring the team along.",
  },
  {
    value: 3,
    term: "Consult",
    label: "3 Consult: leader hears us, then decides",
    plain: "3 Leader hears us, then decides",
    short: "3 Consult",
    meaning: "The leader hears the team out first, then decides.",
  },
  {
    value: 4,
    term: "Agree",
    label: "4 Agree: one decision, made jointly",
    plain: "4 One decision, made jointly",
    short: "4 Agree",
    meaning: "Leader and team talk it through and reach one decision between them.",
  },
  {
    value: 5,
    term: "Advise",
    label: "5 Advise: team decides after advice",
    plain: "5 Team decides after advice",
    short: "5 Advise",
    meaning: "The team decides after hearing the leader's advice.",
  },
  {
    value: 6,
    term: "Inquire",
    label: "6 Inquire: team decides, then reports",
    plain: "6 Team decides, then reports",
    short: "6 Inquire",
    meaning: "The team decides, then tells the leader what and why.",
  },
  {
    value: 7,
    term: "Delegate",
    label: "7 Delegate: entirely the team's call",
    plain: "7 Entirely the team's call",
    short: "7 Delegate",
    meaning: "The team decides; the leader doesn't need to hear about it.",
  },
];

/** A level's definition (every level 1–7 has one). */
export function levelDef(level: DelegationLevel): DelegationLevelDef {
  return DELEGATION_LEVELS[level - 1];
}

/** A starter decision area, with words that point to it for the answer without AI. */
export interface DelegationStarter {
  text: string;
  tags: readonly string[];
}

/**
 * Twenty decision areas a team and its leader commonly settle, our own,
 * each with tag words: Suggest without AI ranks them by how many of the
 * board's note's words meet these (or the area's own words), then in this
 * order.
 */
export const DELEGATION_STARTERS: readonly DelegationStarter[] = [
  {
    text: "Choosing the tools we use",
    tags: ["tool", "software", "stack", "laptop", "licence", "editor"],
  },
  { text: "Who joins the team", tags: ["hire", "hiring", "recruit", "candidate", "join", "new"] },
  { text: "When we take time off", tags: ["holiday", "leave", "vacation", "absence", "off"] },
  {
    text: "Working hours and home days",
    tags: ["hours", "remote", "home", "office", "hybrid", "flexible", "schedule"],
  },
  { text: "How long our sprints are", tags: ["length", "cadence", "iteration", "scrum", "weeks"] },
  {
    text: "What goes into the next sprint",
    tags: ["backlog", "planning", "scope", "priority", "plan"],
  },
  { text: "The release date", tags: ["release", "deadline", "launch", "ship", "deploy", "date"] },
  {
    text: "How we spend the training budget",
    tags: ["training", "budget", "learning", "course", "conference", "growth"],
  },
  {
    text: "Changing our Definition of Done",
    tags: ["done", "definition", "quality", "standard", "testing"],
  },
  {
    text: "Fixing a production problem out of hours",
    tags: ["incident", "production", "outage", "call", "support", "bug"],
  },
  {
    text: "Talking to customers directly",
    tags: ["customer", "user", "client", "feedback", "research"],
  },
  {
    text: "Reshaping or splitting the team",
    tags: ["split", "reorg", "structure", "reshape", "squad", "change"],
  },
  {
    text: "Our technical design",
    tags: ["design", "architecture", "technical", "code", "platform"],
  },
  {
    text: "Buying a paid tool or service",
    tags: ["buy", "purchase", "spend", "cost", "vendor", "money", "budget"],
  },
  {
    text: "Who presents at the Sprint Review",
    tags: ["review", "demo", "present", "stakeholder"],
  },
  { text: "How we run our retros", tags: ["retro", "retrospective", "improvement", "format"] },
  {
    text: "Picking the next big feature",
    tags: ["feature", "product", "roadmap", "priority", "idea", "owner"],
  },
  {
    text: "Answering a customer complaint",
    tags: ["complaint", "customer", "escalation", "support"],
  },
  { text: "Pay rises and bonuses", tags: ["pay", "salary", "bonus", "money", "reward"] },
  { text: "Our desks and office setup", tags: ["desk", "office", "seat", "space", "setup"] },
];
