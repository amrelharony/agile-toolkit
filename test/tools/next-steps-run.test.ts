import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getNextStepRule, loadAllNextStepRules } from "@/lib/tools/next-steps";
import type {
  Impediment,
  KanbanCard,
  ParkingLotItem,
  RetroBoard,
  Sprint,
  SprintReview,
  Story,
  Workspace,
} from "@/lib/stores/workspace-types";
import { blankReview } from "@/lib/sprints/review-doc";
import { blankRetroBoard } from "@/lib/retro/board";
import { retroFormats } from "@/lib/constants/retro-formats";

/**
 * Next steps for the Run-the-sprint tools (Phase 3): each reads the
 * workspace and points somewhere real, ignores example rows, and stays
 * quiet when nothing applies.
 */

// The tools plan's phase 1 rules load their models on demand (lazyRule).
beforeAll(loadAllNextStepRules);

const steps = (toolId: string, ws: Partial<Workspace>) => {
  const rule = getNextStepRule(toolId);
  if (!rule) throw new Error(`no rule for ${toolId}`);
  return rule.steps(rule.select(ws as Workspace));
};
const ids = (toolId: string, ws: Partial<Workspace>) => steps(toolId, ws).map((s) => s.id);

const sprint = (over: Partial<Sprint> = {}): Sprint => ({
  id: "s2",
  name: "Sprint 2",
  startDate: "2026-10-19",
  endDate: "2026-10-30",
  pointsPlanned: 20,
  status: "active",
  ...over,
});
const story = (over: Partial<Story> = {}): Story => ({
  id: "st",
  title: "Story",
  status: "todo",
  points: 3,
  sprintId: "s2",
  ...over,
});
const imp = (over: Partial<Impediment> = {}): Impediment => ({
  id: "i",
  title: "Build server down",
  severity: "high",
  raisedAt: "2026-10-20",
  ...over,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-24T09:00:00"));
});
afterEach(() => vi.useRealTimers());

describe("kanban", () => {
  it("asks for stories when the active sprint's board is empty", () => {
    expect(ids("kanban", { sprints: [sprint()], stories: [] })).toEqual(["kanban-plan"]);
  });

  it("points blocked stories at the Daily Scrum and a finished board at the review", () => {
    // The team has a Definition of Done, so done stories don't ask for one.
    const definitionsOfDone = [
      {
        id: "definitionOfDone:current",
        items: [{ id: "d1", label: "Tests pass", category: "testing" as const, required: true }],
        history: [],
      },
    ];
    expect(
      ids("kanban", {
        sprints: [sprint()],
        stories: [story({ id: "a", blocked: true }), story({ id: "b", status: "done" })],
        definitionsOfDone,
      })
    ).toEqual(["kanban-blocked"]);
    const done = steps("kanban", {
      sprints: [sprint()],
      stories: [story({ id: "a", status: "done" }), story({ id: "b", status: "done" })],
      definitionsOfDone,
    });
    expect(done.map((s) => [s.id, s.href])).toEqual([
      ["kanban-review", "/sprint-review?sprint=s2"],
    ]);
    expect(done[0].detail).toBe("All 2 stories on the board are done.");
  });

  it("doesn't ask for a review that is already written, and words one story as one", () => {
    const definitionsOfDone = [
      {
        id: "definitionOfDone:current",
        items: [{ id: "d1", label: "Tests pass", category: "testing" as const, required: true }],
        history: [],
      },
    ];
    const ws = { sprints: [sprint()], stories: [story({ status: "done" })], definitionsOfDone };
    const [step] = steps("kanban", { ...ws, sprintReviews: [blankReview(sprint())] });
    expect(step).toMatchObject({
      id: "kanban-review",
      detail: "The one story on the board is done.",
    });
    const review: SprintReview = {
      ...blankReview(sprint()),
      feedbackItems: [{ id: "f", stakeholder: "Dana", feedback: "Nice", category: "positive" }],
    };
    expect(ids("kanban", { ...ws, sprintReviews: [review] })).toEqual([]);
  });

  it("stays quiet without an active sprint or Flow board cards", () => {
    expect(ids("kanban", { sprints: [sprint({ status: "planned" })], stories: [] })).toEqual([]);
  });

  it("without a sprint, reads the Flow board: blocked cards, then cycle time", () => {
    const card = (id: string, over: Partial<KanbanCard> = {}): KanbanCard => ({
      id,
      title: id,
      column: "done",
      class: "standard",
      createdAt: "2026-10-01",
      startedAt: "2026-10-01",
      completedAt: "2026-10-04",
      ...over,
    });
    const board = (cards: KanbanCard[]) => ({
      sprints: [],
      stories: [],
      kanbanBoards: [
        {
          id: "kanban:current",
          cards,
          wipLimits: { backlog: 0, ready: 5, in_progress: 3, review: 2, done: 0 },
        },
      ],
    });
    const done = ["a", "b", "c", "d", "e"].map((id) => card(id));
    expect(
      ids("kanban", board([...done, card("x", { column: "in_progress", blocked: true })]))
    ).toEqual(["kanban-flow-blocked", "kanban-cycle-time"]);
    expect(ids("kanban", board(done.slice(0, 4)))).toEqual([]);

    // One logged as an impediment from the card is raised already, until that
    // impediment is resolved or gone.
    const logged = (targetId: string) =>
      card(targetId, {
        column: "in_progress",
        blocked: true,
        blockLog: [
          { from: "2026-10-05T09:00:00.000Z", to: "2026-10-06T09:00:00.000Z" },
          {
            from: "2026-10-20T09:00:00.000Z",
            sentTo: [{ route: "impediment", targetId, at: "2026-10-20T09:05:00.000Z" }],
          },
        ],
      });
    const impediments = [
      imp({ id: "open" }),
      imp({ id: "escalated", escalatedAt: "2026-10-21" }),
      imp({ id: "resolved", resolvedAt: "2026-10-22" }),
    ];
    expect(ids("kanban", { ...board([logged("open"), logged("escalated")]), impediments })).toEqual(
      []
    );
    const [step] = steps("kanban", {
      ...board([logged("open"), logged("resolved"), logged("deleted")]),
      impediments,
    });
    expect(step.detail).toBe(
      "2 blocked cards on the Flow board have no impediment. Raise what the team can't unblock itself."
    );
  });
});

