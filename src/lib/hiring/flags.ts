/**
 * The Hiring Kit's word checks, our own rules of thumb (the tools plan's
 * phase 3, P3.6):
 *
 *   - questionFlags(text): why an interview question may not get a fair,
 *     useful answer: closed (yes or no), leading, two in one, vague, or
 *     about something that isn't the work (age, family, health, beliefs,
 *     origin and the like). The page shows them under every question, Amr's
 *     list_state returns them, the review's answer without AI is made of
 *     them, and AI-drafted questions flagged not-about-work are dropped.
 *   - evidenceFlags(text): words in a scorecard's evidence note that
 *     describe the person rather than what they said or did. Advisory: they
 *     never block a scorecard.
 *
 * Words and phrases match whole (so "told" is not "too old", and a "race
 * condition" is not about race). Pure and server-safe; no imports.
 */

export const HIRING_QUESTION_FLAGS = [
  "closed",
  "leading",
  "two-in-one",
  "vague",
  "not-about-work",
] as const;
export type HiringQuestionFlag = (typeof HIRING_QUESTION_FLAGS)[number];

/** What each flag says under a question. */
export const QUESTION_FLAG_TEXT: Readonly<Record<HiringQuestionFlag, string>> = {
  closed: "This can be answered with yes or no. Ask for an example instead.",
  leading: "This hints at the answer you want.",
  "two-in-one": "This asks two things at once. Split it in two.",
  vague: "This is broad. Ask about one real situation.",
  "not-about-work":
    "This asks about something that isn't the work, such as age, family, health, beliefs or where someone comes from. Leave it out: hiring on it is unfair, and against the law in many places.",
};

/** A flag's short name, for a chip beside the question. */
export const QUESTION_FLAG_NAME: Readonly<Record<HiringQuestionFlag, string>> = {
  closed: "Yes or no",
  leading: "Leading",
  "two-in-one": "Two in one",
  vague: "Vague",
  "not-about-work": "Not about the work",
};

/** What the evidence check says under a note it flags. */
export const EVIDENCE_FLAG_TEXT =
  "This describes the person rather than what they said or did. Write down what you heard.";

/** Words that open a yes-or-no question. */
const YES_NO_OPENERS = new Set([
  "am",
  "are",
  "can",
  "could",
  "did",
  "do",
  "does",
  "had",
  "has",
  "have",
  "is",
  "may",
  "shall",
  "should",
  "was",
  "were",
  "will",
  "would",
]);

/** Phrases that hint at the wanted answer (whole words). */
const LEADING = [
  "don't you",
  "doesn't it",
  "isn't it",
  "aren't you",
  "wouldn't you",
  "wouldn't you agree",
  "won't you",
  "surely",
];

/** "right?" and "correct?" at the end of a question also lead. */
const LEADING_TAG = /\b(?:right|correct)\s*\?/i;

/** "and what…", "or how…": a second question joined to the first. */
const JOINED_ASK = /\b(?:and|or)\s+(?:what|how|why|when|where|who|whom|which|whose)\b/i;
const JOINED_YES_NO =
  /\b(?:and|or)\s+(?:do|does|did|would|could|can|will|should|have|has|are|is|was|were)\s+(?:you|they|we)\b/i;

/**
 * About something that isn't the work. Whole words and phrases, our own
 * list; bare words that also name work things ("age" of a work item, a
 * "child" ticket, a "health check") are matched only in phrases.
 */
const NOT_ABOUT_WORK = [
  // age
  "how old are you",
  "how old you are",
  "your age",
  "what age",
  "date of birth",
  "year were you born",
  "when were you born",
  "plan to retire",
  "your retirement",
  "retirement plans",
  // family and marriage
  "married",
  "marriage",
  "marital",
  "spouse",
  "husband",
  "wife",
  "girlfriend",
  "boyfriend",
  "your family",
  "start a family",
  "family plans",
  "family situation",
  "family commitments",
  "family status",
  // children and pregnancy
  "children",
  "kids",
  "childcare",
  "child care",
  "your child",
  "have a child",
  "pregnant",
  "pregnancy",
  "maternity",
  "paternity",
  "parental leave",
  // health and disability
  "your health",
  "health condition",
  "health conditions",
  "health problem",
  "health problems",
  "health issue",
  "health issues",
  "mental health",
  "medical condition",
  "medical conditions",
  "medical history",
  "medical leave",
  "medication",
  "illness",
  "illnesses",
  "sick leave",
  "sick days",
  "disability",
  "disabilities",
  "are you disabled",
  "handicap",
  "handicapped",
  // religion and beliefs
  "religion",
  "religious",
  "church",
  "mosque",
  "synagogue",
  "pray",
  "prayer",
  "prayers",
  "your faith",
  "your beliefs",
  // nationality and origin
  "nationality",
  "citizenship",
  "are you a citizen",
  "where are you from",
  "where you are from",
  "where you're from",
  "where were you born",
  "where you were born",
  "country of origin",
  "your origin",
  "your origins",
  "native country",
  "home country",
  "native language",
  "mother tongue",
  "your accent",
  // ethnicity
  "ethnicity",
  "ethnic",
  "your race",
  "what race",
  "racial",
  "skin colour",
  "skin color",
  // sexuality and gender
  "sexuality",
  "sexual orientation",
  "gay",
  "lesbian",
  "bisexual",
  "transgender",
  "your gender",
  "gender identity",
  // politics
  "politics",
  "political",
  "who you vote for",
  "who you voted for",
  "who did you vote for",
  // union membership
  "trade union",
  "labour union",
  "labor union",
  "union member",
  "union membership",
  "join a union",
  "in a union",
];

