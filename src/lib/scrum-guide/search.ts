/**
 * "Find in the Guide": a plain word search over the 2020 Scrum Guide's parts.
 * Pure, so the page and Amr's search_guide give the same matches:
 *   - the page passes the parts it reads from its own rendered HTML (each
 *     `[data-sg-section]` node, its `[data-sg-line]` lines), so a search
 *     loads no Guide text into the page's JavaScript;
 *   - Amr's verb passes `guideSearchSections(GUIDE_2020)`, which builds the
 *     same lines from the generated text.
 *
 * Words are read as Retro's themes read a card (`cardWords`, then `stem`,
 * from retro/themes), plus "sprint" and "team", which that list drops as
 * retro filler but which name half of the Guide's parts. A part's heading
 * counts more than its text, and the whole query as a phrase counts most.
 */

import { cardWords, stem } from "@/app/(tools)/retro/themes";
import type { GuideBlock, GuideRun, GuideText } from "./ids";

/** One part as the search reads it: its id, its heading and its lines of text. */
export interface GuideSearchSection {
  id: string;
  title: string;
  /** The part's own text (not its children's), one block or list item a line. */
  text: string;
}

/** One match: the part and a short piece of its text around the first hit. */
export interface GuideMatch {
  sectionId: string;
  title: string;
  /** At most GUIDE_SNIPPET_MAX characters, with "…" where it was cut. */
  snippet: string;
}

/** Matches shown at most. */
export const GUIDE_SEARCH_MAX = 8;
/** A snippet's length at most. */
export const GUIDE_SNIPPET_MAX = 200;
/** A query's length at most (the page's field and Amr's verb). */
export const GUIDE_QUERY_MAX = 100;

/** Anything but a letter, a digit or an apostrophe separates words (built at run time: the `u` flag). */
const SPLIT = new RegExp("[^\\p{L}\\p{N}']+", "u");
/** Words `cardWords` drops as retro filler that the Guide's readers search for (only those it drops). */
const KEPT = new Set(
  ["sprint", "sprints", "team", "teams"].filter((w) => cardWords(w).length === 0)
);

/** The stems of `text`'s words worth matching. */
export function guideWords(text: string): string[] {
  const kept = text
    .toLowerCase()
    .replace(/’/g, "'")
    .split(SPLIT)
    .filter((w) => KEPT.has(w) || /^\d+$/.test(w));
  return [...cardWords(text), ...kept].map(stem);
}

const runsText = (runs: readonly GuideRun[]) => runs.map((r) => r.text).join("");

/** A part's blocks as lines: a paragraph or the quote a line, each list item a line. */
export function guideBlockLines(blocks: readonly GuideBlock[]): string[] {
  const lines: string[] = [];
  for (const block of blocks) {
    if ("items" in block) for (const item of block.items) lines.push(runsText(item));
    else lines.push(runsText(block.runs));
  }
  return lines;
}

/** Every part of `guide`, as the search reads it, in the Guide's order. */
export function guideSearchSections(guide: GuideText): GuideSearchSection[] {
  return guide.sections.map((s) => ({
    id: s.id,
    title: s.title,
    text: guideBlockLines(s.blocks).join("\n"),
  }));
}

/** Collapses runs of white space, as the snippet shows them. */
const squash = (text: string) => text.replace(/\s+/g, " ").trim();

/**
 * A piece of `text` around the first word whose stem is one of `stems` (or
 * the phrase, when it is there), at most GUIDE_SNIPPET_MAX characters.
 */
function snippetOf(text: string, stems: ReadonlySet<string>, phrase: string): string {
  const flat = squash(text);
  if (!flat) return "";
  const lower = flat.toLowerCase();
  let at = phrase ? lower.indexOf(phrase) : -1;
  if (at < 0) {
    const re = new RegExp("[\\p{L}\\p{N}’']+", "gu");
    let m: RegExpExecArray | null;
    while ((m = re.exec(flat)) !== null) {
      const word = m[0].toLowerCase().replace(/’/g, "'");
      if (stems.has(stem(word.replace(/'s$/, "")))) {
        at = m.index;
        break;
      }
    }
  }
  if (at < 0) at = 0;
  const room = GUIDE_SNIPPET_MAX - 2;
  let start = Math.max(0, at - Math.floor(room / 3));
  if (start > 0) {
    // Start on a word, never inside one.
    const space = flat.indexOf(" ", start);
    start = space >= 0 && space < at ? space + 1 : start;
  }
  let end = Math.min(flat.length, start + room);
  if (end < flat.length) {
    const space = flat.lastIndexOf(" ", end);
    if (space > start) end = space;
  }
  // Never cut through a character made of two code units.
  if (end < flat.length && /[\uD800-\uDBFF]/.test(flat.charAt(end - 1))) end -= 1;
  const piece = flat.slice(start, end);
  return `${start > 0 ? "…" : ""}${piece}${end < flat.length ? "…" : ""}`;
}

/**
 * The parts that match `query`, best first, at most GUIDE_SEARCH_MAX, and how
 * many parts match in all (`total`, which can be more than are listed). A
 * part matches when its heading or text has one of the query's words; parts
 * with more of them come first, then the whole query as a phrase, then the
 * heading, then how often the words come up. A query with no word worth
 * matching ("the", "a") finds nothing.
 */
export function findInGuide(
  sections: readonly GuideSearchSection[],
  query: string
): { matches: GuideMatch[]; total: number } {
  const q = query.slice(0, GUIDE_QUERY_MAX);
  const wanted = new Set(guideWords(q));
  const phrase = squash(q).toLowerCase();
  // Stemming removes common words such as "each" and "day". Even when
  // none survive, a literal multi-word phrase is a useful lookup.
  const multi = /\s/.test(phrase);
  if (wanted.size === 0 && (!multi || !/[a-z0-9]/i.test(phrase))) return { matches: [], total: 0 };
  const scored: { section: GuideSearchSection; hits: number; score: number; order: number }[] = [];
  sections.forEach((section, order) => {
    const titleWords = new Set(guideWords(section.title));
    const counts = new Map<string, number>();
    for (const w of guideWords(section.text)) {
      if (wanted.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
    }
    let hits = 0;
    let score = 0;
    for (const w of Array.from(wanted)) {
      const inTitle = titleWords.has(w);
      const inText = counts.get(w) ?? 0;
      if (!inTitle && inText === 0) continue;
      hits += 1;
      score += (inTitle ? 6 : 0) + Math.min(inText, 5);
    }
    if (hits === 0 && wanted.size > 0) return;
    const lowerTitle = section.title.toLowerCase();
    const lowerText = squash(section.text).toLowerCase();
    const literal = lowerTitle.includes(phrase) || lowerText.includes(phrase);
    if (!hits && !literal) return;
    if ((multi || wanted.size > 1) && literal) {
      score += lowerTitle.includes(phrase) ? 20 : 8;
    }
    scored.push({ section, hits, score, order });
  });
  scored.sort((a, b) => b.hits - a.hits || b.score - a.score || a.order - b.order);
  const matches = scored.slice(0, GUIDE_SEARCH_MAX).map(({ section }) => ({
    sectionId: section.id,
    title: section.title,
    snippet: snippetOf(section.text, wanted, multi || wanted.size > 1 ? phrase : ""),
  }));
  return { matches, total: scored.length };
}

/** The parts that match `query`, best first, at most GUIDE_SEARCH_MAX (see findInGuide). */
export function searchGuide(sections: readonly GuideSearchSection[], query: string): GuideMatch[] {
  return findInGuide(sections, query).matches;
}