describe("sprint (cockpit)", () => {
  it("chases overdue impediments of the sprint window, not older ones", () => {
    const out = steps("sprint", {
      sprints: [sprint()],
      impediments: [
        imp({ id: "a", dueDate: "2026-10-22" }),
        imp({ id: "b", raisedAt: "2026-09-01", resolvedAt: "2026-09-10", dueDate: "2026-09-05" }),
        imp({ id: "example-c", dueDate: "2026-10-22" }),
      ],
      sprintReviews: [],
    });
    expect(out.map((s) => s.id)).toEqual(["cockpit-impediments"]);
    expect(out[0].detail).toBe("1 impediment in Sprint 2's way is past due.");
  });

  it("points blocked stories at the board", () => {
    expect(
      ids("sprint", {
        sprints: [sprint()],
        stories: [story({ blocked: true })],
        impediments: [],
        sprintReviews: [],
      })
    ).toEqual(["cockpit-blocked"]);
  });

  it("offers the timer's agenda when a ceremony starts within the hour", () => {
    // Monday 26 Oct at 09:00; the default Daily Scrum is at 09:30.
    vi.setSystemTime(new Date("2026-10-26T09:00:00"));
    const [step] = steps("sprint", {
      sprints: [sprint()],
      stories: [],
      impediments: [],
      sprintReviews: [],
      ceremonyCadences: [],
    });
    expect(step).toMatchObject({
      id: "cockpit-timer",
      label: "Time the Daily Scrum with its agenda",
      href: "/ceremony-timer?agenda=daily",
    });
  });

  it("asks for the review once the sprint has ended and its review is empty", () => {
    const ended = sprint({ endDate: "2026-10-23" });
    expect(ids("sprint", { sprints: [ended], impediments: [], sprintReviews: [] })).toEqual([
      "cockpit-review",
    ]);
    const review: SprintReview = {
      ...blankReview(ended),
      feedbackItems: [{ id: "f", stakeholder: "Dana", feedback: "Nice", category: "positive" }],
    };
    expect(ids("sprint", { sprints: [ended], impediments: [], sprintReviews: [review] })).toEqual(
      []
    );
  });
});

describe("standup and async standup", () => {
  it("share one rule: open standup blockers, then the sprint board", () => {
    const ws = {
      impediments: [
        imp({ id: "a", sourceRef: { tool: "standup", id: "e1" } }),
        imp({ id: "b", sourceRef: { tool: "async-standup", id: "e2" }, resolvedAt: "2026-10-22" }),
      ],
      sprints: [sprint()],
      stories: [story()],
    };
    expect(ids("standup", ws)).toEqual(["standup-impediments", "standup-owners", "standup-board"]);
    expect(steps("async-standup", ws)).toEqual(steps("standup", ws));
    expect(steps("standup", ws)[2].href).toBe("/kanban?sprint=s2");
    // Owned stories come up in someone's turn: no owners step.
    expect(ids("standup", { ...ws, stories: [story({ owner: "Alice" })] })).toEqual([
      "standup-impediments",
      "standup-board",
    ]);
  });
});

