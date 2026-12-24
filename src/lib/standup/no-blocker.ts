/**
 * How people say that nothing is in the way. The words stand here once, so
 * the tools that read them never disagree about "no new blockers" or
 * "nobody was stuck".
 *
 *  - `saysNoBlocker`: a whole answer, like the one in a standup's Blockers
 *    (or Problems) box. People asked "Blockers?" answer "None", "No
 *    blockers" or "n/a" as often as they leave the box blank, and such an
 *    answer is not a blocker. It must say so and nothing else: "No access
 *    to staging" and "None. Waiting on the review" each name something, so
 *    they count.
 *  - `saysNone`: a word inside a sentence ("the team wasn't blocked"), as
 *    in a coach's notes in the SM Notebook.
 *
 * English only; text in another language is taken as it was typed.
 */

/**
 * Words that say there is none of what follows. "Can't", "shouldn't" and
 * their like don't: "we shouldn't be blocked every week" says you are.
 */
const NO =
  "(?:no one|no more|no|0|zero|without|free (?:of|from)|nothing(?:'s)?|nobody(?:'s)?|none|never|not|(?:is|are|was|were|has|have|had|do|does|did|ai)n't)";
/**
 * Small words that may stand between, and only these: "no new blockers",
 * "nobody on the team was stuck". Any other word may name something ("no
 * one owns the blocker", "not only blocked") or say it is worse than ever:
 * "never been so stuck", "never had more bugs".
 */
const SMALL =
  "(?:new|current|real|major|big|serious|open|unresolved|longer|any|a|an|one|single|is|are|was|were|be|been|being|has|have|had|got|get|gets|getting|felt|feels?|feeling|seems?|seemed|really|actually|currently|even|too|very|at all|of us|of them|(?:on|in) (?:the|our) (?:team|board|room))";

/** The trouble itself, as a thing or as how someone is. */
const TROUBLE =
  "(?:blockers?|blocks?|blocked|blocking|stuck|impediments?|problems?|issues?|obstacles?|in (?:the|my) way)";
const WHO = "(?:(?:i|we)(?:'?m|'?re|'?ve| am| are| have)?(?: got)? )?";

const ONE_THING =
  "(?:(?:new|current|real|major|open|known|blocking) )*(?:blockers?|blocks?|impediments?|problems?|issues?|obstacles?)";
const THING = `${ONE_THING}(?: (?:or|and) ${ONE_THING})*`;
/** What people add to it: when, for whom, a thank you. */
const WHEN = `(?: (?:${[
  "today|now|yet|so far|again|currently|here|at all|atm|any ?more",
  "right now|as of now|at the moment|at this time|at present|this (?:time|week|sprint|morning|afternoon)",
  "for (?:now|today|me|us)|from (?:me|us)|(?:from|on) (?:my|our) (?:side|end)",
  "to report|to share|thanks|thank you",
].join("|")}))*`;

