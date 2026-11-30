/**
 * Cues in a line someone is about to say or send: what helps a conversation
 * (a question, asking their view, something specific, speaking for
 * yourself, the team or the work, a next step, thanks) and what to watch
 * (always or never, telling them what to do, "you are…", a judgement word,
 * a "but" after praise).
 *
 * English only, on our own short word lists (exported below). A cue is an
 * id and the words that tripped it, as typed; never a message: each tool
 * keeps its own sentences, decides which cues it shows where, and applies
 * its own limit to the word count (length isn't a cue). Coaching Studio's
 * practice and Feedback Studio's composer both read it.
 *
 * Pure and server-safe (the AI tasks' fallbacks run it on the server): no
 * imports, no store, no React.
 */

/** Cues that help a line land. */
export const HELP_CUE_IDS = [
  "question",
  "their-view",
  "specific",
  "own-view",
  "team-or-work",
  "next-step",
  "thanks",
] as const;

/** Cues to watch for. */
export const WATCH_CUE_IDS = [
  "absolute",
  "telling",
  "you-are",
  "judgement",
  "but-after-praise",
] as const;

/** Every cue, the helps first. */
export const LINE_CUE_IDS = [...HELP_CUE_IDS, ...WATCH_CUE_IDS] as const;

export type HelpCueId = (typeof HELP_CUE_IDS)[number];
export type WatchCueId = (typeof WATCH_CUE_IDS)[number];
export type LineCueId = (typeof LINE_CUE_IDS)[number];

/** One cue a text trips: its id and the matched words, as typed. */
export interface LineCue {
  id: LineCueId;
  /** The matched words, as typed (for "question", the question itself). */
  match: string;
}

/**
 * The word lists behind the cues, as phrases matched whole and in any case
 * (an apostrophe matches a straight or a curly one). "question" (a "?"),
 * "specific"'s numbers, "you-are"'s next word and "but-after-praise"'s
 * order are patterns on top of these.
 */
export const LINE_CUE_WORDS = {
  "their-view": [
    "how do you see",
    "what do you think",
    "how do you feel",
    "what's your view",
    "what is your view",
    "what's your take",
    "how does that land",
    "how was that for you",
    "from your side",
    "your perspective",
  ],
  specific: [
    "monday",
    "tuesday",
    "wednesday",
    "thursday",
    "friday",
    "saturday",
    "sunday",
    "today",
    "yesterday",
    "tomorrow",
    "tonight",
    "this morning",
    "this afternoon",
    "last week",
    "this week",
    "next week",
    "last month",
    "morning",
    "afternoon",
    "evening",
    "weekend",
    "midday",
    "noon",
    "o'clock",
    "minutes",
    "hours",
    "january",
    "february",
    "march",
    "april",
    "june",
    "july",
    "august",
    "september",
    "october",
    "november",
    "december",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "twice",
  ],
  "own-view": [
    "i noticed",
    "i'd like",
    "i felt",
    "i feel",
    "i think",
    "i",
    "i'm",
    "i've",
    "i'd",
    "i'll",
    "me",
    "my",
    "mine",
    "myself",
  ],
  "team-or-work": [
    "we",
    "us",
    "our",
    "ours",
    "team",
    "teams",
    "work",
    "sprint",
    "sprints",
    "user",
    "users",
    "customer",
    "customers",
  ],
  "next-step": [
    "could we",
    "can we agree",
    "can we try",
    "shall we",
    "let's",
    "how about",
    "what if we",
    "next step",
    "next time",
  ],
  thanks: ["thank you", "thanks", "thank", "grateful", "appreciate", "appreciated"],
  absolute: ["always", "never", "constantly", "every time", "nobody"],
  telling: ["you should", "you need to", "you must"],
  "you-are": ["you are", "you're"],
  judgement: [
    "lazy",
    "rude",
    "careless",
    "sloppy",
    "arrogant",
    "unprofessional",
    "selfish",
    "annoying",
    "useless",
    "attitude",
  ],
  /** Praise a "but" can cancel when it comes after it. */
  "but-after-praise": [
    "well done",
    "good",
    "great",
    "nice",
    "brilliant",
    "excellent",
    "helpful",
    "helped",
    "impressive",
    "impressed",
    "clear",
    "strong",
    "solid",
    "amazing",
    "awesome",
    "fantastic",
    "proud",
    "love",
    "loved",
    "liked",
    "enjoyed",
    "thank you",
    "thanks",
    "appreciate",
    "appreciated",
  ],
} as const satisfies Partial<Record<LineCueId, readonly string[]>>;

