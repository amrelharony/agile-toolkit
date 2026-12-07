/**
 * workspace.org_team.delete takes the team's links and its Team Types load
 * checks with it, on both transports, as tool.team_topologies.remove_team
 * and the page's Remove do: a link left behind would still count toward the
 * map's cap on links. Other teams' links and rounds, and other tools'
 * rounds about the same id, stay.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/server-store", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/actions/server-store")>();
  return {
    ...actual,
    serverUpsertEntity: vi.fn(async () => {}),
    serverListEntities: vi.fn(async () => []),
    serverGetEntity: vi.fn(async () => null),
    serverDeleteEntity: vi.fn(async () => {}),
    serverBulkUpsertEntities: vi.fn(async () => {}),
  };
});

import * as serverStore from "@/lib/actions/server-store";
import { registry } from "@/lib/actions/registry";
import { makeContext } from "@/lib/actions/context";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  ASSESSMENT_ROUND_KIND,
  ORG_TEAM_KIND,
  TEAM_INTERACTION_KIND,
  type AssessmentRound,
  type TeamInteraction,
} from "@/lib/stores/workspace-types";
import "@/lib/actions/workspace";
import {
  ASSESSMENT_ROUND,
  ORG_TEAM,
  OTHER_ORG_TEAM,
  TEAM_INTERACTION,
} from "../stores/phase44-fixtures";

const listEntities = vi.mocked(serverStore.serverListEntities);
const deleteEntity = vi.mocked(serverStore.serverDeleteEntity);

const del = () => {
  const a = registry.get("workspace.org_team.delete");
  if (!a) throw new Error("missing workspace.org_team.delete");
  return a;
};

/** A third team, linked to neither of the fixtures' two. */
const THIRD = { ...OTHER_ORG_TEAM, id: "orgteam_3", name: "Search" };
/** A link between the other two teams: it stays. */
const OTHER_LINK: TeamInteraction = {
  ...TEAM_INTERACTION,
  id: "tint_2",
  from: "orgteam_2",
  to: "orgteam_3",
};
/** Payments' load check (Team Types): it goes with the team. */
const LOAD: AssessmentRound = {
  ...ASSESSMENT_ROUND,
  id: "asmt_load1",
  toolId: "team-topologies",
  subject: ORG_TEAM.id,
};
/** Another team's load check, and another tool's round naming the same id: both stay. */
const OTHER_LOAD: AssessmentRound = { ...LOAD, id: "asmt_load2", subject: THIRD.id };
const ELSEWHERE: AssessmentRound = { ...LOAD, id: "asmt_else", toolId: "team-assessments" };

beforeEach(() => {
  useWorkspaceStore.getState().resetWorkspace();
  listEntities.mockReset();
  listEntities.mockResolvedValue([]);
  deleteEntity.mockClear();
});

describe("workspace.org_team.delete", () => {
  it("says what goes with the team", () => {
    expect(del().description).toMatch(/every link it is in/);
    expect(del().description).toMatch(/Team Types load checks/);
  });

  it("removes the team's links and load checks in the tab, and nothing else", async () => {
    useWorkspaceStore.setState({
      orgTeams: [ORG_TEAM, OTHER_ORG_TEAM, THIRD],
      teamInteractions: [TEAM_INTERACTION, OTHER_LINK],
      assessmentRounds: [LOAD, OTHER_LOAD, ELSEWHERE],
    });
    await del().handler({ id: ORG_TEAM.id }, makeContext("u", "agent"));
    const s = useWorkspaceStore.getState();
    expect(s.orgTeams?.map((t) => t.id)).toEqual([OTHER_ORG_TEAM.id, THIRD.id]);
    expect(s.teamInteractions?.map((l) => l.id)).toEqual([OTHER_LINK.id]);
    expect(s.assessmentRounds?.map((r) => r.id)).toEqual([OTHER_LOAD.id, ELSEWHERE.id]);
  });

  it("deletes the same rows over MCP, the team last", async () => {
    listEntities.mockImplementation((async (_u: string, kind: string) =>
      kind === TEAM_INTERACTION_KIND
        ? [TEAM_INTERACTION, OTHER_LINK, null]
        : kind === ASSESSMENT_ROUND_KIND
          ? [LOAD, OTHER_LOAD, ELSEWHERE, null]
          : []) as never);
    await del().mcpHandler!({ id: ORG_TEAM.id }, makeContext("u", "mcp"));
    expect(deleteEntity.mock.calls).toEqual([
      ["u", TEAM_INTERACTION_KIND, TEAM_INTERACTION.id],
      ["u", ASSESSMENT_ROUND_KIND, LOAD.id],
      ["u", ORG_TEAM_KIND, ORG_TEAM.id],
    ]);
  });
});
