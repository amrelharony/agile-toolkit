// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  DECK_TAGS,
  LINEUP_END_MAX,
  LINEUPS,
  RATHER_PAIRS,
  RATHER_SIDE_MAX,
  STATEMENT_MAX,
  STATEMENTS,
  TRUTH_TOPICS,
} from "@/lib/icebreaker/decks";
import { builtInRatherItems, lineupPoints } from "@/lib/icebreaker/rounds";
import { QUIZ_CAPS } from "@/lib/quiz/limits";
import { QUIZ_ID_RE, isPlayable, lineKey, questionProblems } from "@/lib/quiz/bank";

/**
 * The games' built-in content: within its caps, every line once, every pair
 * a well-formed quiz poll, and nothing on the topics the games stay away
 * from.
 */

const unique = (keys: string[]) => new Set(keys).size === keys.length;

describe("the built-in decks", () => {
  it("hold about 36 pairs, 24 line-ups, 20 statements and 12 topics", () => {
    expect(RATHER_PAIRS.length).toBeGreaterThanOrEqual(30);
    expect(LINEUPS.length).toBeGreaterThanOrEqual(20);
    expect(STATEMENTS.length).toBeGreaterThanOrEqual(18);
    expect(TRUTH_TOPICS).toHaveLength(12);
  });

  it("keep every line within its caps, each once, with a known tag", () => {
    for (const p of RATHER_PAIRS) {
      expect(p.a.length, p.id).toBeLessThanOrEqual(RATHER_SIDE_MAX);
      expect(p.b.length, p.id).toBeLessThanOrEqual(RATHER_SIDE_MAX);
      expect(DECK_TAGS).toContain(p.tag);
    }
    for (const p of LINEUPS) {
      expect(p.a.length, p.id).toBeLessThanOrEqual(LINEUP_END_MAX);
      expect(p.b.length, p.id).toBeLessThanOrEqual(LINEUP_END_MAX);
      expect(DECK_TAGS).toContain(p.tag);
      // Each point label fits a round's five options.
      for (const label of lineupPoints(p.a, p.b)) {
        expect(label.length).toBeLessThanOrEqual(QUIZ_CAPS.option);
      }
    }
    for (const s of STATEMENTS) expect(s.text.length, s.id).toBeLessThanOrEqual(STATEMENT_MAX);
    const ids = [...RATHER_PAIRS, ...LINEUPS, ...STATEMENTS].map((x) => x.id);
    expect(unique(ids)).toBe(true);
    for (const id of ids) expect(QUIZ_ID_RE.test(id), id).toBe(true);
    expect(unique(RATHER_PAIRS.flatMap((p) => [lineKey(p.a), lineKey(p.b)]))).toBe(true);
    expect(unique(LINEUPS.map((p) => `${lineKey(p.a)}|${lineKey(p.b)}`))).toBe(true);
    expect(unique(STATEMENTS.map((s) => lineKey(s.text)))).toBe(true);
    expect(unique(TRUTH_TOPICS.map(lineKey))).toBe(true);
  });

  it("make every pair a playable quiz poll", () => {
    const items = builtInRatherItems();
    expect(items).toHaveLength(RATHER_PAIRS.length);
    for (const q of items) {
      expect(questionProblems(q), q.id).toEqual([]);
      expect(q.prompt.length).toBeLessThanOrEqual(QUIZ_CAPS.prompt);
      expect(isPlayable(q)).toBe(true);
    }
    expect(unique(items.map((q) => lineKey(q.prompt)))).toBe(true);
  });

  it("stay away from bodies, health, money, politics, religion and drink", () => {
    const all = [
      ...RATHER_PAIRS.flatMap((p) => [p.a, p.b]),
      ...LINEUPS.flatMap((p) => [p.a, p.b]),
      ...STATEMENTS.map((s) => s.text),
      ...TRUTH_TOPICS,
    ].join(" ");
    expect(all).not.toMatch(
      /\b(weight|diet|sick|ill|doctor|money|salary|debt|vote|election|party|church|god|prayer|beer|wine|drunk|alcohol|ugly|fat)\b/i
    );
  });
});
