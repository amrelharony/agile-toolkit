/**
 * Audience Wall's word work, without AI: the word cloud, the keyword
 * groups that stand in for Amr's themes, and the near-duplicate questions
 * that stand in for his merges. Pure and server-safe.
 *
 * It reuses Retro's word rules (`cardWords`, `stem`, `keywordThemes` in
 * retro/themes.ts: stop words dropped, light stemming, a word on 60% of the
 * posts says nothing), plus a few words that answers to a room's question
 * use whatever it was.
 */

import {
  allWords,
  cardWords,
  isGrammarWord,
  keywordThemes,
  stem,
  withoutLinks,
} from "@/app/(tools)/retro/themes";
import type { RetroCard } from "@/app/(tools)/retro/types";

/** Filler common in a room's answers and questions, on top of Retro's stop words. */
export const WALL_STOP_WORDS: ReadonlySet<string> = new Set([
  "think",
  "thinking",
  "maybe",
  "would",
  "could",
  "should",
  "want",
  "wants",
  "wish",
  "feel",
  "feels",
  "felt",
  "yes",
  "yeah",
  "okay",
  "one",
  "two",
  "bit",
  "kind",
  "sort",
  "just",
  "really",
  "please",
  "thanks",
  "question",
  "questions",
  "answer",
  "idea",
  "ideas",
  "people",
  "able",
  "else",
  "another",
  "around",
  "everyone",
  "someone",
  "anyone",
]);

/** The words of a post worth counting: Retro's rules, without links, then the wall's own filler. */
export function postWords(text: string): string[] {
  return cardWords(withoutLinks(text)).filter((w) => !WALL_STOP_WORDS.has(w));
}

/**
 * What a post says when every word of it is filler: "good", "very good" and
 * "no" are whole answers to "In one word, how is the sprint going?". Its
 * grammar words only when it has nothing else to say and is one word.
 */
function fillerAnswer(text: string): string[] {
  if (postWords(text).length > 0) return [];
  const all = allWords(withoutLinks(text)).filter((w) => w.length <= 30);
  const said = all.filter((w) => !isGrammarWord(w));
  return said.length > 0 || all.length > 1 ? said : all;
}

/** Part of a word: a letter or mark (any script), a digit or an apostrophe. */
const PART = "[\\p{L}\\p{M}\\p{N}']";
/**
 * A word as typed, with the signs that belong to it: a letter with its own
 * ("C#", "C++", "A+"), a number with its ("8/10", "7.5", "80%", "10+"), or a
 * word and the short parts tied to it ("CI/CD", "Node.js"). "Good/slow" is
 * two words. Built at run time, as the `u` flag is beyond the TypeScript
 * target.
 */
const WORD = new RegExp(
  [
    `\\p{L}[#+]{1,2}(?!${PART})`,
    `\\p{N}+(?:[./,:]\\p{N}+)*[%+]?(?!${PART})`,
    `${PART}+(?:[./]${PART}{1,3}(?!${PART}))*`,
  ].join("|"),
  "gu"
);
/** Longest answer shown whole, as `cardWords` caps a word. */
const LONGEST_WORD = 30;

/** A post's words as typed, lower-case: common and short ones kept. */
function typedWords(text: string): string[] {
  return (text.toLowerCase().replace(/’/g, "'").match(WORD) ?? [])
    .map((w) => w.replace(/^'+|'+$/g, ""))
    .filter(Boolean);
}

