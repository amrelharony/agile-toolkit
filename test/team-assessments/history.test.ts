// @vitest-environment node
/**
 * Team Assessments' history names as its P3.1b parts log them
 * (lib/team-assessments/history): every name of the catalog, with the
 * catalog's own values, plus ROUND_PAIRED and CONFLICT_VIEW_SAVED, which
 * reach the hot catalog at landing. Once the catalog holds them, both
 * must agree; neither is a milestone.
 */

import { describe, expect, it } from "vitest";
import {
  TEAM_ASSESSMENTS_ACTIONS as CATALOG,
  isMilestoneAction,
} from "@/lib/history/event-actions";
import { TEAM_ASSESSMENTS_ACTIONS } from "@/lib/team-assessments/history";

describe("Team Assessments' history names (P3.1b)", () => {
  it("keeps every catalog name with the catalog's value", () => {
    for (const [key, value] of Object.entries(CATALOG)) {
      expect((TEAM_ASSESSMENTS_ACTIONS as Record<string, string>)[key], key).toBe(value);
    }
  });

  it("adds the pair and the coach's own view, snake case, never milestones", () => {
    expect(TEAM_ASSESSMENTS_ACTIONS.ROUND_PAIRED).toBe("round_paired");
    expect(TEAM_ASSESSMENTS_ACTIONS.CONFLICT_VIEW_SAVED).toBe("conflict_view_saved");
    const catalog = CATALOG as Record<string, string>;
    for (const key of ["ROUND_PAIRED", "CONFLICT_VIEW_SAVED"] as const) {
      if (catalog[key] !== undefined) expect(catalog[key]).toBe(TEAM_ASSESSMENTS_ACTIONS[key]);
      expect(isMilestoneAction("team-assessments", TEAM_ASSESSMENTS_ACTIONS[key])).toBe(false);
    }
  });
});
