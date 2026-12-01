/**
 * Training Planner's idea list: activities for each of the 4Cs, in our own
 * words. "Pick an idea" fills a part's activity, minutes and tool link from
 * one; the draft without AI uses each part's one `default` idea.
 *
 * An idea's tool opens that tool's own page (none of them reads a link to a
 * deck or a screen, so no idea names one). The one deep link is Liberating
 * Structures' `?structure=<id>`, built from `structure`, whose ids
 * test/training/ideas.test.ts checks against that tool's catalog.
 *
 * The page's chunk alone loads this list (through the AI task's lite module
 * and the module editor): no shared module imports it.
 */

import type { FourC } from "@/lib/stores/workspace-types";
import type { TrainingToolId } from "./parts";

export interface TrainingIdea {
  id: string;
  c: FourC;
  /** At most 80 characters. */
  label: string;
  /** How it runs, at most 200 characters. */
  how: string;
  /** A usual length, whole minutes. */
  minutes: number;
  tool?: TrainingToolId;
  /** A Liberating Structure's "ls-" id (with tool "liberating-structures"). */
  structure?: string;
  /** The part's one idea the draft without AI uses. */
  default?: true;
}

/** An idea's label, at most this many characters. */
export const IDEA_LABEL_MAX = 80;
/** An idea's how-to, at most this many characters. */
export const IDEA_HOW_MAX = 200;

