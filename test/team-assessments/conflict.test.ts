// @vitest-environment node
/**
 * Levels of conflict as Team Assessments reads a coach's own views
 * (lib/team-assessments/conflict, the tools plan's P3.1b): a situation's
 * key ignores spacing and case; the level a view reaches is the highest
 * whose signals score 2 or more; the view before one is the latest earlier
 * view of the same situation (examples only with examples); and the trend
 * line says Calming, Escalating or Steady since that view's day.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { scoreRound } from "@/lib/assessments/score";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import {
  CONFLICT_QUESTIONS,
  conflictLevel,
  conflictTrendLine,
  levelName,
  previousView,
  situationKey,
} from "@/lib/team-assessments/conflict";
import { exampleId } from "@/lib/utils/example-id";
import { check, conflictView } from "./fixtures";

let inst: AssessmentInstrument;
beforeAll(async () => {
  inst = await check("conflict-level");
});

const none = [0, 0, 0];

describe("situationKey", () => {
  it("matches names whatever their spacing and case", () => {
    expect(situationKey("  Release-date   disagreement ")).toBe("release-date disagreement");
    expect(situationKey("RELEASE-DATE\tdisagreement")).toBe(
      situationKey("release-date disagreement")
    );
    expect(situationKey("Release date disagreement")).not.toBe(
      situationKey("Release-date disagreement")
    );
  });
});

describe("conflictLevel", () => {
  const levelOf = (answers: Record<string, readonly number[]>) =>
    conflictLevel(inst, scoreRound(inst, conflictView(inst, answers)));

  it("is the highest level whose signals score 2 or more", () => {
    expect(levelOf({ l2: [1, 2, 1], l3: [1, 1, 2], l4: [0, 1, 0] })).toEqual({
      n: 3,
      id: "l3",
      label: "Level 3: Trying to win",
      name: "Trying to win",
    });
    expect(levelOf({ l1: [2, 2, 2], l5: [1, 1, 0] })?.n).toBe(1);
  });

  it("is null when no level reaches 2", () => {
    expect(levelOf({ l1: none, l2: [1, 0, 0], l3: none, l4: [0, 1, 1], l5: none })).toBeNull();
  });

  it("names a level without its number", () => {
    expect(levelName("Level 4: Taking sides for good")).toBe("Taking sides for good");
    expect(levelName("Something else")).toBe("Something else");
  });

  it("has a coach's question for every level", () => {
    expect(Object.keys(CONFLICT_QUESTIONS)).toEqual(inst.dimensions.map((d) => d.id));
    for (const q of Object.values(CONFLICT_QUESTIONS)) expect(q).toMatch(/\?$/);
  });
});

describe("previousView", () => {
  const at = (id: string, date: string, name = "Release-date disagreement") =>
    conflictView(inst, {}, { id, date, name, createdAt: `${date}T18:00:00.000Z` });

  it("is the latest earlier view of the same situation", () => {
    const a = at("asmt_a", "2026-10-01");
    const other = at("asmt_o", "2026-10-10", "Office move");
    const b = at("asmt_b", "2026-10-20", "release-date  DISAGREEMENT");
    const c = at("asmt_c", "2026-11-01");
    const views = [a, other, b, c];
    expect(previousView(c, views)?.id).toBe("asmt_b");
    expect(previousView(b, views)?.id).toBe("asmt_a");
    expect(previousView(a, views)).toBeNull();
    expect(previousView(other, views)).toBeNull();
  });

  it("never compares an example with a real view", () => {
    const ex = at(exampleId("view"), "2026-10-01");
    const real = at("asmt_r", "2026-11-01");
    expect(previousView(real, [ex, real])).toBeNull();
    expect(previousView(ex, [ex, real])).toBeNull();
  });
});

describe("conflictTrendLine", () => {
  it("says Calming, Escalating or Steady since the earlier view's day", () => {
    expect(conflictTrendLine(2, 3, "2026-11-09")).toBe(
      "Calming: from level 3 to 2 since 9 Nov 2026."
    );
    expect(conflictTrendLine(4, 2, "2026-11-09")).toBe(
      "Escalating: from level 2 to 4 since 9 Nov 2026."
    );
    expect(conflictTrendLine(2, 2, "2026-11-09")).toBe("Steady at level 2 since 9 Nov 2026.");
  });

  it("words a view with no clear level", () => {
    expect(conflictTrendLine(null, 2, "2026-11-09")).toBe(
      "Calming: from level 2 to no clear level since 9 Nov 2026."
    );
    expect(conflictTrendLine(3, null, "2026-11-09")).toBe(
      "Escalating: from no clear level to level 3 since 9 Nov 2026."
    );
    expect(conflictTrendLine(null, null, "2026-11-09")).toBe(
      "Steady with no clear level since 9 Nov 2026."
    );
  });
});
