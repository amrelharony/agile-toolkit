// @vitest-environment node
/**
 * lib/management-kit/decks.ts — the delegation levels and starters, every
 * word our own: seven levels, each label fitting a live round's answer (40
 * characters), the plain words beside the method's, a meaning each; twenty
 * starter areas with tag words, none repeated and none holding a
 * [placeholder].
 */

import { describe, expect, it } from "vitest";
import {
  DELEGATION_LEVELS,
  DELEGATION_STARTERS,
  levelDef,
  levelFrom,
  levelKeyLine,
  levelStepName,
} from "@/lib/management-kit/decks";
import { VOTE_LIMITS } from "@/lib/realtime/vote-room/protocol";
import { TOOL_TEXT_MAX } from "@/lib/stores/workspace-types";

describe("the delegation levels", () => {
  it("runs 1 to 7, each label short enough for a live round", () => {
    expect(DELEGATION_LEVELS.map((l) => l.value)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    for (const l of DELEGATION_LEVELS) {
      expect(l.label.length, l.label).toBeLessThanOrEqual(VOTE_LIMITS.maxPointLabelChars);
      expect(l.label.startsWith(`${l.value} ${l.term}: `), l.label).toBe(true);
      expect(l.short).toBe(`${l.value} ${l.term}`);
      expect(l.plain.startsWith(`${l.value} `), l.plain).toBe(true);
      expect(l.plain).not.toContain(l.term + ":");
      expect(l.meaning.length).toBeGreaterThan(10);
      expect(l.meaning.length).toBeLessThanOrEqual(120);
      expect(levelDef(l.value)).toBe(l);
    }
  });

  it("keeps the method's word in `term` alone: the label and the chip are built from it", () => {
    for (const l of DELEGATION_LEVELS) {
      const words = l.plain.replace(/^\d+ /, "");
      expect(levelFrom(l.value, l.term, words, l.meaning)).toEqual(l);
      expect(levelStepName(l)).toBe(l.term);
      expect(levelKeyLine(l)).toBe(`${l.value}. **${l.term}**: ${l.meaning}`);
    }
    expect(levelDef(5).label).toBe("5 Advise: team decides after advice");
    expect(levelDef(1).label).toBe("1 Tell: the leader decides alone");
  });

  it("drops the word everywhere when a 'no' blanks `term` (MK-4), falling back to our plain words", () => {
    const l = levelFrom(5, "", "Team decides after advice", levelDef(5).meaning);
    expect(l).toEqual({
      value: 5,
      term: "",
      label: "5 Team decides after advice",
      plain: "5 Team decides after advice",
      short: "5",
      meaning: "The team decides after hearing the leader's advice.",
    });
    expect(levelStepName(l)).toBeUndefined();
    expect(levelKeyLine(l)).toBe("5. The team decides after hearing the leader's advice.");
  });
});

describe("the starter areas", () => {
  it("holds twenty areas of our own, each with tag words", () => {
    expect(DELEGATION_STARTERS).toHaveLength(20);
    const keys = DELEGATION_STARTERS.map((s) => s.text.toLowerCase());
    expect(new Set(keys).size).toBe(keys.length);
    for (const s of DELEGATION_STARTERS) {
      expect(s.text.length).toBeLessThanOrEqual(TOOL_TEXT_MAX.short);
      expect(s.text[0]).toBe(s.text[0].toUpperCase());
      expect(s.tags.length).toBeGreaterThan(0);
    }
  });

  it("holds no [placeholder] anywhere", () => {
    const words = [
      ...DELEGATION_LEVELS.flatMap((l) => [l.label, l.plain, l.short, l.meaning]),
      ...DELEGATION_STARTERS.map((s) => s.text),
    ];
    for (const w of words) expect(w, w).not.toMatch(/\[[^\]]*\]/);
  });
});
