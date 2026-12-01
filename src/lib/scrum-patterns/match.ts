/**
 * Patterns for a problem in the person's own words, with no AI: the words
 * are read as Retro's themes read a card (`cardWords`, then `stem`) and
 * scored against each pattern's symptoms (twice) and its name and summary
 * (once). The pattern finder's "Find without AI", the AI task's fallback and
 * Amr's find_patterns all use it, so they agree.
 *
 * Also `cleanMatches`, which keeps an AI answer to patterns the toolkit
 * names, once each, leaving out the ones already marked.
 *
 * Pure; loads the catalog, so only the Patterns panel, the AI task and the
 * verbs import it.
 */

import { cardWords, stem } from "@/app/(tools)/retro/themes";
import { SCRUM_PATTERN_CATALOG, type ScrumPatternCard } from "./catalog";
import { SCRUM_PATTERNS_INDEX, isPatternId, type PatternId } from "./ids";

/** Patterns a match gives at most. */
export const MATCH_MAX = 5;
/** A reason's length at most. */
export const MATCH_WHY_MAX = 200;

/** One pattern that fits, and why. */
export interface PatternMatch {
  patternId: PatternId;
  why: string;
}

const stems = (text: string) => new Set(cardWords(text).map(stem));
const overlap = (a: ReadonlySet<string>, b: ReadonlySet<string>) => {
  let n = 0;
  for (const w of Array.from(a)) if (b.has(w)) n += 1;
  return n;
};

const NAMES = new Map(SCRUM_PATTERNS_INDEX.map((p) => [p.id, p.name]));

interface Scored {
  card: ScrumPatternCard;
  score: number;
  best: string;
  order: number;
}

/**
 * The patterns whose words meet `problem`'s, best first, at most MATCH_MAX,
 * leaving out `skip`. Each needs a score of 1 or more; its reason names the
 * symptom that matched best ("It fits: We plan more than we finish."). No
 * shared word, no match: an empty list.
 */
export function matchPatterns(problem: string, skip: readonly string[] = []): PatternMatch[] {
  const words = stems(problem);
  if (words.size === 0) return [];
  const skipped = new Set(skip);
  const scored: Scored[] = [];
  SCRUM_PATTERN_CATALOG.forEach((card, order) => {
    if (skipped.has(card.id)) return;
    let best = card.symptoms[0] ?? "";
    let bestHits = 0;
    let score = 0;
    for (const symptom of card.symptoms) {
      const hits = overlap(words, stems(symptom));
      score += hits * 2;
      if (hits > bestHits) {
        bestHits = hits;
        best = symptom;
      }
    }
    score += overlap(words, stems(NAMES.get(card.id) ?? ""));
    score += overlap(words, stems(card.summary));
    if (score >= 1) scored.push({ card, score, best, order });
  });
  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.slice(0, MATCH_MAX).map(({ card, best }) => ({
    patternId: card.id,
    why: `It fits: ${best.replace(/[.!?]+$/, "")}.`.slice(0, MATCH_WHY_MAX),
  }));
}

/**
 * An answer's matches kept to patterns the toolkit names, once each, at most
 * MATCH_MAX, leaving out `skip` (the patterns already marked); each reason
 * trimmed, and a match without one dropped.
 */
export function cleanMatches(
  matches: readonly { patternId: string; why: string }[],
  skip: readonly string[] = []
): PatternMatch[] {
  const skipped = new Set(skip);
  const seen = new Set<string>();
  const out: PatternMatch[] = [];
  for (const m of matches) {
    const why = (m.why ?? "").trim();
    if (!isPatternId(m.patternId) || skipped.has(m.patternId) || seen.has(m.patternId) || !why) {
      continue;
    }
    seen.add(m.patternId);
    out.push({ patternId: m.patternId, why: why.slice(0, MATCH_WHY_MAX) });
    if (out.length >= MATCH_MAX) break;
  }
  return out;
}
