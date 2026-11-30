/**
 * What people share, worked out on this device with no AI: "Common words"
 * under a prompt's answers side by side, and "Things in common" across the
 * personal maps. Both read words with Retro's rules (`cardWords` and `stem`
 * in retro/themes.ts: stop words dropped, light stemming so "hikes" and
 * "hiking" meet), read only.
 *
 * Pure and server-safe.
 */

import { cardWords, stem } from "@/app/(tools)/retro/themes";
import type { KnowProfile } from "@/lib/stores/workspace-types";
import { headItems, listedNames } from "./model";

/** At most this many words or things are shown. */
export const COMMON_MAX = 10;

export interface CommonWord {
  /** The word as people spell it most often. */
  word: string;
  /** Who used it, in the order given. */
  people: string[];
}

export interface CommonThing {
  word: string;
  /** Who has it on their map, and on which branch. */
  people: { name: string; branch: string }[];
}

/** The spelling used most for each stem, the first seen on a tie. */
function spellings(texts: readonly string[]): Map<string, string> {
  const counts = new Map<string, Map<string, number>>();
  for (const text of texts) {
    for (const w of cardWords(text)) {
      const s = stem(w);
      const byWord = counts.get(s) ?? new Map<string, number>();
      byWord.set(w, (byWord.get(w) ?? 0) + 1);
      counts.set(s, byWord);
    }
  }
  const out = new Map<string, string>();
  for (const [s, byWord] of Array.from(counts)) {
    let best = "";
    let n = 0;
    for (const [w, c] of Array.from(byWord)) {
      if (c > n) {
        best = w;
        n = c;
      }
    }
    out.set(s, best);
  }
  return out;
}

/**
 * Words two or more people use in their answers (one count per person,
 * however often they use it), most people first, then A to Z; at most 10.
 */
export function commonWords(answers: readonly { name: string; text: string }[]): CommonWord[] {
  const people = new Map<string, string[]>();
  for (const a of answers) {
    const stems = new Set(cardWords(a.text).map(stem));
    for (const s of Array.from(stems)) people.set(s, [...(people.get(s) ?? []), a.name]);
  }
  const spelled = spellings(answers.map((a) => a.text));
  return Array.from(people)
    .filter(([, names]) => names.length >= 2)
    .map(([s, names]) => ({ word: spelled.get(s) ?? s, people: names }))
    .sort((a, b) => b.people.length - a.people.length || a.word.localeCompare(b.word))
    .slice(0, COMMON_MAX);
}

/**
 * Things on two or more people's maps: a word their map items share, with
 * each person's branch ("hiking: Maya (What I do for fun), Ravi (Small
 * joys)"), most people first, then A to Z; at most 10.
 */
export function thingsInCommon(profiles: readonly KnowProfile[]): CommonThing[] {
  const byStem = new Map<string, { name: string; branch: string }[]>();
  const texts: string[] = [];
  const names = listedNames(profiles);
  for (const p of profiles) {
    const mine = new Map<string, string>();
    for (const head of p.map?.heads ?? []) {
      for (const item of headItems(p, "map", head.id)) {
        texts.push(item.text);
        for (const w of cardWords(item.text)) {
          const s = stem(w);
          if (!mine.has(s)) mine.set(s, head.label);
        }
      }
    }
    for (const [s, branch] of Array.from(mine)) {
      byStem.set(s, [...(byStem.get(s) ?? []), { name: names.get(p.id) ?? p.name, branch }]);
    }
  }
  const spelled = spellings(texts);
  return Array.from(byStem)
    .filter(([, people]) => people.length >= 2)
    .map(([s, people]) => ({ word: spelled.get(s) ?? s, people }))
    .sort((a, b) => b.people.length - a.people.length || a.word.localeCompare(b.word))
    .slice(0, COMMON_MAX);
}

/** "hiking: Maya (What I do for fun), Ravi (Small joys)". */
export function thingLine(thing: CommonThing): string {
  return `${thing.word}: ${thing.people.map((p) => `${p.name} (${p.branch})`).join(", ")}`;
}
