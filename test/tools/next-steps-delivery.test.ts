import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getNextStepRule, type CycleTimeNextStepPage } from "@/lib/tools/next-steps";
import type {
  FeatureFlag,
  KanbanCard,
  Release,
  RetroBoard,
  Sprint,
  Story,
  ValueStreamStage,
  Workspace,
} from "@/lib/stores/workspace-types";
import {
  HEALTH_DASHBOARD_ID,
  KANBAN_BOARD_ID,
  RELEASE_GATE_IDS,
} from "@/lib/stores/workspace-types";
import { blankRetroBoard } from "@/lib/retro/board";
import { retroFormats } from "@/lib/constants/retro-formats";

/**
 * Next steps for the Track delivery tools (Phase 5): each reads the
 * workspace and points somewhere real, ignores example rows, and stays
 * quiet when nothing applies.
 */

const steps = (toolId: string, ws: Partial<Workspace>) => {
  const rule = getNextStepRule(toolId);
  if (!rule) throw new Error(`no rule for ${toolId}`);
  return rule.steps(rule.select(ws as Workspace));
};
const ids = (toolId: string, ws: Partial<Workspace>) => steps(toolId, ws).map((s) => s.id);

// Monday 26 Oct 2026, mid-sprint.
const TODAY = "2026-10-26";