describe("impediments", () => {
  it("sends overdue or two-week-old impediments to the retro", () => {
    expect(steps("impediments", { impediments: [imp({ dueDate: "2026-10-21" })] })[0].detail).toBe(
      "1 impediment is past due. Ask the team what keeps it in place."
    );
    expect(steps("impediments", { impediments: [imp({ raisedAt: "2026-10-01" })] })[0].detail).toBe(
      "1 impediment is open for two weeks or more."
    );
    expect(ids("impediments", { impediments: [imp()] })).toEqual([]);
    expect(ids("impediments", { impediments: [imp({ escalatedAt: "2026-10-21" })] })).toEqual([
      "impediments-sos",
    ]);
    expect(
      ids("impediments", {
        impediments: [imp({ raisedAt: "2026-10-01", resolvedAt: "2026-10-02" })],
      })
    ).toEqual([]);
  });
});

describe("ceremony-timer", () => {
  it("points at the next ceremony's tool", () => {
    const [step] = steps("ceremony-timer", { sprints: [sprint()], ceremonyCadences: [] });
    // Saturday 24 Oct at 09:00, default cadence: the next one is Monday's Daily Scrum.
    expect(step).toMatchObject({
      id: "timer-next-ceremony",
      label: "Get ready for the Daily Scrum",
      href: "/standup?sprint=s2",
    });
  });
});

describe("sprint-review", () => {
  it("asks whether the goal was met before the retro, until it's answered", () => {
    const s1 = sprint({ id: "s1", name: "Sprint 1", status: "completed", endDate: "2026-10-16" });
    const review: SprintReview = {
      ...blankReview(s1),
      feedbackItems: [{ id: "f", stakeholder: "Dana", feedback: "Nice", category: "positive" }],
    };
    const goal = {
      id: "sprint-goal:sprint:s1",
      sprintId: "s1",
      businessObjective: "",
      goal: "Customers can pay by card",
      criteria: [],
      keyResults: [],
    };
    const ws = { sprints: [s1], sprintReviews: [review], stories: [], sprintGoals: [goal] };
    const [first] = steps("sprint-review", ws);
    expect(first).toMatchObject({
      id: "review-goal-met",
      label: "Answer “Did we meet the sprint goal?” for Sprint 1",
      href: "/sprint-goal?sprint=s1",
    });
    const answered = { ...goal, outcome: { met: "met" as const, decidedAt: "2026-10-16" } };
    const [retro, ...rest] = steps("sprint-review", { ...ws, sprintGoals: [answered] });
    expect(retro.id).toBe("review-retro");
    expect(rest).toEqual([]);
    // One note is no sign that the review is over, so it doesn't say that it is.
    expect(retro.detail).toMatch(/^Once the review is over, /);
  });

  it("stops asking for the retro once that sprint's retro was held", () => {
    const s1 = sprint({ id: "s1", name: "Sprint 1", status: "completed", endDate: "2026-10-16" });
    const review: SprintReview = {
      ...blankReview(s1),
      feedbackItems: [{ id: "f", stakeholder: "Dana", feedback: "Nice", category: "positive" }],
    };
    const retro = (over: Partial<RetroBoard>): RetroBoard => ({
      ...blankRetroBoard(retroFormats[0]),
      id: "retro-1",
      cards: [
        {
          id: "c",
          columnKey: "start",
          text: "Pairing",
          votes: 0,
          groupedWith: null,
          isActionItem: false,
          assignee: "",
          discussing: false,
        },
      ],
      ...over,
    });
    const ws = { sprints: [s1, sprint()], sprintReviews: [review], stories: [] };
    const held = retro({ sprintId: "s1", archivedAt: "2026-10-16T15:00:00.000Z" });
    expect(ids("sprint-review", { ...ws, retroBoards: [held] })).toEqual([]);
    // Another sprint's retro, or this one's board still open, isn't it.
    const other = retro({ sprintId: "s0", archivedAt: "2026-10-02T15:00:00.000Z" });
    const open = retro({ id: "retro:current", sprintId: "s1" });
    expect(ids("sprint-review", { ...ws, retroBoards: [other, open] })).toEqual(["review-retro"]);
  });

  it("leads to the retro once a review has content, and to refinement for its stories", () => {
    const s1 = sprint({ id: "s1", name: "Sprint 1", status: "completed", endDate: "2026-10-16" });
    const review: SprintReview = {
      ...blankReview(s1),
      feedbackItems: [
        { id: "f", stakeholder: "Dana", feedback: "Add refunds", category: "suggestion" },
      ],
    };
    const out = steps("sprint-review", {
      sprints: [s1, sprint()],
      sprintReviews: [review],
      stories: [
        story({
          id: "x",
          sprintId: undefined,
          status: "backlog",
          sourceRef: { tool: "sprint-review", id: "f" },
        }),
      ],
    });
    expect(out.map((s) => s.id)).toEqual(["review-retro", "review-refine"]);
    expect(out[0].label).toBe("Hold the retrospective for Sprint 1");
    expect(ids("sprint-review", { sprints: [s1], sprintReviews: [], stories: [] })).toEqual([]);
  });
});

