/**
 * The Ice Breaker's built-in words for Guess the Drawing, in our own words,
 * at three levels: Easy, Work and Agile. Things anyone can sketch in a
 * minute. Loaded by the drawing game and the words task's answer without
 * AI only.
 *
 * Every word is work-safe and distinct across all three levels, so a game
 * that plays more than one level never deals the same word twice. Tests
 * check the caps and uniqueness.
 *
 * Pure data: no React, no store.
 */

/** The longest word to draw (`ICEBREAKER_GAME_LIMITS.drawWord`, pinned by a test). */
export const DRAW_WORD_MAX = 32;

export const DRAW_LEVELS = ["easy", "work", "agile"] as const;
export type DrawLevel = (typeof DRAW_LEVELS)[number];

/** Each level's name on the page. */
export const DRAW_LEVEL_NAMES: Readonly<Record<DrawLevel, string>> = Object.freeze({
  easy: "Easy",
  work: "Work",
  agile: "Agile",
});

export interface DrawWord {
  id: string;
  level: DrawLevel;
  text: string;
}

const level = (lvl: DrawLevel, prefix: string, words: readonly string[]): DrawWord[] =>
  words.map((text, i) => ({
    id: `ib_dw_${prefix}${String(i + 1).padStart(2, "0")}`,
    level: lvl,
    text,
  }));

export const DRAW_WORDS: readonly DrawWord[] = Object.freeze([
  ...level("easy", "e", [
    "House",
    "Tree",
    "Cat",
    "Sun",
    "Bicycle",
    "Umbrella",
    "Rocket",
    "Fish",
    "Car",
    "Key",
    "Clock",
    "Boat",
    "Star",
    "Cup",
    "Chair",
    "Book",
    "Bird",
    "Moon",
    "Flower",
    "Hat",
    "Shoe",
    "Guitar",
    "Ladder",
    "Apple",
    "Kite",
    "Snowman",
    "Lamp",
    "Train",
    "Cloud",
    "Bridge",
  ]),
  ...level("work", "w", [
    "Laptop",
    "Coffee break",
    "Deadline",
    "Calendar",
    "Email",
    "Whiteboard",
    "Sticky note",
    "Presentation",
    "Phone call",
    "Desk",
    "Printer",
    "Headphones",
    "Lunch break",
    "Handshake",
    "Pie chart",
    "Light bulb idea",
    "Office chair",
    "Password",
    "Backpack",
    "Lift",
    "Keyboard",
    "Notebook",
    "Video call",
    "High five",
    "To-do list",
    "Filing cabinet",
    "Inbox",
    "Paperclip",
    "Name badge",
    "Water cooler",
  ]),
  ...level("agile", "a", [
    "Sprint",
    "Backlog",
    "Standup",
    "Burndown chart",
    "Kanban board",
    "User story",
    "Velocity",
    "Retrospective",
    "Blocker",
    "Demo",
    "Pair programming",
    "Story points",
    "Timebox",
    "Release",
    "Bug",
    "Feedback loop",
    "Roadmap",
    "Iteration",
    "Planning poker",
    "Definition of done",
    "Team charter",
    "Swimlane",
    "Product Owner",
    "Scrum Master",
    "Increment",
    "Spike",
    "Epic",
    "Deployment",
    "Test",
    "Sprint goal",
  ]),
] satisfies DrawWord[]);

/** A built-in word by its id, or undefined. */
export function drawWordById(id: string): DrawWord | undefined {
  return DRAW_WORDS.find((w) => w.id === id);
}