/** Work phrases that contain a word above, taken out before matching. */
const WORK_PHRASES = [
  "race condition",
  "race conditions",
  "race against",
  "office politics",
  "company politics",
  "internal politics",
  "organisational politics",
  "organizational politics",
];

/** Evidence words that describe the person, not what they said or did (our own list). */
const PERSON_WORDS = [
  "culture fit",
  "gut feeling",
  "likeable",
  "nice person",
  "too young",
  "too old",
  "energetic",
  "aggressive",
  "bossy",
  "emotional",
  "overqualified",
  "accent",
  "native speaker",
  "pregnant",
  "married",
  "kids",
  "attractive",
];

/** Anything that isn't a letter, a digit or an apostrophe (built at run time: the `u` flag is beyond the TypeScript target). */
const NOT_WORD = new RegExp("[^\\p{L}\\p{N}']+", "gu");

/** The text as " word word … ", lower case, curly apostrophes made straight. */
function spaced(text: string): string {
  const words = text.toLowerCase().replace(/[‘’]/g, "'").replace(NOT_WORD, " ").trim();
  return words ? ` ${words} ` : " ";
}

/** Whether `phrase` appears whole in a spaced text. */
const has = (text: string, phrase: string) => text.includes(` ${phrase} `);

/** The text's words, for counting. */
function wordCount(text: string): number {
  return spaced(text).trim().split(" ").filter(Boolean).length;
}

/** Each sentence with what ends it ("?" or not). */
function sentences(text: string): { body: string; asks: boolean }[] {
  return (text.match(/[^.!?]+[.!?]*/g) ?? [])
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => ({ body: s, asks: s.endsWith("?") }));
}

/** The first word of a sentence, lower case. */
function firstWord(sentence: string): string {
  return spaced(sentence).trim().split(" ")[0] ?? "";
}

/** Whether the question asks about something that isn't the work. */
function notAboutWork(text: string): boolean {
  let words = spaced(text);
  for (const p of WORK_PHRASES) words = words.split(` ${p} `).join("  ");
  return NOT_ABOUT_WORK.some((p) => has(words, p));
}

/** Why a question may not get a fair, useful answer, in HIRING_QUESTION_FLAGS' order. */
export function questionFlags(text: string): HiringQuestionFlag[] {
  const t = typeof text === "string" ? text.trim() : "";
  if (!t) return [];
  const parts = sentences(t);
  const words = spaced(t);
  const flags: HiringQuestionFlag[] = [];
  const opensYesNo = (s: string) => YES_NO_OPENERS.has(firstWord(s));
  if (opensYesNo(t) || parts.some((p) => p.asks && opensYesNo(p.body))) flags.push("closed");
  if (LEADING.some((p) => has(words, p)) || LEADING_TAG.test(t)) flags.push("leading");
  if ((t.match(/\?/g) ?? []).length >= 2 || JOINED_ASK.test(t) || JOINED_YES_NO.test(t)) {
    flags.push("two-in-one");
  }
  if (wordCount(t) < 6) flags.push("vague");
  if (notAboutWork(t)) flags.push("not-about-work");
  return flags;
}

/** Whether a question asks about something that isn't the work. */
export const isNotAboutWork = (text: string) => questionFlags(text).includes("not-about-work");

/**
 * Whether anything a question would add to the plan (its words, what to
 * listen for, or a follow-up) asks about something that isn't the work:
 * such a question is never added from a draft or by Amr.
 */
export const asksBeyondWork = (q: {
  text: string;
  lookFor?: readonly string[];
  followUps?: readonly string[];
}) => [q.text, ...(q.lookFor ?? []), ...(q.followUps ?? [])].some(isNotAboutWork);

/** The words in an evidence note that describe the person, in the list's order. */
export function evidenceFlags(text: string): string[] {
  const words = spaced(typeof text === "string" ? text : "");
  return PERSON_WORDS.filter((p) => has(words, p));
}