export const TRAINING_IDEAS: readonly TrainingIdea[] = [
  // Connections
  {
    id: "tc-pair-talk",
    c: "connections",
    label: "Pair talk: what do you already know about it?",
    how: "In pairs, each person says what they already know or have heard about the topic. Then a few pairs tell the room one thing.",
    minutes: 5,
    default: true,
  },
  {
    id: "tc-question-card",
    c: "connections",
    label: "Draw a question card from a deck and answer it",
    how: "Each person draws a card and answers it in a small group. It warms the room up and gets everyone talking early.",
    minutes: 5,
    tool: "card-decks",
  },
  {
    id: "tc-confidence-poll",
    c: "connections",
    label: "A quick poll: how sure do you feel about this today?",
    how: "Everyone rates how confident they feel about the topic, from 1 to 5, without names. Ask again at the end and compare.",
    minutes: 3,
    tool: "quick-vote",
  },
  {
    id: "tc-question-wall",
    c: "connections",
    label: "Write the question you want answered today",
    how: "Each person writes one question on a sticky note and puts it on the wall. Come back to them in the wrap-up.",
    minutes: 5,
  },
  {
    id: "tc-warm-up",
    c: "connections",
    label: "A short warm-up game",
    how: "Pick a short warm-up that gets people moving or laughing, so the room is ready to work together.",
    minutes: 5,
    tool: "icebreaker",
  },
  {
    id: "tc-quick-pairs",
    c: "connections",
    label: "Three quick pairs on one question about the topic",
    how: "People pair up three times in a row, a few minutes each, and answer the same question about the topic with someone new.",
    minutes: 10,
    tool: "liberating-structures",
    structure: "ls-impromptu",
  },
  {
    id: "tc-mixed-groups",
    c: "connections",
    label: "Sit in mixed groups",
    how: "Make small groups that mix people who don't usually work together, so they learn from each other.",
    minutes: 3,
    tool: "team-mixer",
  },

  // Concepts
  {
    id: "tk-short-talk",
    c: "concepts",
    label: "A short talk with one picture, then questions",
    how: "Explain the idea in ten minutes or less around one picture or diagram, then take questions.",
    minutes: 10,
    default: true,
  },
  {
    id: "tk-jigsaw",
    c: "concepts",
    label: "Jigsaw: each group learns one part and teaches it",
    how: "Split the idea into parts. Each group reads one part, then people regroup and teach their part to each other.",
    minutes: 15,
  },
  {
    id: "tk-one-page",
    c: "concepts",
    label: "Read a one-page summary and mark what surprised you",
    how: "Hand out a short page on the idea. People read it alone and mark one thing they agree with and one that surprises them.",
    minutes: 10,
  },
  {
    id: "tk-quiz",
    c: "concepts",
    label: "A short quiz on the key points",
    how: "After the explanation, ask a few questions on the main points. Talk through the ones most people got wrong.",
    minutes: 8,
    tool: "quiz",
  },
  {
    id: "tk-read-the-guide",
    c: "concepts",
    label: "Read the part of the Scrum Guide it comes from",
    how: "Read the short section together, then ask what each sentence means for the team.",
    minutes: 10,
    tool: "scrum-guide",
  },
  {
    id: "tk-teach-back",
    c: "concepts",
    label: "Teach it back to a partner",
    how: "After the explanation, each person explains the idea to a partner in two minutes, in their own words.",
    minutes: 6,
  },

  // Concrete practice
  {
    id: "tp-real-example",
    c: "practice",
    label: "Try it on a real example from your own work",
    how: "In small groups, use the idea on something the team is working on now. Walk round and help where a group gets stuck.",
    minutes: 20,
    default: true,
  },
  {
    id: "tp-1-2-4-all",
    c: "practice",
    label: "Run 1-2-4-All on a question about it",
    how: "Think alone, then in pairs, then in fours, then share with everyone, on one question about using the idea.",
    minutes: 12,
    tool: "liberating-structures",
    structure: "ls-1-2-4-all",
  },
  {
    id: "tp-split-a-story",
    c: "practice",
    label: "Split a story together, one prompt card at a time",
    how: "In pairs, take a real story and split it into smaller ones, drawing a prompt card whenever you get stuck.",
    minutes: 15,
    tool: "card-decks",
  },
  {
    id: "tp-example-map",
    c: "practice",
    label: "Map the examples for a real story",
    how: "Pick a story and write its rules, examples and open questions on cards, then see what's still unclear.",
    minutes: 20,
    tool: "example-mapping",
  },
  {
    id: "tp-estimate",
    c: "practice",
    label: "Estimate a few real items together",
    how: "Estimate three or four items from the backlog, and talk through the highest and lowest estimate each time.",
    minutes: 15,
    tool: "planning-poker",
  },
  {
    id: "tp-help-in-threes",
    c: "practice",
    label: "Help each other in threes",
    how: "In threes, one person brings a real problem with using the idea; the other two give advice while they listen.",
    minutes: 15,
    tool: "liberating-structures",
    structure: "ls-troika",
  },
  {
    id: "tp-act-it-out",
    c: "practice",
    label: "Act it out",
    how: "Groups act out a short scene where the idea is used, such as a Daily Scrum, and the others say what they noticed.",
    minutes: 15,
  },

  // Conclusions
  {
    id: "tz-one-thing",
    c: "conclusions",
    label: "Write down one thing you'll try this week",
    how: "Each person writes one small thing they'll do differently, and reads it out to a neighbour.",
    minutes: 5,
    default: true,
  },
  {
    id: "tz-roti",
    c: "conclusions",
    label: "Rate the session with a ROTI",
    how: "Ask how much the session was worth the time people gave it, from 0 to 4. Ask the room for a ROTI on this page.",
    minutes: 3,
  },
  {
    id: "tz-park-questions",
    c: "conclusions",
    label: "Park open questions for later",
    how: "Collect the questions nobody had time for. Add them under Open questions on this page and send them on.",
    minutes: 5,
  },
  {
    id: "tz-break",
    c: "conclusions",
    label: "Take a break with a big countdown everyone can see",
    how: "Start a countdown for the break, so everyone knows when to be back.",
    minutes: 10,
    tool: "facilitator-timers",
  },
  {
    id: "tz-lean-coffee",
    c: "conclusions",
    label: "Vote on the open questions and talk through the top ones",
    how: "People vote on the questions left and talk through the top ones, a few minutes each. Run it in Retro with the Lean Coffee format.",
    minutes: 15,
    tool: "retro",
  },
  {
    id: "tz-poll-again",
    c: "conclusions",
    label: "Ask the opening poll again",
    how: "Ask how sure people feel now and compare it with the start: what moved, and what still feels unclear?",
    minutes: 3,
    tool: "quick-vote",
  },
  {
    id: "tz-pick-a-few",
    c: "conclusions",
    label: "Pick a few people to share what they'll take away",
    how: "Pick a few people at random to say the one thing they'll take away from the session.",
    minutes: 5,
    tool: "picker",
  },
];

/** A part's ideas, in catalog order. */
export function ideasFor(c: FourC): TrainingIdea[] {
  return TRAINING_IDEAS.filter((i) => i.c === c);
}

/** A part's default idea (the draft without AI uses it). */
export function defaultIdea(c: FourC): TrainingIdea {
  return (TRAINING_IDEAS.find((i) => i.c === c && i.default) ?? ideasFor(c)[0]) as TrainingIdea;
}

/** An idea by id, or undefined. */
export function ideaById(id: string): TrainingIdea | undefined {
  return TRAINING_IDEAS.find((i) => i.id === id);
}
