// @vitest-environment node
/**
 * lib/management-kit/decks.ts — the motivators and the values deck, every
 * word our own: ten motivators matching MOTIVATOR_IDS, each title built from
 * its term (a "no" reads the plain title), a meaning and a 1:1 question; 24
 * values matching VALUES_DECK_IDS exactly, the five Scrum values marked,
 * each meaning within 120 and two "looks like" lines starting "We"; no
 * deck string holds a [placeholder]; and the three board layouts pass the
 * board's own check.
 */

import { describe, expect, it } from "vitest";
import { layoutProblems } from "@/lib/boards/model";
import {
  MOTIVATORS,
  MOTIVATOR_LAYOUT,
  MOTIVATOR_ORDER_LAYOUT,
  VALUES_DECK,
  VALUES_PILE_LAYOUT,
  VALUES_TOP_LAYOUT,
  motivatorDef,
  motivatorFrom,
  ownValueLine,
  valueDef,
} from "@/lib/management-kit/decks";
import { MOTIVATOR_IDS, TOOL_TEXT_MAX, VALUES_DECK_IDS } from "@/lib/stores/workspace-types";

const PLACEHOLDER = /\[[^\]]+\]/;

describe("the motivators", () => {
  it("are the ten ids in order, each with a title, a meaning and a question", () => {
    expect(MOTIVATORS.map((m) => m.id)).toEqual([...MOTIVATOR_IDS]);
    for (const m of MOTIVATORS) {
      expect(m.title).toBe(m.term);
      expect(m.plain.length).toBeGreaterThan(3);
      expect(m.text.startsWith("You ")).toBe(true);
      expect(m.text.length).toBeLessThanOrEqual(120);
      expect(m.hint.endsWith("?")).toBe(true);
      expect(motivatorDef(m.id)).toBe(m);
      for (const s of [m.title, m.text, m.hint]) expect(s).not.toMatch(PLACEHOLDER);
    }
  });

  it("keep the method's word in `term` alone: without it the card reads our plain title", () => {
    const off = motivatorFrom("mastery", "", "Getting better", "x", "y?");
    expect(off.title).toBe("Getting better");
  });
});

describe("the values deck", () => {
  it("is the 24 ids exactly, the five Scrum values first and marked", () => {
    expect(VALUES_DECK.map((v) => v.id)).toEqual([...VALUES_DECK_IDS]);
    expect(VALUES_DECK.filter((v) => v.scrum).map((v) => v.id)).toEqual([
      "openness",
      "courage",
      "focus",
      "commitment",
      "respect",
    ]);
    expect(valueDef("own-1")).toBeUndefined();
  });

  it("gives each value a meaning within 120 and two lines starting We", () => {
    const lines = new Set<string>();
    for (const v of VALUES_DECK) {
      expect(v.text.length, v.id).toBeLessThanOrEqual(120);
      expect(v.looksLike).toHaveLength(2);
      for (const l of v.looksLike) {
        expect(l.startsWith("We "), l).toBe(true);
        expect(l.length).toBeLessThanOrEqual(TOOL_TEXT_MAX.short);
        expect(l).not.toMatch(PLACEHOLDER);
        expect(lines.has(l.toLowerCase()), l).toBe(false);
        lines.add(l.toLowerCase());
      }
    }
  });

  it("has a line to fill in for a value of one's own", () => {
    const line = ownValueLine("  Patience ");
    expect(line).toBe("We show Patience when we [say what we do].");
    expect(line).toMatch(PLACEHOLDER);
  });
});

describe("the sorts' boards", () => {
  it("pass the board's own check", () => {
    for (const layout of [
      MOTIVATOR_ORDER_LAYOUT,
      MOTIVATOR_LAYOUT,
      VALUES_PILE_LAYOUT,
      VALUES_TOP_LAYOUT,
    ]) {
      expect(layoutProblems(layout), layout.id).toEqual([]);
    }
    expect(MOTIVATOR_LAYOUT.shift).toMatchObject({
      down: "Less of it",
      up: "More of it",
      none: "No change",
    });
    expect(VALUES_TOP_LAYOUT.columns[0].max).toBe(5);
    expect(VALUES_PILE_LAYOUT.cardMax).toBe(34);
  });
});