/** Letter and digit edges, so "us" never matches inside "trust". */
const BEFORE = "(?<![\\p{L}\\p{N}_])";
const AFTER = "(?![\\p{L}\\p{N}_])";

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A phrase as a pattern: any run of spaces between words, either apostrophe. */
function phrase(p: string): string {
  return p
    .trim()
    .split(/\s+/)
    .map((w) => escape(w).replace(/'/g, "['’]"))
    .join("\\s+");
}

/** One regex for a list, longest phrases first, matched whole and in any case. */
function wordsRe(words: readonly string[], tail = ""): RegExp {
  const alts = [...words].sort((a, b) => b.length - a.length).map(phrase);
  return new RegExp(`${BEFORE}(?:${alts.join("|")})${AFTER}${tail}`, "giu");
}

// Unicode patterns are built with `new RegExp`: the type check targets ES5,
// which refuses the `u` flag on a literal (every browser we serve has it).
const NUMBER_RE = new RegExp("\\p{Nd}+(?:[.,:]\\p{Nd}+)*", "gu");
const BUT_RE = new RegExp(`${BEFORE}but${AFTER}`, "giu");

const WORD_RES = {
  "their-view": wordsRe(LINE_CUE_WORDS["their-view"]),
  specific: wordsRe(LINE_CUE_WORDS.specific),
  "own-view": wordsRe(LINE_CUE_WORDS["own-view"]),
  "team-or-work": wordsRe(LINE_CUE_WORDS["team-or-work"]),
  "next-step": wordsRe(LINE_CUE_WORDS["next-step"]),
  thanks: wordsRe(LINE_CUE_WORDS.thanks),
  absolute: wordsRe(LINE_CUE_WORDS.absolute),
  telling: wordsRe(LINE_CUE_WORDS.telling),
  // "You are" counts only with the word after it ("you're late").
  "you-are": wordsRe(LINE_CUE_WORDS["you-are"], "\\s+[\\p{L}\\p{N}][\\p{L}\\p{N}'’-]*"),
  judgement: wordsRe(LINE_CUE_WORDS.judgement),
} as const;
const PRAISE_RE = wordsRe(LINE_CUE_WORDS["but-after-praise"]);

interface Hit {
  at: number;
  match: string;
}

/** The first match of `re` in `text`, or null. */
function first(re: RegExp, text: string): Hit | null {
  re.lastIndex = 0;
  const m = re.exec(text);
  re.lastIndex = 0;
  return m ? { at: m.index, match: m[0] } : null;
}

function earliest(a: Hit | null, b: Hit | null): Hit | null {
  if (!a) return b;
  if (!b) return a;
  return b.at < a.at ? b : a;
}

/** The first question: the words from its sentence's start to its "?". */
function question(text: string): Hit | null {
  const end = text.indexOf("?");
  if (end < 0) return null;
  let start = end;
  while (start > 0 && !".!?\n".includes(text[start - 1])) start--;
  const raw = text.slice(start, end + 1);
  return { at: start + (raw.length - raw.trimStart().length), match: raw.trim() };
}

/** The first "but" that comes after praise, or null. */
function butAfterPraise(text: string): Hit | null {
  const praise = first(PRAISE_RE, text);
  if (!praise) return null;
  BUT_RE.lastIndex = praise.at + praise.match.length;
  const m = BUT_RE.exec(text);
  BUT_RE.lastIndex = 0;
  return m ? { at: m.index, match: m[0] } : null;
}

function hitFor(id: LineCueId, text: string): Hit | null {
  switch (id) {
    case "question":
      return question(text);
    case "specific":
      return earliest(first(NUMBER_RE, text), first(WORD_RES.specific, text));
    case "but-after-praise":
      return butAfterPraise(text);
    default:
      return first(WORD_RES[id], text);
  }
}

/**
 * The cues `text` trips, each once (at its first match), in text order.
 * Never a message: the caller says what each one means.
 */
export function lineCues(text: string): LineCue[] {
  if (typeof text !== "string" || !text.trim()) return [];
  const hits: (LineCue & { at: number })[] = [];
  LINE_CUE_IDS.forEach((id) => {
    const hit = hitFor(id, text);
    if (hit && hit.match) hits.push({ id, match: hit.match, at: hit.at });
  });
  return hits
    .sort((a, b) => a.at - b.at || LINE_CUE_IDS.indexOf(a.id) - LINE_CUE_IDS.indexOf(b.id))
    .map(({ id, match }) => ({ id, match }));
}

const WORD_RE = new RegExp("[\\p{L}\\p{N}]+(?:['’-][\\p{L}\\p{N}]+)*", "gu");

/** How many words `text` holds ("I'd" and "well-known" are one each). */
export function wordCount(text: string): number {
  if (typeof text !== "string") return 0;
  return text.match(WORD_RE)?.length ?? 0;
}

const HELPS: ReadonlySet<LineCueId> = new Set(HELP_CUE_IDS);

/** Coaching Studio's grouping: what helped, what to watch, and the words. */
export function lineChecks(text: string): { helps: LineCue[]; watch: LineCue[]; words: number } {
  const cues = lineCues(text);
  return {
    helps: cues.filter((c) => HELPS.has(c.id)),
    watch: cues.filter((c) => !HELPS.has(c.id)),
    words: wordCount(text),
  };
}
