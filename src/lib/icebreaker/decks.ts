/**
 * The Ice Breaker games' built-in content, in our own words: Would You
 * Rather pairs, Team Spectrum line-ups and statements, and topics for Two
 * Truths and a Lie. Loaded only by the game chunks and the AI task's answer
 * without AI, never by the page itself.
 *
 * Every line is work-safe and light: nothing about bodies, health, money
 * worries, politics, religion or alcohol, and nothing that singles anyone
 * out. Tests check the caps and that every line is distinct.
 *
 * Pure data: no React, no store.
 */

/** What a pair or line-up is about, for the theme match of the answer without AI. */
export const DECK_TAGS = ["work", "food", "travel", "tech", "everyday", "fun"] as const;
export type DeckTag = (typeof DECK_TAGS)[number];

/** The longest side of a Would You Rather pair. */
export const RATHER_SIDE_MAX = 80;
/** The longest end of a Team Spectrum line-up. */
export const LINEUP_END_MAX = 30;
/** The longest Team Spectrum statement. */
export const STATEMENT_MAX = 120;

/** Two choices: a Would You Rather pair, or a line-up's two ends. */
export interface DeckPair {
  id: string;
  a: string;
  b: string;
  tag: DeckTag;
}

export interface DeckLine {
  id: string;
  text: string;
}

/** "Would you rather {a} or {b}?" pairs. */
export const RATHER_PAIRS: readonly DeckPair[] = Object.freeze([
  {
    id: "ib_wyr_01",
    tag: "work",
    a: "work from a café every day",
    b: "work from a cabin in the woods",
  },
  {
    id: "ib_wyr_02",
    tag: "work",
    a: "have every meeting be a walk",
    b: "have every meeting end five minutes early",
  },
  {
    id: "ib_wyr_03",
    tag: "work",
    a: "only ever write on sticky notes",
    b: "only ever write on a whiteboard",
  },
  {
    id: "ib_wyr_04",
    tag: "work",
    a: "know the answer to every estimate",
    b: "never have to estimate again",
  },
  {
    id: "ib_wyr_05",
    tag: "work",
    a: "pair with someone new every day",
    b: "keep the same pair for a whole year",
  },
  {
    id: "ib_wyr_06",
    tag: "work",
    a: "hold every retro outdoors",
    b: "hold every retro in a different room",
  },
  { id: "ib_wyr_07", tag: "work", a: "have a team mascot", b: "have a team theme tune" },
  {
    id: "ib_wyr_08",
    tag: "work",
    a: "start each day with a short check-in",
    b: "end each day with a short wrap-up",
  },
  {
    id: "ib_wyr_09",
    tag: "food",
    a: "eat the same breakfast for a year",
    b: "never eat the same breakfast twice",
  },
  { id: "ib_wyr_10", tag: "food", a: "only cook with a microwave", b: "only cook over a campfire" },
  { id: "ib_wyr_11", tag: "food", a: "have pizza for every lunch", b: "have soup for every lunch" },
  {
    id: "ib_wyr_12",
    tag: "food",
    a: "have a snack drawer that never empties",
    b: "have a coffee machine that knows your order",
  },
  {
    id: "ib_wyr_13",
    tag: "food",
    a: "eat pudding first at every meal",
    b: "never have pudding again",
  },
  {
    id: "ib_wyr_14",
    tag: "food",
    a: "only eat food you can hold in one hand",
    b: "only eat food that needs a spoon",
  },
  { id: "ib_wyr_15", tag: "travel", a: "go everywhere by train", b: "go everywhere by boat" },
  { id: "ib_wyr_16", tag: "travel", a: "see every country once", b: "know one city by heart" },
  {
    id: "ib_wyr_17",
    tag: "travel",
    a: "always travel with one small bag",
    b: "always travel with everything you might need",
  },
  { id: "ib_wyr_18", tag: "travel", a: "cross a desert by camel", b: "cross a glacier on skis" },
  {
    id: "ib_wyr_19",
    tag: "travel",
    a: "pack for a trip in five minutes",
    b: "take five months to plan a trip",
  },
  {
    id: "ib_wyr_20",
    tag: "travel",
    a: "live somewhere that's always sunny",
    b: "live somewhere with four clear seasons",
  },
  {
    id: "ib_wyr_21",
    tag: "tech",
    a: "have a laptop battery that never runs out",
    b: "have Wi-Fi that never drops",
  },
  { id: "ib_wyr_22", tag: "tech", a: "only use a keyboard", b: "only use a mouse" },
  {
    id: "ib_wyr_23",
    tag: "tech",
    a: "get one perfect notification a day",
    b: "turn every notification off for good",
  },
  {
    id: "ib_wyr_24",
    tag: "tech",
    a: "fix every bug on the first try",
    b: "never write a bug again",
  },
  {
    id: "ib_wyr_25",
    tag: "tech",
    a: "have a robot that tidies your desk",
    b: "have a robot that sorts your inbox",
  },
  {
    id: "ib_wyr_26",
    tag: "tech",
    a: "go back to a paper diary",
    b: "have a calendar that plans your week",
  },
  {
    id: "ib_wyr_27",
    tag: "everyday",
    a: "always be ten minutes early",
    b: "always be exactly on time",
  },
  {
    id: "ib_wyr_28",
    tag: "everyday",
    a: "have a small garden",
    b: "have a balcony with a great view",
  },
  { id: "ib_wyr_29", tag: "everyday", a: "read the book first", b: "watch the film first" },
  {
    id: "ib_wyr_30",
    tag: "everyday",
    a: "get up with the sunrise",
    b: "stay up to watch the stars",
  },
  {
    id: "ib_wyr_31",
    tag: "everyday",
    a: "never wait in a queue again",
    b: "never sit in traffic again",
  },
  { id: "ib_wyr_32", tag: "everyday", a: "have perfect handwriting", b: "type twice as fast" },
  {
    id: "ib_wyr_33",
    tag: "fun",
    a: "have a desk that turns into a slide",
    b: "have a lift that plays your favourite song",
  },
  {
    id: "ib_wyr_34",
    tag: "fun",
    a: "have a pet that can do the shopping",
    b: "have a pet that can tell jokes",
  },
  { id: "ib_wyr_35", tag: "fun", a: "live in a treehouse", b: "live in a lighthouse" },
  { id: "ib_wyr_36", tag: "fun", a: "be the voice of a cartoon", b: "write a tune everyone hums" },
] satisfies DeckPair[]);

