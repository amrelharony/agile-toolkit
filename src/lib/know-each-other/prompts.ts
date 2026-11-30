/**
 * Know Each Other's prompts, all our own words: the starter lists a team
 * begins with (user manual prompts, personal map branches and the game's
 * fact prompts), and the larger banks "Suggest without AI" draws from, each
 * line tagged with a few words a theme can match ("remote", "new team",
 * "feedback", "fun").
 *
 * Every prompt is optional to answer. None asks about health, money,
 * family, relationships, religion, politics, or where someone is from.
 * The one word for the game part is "facts" everywhere.
 *
 * Pure and server-safe: no store, no React, no zod.
 */

/** The parts that have a prompt list. "words" (Johari) picks from fixed sets instead. */
export const KNOW_PROMPT_PARTS = ["manual", "map", "facts"] as const;
export type KnowPromptPart = (typeof KNOW_PROMPT_PARTS)[number];

/** One prompt: its id (SECTION_ID_PATTERN), a short label and the question. */
export interface KnowPromptLine {
  id: string;
  /** At most KNOW_MAX.promptLabel (40). */
  label: string;
  /** At most KNOW_MAX.promptText (160). */
  text: string;
}

/** A bank line: a prompt and the words a theme can match. */
export interface KnowBankLine extends KnowPromptLine {
  tags: readonly string[];
}

/** User manual prompts: the starter list. */
export const MANUAL_PROMPTS: readonly KnowBankLine[] = [
  {
    id: "reach-me",
    label: "Best ways to reach me",
    text: "Which channels work best for you, and which should people avoid?",
    tags: ["remote", "communication", "new team"],
  },
  {
    id: "best-work",
    label: "When I do my best work",
    text: "Hours, places or conditions that help you focus.",
    tags: ["focus", "remote", "office"],
  },
  {
    id: "feedback",
    label: "How I like feedback",
    text: "Written or spoken, straight away or later, one to one or in a group?",
    tags: ["feedback"],
  },
  {
    id: "need",
    label: "What I need from the team",
    text: "What helps you do your best work with others?",
    tags: ["new team", "collaboration"],
  },
  {
    id: "slows",
    label: "What slows me down",
    text: "Things that make work harder for you, so others can avoid them.",
    tags: ["focus", "collaboration"],
  },
  {
    id: "stuck",
    label: "When I'm stuck",
    text: "How can the team tell, and how should they offer a hand?",
    tags: ["help", "new team"],
  },
  {
    id: "help-with",
    label: "Happy to help with",
    text: "Things people can always ask you about.",
    tags: ["help", "learning"],
  },
  {
    id: "good-to-know",
    label: "Good to know about me",
    text: "Anything else that helps people work with you.",
    tags: ["new team"],
  },
];

/** Personal map branches: the starter list. */
export const MAP_BRANCHES: readonly KnowBankLine[] = [
  {
    id: "place",
    label: "A place that matters to me",
    text: "Where do you feel at home, and why?",
    tags: ["fun", "remote"],
  },
  {
    id: "fun",
    label: "What I do for fun",
    text: "What do you do when work is done?",
    tags: ["fun", "hobbies"],
  },
  {
    id: "learning",
    label: "What I'm learning",
    text: "What are you getting better at right now?",
    tags: ["learning", "growth"],
  },
  {
    id: "before",
    label: "Work before this",
    text: "What did you do before this role?",
    tags: ["new team", "career"],
  },
  {
    id: "care",
    label: "What I care about",
    text: "What matters to you in your work?",
    tags: ["values", "work"],
  },
  {
    id: "heading",
    label: "Where I'm heading",
    text: "What would you like to do more of next year?",
    tags: ["growth", "career"],
  },
  {
    id: "joys",
    label: "Small joys",
    text: "What small things make a good day for you?",
    tags: ["fun", "remote"],
  },
  {
    id: "ask-me",
    label: "Ask me about",
    text: "What could you talk about for hours?",
    tags: ["fun", "learning"],
  },
];

/** Fact prompts for the guessing game: the starter list (all ten). */
export const FACT_PROMPTS: readonly KnowBankLine[] = [
  {
    id: "surprise",
    label: "Surprise us",
    text: "Something you've done that nobody here would guess",
    tags: ["fun"],
  },
  {
    id: "hidden-skill",
    label: "Hidden skill",
    text: "A skill that never comes up at work",
    tags: ["fun", "skills"],
  },
  {
    id: "small-record",
    label: "Small record",
    text: "A small record you hold, at anything at all",
    tags: ["fun", "games"],
  },
  {
    id: "long-hobby",
    label: "Long hobby",
    text: "A hobby you've kept up for years",
    tags: ["fun", "hobbies"],
  },
  {
    id: "collect",
    label: "Collection",
    text: "Something you collect, or used to",
    tags: ["fun", "hobbies"],
  },
  {
    id: "well-known",
    label: "Brush with fame",
    text: "A time you met someone well known",
    tags: ["fun"],
  },
  {
    id: "learned-late",
    label: "Learned late",
    text: "Something you learned to do as an adult",
    tags: ["fun", "learning"],
  },
  {
    id: "odd-taste",
    label: "Odd taste",
    text: "A food you love that most people don't",
    tags: ["fun", "food"],
  },
  {
    id: "game-face",
    label: "Game face",
    text: "A game you're surprisingly good at",
    tags: ["fun", "games"],
  },
  {
    id: "first-try",
    label: "First try",
    text: "Something you got right the very first time",
    tags: ["fun", "learning"],
  },
];

