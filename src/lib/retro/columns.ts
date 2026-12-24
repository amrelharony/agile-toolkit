/**
 * What a retro's columns hold: where a card sent from another tool goes in
 * the built-in formats, and which columns are for good news, a team's own
 * included.
 *
 * Pure: column keys and names only.
 */

import type { HandoffSource } from "@/lib/handoffs/types";

/**
 * Column keys for each tone, best first; a format without any uses its first
 * column. A question is neither good nor bad news, so it goes where a team talks
 * things over (To Discuss, Learned, Island, Improve, Start), never into Stop,
 * Mad or Drop; on Mad, Sad, Glad it takes Glad. On a Celebration Grid a concern
 * is a practice that let us down, an appreciation one that worked, and a
 * question an experiment to learn from. On an overall retro a concern gets in
 * the way between teams, an appreciation helps across teams, and a question
 * asks to change the system. Lists only grow at their ends, so every other
 * format keeps its columns.
 */
export const COLUMN_PREFERENCE: Record<NonNullable<HandoffSource["tone"]>, readonly string[]> = {
  concern: [
    "to-discuss",
    "lacked",
    "anchor",
    "sad",
    "improve",
    "less-of",
    "stop",
    "mad",
    "rocks",
    "lows",
    "practice-failed",
    "between-us",
  ],
  appreciation: [
    "glad",
    "liked",
    "keep",
    "continue",
    "wind",
    "more-of",
    "to-discuss",
    "highs",
    "practice-worked",
    "across-helps",
    "experiment-worked",
  ],
  question: [
    "to-discuss",
    "learned",
    "island",
    "improve",
    "start",
    "glad",
    "steady",
    "experiment-failed",
    "system",
  ],
};

/** Columns a kudos card can land in that aren't only for good news. */
const EITHER_WAY = ["to-discuss", "more-of"];

/** What a team calls a column for good news: "Went well", "Our wins", "Shout-outs". */
const GOOD_NEWS = new RegExp(
  "\\b(?:" +
    [
      "(?:work(?:s|ed|ing)? (?:very |really |so )?)?well|(?:good|great)(?: work)?|glad|happy",
      "what (?:is |has )?work(?:s|ed|ing)$|wins?|highlights|positives?|successes|achievements",
      "likes|liked|^like$|(?:i|we|you) like|loves?|loved|proud|pride|celebrat(?:e|ions?)",
      "thank(?:s|ful)?|grat(?:eful|itude)|kudos?|shout ?outs?|appreciat(?:e|ed|ions?)|praise",
      // "What should we keep doing?" asks what to keep, it doesn't doubt it.
      "(?:(?:should|shall|will) (?:i|we) |(?:i|we|you) (?:should|want to) )?" +
        "(?:keep(?: it)? up|keeps?|continue)",
    ].join("|") +
    ")\\b",
  "g"
);

/** Small words that change nothing around it: "What went well for us this sprint?" */
const SMALL_WORDS = new Set(
  (
    "a about all am and are at be been big biggest board card cards did do does doing done " +
    "during each everyone feel feels felt for from give goes going gone happened has i in is it " +
    "iteration job last let lets made make makes many me moment moments month most much my news " +
    "note notes of on other our past people points project quarter really release say small so " +
    "sprint stuff team teammate teammates that the them they thing things this times to today " +
    "top us very vibes wall was we week were went what whats which who why with year you your yous"
  ).split(" ")
);

/** A word in any script, so one the list above can't read is never skipped. */
const WORD = new RegExp("[\\p{L}\\p{M}]+(?:'[\\p{L}\\p{M}]+)*", "gu");

/**
 * Whether a team's own name for a column says good news and nothing else. Any
 * word beside the small ones leaves a column that could hold either: "Not
 * good", "Could go well", "Went well / Didn't", "Quick wins", "Keep an eye on".
 */
function namesGoodNews(name: string): boolean {
  const words = name
    .toLowerCase()
    .replace(/\u2019/g, "'")
    .replace(/'(?:s|re|ve|m)\b/g, "")
    .match(WORD);
  const all = (words ?? []).join(" ");
  const rest = all.replace(GOOD_NEWS, "");
  return rest !== all && rest.split(" ").every((w) => w === "" || SMALL_WORDS.has(w));
}

/**
 * Whether a column is for what went well: a card there praises a thing, it
 * doesn't raise it as a problem. A built-in column by its key (Glad, Liked,
 * Keep, Continue…), a team's own by its name too. To Discuss could hold
 * either, and Starfish's More Of asks for something the team lacks ("More
 * time to fix the flaky tests").
 */
export function isGoodNewsColumn({ key, label }: { key: string; label?: unknown }): boolean {
  if (EITHER_WAY.includes(key)) return false;
  if (COLUMN_PREFERENCE.appreciation.includes(key)) return true;
  return typeof label === "string" && namesGoodNews(label);
}
