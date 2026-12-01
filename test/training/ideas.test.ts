// @vitest-environment node
/**
 * Training Planner's idea list (src/lib/training/ideas.ts): unique ids, at
 * least four ideas and exactly one default per part, every tool a real
 * tool, every structure a real Liberating Structure (checked through its
 * catalog here only, never copied), every line within its cap, and no idea
 * naming a deck or a screen (no tool reads a link to one).
 */

import { describe, expect, it } from "vitest";
import { BUILT_IN_DECKS } from "@/lib/card-decks/decks";
import { getToolById } from "@/lib/constants/tools";
import { isLsStructureId } from "@/lib/liberating-structures/catalog";
import { FOUR_CS } from "@/lib/stores/workspace-types";
import {
  IDEA_HOW_MAX,
  IDEA_LABEL_MAX,
  TRAINING_IDEAS,
  defaultIdea,
  ideaById,
  ideasFor,
} from "@/lib/training/ideas";
import {
  FOUR_C_LABEL,
  FOUR_C_MEANING,
  TRAINING_TOOL_IDS,
  TRAINING_TOOL_USES,
  isTrainingToolId,
} from "@/lib/training/parts";

describe("the idea list", () => {
  it("has unique ids", () => {
    const ids = TRAINING_IDEAS.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ideaById("tp-real-example")?.c).toBe("practice");
    expect(ideaById("nope")).toBeUndefined();
  });

  it.each(FOUR_CS)("has at least four ideas and exactly one default for %s", (c) => {
    expect(ideasFor(c).length).toBeGreaterThanOrEqual(4);
    expect(ideasFor(c).filter((i) => i.default)).toHaveLength(1);
    expect(defaultIdea(c).c).toBe(c);
    expect(defaultIdea(c).default).toBe(true);
  });

  it("links only real tools, and its tools are the ones a part may name", () => {
    for (const idea of TRAINING_IDEAS) {
      if (idea.tool) expect(getToolById(idea.tool), idea.id).toBeDefined();
    }
    const used = Array.from(new Set(TRAINING_IDEAS.flatMap((i) => (i.tool ? [i.tool] : []))));
    expect(used.sort()).toEqual([...TRAINING_TOOL_IDS].sort());
    for (const id of TRAINING_TOOL_IDS) {
      expect(getToolById(id), id).toBeDefined();
      expect(TRAINING_TOOL_USES[id].length).toBeGreaterThan(0);
      expect(isTrainingToolId(id)).toBe(true);
    }
    expect(isTrainingToolId("kanban")).toBe(false);
    expect(isTrainingToolId(undefined)).toBe(false);
  });

  it("names only real Liberating Structures, each with that tool", () => {
    const withStructure = TRAINING_IDEAS.filter((i) => i.structure);
    expect(withStructure.length).toBeGreaterThan(0);
    for (const idea of withStructure) {
      expect(isLsStructureId(idea.structure), idea.id).toBe(true);
      expect(idea.tool).toBe("liberating-structures");
    }
  });

  it("keeps every line within its cap, with whole minutes", () => {
    for (const idea of TRAINING_IDEAS) {
      expect(idea.label.length, idea.id).toBeLessThanOrEqual(IDEA_LABEL_MAX);
      expect(idea.how.length, idea.id).toBeLessThanOrEqual(IDEA_HOW_MAX);
      expect(idea.label.trim()).toBe(idea.label);
      expect(Number.isInteger(idea.minutes) && idea.minutes > 0 && idea.minutes <= 60).toBe(true);
      // No [placeholder] for What to check to flag.
      expect(`${idea.label} ${idea.how}`).not.toMatch(/\[[^\]]*\]/);
    }
  });

  it("names no deck and no screen", () => {
    const decks = BUILT_IN_DECKS.map((d) => d.name.replace(/…$/, "").toLowerCase());
    for (const idea of TRAINING_IDEAS) {
      const text = `${idea.label} ${idea.how}`.toLowerCase();
      for (const deck of decks) expect(text, idea.id).not.toContain(deck);
      expect(text, idea.id).not.toMatch(/\bscreen\b/);
    }
  });

  it("words each part's name and meaning", () => {
    expect(FOUR_CS.map((c) => FOUR_C_LABEL[c])).toEqual([
      "Connections",
      "Concepts",
      "Concrete practice",
      "Conclusions",
    ]);
    for (const c of FOUR_CS) expect(FOUR_C_MEANING[c]).toMatch(/\.$/);
  });
});
