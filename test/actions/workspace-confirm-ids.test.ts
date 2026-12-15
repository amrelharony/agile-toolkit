/**
 * Two Phase 3 workspace writes whose fields hold ids the card's own reading
 * can't hide name what the ids point at on their confirm card:
 *
 *  - team values (workspace.team_value_set) name their values as the page
 *    does, a deck card's title or the team's own value's name, never "own-1";
 *  - an assessment round names the team a Team Types round is about by its
 *    name on the team map, never its id.
 *
 * Each falls back to the fields read one by one where the write is refused.
 */

import { afterEach, describe, expect, it } from "vitest";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { TeamValueSet } from "@/lib/stores/workspace-types";
import "@/lib/actions/workspace";
import { ASSESSMENT_ROUND, ORG_TEAM, OTHER_ORG_TEAM } from "../stores/phase44-fixtures";

/** A Team Types load check about Payments: a round the schema takes. */
const LOAD_CHECK = {
  ...ASSESSMENT_ROUND,
  instrumentId: "team-load",
  version: 1,
  counts: {},
};

const initial = useWorkspaceStore.getState();
afterEach(() => useWorkspaceStore.setState(initial, true));

/** The card's own line for `id` (create or update) with `params`; null falls back. */
async function lineOf(id: string, params: Record<string, unknown>) {
  const action = registry.get(id);
  if (!action?.confirmDetail) throw new Error(`${id} has no confirmDetail`);
  return action.confirmDetail(action.paramsSchema.parse(params));
}

const AT = "2026-12-01T09:00:00.000Z";
const VALUES: TeamValueSet = {
  id: "tvs_1",
  title: "How we work",
  date: "2026-12-01",
  shortlist: ["openness", "courage", "focus", "own-1"],
  agreed: ["openness"],
  custom: [{ id: "own-1", name: "Ship small" }],
  createdAt: AT,
  updatedAt: AT,
};

describe("team values on the confirm card", () => {
  it("names the values by the deck's titles and the team's own names, never their ids", async () => {
    useWorkspaceStore.setState({ teamValueSets: [VALUES] });
    const agreed = await lineOf("workspace.team_value_set.update", {
      id: "tvs_1",
      patch: { agreed: ["courage", "own-1", "openness"] },
    });
    expect(agreed).toBe("Values: “How we work” · Agreed: “Courage”, “Ship small” and 1 more");
    expect(agreed).not.toContain("own-1");
    expect(
      await lineOf("workspace.team_value_set.update", { id: "tvs_1", patch: { agreed: [] } })
    ).toBe("Values: “How we work” · Clears the agreed values");
    const created = await lineOf("workspace.team_value_set.create", {
      entity: { ...VALUES, id: "tvs_2", title: "Platform values", agreed: [] },
    });
    expect(created).toBe(
      "Title: “Platform values” · Shortlist: “Openness”, “Courage” and 2 more · Own values: “Ship small” · 1 more"
    );
  });

  it("falls back where the write is refused", async () => {
    useWorkspaceStore.setState({ teamValueSets: [VALUES] });
    // Agreed values must be on the shortlist: the write is refused.
    expect(
      await lineOf("workspace.team_value_set.update", { id: "tvs_1", patch: { agreed: ["trust"] } })
    ).toBeNull();
    // No such set stored: define-crud falls back before asking.
    expect(
      await lineOf("workspace.team_value_set.update", { id: "tvs_9", patch: { agreed: [] } })
    ).toBeNull();
  });
});

describe("an assessment round on the confirm card", () => {
  it("names the team a Team Types round is about, never its id", async () => {
    useWorkspaceStore.setState({
      orgTeams: [ORG_TEAM, OTHER_ORG_TEAM],
      assessmentRounds: [LOAD_CHECK],
    });
    expect(
      await lineOf("workspace.assessment_round.update", {
        id: LOAD_CHECK.id,
        patch: { subject: OTHER_ORG_TEAM.id },
      })
    ).toBe("Round: “Payments team check” · Team: “Platform”");
    expect(
      await lineOf("workspace.assessment_round.update", {
        id: LOAD_CHECK.id,
        patch: { subject: "orgteam_9", date: "2026-11-30" },
      })
    ).toBe("Round: “Payments team check” · A team not on the team map · Taken: 30 Nov 2026");
  });

  it("leaves a round with no team named to the card's own reading", async () => {
    useWorkspaceStore.setState({ assessmentRounds: [ASSESSMENT_ROUND] });
    expect(
      await lineOf("workspace.assessment_round.update", {
        id: LOAD_CHECK.id,
        patch: { name: "Payments, December" },
      })
    ).toBeNull();
    // A day in the future: the schema refuses the merged round.
    expect(
      await lineOf("workspace.assessment_round.update", {
        id: LOAD_CHECK.id,
        patch: { subject: ORG_TEAM.id, date: "2999-01-01" },
      })
    ).toBeNull();
  });
});
