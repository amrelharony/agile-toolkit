/**
 * The confirm card of a Phase 2 or Phase 3 workspace delete names the record
 * as its page does (define-crud's confirmName), where it used to show the
 * question alone: its one argument is the id, which a card never shows. A
 * team says the links and load checks that go with it. An id the tab
 * doesn't store falls back to the card's own reading, which is empty; an
 * entity without confirmName gets no detail line of its own.
 */

import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { registry } from "@/lib/actions/registry";
import { defineCrudActions } from "@/lib/actions/define-crud";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import "@/lib/actions/workspace";
import {
  ASSESSMENT_ROUND,
  ORG_TEAM,
  OTHER_ORG_TEAM,
  TEAM_INTERACTION,
} from "../stores/phase44-fixtures";

const initial = useWorkspaceStore.getState();
afterEach(() => useWorkspaceStore.setState(initial, true));

/** The delete card's detail line for `id`, as the card asks it (null: the card's own reading). */
async function deleteLine(toolId: string, id: string): Promise<string | null | undefined> {
  const action = registry.get(`${toolId}.delete`);
  if (!action?.confirmDetail) throw new Error(`${toolId}.delete has no confirmDetail`);
  return action.confirmDetail(action.paramsSchema.parse({ id }));
}

const seed = (key: string, rows: readonly Record<string, unknown>[]) =>
  useWorkspaceStore.setState({ [key]: rows } as never);

/** [entity, store key, the stored record, the card's line]. */
const CASES: ReadonlyArray<readonly [string, string, Record<string, unknown>, string]> = [
  ["example_map", "exampleMaps", { title: "Coupon at checkout" }, "Story: “Coupon at checkout”"],
  ["bug_report", "bugReports", { title: "Login fails on Safari" }, "Bug: “Login fails on Safari”"],
  ["hill_chart", "hillCharts", { title: "Checkout v2" }, "Hill chart: “Checkout v2”"],
  [
    "test_session",
    "testSessions",
    { charter: { target: "checkout", toLearn: "where coupons fail" } },
    "Charter: “Look at checkout, to learn where coupon…”",
  ],
  [
    "meeting_note",
    "meetingNotes",
    { meeting: "Sprint review", date: "2026-12-08", text: "We agreed to ship." },
    "Meeting: “Sprint review” · Day: 8 Dec 2026",
  ],
  [
    "meeting_note",
    "meetingNotes",
    { date: "2026-12-08", text: "We agreed to ship." },
    "Notes: “We agreed to ship.” · Day: 8 Dec 2026",
  ],
  ["product_canvas", "productCanvases", { title: "Launch notes" }, "Canvas: “Launch notes”"],
  ["strategy_map", "strategyMaps", { title: "Grow revenue" }, "Tree: “Grow revenue”"],
  ["persona", "personas", { name: "Busy Brenda" }, "Persona: “Busy Brenda”"],
  [
    "product_metric",
    "productMetrics",
    { name: "Weekly active teams" },
    "Metric: “Weekly active teams”",
  ],
  ["ab_test", "abTests", { name: "Green button" }, "Test: “Green button”"],
  [
    "ebm_board",
    "ebmBoards",
    { strategicGoal: "Be the default retro tool", reviews: [{}, {}] },
    "Strategic goal: “Be the default retro tool” · 2 reviews",
  ],
  ["ebm_board", "ebmBoards", { reviews: [{}] }, "1 review"],
  [
    "workflow_definition",
    "workflowDefinitions",
    { workItem: "A user story" },
    "Work item: “A user story”",
  ],
  ["improvement", "improvements", { title: "Faster reviews" }, "Improvement: “Faster reviews”"],
  ["kickoff", "kickoffs", { title: "Payments v2" }, "Kickoff: “Payments v2”"],
  ["team_time_person", "teamTimePeople", { name: "Ana" }, "Person: “Ana”"],
  ["team_time_poll", "teamTimePolls", { title: "Planning time" }, "Poll: “Planning time”"],
  ["team_time_rotation", "teamTimeRotations", { meeting: "Daily Scrum" }, "Meeting: “Daily Scrum”"],
  [
    "assessment_round",
    "assessmentRounds",
    { name: "Payments team check", date: "2026-11-27" },
    "Round: “Payments team check” · Taken: 27 Nov 2026",
  ],
  [
    "quiz_bank",
    "quizBanks",
    { title: "Scrum basics", questions: [{}, {}, {}] },
    "Quiz: “Scrum basics” · 3 questions",
  ],
  ["scrum_pattern_log", "scrumPatternLogs", { marks: [{}, {}] }, "2 marked patterns"],
  [
    "quiz_run",
    "quizRuns",
    { title: "Scrum basics", day: "2026-12-04" },
    "Quiz: “Scrum basics” · Played: 4 Dec 2026",
  ],
  [
    "sm_audit",
    "smAudits",
    { day: "2026-12-01", lines: [{}, {}] },
    "Audit of 1 Dec 2026 · 2 answers",
  ],
  ["sm_growth_step", "smGrowthSteps", { text: "Run a retro alone" }, "Step: “Run a retro alone”"],
  [
    "training_plan",
    "trainingPlans",
    { title: "Scrum for new hires" },
    "Plan: “Scrum for new hires”",
  ],
  [
    "practice_community",
    "practiceCommunities",
    { name: "Testers' guild" },
    "Community: “Testers' guild”",
  ],
  [
    "community_session",
    "communitySessions",
    { title: "Contract tests", date: "2026-12-03" },
    "Session: “Contract tests” · Met: 3 Dec 2026",
  ],
  ["hiring_plan", "hiringPlans", { role: "Scrum Master" }, "Role: “Scrum Master”"],
  ["delegation_board", "delegationBoards", { title: "Platform team" }, "Board: “Platform team”"],
  ["team_value_set", "teamValueSets", { title: "How we work" }, "Values: “How we work”"],
  [
    "workshop_run",
    "workshopRuns",
    { title: "1-2-4-All on onboarding" },
    "Run: “1-2-4-All on onboarding”",
  ],
  ["open_space_event", "openSpaceEvents", { title: "Team day" }, "Event: “Team day”"],
  ["product_game", "productGames", { title: "Grow the tree" }, "Game: “Grow the tree”"],
  ["reteaming", "reteamings", { title: "Split Payments" }, "Reteaming: “Split Payments”"],
  ["meddlers_game", "meddlersGames", { title: "Next year's teams" }, "Game: “Next year's teams”"],
  [
    "multi_team_refinement",
    "multiTeamRefinements",
    { title: "Checkout epic", date: "2026-12-09" },
    "Session: “Checkout epic” · Day: 9 Dec 2026",
  ],
];