describe("interrupt-buffer (tools plan phase 1)", () => {
  it("sends a sprint over its buffer to the cockpit", () => {
    const out = steps("interrupt-buffer", {
      sprints: [sprint({ interruptBuffer: { points: 2 } })],
      interruptItems: [
        {
          id: "i1",
          sprintId: "s2",
          title: "Login broken",
          kind: "bug",
          size: 3,
          emergency: false,
          loggedAt: "2026-10-20T09:00:00.000Z",
        },
      ],
    });
    expect(out.map((s) => s.id)).toEqual(["interrupt-buffer-over"]);
    expect(out[0].href).toBe("/sprint?sprint=s2");
  });

  it("stays quiet within the buffer", () => {
    expect(
      ids("interrupt-buffer", {
        sprints: [sprint({ interruptBuffer: { points: 8 } })],
        interruptItems: [],
      })
    ).toEqual([]);
  });
});

describe("picker (tools plan phase 1)", () => {
  const team = [{ id: "m1", name: "Sam" }];

  it("asks for the team while the roster is empty or only the example", () => {
    expect(ids("picker", { teamMembers: [] })).toEqual(["picker-team"]);
    expect(ids("picker", { teamMembers: [{ id: "example-m1", name: "Sam" }] })).toEqual([
      "picker-team",
    ]);
    expect(ids("picker", { teamMembers: team })).toEqual([]);
  });

  it("leads on to a ceremony starting within the hour", () => {
    // Monday 26 Oct at 09:00; the default Daily Scrum is at 09:30.
    vi.setSystemTime(new Date("2026-10-26T09:00:00"));
    expect(
      steps("picker", { teamMembers: team, sprints: [sprint()], ceremonyCadences: [] })[0]
    ).toMatchObject({
      id: "picker-ceremony",
      label: "Go on to the Daily Scrum",
      href: "/standup?sprint=s2",
    });
    vi.setSystemTime(new Date("2026-10-24T09:00:00"));
    expect(ids("picker", { teamMembers: team, sprints: [sprint()], ceremonyCadences: [] })).toEqual(
      []
    );
  });
});

describe("quick-vote", () => {
  it("leads a proposed decision to the Decision Log and a vote's topic to the retro", () => {
    const out = steps("quick-vote", {
      decisions: [
        {
          id: "d1",
          title: "Thursday demos? Most picked: Thumbs up (4)",
          decision: "",
          status: "proposed",
          sourceRef: { tool: "quick-vote", id: "qvr-1" },
        } as never,
      ],
      retroBoards: [
        {
          id: "retro:current",
          cards: [
            {
              id: "c1",
              text: "Worth it? Average 2.1 of 4",
              isActionItem: false,
              sourceRef: { tool: "quick-vote", id: "qvr-2" },
            },
            {
              id: "example-c2",
              text: "Example",
              isActionItem: false,
              sourceRef: { tool: "quick-vote", id: "x" },
            },
          ],
        } as never,
      ],
    });
    expect(out.map((s) => [s.id, s.href])).toEqual([
      ["quick-vote-decide", "/decision-log?id=d1"],
      ["quick-vote-retro", "/retro"],
    ]);
    expect(out[0].label).toBe(
      "Record the decision on “Thursday demos? Most picked: Thumbs up (4)”"
    );
    expect(out[1].detail).toBe("1 vote result is on the retro board.");
  });

  it("stays quiet with nothing sent, or once the decision is made", () => {
    expect(ids("quick-vote", { decisions: [], retroBoards: [] })).toEqual([]);
    expect(
      ids("quick-vote", {
        decisions: [
          {
            id: "d1",
            title: "X",
            decision: "Go",
            status: "accepted",
            sourceRef: { tool: "quick-vote", id: "q" },
          } as never,
        ],
      })
    ).toEqual([]);
  });
});