/** Words that turn the next one round: "not ready" is the opposite of "ready", not one more of it. */
const TURNS = /^(?:no|not|never|without|less|fewer|cannot|.+n't)$/;
/** Longest answer read for them; a longer post is a sentence, and counts by its topics. */
const SHORT_ANSWER = 3;

/** A short answer's words, with each "not" kept on the word it turns round. */
function turnedWords(typed: readonly string[], words: readonly string[]): string[] {
  const out = [...words];
  typed.forEach((w, i) => {
    const next = typed[i + 1];
    if (next === undefined || !TURNS.test(w) || TURNS.test(next)) return;
    const at = out.indexOf(next);
    if (at >= 0) out[at] = `${w} ${next}`;
    // "Not good": both are too common to count, and together they are the answer.
    else if (typed.length === 2) out.push(`${w} ${next}`);
  });
  return out;
}

/** Whether a post has any word at all: emoji and signs alone have none to count. */
export const hasWords = (text: string) => typedWords(text).length > 0;

/**
 * What each post adds to a wall's cloud. A wall asks for a word or two
 * ("In one word, how is the sprint going?"), so a one-word post is the
 * answer, whatever the word: "good", "ok", "yes". A two-word post counts as
 * a phrase when it was posted more than once and `postWords` would drop one
 * of its words ("less wip"), unless another answer uses the word it keeps:
 * "better communication", "more communication" and "communication" have
 * that word in common, and three phrases would hide it. "Not ready" is
 * never counted as "ready", however many others are: a "not" stays with its
 * word in an answer of up to three. Any other post counts by `postWords`.
 */
export function answerWords(texts: readonly string[]): string[][] {
  const posts = texts.map((text) => {
    const typed = typedWords(text);
    const one = typed.length === 1;
    const words = one
      ? typed.filter((w) => w.length <= LONGEST_WORD)
      : typed.length <= SHORT_ANSWER
        ? turnedWords(typed, postWords(text))
        : postWords(text);
    return { answer: typed.join(" "), typed: typed.length, words };
  });
  const times = new Map<string, number>();
  /** Each word's stem, and the different answers that use it. */
  const usedIn = new Map<string, Set<string>>();
  for (const { answer, words } of posts) {
    times.set(answer, (times.get(answer) ?? 0) + 1);
    for (const w of words) usedIn.set(stem(w), (usedIn.get(stem(w)) ?? new Set()).add(answer));
  }
  return posts.map(({ answer, typed, words }) => {
    const phrase =
      typed === 2 &&
      words.length < 2 &&
      (times.get(answer) ?? 0) > 1 &&
      words.every((w) => usedIn.get(stem(w))?.size === 1);
    return phrase ? [answer] : words;
  });
}

export interface CloudWord {
  /** The spelling the posts use most. */
  word: string;
  /** Posts that use it (a post counts once). */
  count: number;
  /** 1 (smallest) to 5 (biggest), from the count. */
  weight: 1 | 2 | 3 | 4 | 5;
}

/**
 * The texts a wall's cloud counts: each post's own, and each text merged
 * into it (a duplicate someone else posted), so a merge keeps its mentions.
 */
export function cloudTexts(
  posts: readonly { text: string; merged?: readonly string[] }[]
): string[] {
  return posts.flatMap((p) => [p.text, ...(p.merged ?? [])]);
}

/** The cloud, and how many words it leaves out. */
export interface WordCloudView {
  words: CloudWord[];
  /** Words left out because only one post uses each (while some word repeats). */
  once: number;
  /**
   * Words left out past `max`: none used in more posts than a word shown,
   * but often in as many (ties go by the alphabet).
   */
  past: number;
}

/**
 * The word cloud: each word with the number of posts that use it (one
 * spelling family per stem), biggest first, ties alphabetical. Words used
 * once show only when nothing is used twice: see `wordCloudView` for how
 * many are left out. A post given as a list is counted by the words in it
 * (`answerWords`), a text by `postWords`.
 */
export function wordCloud(
  texts: readonly (string | readonly string[])[],
  { max = 40 }: { max?: number } = {}
): CloudWord[] {
  return wordCloudView(texts, { max }).words;
}

/**
 * The word cloud (`wordCloud`), with the count of words it leaves out. With
 * `answers` each text is somebody's answer: filler that is all one of them
 * says ("good") counts, in every post that uses it.
 */
export function wordCloudView(
  texts: readonly (string | readonly string[])[],
  { max = 40 }: { max?: number } = {}
): WordCloudView {
  const byStem = new Map<string, { posts: number; forms: Map<string, number> }>();
  const said = new Set(answers ? texts.flatMap(fillerAnswer) : []);
  // A grammar word counts only where it is the whole answer: "no" as one
  // doesn't make "no tests" and "no docs" posts about it.
  const wordsOf = (text: string) => {
    if (said.size === 0) return postWords(text);
    const filler = allWords(withoutLinks(text)).filter((w) => said.has(w) && !isGrammarWord(w));
    return [...postWords(text), ...filler, ...fillerAnswer(text).filter(isGrammarWord)];
  };
  for (const text of texts) {
    const seen = new Set<string>();
    for (const w of typeof text === "string" ? postWords(text) : text) {
      const s = stem(w);
      const entry = byStem.get(s) ?? { posts: 0, forms: new Map<string, number>() };
      entry.forms.set(w, (entry.forms.get(w) ?? 0) + 1);
      if (!seen.has(s)) {
        entry.posts += 1;
        seen.add(s);
      }
      byStem.set(s, entry);
    }
  }
  const words = Array.from(byStem.values()).map((e) => ({
    word: Array.from(e.forms.entries()).sort(
      (a, b) => b[1] - a[1] || a[0].length - b[0].length || a[0].localeCompare(b[0])
    )[0][0],
    count: e.posts,
  }));
  const repeated = words.filter((w) => w.count > 1);
  const pool = repeated.length > 0 ? repeated : words;
  const shown = pool
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, Math.max(0, max));
  const top = shown[0]?.count ?? 1;
  const low = shown[shown.length - 1]?.count ?? 1;
  return {
    words: shown.map((w) => ({
      ...w,
      weight:
        top === low
          ? 3
          : (Math.min(5, Math.max(1, 1 + Math.round(((w.count - low) / (top - low)) * 4))) as
              | 1
              | 2
              | 3
              | 4
              | 5),
    })),
    once: words.length - pool.length,
    past: pool.length - shown.length,
  };
}