describe("a Phase 2 or Phase 3 workspace delete names the record on its confirm card", () => {
  it.each(CASES)("%s", async (entity, key, record, line) => {
    seed(key, [{ id: "row_1", ...record }]);
    expect(await deleteLine(`workspace.${entity}`, "row_1")).toBe(line);
    // An id the tab doesn't store: the card's own reading (which has nothing to show).
    expect(await deleteLine(`workspace.${entity}`, "row_2")).toBeNull();
  });

  it("names nothing for a record with no words to name it by", async () => {
    seed("ebmBoards", [{ id: "row_1", reviews: [] }]);
    expect(await deleteLine("workspace.ebm_board", "row_1")).toBeNull();
    seed("scrumPatternLogs", [{ id: "row_1", marks: [] }]);
    expect(await deleteLine("workspace.scrum_pattern_log", "row_1")).toBeNull();
  });

  it("says a team's links and load checks go with it, as remove takes them", async () => {
    useWorkspaceStore.setState({
      orgTeams: [ORG_TEAM, OTHER_ORG_TEAM],
      teamInteractions: [TEAM_INTERACTION],
      assessmentRounds: [ASSESSMENT_ROUND],
    });
    expect(await deleteLine("workspace.org_team", ORG_TEAM.id)).toBe(
      "Team: “Payments” · Also removes its 1 link and 1 load check"
    );
    useWorkspaceStore.setState({ teamInteractions: [], assessmentRounds: [] });
    expect(await deleteLine("workspace.org_team", ORG_TEAM.id)).toBe("Team: “Payments”");
  });

  it("names a link by its two teams, never their ids", async () => {
    useWorkspaceStore.setState({
      orgTeams: [ORG_TEAM, OTHER_ORG_TEAM],
      teamInteractions: [TEAM_INTERACTION],
    });
    const line = await deleteLine("workspace.team_interaction", TEAM_INTERACTION.id);
    expect(line).toBe("“Platform” → “Payments”, facilitating");
    // A team gone from the map: the card's own reading.
    useWorkspaceStore.setState({ orgTeams: [ORG_TEAM] });
    expect(await deleteLine("workspace.team_interaction", TEAM_INTERACTION.id)).toBeNull();
  });
});

describe("define-crud's confirmName", () => {
  it("gives a delete no detail line of its own without it", () => {
    defineCrudActions<{ id: string; name: string }>({
      toolId: "__test.unnamed",
      entityName: "unnamed thing",
      schema: z.object({ id: z.string(), name: z.string() }),
      selectAll: () => [{ id: "a", name: "A" }],
      upsert: () => {},
      remove: () => {},
    });
    expect(registry.get("__test.unnamed.delete")?.confirmDetail).toBeUndefined();
  });
});
