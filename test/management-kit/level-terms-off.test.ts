/**
 * The method's level words (Tell … Delegate) under a "no" (Decision D17 g,
 * MK-4): with every level's `term` blanked, the one field that holds them,
 * no place a level shows keeps a word: the level picker's steps, the
 * board's Markdown (its chips and its key) and the live round's answers.
 */

import { describe, expect, it, vi } from "vitest";
import type { DelegationBoard } from "@/lib/stores/workspace-types";

vi.mock("@/lib/management-kit/decks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/management-kit/decks")>();
  const levels = actual.DELEGATION_LEVELS.map((l) =>
    actual.levelFrom(l.value, "", l.plain.replace(/^\d+ /, ""), l.meaning)
  );
  return {
    ...actual,
    DELEGATION_LEVELS: levels,
    levelDef: (level: number) => levels[level - 1],
  };
});

import { LEVEL_STEPS } from "@/app/(tools)/management-kit/area-row";
import { delegationMarkdown } from "@/app/(tools)/management-kit/markdown";
import { delegationQuestionnaire } from "@/lib/management-kit/live";

const TERMS = /\b(Tell|Sell|Consult|Agree|Advise|Inquire|Delegate)\b/;
const AT = "2026-11-16T10:00:00.000Z";

const BOARD: DelegationBoard = {
  id: "dlg_a",
  title: "Checkout",
  leader: "Manager",
  team: "Team",
  areas: [
    { id: "a1", text: "Tools", level: 5, agreedAt: AT },
    { id: "a2", text: "Hours" },
  ],
  createdAt: AT,
  updatedAt: AT,
};

describe("the level words under a 'no'", () => {
  it("names the picker's steps by their number alone, each meaning kept", () => {
    expect(LEVEL_STEPS).toHaveLength(7);
    for (const s of LEVEL_STEPS) {
      expect(s.name).toBeUndefined();
      expect(s.meaning?.length).toBeGreaterThan(10);
    }
  });

  it("leaves no word in the board's Markdown, its chips or its key", () => {
    const md = delegationMarkdown(BOARD, { today: "2026-11-20" });
    expect(md).not.toMatch(TERMS);
    expect(md).toContain("| Tools | 5 | 16 Nov 2026 | – |");
    expect(md).toContain("5. The team decides after hearing the leader's advice.");
    expect(md).not.toContain("****");
  });

  it("asks the live round on our plain labels", () => {
    const { questionnaire } = delegationQuestionnaire(BOARD, ["a1", "a2"]);
    const labels = questionnaire!.scale.points.map((p) => p.label);
    expect(labels[4]).toBe("5 Team decides after advice");
    for (const label of labels) expect(label).not.toMatch(TERMS);
  });
});