describe("audience-wall", () => {
  const fromWall = (id: string): Story =>
    story({
      id,
      sprintId: undefined,
      status: "backlog",
      sourceRef: { tool: "audience-wall", id: "wall_1" },
    });

  it("sends the stories its feedback made to refinement, the example's left out", () => {
    expect(
      steps("audience-wall", { sprints: [], stories: [fromWall("w1"), fromWall("example-w2")] })
    ).toEqual([
      expect.objectContaining({
        id: "audience-wall-refine",
        href: "/refinement",
        detail: "1 story from Audience Wall is on the backlog, not refined yet.",
      }),
    ]);
  });

  it("on the active sprint's last day, points to the review's feedback room", () => {
    expect(
      steps("audience-wall", { sprints: [sprint({ endDate: "2026-10-24" })], stories: [] })
    ).toEqual([
      expect.objectContaining({
        id: "audience-wall-review",
        href: "/sprint-review?sprint=s2",
        detail: expect.stringMatching(/^The sprint ends today\./),
      }),
    ]);
  });

  it("counts a full ISO end date as its day, and says an overdue sprint has ended", () => {
    expect(
      ids("audience-wall", {
        sprints: [sprint({ endDate: "2026-10-24T17:00:00.000Z" })],
        stories: [],
      })
    ).toEqual(["audience-wall-review"]);
    expect(
      steps("audience-wall", { sprints: [sprint({ endDate: "2026-10-22" })], stories: [] })
    ).toEqual([
      expect.objectContaining({
        id: "audience-wall-review",
        detail: expect.stringMatching(/^The sprint has ended\./),
      }),
    ]);
  });

  it("stays quiet otherwise", () => {
    expect(ids("audience-wall", { sprints: [sprint()], stories: [story()] })).toEqual([]);
  });
});

describe("facilitator-timers", () => {
  const parked = (id: string, status: "open" | "discussed") => ({
    id,
    text: "Move the demo to Thursday",
    status,
    createdAt: "2026-10-22T09:00:00Z",
    updatedAt: "2026-10-22T09:00:00Z",
  });

  it("points at the open parked points, then the next ceremony to time", () => {
    const ws = {
      sprints: [sprint()],
      ceremonyCadences: [],
      parkingLotItems: [
        parked("p1", "open"),
        parked("p2", "discussed"),
        parked("example-p3", "open"),
      ],
    };
    const [first, second] = steps("facilitator-timers", ws as Partial<Workspace>);
    expect(first).toMatchObject({
      id: "timers-parking-lot",
      label: "Go through the 1 parked point",
      href: "/parking-lot",
    });
    // Saturday 24 Oct at 09:00, default cadence: the next one is Monday's Daily Scrum.
    expect(second).toMatchObject({
      id: "timers-next-ceremony",
      label: "Time the Daily Scrum to its agenda",
      href: "/ceremony-timer?agenda=daily",
    });
  });

  it("stays quiet with nothing parked and no sprint on", () => {
    expect(ids("facilitator-timers", { sprints: [], parkingLotItems: [] })).toEqual([]);
  });
});

describe("parking-lot", () => {
  const point = (over: Partial<ParkingLotItem> = {}): ParkingLotItem => ({
    id: "p1",
    text: "Who owns the release checklist?",
    status: "open",
    createdAt: "2026-10-23T09:00:00.000Z",
    updatedAt: "2026-10-23T09:00:00.000Z",
    ...over,
  });

  it("asks for the end-of-meeting review while points are open, the stale ones first", () => {
    expect(ids("parking-lot", { parkingLotItems: [] })).toEqual([]);
    expect(ids("parking-lot", { parkingLotItems: [point({ status: "sent" })] })).toEqual([]);
    expect(ids("parking-lot", { parkingLotItems: [point()] })).toEqual(["parking-lot-review"]);
    expect(
      ids("parking-lot", {
        parkingLotItems: [point(), point({ id: "p2", createdAt: "2026-10-10T09:00:00.000Z" })],
      })
    ).toEqual(["parking-lot-stale"]);
  });

  it("leaves the example out", () => {
    expect(ids("parking-lot", { parkingLotItems: [point({ id: "example-p1" })] })).toEqual([]);
  });
});