/** One part of an answer that says there is none. */
const NONE = new RegExp(
  `^(?:${[
    `none${WHEN}`,
    `${WHO}${NO}(?: ${SMALL})* ${TROUBLE}(?: me| us)?${WHEN}`,
    `(?:no|zero|0) ${THING}${WHEN}`,
    `nothing${WHEN}`,
    `(?:i have|i've got|we have|we've got|there are|there is) (?:none|no ${THING})${WHEN}`,
    `(?:i|we) (?:don'?t|do not) have any(?: ${THING})?${WHEN}`,
    "no",
    "nope",
    "nah",
    "nil",
    "nada",
    "zero",
    "0",
    "n ?/? ?a",
    "not applicable",
    `unblocked${WHEN}`,
    `(?:all )?(?:good|clear|fine|ok|okay)${WHEN}`,
    "thanks",
    "thank you",
  ].join("|")})$`
);

/** Marks people put around a short answer: spaces, dashes, stops, brackets, a tick or a thumbs-up. */
const MARK = "(?:[\\s\\-–—_.!…,;:*()\\[\\]\"'•✅✔]|\\uFE0F|👍|👌|🙂|🎉)";
const EDGE = new RegExp(`^${MARK}+|${MARK}+$`, "g");
/** The box's own question, typed again before an answer: "Blockers: none", "Any problems? No". */
const LABEL = new RegExp(`(^|, )${MARK}*(?:any )?${ONE_THING} ?[:=?–—-] ?`, "g");

/** Lower case, with straight apostrophes (the same length). */
const plain = (text: string) => text.toLowerCase().replace(/[\u2018\u2019]/g, "'");

/** Whether the box's text only says that nothing is in the way (a lone dash too; blank isn't text). */
export function saysNoBlocker(text: string | null | undefined): boolean {
  const said = plain(text ?? "")
    .replace(/\bn\.a\b/g, "n/a")
    .replace(/[\r\n]+/g, ", ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(LABEL, "$1");
  if (!said) return false;
  // "None, all good" and "No. Nothing today!" say it twice; every part must.
  return said
    .split(/[,;.!…]| [-–—] /)
    .map((part) => part.replace(EDGE, ""))
    .filter(Boolean)
    .every((part) => NONE.test(part));
}

/**
 * "no new ", "nobody on the team was ": the end of what stands before a word.
 * An "or" carries it on. The 0 of "2.0 bugs" is no such word.
 */
const NONE_BEFORE = new RegExp(
  `(?:^|[^a-z0-9'.,]|(?:^|[^0-9])[.,])${NO}(?:[ \\t]+${SMALL})*[ \\t]+(?:[a-z'-]+[ \\t]+n?or[ \\t]+)?$`
);
/** The "no" said twice, or only wished for: "not a day without incidents", "should not be blocked". */
const TAKEN_BACK = new RegExp(
  `(?:(?:\\b(?:no|not|never)|n't)(?:\\s+(?!and\\b|but\\b)[^\\s.,;:!?]+){0,3}\\s+without|\\b(?:should|could|would|can|must|will|might) ?not)(?:\\s+${SMALL})*\\s+$`
);
const DONE =
  "(?:fixed|solved|resolved|removed|closed|cleared|addressed|triaged|reviewed|prioriti[sz]ed|mapped|tracked|gone)";
const WAS = "(?:was|were|is|are|got|has|have|had)(?: (?:been|being|yet|ever))*";
/** Nothing was done about it, so it is there: "No blockers were removed", "no bug from the retro is fixed". */
const LEFT_AS_IT_WAS = new RegExp(
  `^(?: ${DONE}|(?: [a-z-]+| (?:from|of|in|on) [^.!?,;:\\n]{1,40}?)? ${WAS} ${DONE})\\b`
);
/** One is named after all: "no blockers except the VPN", "never been blocked for this long". */
const EXCEPT =
  /^(?:[^.!?\n]*?[ ,;](?:except|apart from|aside from|other than|besides)\b| (?:for )?(?:this|so|that) (?:long|bad(?:ly)?|much|often|hard)\b)/;
/** "No new blockers, the staging server is still down": the old one is still there. */
const NONE_NEW = /\b(?:new|more)\s+$/;
const OLD_ONE =
  /^[^.!?\n]*?\bstill (?:an?|the|no|not|there|here|open|around|blocked|blocking|stuck|down|out|broken|failing|missing|slow|pending|unresolved|waiting|waits?)\b/;
/** What is missing is named after the trouble: "no incident review", "no regression tests". */
const SOMETHING_FOR_IT =
  /^ (?:reviews?|triage|bash|process|map|mapping|board|log|list|buffer|budget|resolution|prevention|removal|reports?|plan|tests?|testing|suite|tracker|tracking|owner|handling|management|policy|training|fix(?:es)?)\b/;
/** A word that says how something is, so what follows is the trouble too: "no flaky tests". */
const DESCRIBES = /(?:ed|ing|stuck|flaky|hoc)$/;
/** After "didn't get" such a word belongs to what follows: "didn't get stuck tickets moving". */
const GET = /n't get\s+$/;
const ITEMS = /^ (?:tickets?|items?|stor(?:y|ies)|cards?|work)\b/;
/** What a word is followed by when it heads its own answer: "Blockers: none today." */
const ANSWER_AFTER = /^\s*([:?=\u2013\u2014-]+)\s*(.*?)(?=[.!?](?:\s|$)|\n|$)/;
/**
 * What stands before such a word: the start of its line or part ("- New
 * bugs: 0"), or of a question ("Is anyone stuck? No."). "Asked ops about the
 * blocker - nothing yet" is still waiting.
 */
const PART = "(?:^|[.!?;:,(\\n])[\\s\\-\u2013\u2014*#>\u2022]*";
const HEADS = new RegExp(`${PART}(?:(?:any|new|open|current|other)\\s+)*$`);
const ASKS = new RegExp(
  `${PART}(?:(?:is|are|was|were|we|you|they|the team|any|anyone|anybody|still|new|open|current|other)\\s+)*$`
);

/**
 * Whether the text says there is none of the word at `start` to `end`:
 * "no blockers", "nobody was stuck", "Blockers: none". For a word that names
 * the trouble itself; before any other word "no" can be the trouble ("no
 * sprint goal"), and that is for the caller to know.
 */
export function saysNone(text: string, start: number, end: number): boolean {
  const [before, word, after] = [text.slice(0, start), text.slice(start, end), text.slice(end)].map(
    plain
  );
  if (NONE_BEFORE.test(before)) {
    if (TAKEN_BACK.test(before) || LEFT_AS_IT_WAS.test(after) || EXCEPT.test(after)) return false;
    if (NONE_NEW.test(before) && OLD_ONE.test(after)) return false;
    return DESCRIBES.test(word)
      ? !(GET.test(before) && ITEMS.test(after))
      : !SOMETHING_FOR_IT.test(after);
  }
  const answer = ANSWER_AFTER.exec(after);
  if (!answer) return false;
  return (answer[1].includes("?") ? ASKS : HEADS).test(before) && saysNoBlocker(answer[2]);
}