/** "Suggest without AI"'s bank for user manuals: the starter list and 8 more. */
export const MANUAL_BANK: readonly KnowBankLine[] = [
  ...MANUAL_PROMPTS,
  {
    id: "meetings",
    label: "In meetings",
    text: "What helps you take part well in a meeting?",
    tags: ["meetings", "remote", "office"],
  },
  {
    id: "focus-time",
    label: "Focus time",
    text: "When should people hold off on messages, and how will they know?",
    tags: ["focus", "remote", "communication"],
  },
  {
    id: "deciding",
    label: "How I decide",
    text: "Do you like to decide quickly, or think it over first?",
    tags: ["decisions", "new team"],
  },
  {
    id: "still-new",
    label: "Still new to me",
    text: "What are you still finding your way with here?",
    tags: ["new team", "onboarding", "learning"],
  },
  {
    id: "write-or-talk",
    label: "Writing or talking",
    text: "When do you prefer a written note over a quick call?",
    tags: ["remote", "async", "communication"],
  },
  {
    id: "noticed",
    label: "Thanks that lands",
    text: "How do you like your work to be noticed?",
    tags: ["feedback", "recognition"],
  },
  {
    id: "disagree",
    label: "When I disagree",
    text: "How will people know you see it differently, and what helps then?",
    tags: ["feedback", "conflict"],
  },
  {
    id: "together",
    label: "Working together",
    text: "Do you like to pair, split the work, or check in now and then?",
    tags: ["collaboration", "office", "remote"],
  },
];

/** The bank for personal map branches: the starter list and 6 more. */
export const MAP_BANK: readonly KnowBankLine[] = [
  ...MAP_BRANCHES,
  {
    id: "skills",
    label: "Skills I bring",
    text: "What can you do that the team may not know about?",
    tags: ["work", "skills", "new team"],
  },
  {
    id: "proud",
    label: "Proud of",
    text: "A piece of work you're glad you did.",
    tags: ["work", "career"],
  },
  {
    id: "reading",
    label: "Reading and listening",
    text: "A book, podcast or show you'd pass on.",
    tags: ["learning", "fun"],
  },
  {
    id: "day-off",
    label: "A good day off",
    text: "What does a good day away from work look like?",
    tags: ["fun", "remote"],
  },
  {
    id: "workspace",
    label: "My workspace",
    text: "Where and how do you set up to work?",
    tags: ["remote", "office"],
  },
  {
    id: "could-teach",
    label: "Could teach",
    text: "Something you could show others in ten minutes.",
    tags: ["learning", "new team"],
  },
];

/** The bank for fact prompts: the starter list and 4 more. */
export const FACT_BANK: readonly KnowBankLine[] = [
  ...FACT_PROMPTS,
  {
    id: "odd-job",
    label: "Odd job",
    text: "The most unusual task anyone ever paid you for",
    tags: ["fun", "work"],
  },
  {
    id: "party-trick",
    label: "Party trick",
    text: "A small talent you can show in under a minute",
    tags: ["fun", "skills"],
  },
  {
    id: "handmade",
    label: "Made by hand",
    text: "Something you've built or made yourself",
    tags: ["fun", "hobbies"],
  },
  {
    id: "stuck-fact",
    label: "Strange but true",
    text: "A strange fact you can't forget",
    tags: ["fun", "learning"],
  },
];

/** Each part's starter list. */
export function starterPrompts(part: KnowPromptPart): readonly KnowBankLine[] {
  return part === "manual" ? MANUAL_PROMPTS : part === "map" ? MAP_BRANCHES : FACT_PROMPTS;
}

/** Each part's bank for "Suggest without AI". */
export function promptBank(part: KnowPromptPart): readonly KnowBankLine[] {
  return part === "manual" ? MANUAL_BANK : part === "map" ? MAP_BANK : FACT_BANK;
}

/** A prompt as its list stores it: id, label and question only. */
export const promptLine = ({ id, label, text }: KnowPromptLine): KnowPromptLine => ({
  id,
  label,
  text,
});
