/**
 * The Management Kit's decks, every word our own (never Management 3.0's
 * cards or PDFs): the seven delegation levels and the starter decision
 * areas. The Motivators and Values tabs add their decks here.
 *
 * The levels show the method's own words (Tell … Delegate) beside our
 * meanings, the owner's default (Decision D17 g, MK-4). `term` is the only
 * field that holds the method's word: `label` and `short` are built from
 * it, the level picker names its steps by it and the Markdown key prints
 * it. So a "no" blanks `term` on each level (one field per entry), and
 * every place a level shows falls back to our plain words: the round's
 * answer reads "5 Team decides after advice", the chip and the picker's
 * step "5", and the Markdown key "5. The team decides after hearing the
 * leader's advice."
 *
 * Pure and server-safe: the page, Amr's verbs, the live round and the AI
 * task's answer without AI all read it.
 */

import type { DelegationLevel } from "@/lib/stores/workspace-types";

export interface DelegationLevelDef {
  value: DelegationLevel;
  /** The method's word for the level ("" on a "no" under MK-4): the only field that holds it. */
  term: string;
  /** The level as a live round's answer: "5 Advise: team decides after advice" (at most 40). */
  label: string;
  /** The same without the method's word: "5 Team decides after advice". */
  plain: string;
  /** The chip on a board's row: "5 Advise" ("5" without the term). */
  short: string;
  /** What the level means, in a sentence. */
  meaning: string;
}

/**
 * One level from its parts: the method's word (or ""), our plain words
 * without the number ("Team decides after advice") and the meaning. The
 * label and the chip are built from them, so the term lives in one place.
 */
export function levelFrom(
  value: DelegationLevel,
  term: string,
  words: string,
  meaning: string
): DelegationLevelDef {
  const plain = `${value} ${words}`;
  const lower = `${words.charAt(0).toLowerCase()}${words.slice(1)}`;
  return {
    value,
    term,
    label: term ? `${value} ${term}: ${lower}` : plain,
    plain,
    short: term ? `${value} ${term}` : String(value),
    meaning,
  };
}

/** The seven levels, from the leader deciding alone to the team's own call. */
export const DELEGATION_LEVELS: readonly DelegationLevelDef[] = [
  levelFrom(1, "Tell", "The leader decides alone", "The leader decides and lets the team know."),
  levelFrom(
    2,
    "Sell",
    "Leader decides, then explains",
    "The leader decides, then explains why to bring the team along."
  ),
  levelFrom(
    3,
    "Consult",
    "Leader hears us, then decides",
    "The leader hears the team out first, then decides."
  ),
  levelFrom(
    4,
    "Agree",
    "One decision, made jointly",
    "Leader and team talk it through and reach one decision between them."
  ),
  levelFrom(
    5,
    "Advise",
    "Team decides after advice",
    "The team decides after hearing the leader's advice."
  ),
  levelFrom(
    6,
    "Inquire",
    "Team decides, then reports",
    "The team decides, then tells the leader what and why."
  ),
  levelFrom(
    7,
    "Delegate",
    "Entirely the team's call",
    "The team decides; the leader doesn't need to hear about it."
  ),
];

/** The level picker's step name: the method's word, or none (the number alone) without it. */
export function levelStepName(l: DelegationLevelDef): string | undefined {
  return l.term || undefined;
}

/** The level in the Markdown key: "5. **Advise**: …", or "5. …" without the term. */
export function levelKeyLine(l: DelegationLevelDef): string {
  return l.term ? `${l.value}. **${l.term}**: ${l.meaning}` : `${l.value}. ${l.meaning}`;
}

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