/** A post as the word helpers take it. */
export interface WordPost {
  id: string;
  text: string;
  votes?: number;
}

/** A group of posts that share a word: the cluster fallback. */
export interface KeywordGroup {
  name: string;
  postIds: string[];
}

/**
 * Posts grouped by a word they share (Retro's keywordThemes on the posts):
 * each post in one group at most, the biggest groups first. The name is
 * the word, capitalised.
 */
export function keywordGroups(
  posts: readonly WordPost[],
  { maxGroups = 8 }: { maxGroups?: number } = {}
): KeywordGroup[] {
  const cards: RetroCard[] = posts.map((p) => ({
    id: p.id,
    columnKey: "wall",
    // Only the wall's own filler is taken out first; Retro drops the rest. A
    // post that is only a link stays one, so that it counts as a post.
    text: withoutLinks(p.text).trim() ? postWords(p.text).join(" ") : p.text,
    votes: p.votes ?? 0,
    groupedWith: null,
    isActionItem: false,
    assignee: "",
    discussing: false,
  }));
  return keywordThemes(cards, { maxThemes: maxGroups }).map((t) => ({
    name: t.keyword.charAt(0).toUpperCase() + t.keyword.slice(1),
    postIds: t.cardIds,
  }));
}

/** A post's words as a set of stems. */
function stems(text: string): Set<string> {
  return new Set(postWords(text).map(stem));
}

/** Anything but a letter (any script), a digit or a space. Built at run time: the `u` flag is beyond the TS target. */
const NOT_TEXT = new RegExp("[^\\p{L}\\p{N}\\s]+", "gu");

/** Text with case, punctuation and spacing taken out: "How do we deploy?" → "how do we deploy". */
function plain(text: string): string {
  return text.toLowerCase().replace(NOT_TEXT, " ").replace(/\s+/g, " ").trim();
}

export interface DuplicateGroup {
  /** The post that stays (the most upvoted of the group, then the first). */
  keep: string;
  /** The posts that go under it. */
  merge: string[];
}

/**
 * Near-duplicate posts, the merge fallback: the same words once case and
 * punctuation are gone, or at least 60% of their counted words in common
 * (two words or more each). Each post joins one group at most.
 */
export function duplicateGroups(
  posts: readonly WordPost[],
  { overlap = 0.6, maxMerged = 10 }: { overlap?: number; maxMerged?: number } = {}
): DuplicateGroup[] {
  const info = posts.map((p) => ({ p, plain: plain(p.text), stems: stems(p.text) }));
  const taken = new Set<string>();
  const out: DuplicateGroup[] = [];
  const order = [...info].sort((a, b) => (b.p.votes ?? 0) - (a.p.votes ?? 0));
  for (const a of order) {
    if (taken.has(a.p.id)) continue;
    const merge: string[] = [];
    for (const b of order) {
      if (b === a || taken.has(b.p.id) || merge.length >= maxMerged) continue;
      const same = a.plain !== "" && a.plain === b.plain;
      let close = false;
      if (!same && a.stems.size >= 2 && b.stems.size >= 2) {
        let shared = 0;
        a.stems.forEach((s) => {
          if (b.stems.has(s)) shared += 1;
        });
        close = shared / Math.max(a.stems.size, b.stems.size) >= overlap;
      }
      if (same || close) merge.push(b.p.id);
    }
    if (merge.length === 0) continue;
    taken.add(a.p.id);
    merge.forEach((id) => taken.add(id));
    out.push({ keep: a.p.id, merge });
  }
  return out;
}