/** Team Spectrum line-ups: "{a} or {b}?" */
export const LINEUPS: readonly DeckPair[] = Object.freeze([
  { id: "ib_lu_01", tag: "everyday", a: "Early bird", b: "Night owl" },
  { id: "ib_lu_02", tag: "work", a: "Plan ahead", b: "Make it up as I go" },
  { id: "ib_lu_03", tag: "work", a: "Call", b: "Message" },
  { id: "ib_lu_04", tag: "work", a: "Big picture", b: "Details" },
  { id: "ib_lu_05", tag: "food", a: "Tea", b: "Coffee" },
  { id: "ib_lu_06", tag: "travel", a: "Mountains", b: "Beach" },
  { id: "ib_lu_07", tag: "work", a: "Quiet office", b: "Busy café" },
  { id: "ib_lu_08", tag: "tech", a: "Lists on paper", b: "Lists in an app" },
  { id: "ib_lu_09", tag: "work", a: "Start early", b: "Finish late" },
  { id: "ib_lu_10", tag: "work", a: "Talk it through", b: "Write it down" },
  { id: "ib_lu_11", tag: "fun", a: "Cats", b: "Dogs" },
  { id: "ib_lu_12", tag: "everyday", a: "Summer", b: "Winter" },
  { id: "ib_lu_13", tag: "tech", a: "Read the manual", b: "Just try it" },
  { id: "ib_lu_14", tag: "tech", a: "Inbox at zero", b: "Thousands unread" },
  { id: "ib_lu_15", tag: "food", a: "Sweet", b: "Savoury" },
  { id: "ib_lu_16", tag: "travel", a: "City break", b: "Countryside walk" },
  { id: "ib_lu_17", tag: "work", a: "Headphones on", b: "Background chatter" },
  { id: "ib_lu_18", tag: "work", a: "One big task", b: "Many small tasks" },
  { id: "ib_lu_19", tag: "everyday", a: "Stories", b: "Facts" },
  { id: "ib_lu_20", tag: "everyday", a: "Window open", b: "Window closed" },
  { id: "ib_lu_21", tag: "food", a: "Cook at home", b: "Eat out" },
  { id: "ib_lu_22", tag: "tech", a: "Camera on", b: "Camera off" },
  { id: "ib_lu_23", tag: "travel", a: "Window seat", b: "Aisle seat" },
  { id: "ib_lu_24", tag: "fun", a: "Tidy desk", b: "Creative chaos" },
] satisfies DeckPair[]);

/** Team Spectrum statements about work habits, from "Disagree" to "Agree". */
export const STATEMENTS: readonly DeckLine[] = Object.freeze([
  { id: "ib_st_01", text: "Every meeting needs an agenda." },
  { id: "ib_st_02", text: "I do my best thinking in the morning." },
  { id: "ib_st_03", text: "A short message beats a long meeting." },
  { id: "ib_st_04", text: "I'd rather pair on a task than work on it alone." },
  { id: "ib_st_05", text: "Days at home help me focus." },
  { id: "ib_st_06", text: "An empty board at the end of a sprint matters to me." },
  { id: "ib_st_07", text: "Writing things down saves time later." },
  { id: "ib_st_08", text: "I like to know the plan for the whole week." },
  { id: "ib_st_09", text: "Small changes every day beat one big change." },
  { id: "ib_st_10", text: "Interruptions are part of the job." },
  { id: "ib_st_11", text: "A quick chat beats a long email thread." },
  { id: "ib_st_12", text: "Our retros change how we work." },
  { id: "ib_st_13", text: "Music helps me concentrate." },
  { id: "ib_st_14", text: "I'm happy to show work that isn't finished." },
  { id: "ib_st_15", text: "Deadlines help me focus." },
  { id: "ib_st_16", text: "Every task should be small enough to finish in a day." },
  { id: "ib_st_17", text: "I learn best by doing, not by reading." },
  { id: "ib_st_18", text: "A good name for a thing is worth a long discussion." },
  { id: "ib_st_19", text: "Lunch away from the desk makes the afternoon better." },
  { id: "ib_st_20", text: "We celebrate what we finish often enough." },
] satisfies DeckLine[]);

/** Ideas for Two Truths and a Lie statements ("Need ideas?"). */
export const TRUTH_TOPICS: readonly string[] = Object.freeze([
  "a place you've lived",
  "your first job",
  "a hobby you tried once",
  "something you can make",
  "a trip you remember",
  "a skill you'd like to learn",
  "a game you're good at",
  "a book or film you love",
  "something you collect",
  "a sport you've played",
  "a pet you've had",
  "the oddest thing you've learned",
]);
