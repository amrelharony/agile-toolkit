/**
 * The Ice Breaker's built-in bingo lists, in our own words: Agile words,
 * Meeting moments and Remote calls. Loaded by the bingo game, the words
 * task's answer without AI and the play page (a card link to a built-in
 * list names the list instead of carrying its words, so the link is short
 * enough for a QR code).
 *
 * Every line is work-safe and light, and singles nobody out. A list's
 * words, in their order, are part of every card link that names it: change
 * a list only by adding a new one. Tests check the caps and uniqueness.
 *
 * Pure data: no React, no store.
 */

/** The longest bingo word (`ICEBREAKER_GAME_LIMITS.bingoWord`, pinned by a test). */
export const BINGO_WORD_MAX = 32;

export const BINGO_LIST_IDS = ["agile", "meetings", "remote"] as const;
export type BingoListId = (typeof BINGO_LIST_IDS)[number];

export interface BuiltInBingoList {
  id: BingoListId;
  name: string;
  words: readonly string[];
}

export const BINGO_LISTS: readonly BuiltInBingoList[] = Object.freeze([
  {
    id: "agile",
    name: "Agile words",
    words: Object.freeze([
      "Velocity",
      "Blocker",
      "Increment",
      "Backlog",
      "Sprint goal",
      "Standup",
      "Retro",
      "Refinement",
      "Story points",
      "Burndown",
      "Definition of done",
      "Acceptance criteria",
      "Epic",
      "User story",
      "Spike",
      "MVP",
      "Timebox",
      "Product goal",
      "WIP limit",
      "Kanban",
      "Swimlane",
      "Pairing",
      "Demo",
      "Stakeholder",
      "Iteration",
      "Cadence",
      "Impediment",
      "Scrum Master",
      "Product Owner",
      "Feedback loop",
      "Roadmap",
      "Release",
      "Tech debt",
      "Ready",
      "Done",
      "Ship it",
    ]),
  },
  {
    id: "meetings",
    name: "Meeting moments",
    words: Object.freeze([
      "You're on mute",
      "Can everyone see my screen?",
      "Let's take this offline",
      "Sorry, you go first",
      "Can you hear me now?",
      "I'll keep it short",
      "Just to add to that",
      "Let's come back to that",
      "Who's taking notes?",
      "We're nearly out of time",
      "Next slide, please",
      "Any questions?",
      "Quick question",
      "I have a hard stop",
      "Let's park that",
      "Thumbs up if you agree",
      "Are we waiting for anyone?",
      "Two more minutes",
      "Sorry, I was on mute",
      "Is this being recorded?",
      "Action item",
      "Let's timebox it",
      "Good question",
      "I'll share the link",
      "Same as yesterday",
      "No blockers",
      "Let's go round the room",
      "Over to you",
      "Shall we start?",
      "Let's wrap up",
      "Thanks, everyone",
      "Can you say that again?",
    ]),
  },
  {
    id: "remote",
    name: "Remote calls",
    words: Object.freeze([
      "A dog barks",
      "Frozen video",
      "Someone joins twice",
      "An echo on the line",
      "A cat walks past",
      "The doorbell rings",
      "The wrong link",
      "Noise in the background",
      "A camera comes on",
      "Can you see my cursor?",
      "A shaky connection",
      "Someone drops off",
      "Stuck in the waiting room",
      "A tiny shared screen",
      "Joining from a car",
      "A ring light",
      "A background glitch",
      "Talking over each other",
      "Loud typing",
      "A raised hand",
      "A reply in the chat",
      "A mug on screen",
      "The Wi-Fi cuts out",
      "Forgot to share",
      "The wrong window shared",
      "Battery low",
      "A plant in the frame",
      "Headphones on",
    ]),
  },
] satisfies BuiltInBingoList[]);

/** A built-in list by its id, or undefined. */
export function bingoListById(id: unknown): BuiltInBingoList | undefined {
  return BINGO_LISTS.find((l) => l.id === id);
}
