/**
 * Flow Games' next steps, through its lazy rule: a Flow board over a limit,
 * the active sprint over the same limits, a board with no limit, and more
 * stories in progress than people. Example rows never count, at most two
 * steps show, and malformed rows neither crash nor count.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { getNextStepRule, loadNextStepRule, type NextStep } from "@/lib/tools/next-steps";
import {
  emptyWorkspace,
  type KanbanBoard,
  type KanbanCard,
  type Sprint,
  type Story,
  type TeamMember,
  type Workspace,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

const AT = "2026-11-30T09:00:00.000Z";

const steps = (ws: Partial<Workspace>): NextStep[] => {
  const rule = getNextStepRule("flow-games")!;
  return rule.steps(rule.select({ ...emptyWorkspace, ...ws } as Workspace));
};

const card = (id: string, column: KanbanCard["column"]): KanbanCard => ({
  id,
  title: `Card ${id}`,
  column,
  class: "standard",
  createdAt: AT,
});
const board = (
  cards: KanbanCard[],
  limits: Partial<KanbanBoard["wipLimits"]> = {},
  id = "kanban:main"
): KanbanBoard => ({
  id,
  cards,
  wipLimits: { backlog: 0, ready: 5, in_progress: 3, review: 2, done: 0, ...limits },
});
const cards = (n: number, column: KanbanCard["column"], prefix = "c") =>
  Array.from({ length: n }, (_, i) => card(`${prefix}${i}`, column));

const sprint = (over: Partial<Sprint> = {}): Sprint => ({
  id: "sprint-12",
  name: "Sprint 12",
  startDate: "2026-11-24",
  endDate: "2026-12-07",
  pointsPlanned: 20,
  status: "active",
  ...over,
});
const story = (id: string, status: Story["status"], sprintId = "sprint-12"): Story => ({
  id,
  title: `Story ${id}`,
  status,
  sprintId,
});
const member = (id: string): TeamMember => ({ id, name: `Person ${id}` }) as TeamMember;

beforeAll(async () => {
  await loadNextStepRule("flow-games");
});

describe("flow-games next steps", () => {
  it("has none for an empty workspace, a board within its limits, or only examples", () => {
    expect(steps({})).toEqual([]);
    expect(steps({ kanbanBoards: [board(cards(3, "in_progress"))] })).toEqual([]);
    expect(
      steps({
        kanbanBoards: [board(cards(9, "in_progress"), {}, exampleId("board"))],
        sprints: [sprint({ id: exampleId("s") })],
        stories: Array.from({ length: 9 }, (_, i) => story(`s${i}`, "in_progress", exampleId("s"))),
        teamMembers: [member("a"), member("b")],
      })
    ).toEqual([]);
  });

  it("says when the Flow board is over a limit", () => {
    expect(steps({ kanbanBoards: [board(cards(5, "in_progress"))] })).toEqual([
      {
        id: "flow-games-over-limit",
        label: "Finish work before starting more",
        detail: "In progress holds 5 cards, limit 3.",
        href: "/kanban",
      },
    ]);
    expect(steps({ kanbanBoards: [board(cards(3, "review"))] })[0].detail).toBe(
      "Review holds 3 cards, limit 2."
    );
    // Example cards on a real board don't count.
    expect(
      steps({
        kanbanBoards: [board([...cards(3, "in_progress"), card(exampleId("x"), "in_progress")])],
      })
    ).toEqual([]);
  });

  it("otherwise says when the active sprint passes the board's limits", () => {
    const stories = Array.from({ length: 6 }, (_, i) => story(`s${i}`, "in_progress"));
    expect(steps({ kanbanBoards: [board([])], sprints: [sprint()], stories })).toEqual([
      {
        id: "flow-games-sprint-over-limit",
        label: "Finish work before starting more",
        detail: "6 stories are in progress in “Sprint 12”, limit 3.",
        href: "/kanban",
      },
    ]);
    // With no board, the Kanban page's own limits (3 and 2).
    expect(
      steps({
        sprints: [sprint()],
        stories: [story("a", "review"), story("b", "review"), story("c", "review")],
      })[0].detail
    ).toBe("3 stories are in review in “Sprint 12”, limit 2.");
    // A planned sprint, or stories of another sprint, don't count.
    expect(steps({ sprints: [sprint({ status: "planned" })], stories })).toEqual([]);
  });

  it("otherwise says when a board with work in progress has no limit", () => {
    expect(steps({ kanbanBoards: [board(cards(7, "in_progress"), { in_progress: 0 })] })).toEqual([
      {
        id: "flow-games-no-limit",
        label: "Set WIP limits on your Kanban board",
        detail: "In progress has no limit and holds 7 cards.",
        href: "/kanban",
      },
    ]);
    expect(steps({ kanbanBoards: [board([], { in_progress: 0 })] })).toEqual([]);
  });

  it("adds Flow Insights when more stories are in progress than people, two steps at most", () => {
    const stories = [
      ...Array.from({ length: 5 }, (_, i) => story(`p${i}`, "in_progress")),
      story("r1", "review"),
      story("r2", "review"),
    ];
    const team = [member("a"), member("b"), member("c"), member("d"), member(exampleId("e"))];
    const got = steps({
      kanbanBoards: [board(cards(4, "in_progress"))],
      sprints: [sprint()],
      stories,
      teamMembers: team,
    });
    expect(got.map((s) => s.id)).toEqual(["flow-games-over-limit", "flow-games-too-much-wip"]);
    expect(got[1]).toEqual({
      id: "flow-games-too-much-wip",
      label: "See how work flows in Flow Insights",
      detail: "7 stories are in progress for 4 people in “Sprint 12”.",
      href: "/flow-insights",
    });
    // One person on the team: no comparison.
    expect(
      steps({
        sprints: [sprint()],
        stories: [story("a", "in_progress")],
        teamMembers: [member("a")],
      })
    ).toEqual([]);
  });

  it("neither crashes on nor counts malformed rows", () => {
    expect(
      steps({
        kanbanBoards: [null, { id: 3 }, { id: "b", cards: "x", wipLimits: null }] as never,
        sprints: [null, { id: "s", status: "active" }] as never,
        stories: [null, { id: "x" }] as never,
        teamMembers: [null, {}] as never,
      })
    ).toEqual([]);
  });
});