const sprint = (over: Partial<Sprint> = {}): Sprint => ({
  id: "s2",
  name: "Sprint 2",
  startDate: "2026-10-19",
  endDate: "2026-10-30",
  pointsPlanned: 20,
  status: "active",
  ...over,
});
const story = (id: string, over: Partial<Story> = {}): Story => ({
  id,
  title: id,
  status: "todo",
  points: 5,
  sprintId: "s2",
  ...over,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${TODAY}T09:00:00`));
});
afterEach(() => vi.useRealTimers());

describe("burndown and burnup", () => {
  it("ask for estimates when open stories have no points", () => {
    const ws = { sprints: [sprint()], stories: [story("a"), story("b", { points: undefined })] };
    expect(ids("burndown", ws)).toContain("burndown-unsized");
    expect(ids("burnup", ws)).toContain("burnup-unsized");
  });

  it("burndown: closes an ended sprint before anything else", () => {
    vi.setSystemTime(new Date("2026-11-03T09:00:00"));
    expect(ids("burndown", { sprints: [sprint()], stories: [story("a")] })[0]).toBe(
      "burndown-close"
    );
  });

  it("burnup: points at the goal when scope joined after day 0", () => {
    const joined = story("late", {
      sprintHistory: [{ sprintId: "s2", at: "2026-10-21T10:00:00.000Z", points: 5 }],
    });
    // Work began on day 1 (before that, joins are planning, not added scope).
    const started = story("a", {
      status: "in_progress",
      startedAt: "2026-10-20T10:00:00.000Z",
      statusHistory: [{ status: "in_progress", from: "todo", at: "2026-10-20T10:00:00.000Z" }],
    });
    const out = steps("burnup", { sprints: [sprint()], stories: [started, joined] });
    expect(out[0]).toMatchObject({ id: "burnup-scope-added", href: "/sprint-goal?sprint=s2" });
  });

  it("stay quiet without an open sprint, and ignore example sprints", () => {
    expect(ids("burndown", { sprints: [], stories: [] })).toEqual([]);
    expect(ids("burnup", { sprints: [sprint({ id: "example-s" })], stories: [] })).toEqual([]);
  });
});

describe("velocity and sprint metrics", () => {
  const done = (id: string, end: string, planned: number, completed?: number): Sprint =>
    sprint({
      id,
      name: id,
      startDate: "2026-09-01",
      endDate: end,
      pointsPlanned: planned,
      status: "completed",
      pointsCompleted: completed,
    });

  it("velocity: closes an ended sprint, then asks for missing points", () => {
    const out = ids("velocity", {
      sprints: [sprint({ endDate: "2026-10-23" }), done("s0", "2026-10-09", 20)],
    });
    expect(out).toEqual(["velocity-close", "velocity-missing-points"]);
  });

  it("velocity: takes two short sprints of the last three to the retro", () => {
    const out = ids("velocity", {
      sprints: [
        done("a", "2026-09-11", 20, 20),
        done("b", "2026-09-25", 20, 12),
        done("c", "2026-10-09", 20, 10),
      ],
    });
    expect(out).toEqual(["velocity-commitments"]);
  });

  it("sprint-metrics: counts finished sprints without points", () => {
    expect(
      steps("sprint-metrics", { sprints: [done("a", "2026-10-09", 20)], stories: [] })[0]
    ).toMatchObject({ id: "sprint-metrics-missing-points", href: "/velocity" });
  });
});

describe("cycle time and cumulative flow", () => {
  const card = (id: string, over: Partial<KanbanCard> = {}): KanbanCard => ({
    id,
    title: id,
    column: "done",
    class: "standard",
    createdAt: "2026-10-01T09:00:00.000Z",
    startedAt: "2026-10-05T09:00:00.000Z",
    completedAt: "2026-10-07T09:00:00.000Z",
    ...over,
  });
  const boards = (cards: KanbanCard[]) => [
    {
      id: KANBAN_BOARD_ID,
      cards,
      wipLimits: { backlog: 0, ready: 0, in_progress: 0, review: 0, done: 0 },
    },
  ];

  it("cycle-time: asks for finished work below five items", () => {
    expect(ids("cycle-time", { stories: [], kanbanBoards: boards([card("c1")]) })).toEqual([
      "cycle-time-move-work",
    ]);
  });

  it("cycle-time: flags work older than the P85 of finished work", () => {
    const finished = ["c1", "c2", "c3", "c4", "c5"].map((id) => card(id));
    const old = card("old", {
      column: "in_progress",
      startedAt: "2026-10-12T09:00:00.000Z",
      completedAt: undefined,
    });
    expect(ids("cycle-time", { stories: [], kanbanBoards: boards([...finished, old]) })).toEqual([
      "cycle-time-ageing",
    ]);
    expect(ids("cumulative-flow", { stories: [], kanbanBoards: boards(finished) })).toEqual([
      "cfd-cycle-time",
    ]);
  });

  // The items typed on the page, which it hands its next step (T018, S10).
  const typed = (days: number[]) =>
    days.map((d) => ({
      startDate: "2026-10-01",
      endDate: `2026-10-${String(d).padStart(2, "0")}`,
    }));
  const withTyped = (ws: Partial<Workspace>, page: CycleTimeNextStepPage) => {
    const rule = getNextStepRule("cycle-time")!;
    return rule.steps(rule.select(ws as Workspace), page);
  };

  it("cycle-time: five typed items are a spread, with no board work at all", () => {
    const empty = { stories: [], kanbanBoards: boards([]) };
    expect(withTyped(empty, { typed: typed([1, 2, 3, 4, 5]) })).toEqual([]);
  });

  it("cycle-time: typed items count toward the five, and the step says how many", () => {
    const out = withTyped(
      { stories: [], kanbanBoards: boards([card("c1")]) },
      // The third has no finish yet and the fourth finishes before it starts: neither counts.
      {
        typed: [
          ...typed([2, 3]),
          { startDate: "2026-10-01", endDate: "" },
          { startDate: "2026-10-05", endDate: "2026-10-02" },
        ],
      }
    );
    expect(out).toEqual([
      {
        id: "cycle-time-finish-more",
        label: "Finish 2 more items to see the spread",
        detail:
          "2 of the items you typed and 1 on your boards finished in the last 90 days; a spread needs 5. Type more from those days here, or move work to Done on the board.",
        href: "/kanban",
      },
    ]);
  });

  it("cycle-time: the step for typed items goes to the page's form while it shows, else the board", () => {
    const ws = { stories: [], kanbanBoards: boards([]) };
    const href = (form?: boolean) =>
      withTyped(ws, { typed: typed([2, 3]), form }).map((s) => [s.id, s.href]);
    expect(href(true)).toEqual([["cycle-time-finish-more", "/cycle-time#type-an-item"]]);
    // Beside the example the form is hidden: the board is the way to finish more.
    expect(href(false)).toEqual([["cycle-time-finish-more", "/kanban"]]);
    // Nothing typed: the board step, wherever the form is.
    expect(withTyped(ws, { typed: [], form: true }).map((s) => [s.id, s.href])).toEqual([
      ["cycle-time-move-work", "/kanban"],
    ]);
  });

  it("cycle-time: the P85 that flags ageing work counts the typed items", () => {
    // Started 15 Oct: 12 days old on 26 Oct. Five typed items of 31 days put the P85 past it.
    const wip = card("wip", {
      column: "in_progress",
      startedAt: "2026-10-15T09:00:00.000Z",
      completedAt: undefined,
    });
    const ws = { stories: [], kanbanBoards: boards([wip]) };
    const long = Array.from({ length: 5 }, () => ({
      startDate: "2026-09-01",
      endDate: "2026-10-01",
    }));
    expect(withTyped(ws, { typed: long })).toEqual([]);
    // Five typed items of 1 day: the same card is far older than the P85.
    expect(withTyped(ws, { typed: typed([1, 1, 1, 1, 1]) }).map((s) => s.id)).toEqual([
      "cycle-time-ageing",
    ]);
    // Without the page's items the board alone has nothing finished.
    expect(ids("cycle-time", ws)).toEqual(["cycle-time-move-work"]);
  });

  it("cycle-time: typed items count only when they finished in the days the page opens on", () => {
    const ws = { stories: [], kanbanBoards: boards([]) };
    // 90 days up to 26 Oct start on 29 Jul: the first is a day too old, the last not here yet.
    const items = ["2026-07-28", "2026-07-29", "2026-10-26", "2026-10-27"].map((endDate) => ({
      startDate: "2026-07-20",
      endDate,
    }));
    expect(withTyped(ws, { typed: items }).map((s) => s.label)).toEqual([
      "Finish 3 more items to see the spread",
    ]);
    // The team's own days, set on the Team Dashboard.
    const healthDashboards = [{ id: HEALTH_DASHBOARD_ID, cycleWindowDays: 180 }];
    const [step] = withTyped({ ...ws, healthDashboards }, { typed: items });
    expect(step.label).toBe("Finish 2 more items to see the spread");
    expect(step.detail).toContain("0 on your boards finished in the last 180 days");
  });

  it("cycle-time: reads the period on the page, not the one it opened on", () => {
    // Five typed in June and one card from the spring: all before the 90 days it opens on.
    const spring = card("c1", {
      startedAt: "2026-04-01T09:00:00.000Z",
      completedAt: "2026-04-03T09:00:00.000Z",
    });
    const wip = card("wip", {
      column: "in_progress",
      startedAt: "2026-10-12T09:00:00.000Z",
      completedAt: undefined,
    });
    const ws = { stories: [], kanbanBoards: boards([spring, wip]) };
    const june = Array.from({ length: 5 }, () => ({
      startDate: "2026-06-01",
      endDate: "2026-06-02",
    }));
    // Typed items the period leaves out still lead to the form, never only to the board.
    expect(withTyped(ws, { typed: june, form: true })).toEqual([
      {
        id: "cycle-time-finish-more",
        label: "Finish 5 more items to see the spread",
        detail:
          "0 of the items you typed and 0 on your boards finished in the last 90 days; a spread needs 5. Type more from those days here, or move work to Done on the board.",
        href: "/cycle-time#type-an-item",
      },
    ]);
    // "Any time" puts the spread on screen, so the step moves on to the ageing card.
    expect(withTyped(ws, { typed: june, form: true, period: "all" })).toEqual([
      expect.objectContaining({
        id: "cycle-time-ageing",
        detail: "It is already older than 85% of all finished work took (3 days).",
      }),
    ]);
    // The period on screen wins over the team's own days, and the text names it.
    const [step] = withTyped(ws, { typed: june.slice(0, 2), period: 180 });
    expect(step.detail).toMatch(
      /^2 of the items you typed and 0 on your boards finished in the last 180 days;/
    );
    const [any] = withTyped(ws, { typed: june.slice(0, 2), period: "all" });
    expect(any.detail).toBe(
      "2 of the items you typed and 1 on your boards finished; a spread needs 5. Type more here, or move work to Done on the board."
    );
  });
});

describe("value stream", () => {
  const stage = (
    id: string,
    processTime: number,
    leadTime: number,
    over: Partial<ValueStreamStage> = {}
  ): ValueStreamStage => ({
    id,
    name: id,
    processTime,
    leadTime,
    completeAccurate: 90,
    ...over,
  });

  it("takes the longest wait to the retro, then asks for a future state", () => {
    const out = steps("value-stream", {
      valueStreamStages: [stage("Build", 1, 2), stage("Code review", 0.5, 6.5)],
    });
    expect(out.map((s) => s.id)).toEqual(["value-stream-bottleneck", "value-stream-future"]);
    expect(out[0].label).toBe("Take the Code review wait to the retro");
  });
});

describe("release readiness and feature flags", () => {
  const release = (over: Partial<Release> = {}): Release => ({
    id: "r1",
    name: "v3.3",
    plannedDate: "2026-10-28",
    status: "planning",
    gates: {},
    ...over,
  });
  const readiness = (releases: Release[]) => [{ id: "releaseReadiness:current", releases }];

  it("takes a recent rollback to the retro and premortems a release due within a week", () => {
    const out = ids("release-readiness", {
      releaseReadinesses: readiness([
        release({
          id: "r0",
          name: "v3.2",
          status: "rolled_back",
          shippedDate: "2026-10-20",
          rolledBackAt: "2026-10-21",
        }),
        release(),
      ]),
      featureFlags: [],
    });
    expect(out).toEqual(["release-rollback-retro", "release-premortem"]);
  });

  it("premortems a release due within a week whose stories aren't done, gates or no gates", () => {
    const every = Object.fromEntries(RELEASE_GATE_IDS.map((id) => [id, true]));
    const due = (over: Partial<Release>, status: "done" | "in_progress") =>
      steps("release-readiness", {
        releaseReadinesses: readiness([release({ storyIds: ["s1", "s2"], ...over })]),
        stories: [story("s1", { status: "done" }), story("s2", { status })],
        featureFlags: [],
      }).map((s) => s.detail);
    // Every gate passed: it offered nothing with half the release unfinished.
    expect(due({ gates: every }, "in_progress")).toEqual([
      "It's planned for 2026-10-28 with 1 story not done.",
    ]);
    expect(due({ gates: every }, "done")).toEqual([]);
    expect(due({ gates: { ...every, sre_review: false } }, "in_progress")).toEqual([
      "It's planned for 2026-10-28 with 1 gate still open and 1 story not done.",
    ]);
  });

  it("stops asking about a rollback the retro has discussed, and knows one on its board", () => {
    const back = (id: string, name: string, rolledBackAt: string) =>
      release({ id, name, status: "rolled_back", shippedDate: "2026-10-14", rolledBackAt });
    const retro = (releaseId: string, over: Partial<RetroBoard>): RetroBoard => ({
      ...blankRetroBoard(retroFormats[0]),
      id: `retro-${releaseId}`,
      cards: [
        {
          id: `topic-${releaseId}`,
          columnKey: "start",
          text: "The rollback",
          votes: 0,
          groupedWith: null,
          isActionItem: false,
          assignee: "",
          discussing: false,
          sourceRef: { tool: "release-readiness", id: releaseId, doc: "releaseReadiness:current" },
        },
      ],
      ...over,
    });
    const ws = {
      releaseReadinesses: readiness([
        back("r0", "v3.2", "2026-10-21"),
        back("r9", "v3.1", "2026-10-16"),
      ]),
    };
    const rollback = (retroBoards: RetroBoard[]) =>
      steps("release-readiness", { ...ws, retroBoards })
        .filter((s) => s.id === "release-rollback-retro")
        .map((s) => [s.label, s.detail]);
    const send = "Send it as a retro topic from its card.";
    const v32 = "Talk about the v3.2 rollback at the retro";
    expect(rollback([])).toEqual([[v32, `It was rolled back on 2026-10-21. ${send}`]]);
    // On the current board it is still to be talked about, but sent already.
    expect(rollback([retro("r0", { id: "retro:current" })])).toEqual([
      [v32, "It was rolled back on 2026-10-21. It's on the current retro board as a topic."],
    ]);
    // Discussed: the rollback before it is next, then none.
    const held = retro("r0", { archivedAt: "2026-10-22T12:00:00.000Z" });
    expect(rollback([held])).toEqual([
      ["Talk about the v3.1 rollback at the retro", `It was rolled back on 2026-10-16. ${send}`],
    ]);
    const earlier = retro("r9", { archivedAt: "2026-10-22T12:00:00.000Z" });
    expect(rollback([held, earlier])).toEqual([]);
    // That retro was about the release's first rollback, not the one since.
    const before = retro("r0", { archivedAt: "2026-10-18T12:00:00.000Z" });
    expect(rollback([before])[0][0]).toBe(v32);
  });

  it("asks for the release notes of a release that shipped this fortnight with its stories linked", () => {
    const shipped = release({
      status: "shipped",
      shippedDate: "2026-10-20",
      storyIds: ["s1"],
    });
    const notes = steps("release-readiness", {
      releaseReadinesses: readiness([shipped]),
      stories: [story("s1", { status: "done", doneAt: "2026-10-19T12:00:00.000Z" })],
      featureFlags: [],
    });
    expect(notes.map((s) => s.id)).toEqual(["release-notes"]);
    expect(notes[0].label).toBe("Write the release notes for v3.3");
    // With notes saved, or with no stories linked, nothing is asked.
    const quiet = (r: Release) =>
      ids("release-readiness", {
        releaseReadinesses: readiness([r]),
        stories: [story("s1", { status: "done" })],
        featureFlags: [],
      });
    expect(
      quiet({ ...shipped, releaseNotes: { audience: "team", text: "Done", updatedAt: "" } })
    ).toEqual([]);
    expect(quiet({ ...shipped, storyIds: undefined })).toEqual([]);
  });

  it("flags: plans the removal of stale flags", () => {
    const flag: FeatureFlag = {
      id: "f1",
      name: "checkout_v2",
      status: "on",
      purpose: "rollout",
      createdAt: "2026-06-01",
      owner: "Sam",
    };
    expect(ids("feature-flag-tracker", { featureFlags: [flag] })).toEqual(["flags-stale"]);
    expect(ids("feature-flag-tracker", { featureFlags: [{ ...flag, id: "example-f" }] })).toEqual(
      []
    );
  });
});
