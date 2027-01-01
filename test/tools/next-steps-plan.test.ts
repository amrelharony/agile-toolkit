import { beforeAll, describe, expect, it } from "vitest";
import {
  getNextStepRule,
  loadAllNextStepRules,
  type ReleasePlannerNextStepPage,
} from "@/lib/tools/next-steps";
import { currentQuarter } from "@/lib/roadmap/quarters";
import type {
  CapacityPlan,
  DependencyMap,
  PokerAsyncRound,
  Sprint,
  Story,
  Workspace,
} from "@/lib/stores/workspace-types";

/**
 * Next steps for the Plan-the-sprint tools (Phase 2): each reads the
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
  status: "backlog",
  points: 3,
  ...over,
});

describe("sprint-planning", () => {
  it("offers carry-over, estimation and the cockpit when they apply", () => {
    const ws = {
      sprints: [sprint({ id: "s1", name: "Sprint 1", status: "completed" }), sprint()],
      stories: [
        story({ id: "a", sprintId: "s1", status: "in_progress", points: 5 }),
        story({ id: "b", sprintId: "s2", status: "todo", points: undefined }),
      ],
    };
    const out = steps("sprint-planning", ws);
    expect(out.map((s) => s.id)).toEqual([
      "planning-carry-over",
      "planning-estimate",
      "planning-cockpit",
    ]);
    expect(out[0].detail).toBe(
      "Sprint 1 left 1 story (5 points) unfinished. Carry them into the next sprint or send them back to the backlog."
    );
    expect(out[2].href).toBe("/sprint?sprint=s2");
  });

  it("stays quiet with nothing left over, everything sized, and no active sprint", () => {
    expect(
      ids("sprint-planning", {
        sprints: [sprint({ status: "planned" })],
        stories: [story({ sprintId: "s2", status: "todo" })],
      })
    ).toEqual([]);
  });

  it("ignores example sprints and stories", () => {
    expect(
      ids("sprint-planning", {
        sprints: [sprint({ id: "example-s", status: "completed" })],
        stories: [story({ id: "example-a", sprintId: "example-s", status: "todo" })],
      })
    ).toEqual([]);
  });

  it("asks to refine the backlog stories a Jira import brought in with no points", () => {
    const jira = (id: string, over: Partial<Story> = {}) =>
      story({ id, points: undefined, sourceRef: { tool: "jira", id: `PAY-${id}` }, ...over });
    const out = steps("sprint-planning", {
      sprints: [sprint({ status: "planned" })],
      stories: [
        jira("1"),
        jira("2", { points: 0 }),
        // Sized, planned, done, or typed here: none of these.
        jira("3", { points: 5 }),
        jira("4", { sprintId: "s9", status: "todo" }),
        jira("5", { status: "done" }),
        story({ id: "6", points: undefined }),
      ],
    });
    expect(out).toEqual([
      {
        id: "planning-refine-imported",
        label: "Refine the stories imported from Jira",
        detail:
          "1 story imported from the Jira CSV is in the backlog with no points. Check it against the Definition of Ready and size it before planning.",
        href: "/refinement",
      },
    ]);
    expect(
      ids("sprint-planning", {
        sprints: [sprint({ status: "planned" })],
        stories: [jira("3", { points: 5 }), jira("4", { points: 0 })],
      })
    ).toEqual([]);
  });
});

describe("capacity-planner", () => {
  const plan = (id: string): CapacityPlan => ({
    id,
    sprintId: "s2",
    members: [{ id: "m", name: "Ana", role: "Dev", availability: 100, daysOff: 0 }],
    config: {
      sprintDays: 10,
      ceremonyOverhead: 10,
      focusFactor: 0.8,
      hoursPerDay: 8,
      pointsCommitted: "",
    },
  });

  it("points at Sprint Planning with the forecast once the sprint has its own plan", () => {
    const out = steps("capacity-planner", {
      sprints: [sprint({ id: "s0", status: "completed", pointsCompleted: 24 }), sprint()],
      capacityPlans: [plan("capacity-planner:sprint:s2")],
    });
    expect(out).toEqual([
      expect.objectContaining({
        id: "capacity-plan-sprint",
        detail: "Capacity is 100% of a normal sprint, so plan about 24 points in Sprint 2.",
        href: "/sprint-planning?sprint=s2",
      }),
    ]);
  });

  it("quotes the page's forecast: the past sprint's length, then its plan", () => {
    const holiday = plan("capacity-planner:sprint:s2");
    holiday.members[0].availability = 80;
    holiday.config.sprintDays = 8;
    const sprints = [sprint({ id: "s0", status: "completed", pointsCompleted: 24 }), sprint()];
    const detail = (capacityPlans: CapacityPlan[]) =>
      steps("capacity-planner", { sprints, capacityPlans })[0].detail;
    // Always at 80%, one team holiday: 8 of the 9 days Monday-to-Friday dates
    // give, so 9 of 10 with the last day.
    expect(detail([holiday])).toBe(
      "Capacity is 90% of a normal sprint, so plan about 22 points in Sprint 2."
    );
    // Its own plan says 10 days, at 100%: 7.2 of 10 person-days.
    const past = { ...plan("capacity-planner:sprint:s0"), sprintId: "s0" };
    expect(detail([holiday, past])).toBe(
      "Capacity is 72% of what your last finished sprint had, so plan about 17 points in Sprint 2."
    );
  });

  it("stays quiet on the general plan alone", () => {
    expect(
      ids("capacity-planner", {
        sprints: [sprint()],
        capacityPlans: [plan("capacity-planner:current")],
      })
    ).toEqual([]);
  });
});

describe("sprint-goal", () => {
  it("asks to plan around a set goal, with the story count", () => {
    const out = steps("sprint-goal", {
      sprints: [sprint({ goal: "Ship guest checkout" })],
      stories: [story({ sprintId: "s2" }), story({ id: "b", sprintId: "s2" })],
    });
    expect(out[0]).toMatchObject({
      label: "Plan Sprint 2 around its goal",
      detail: "2 stories are planned into Sprint 2. Check each one serves the goal.",
      href: "/sprint-planning?sprint=s2",
    });
  });

  it("stays quiet without a goal or with a closed sprint", () => {
    expect(ids("sprint-goal", { sprints: [sprint({ goal: "  " })], stories: [] })).toEqual([]);
    expect(
      ids("sprint-goal", { sprints: [sprint({ goal: "x", status: "completed" })], stories: [] })
    ).toEqual([]);
  });
});

describe("estimation, refinement and poker", () => {
  const log = (queue: { id: string; title: string }[]) => [
    { id: "pokerEstimationLog:current", estimates: [], queue } as never,
  ];

  it("planning-poker: plan stories saved from a session", () => {
    expect(
      ids("planning-poker", {
        stories: [story({ sourceRef: { tool: "planning-poker", id: "r1" } })],
      })
    ).toEqual(["poker-plan"]);
    expect(
      ids("planning-poker", {
        stories: [story({ sourceRef: { tool: "planning-poker", id: "r1" }, sprintId: "s2" })],
      })
    ).toEqual([]);
  });

  const asyncRound = (over: Partial<PokerAsyncRound> = {}): PokerAsyncRound => ({
    id: "async_round000001",
    title: "Checkout stories",
    scaleType: "fibonacci",
    deck: ["1", "2", "3", "5", "8"],
    stories: [{ id: "s1", title: "Pay by phone" }],
    expected: ["Ana"],
    dueDate: "2099-01-01",
    replies: [
      {
        id: "r1",
        name: "Ana",
        votes: [{ storyId: "s1", card: "5" }],
        at: "2026-11-20T10:00:00.000Z",
      },
    ],
    status: "open",
    createdAt: "2026-11-20T10:00:00.000Z",
    updatedAt: "2026-11-20T10:00:00.000Z",
    ...over,
  });

  it("planning-poker: reveal a round without a meeting once it's due or everyone replied", () => {
    expect(ids("planning-poker", { pokerAsyncRounds: [asyncRound()] })).toEqual([
      "poker-async-reveal-async_round000001",
    ]);
    expect(steps("planning-poker", { pokerAsyncRounds: [asyncRound()] })[0].label).toBe(
      "Reveal “Checkout stories”: 1 of 1 replied"
    );
    expect(ids("planning-poker", { pokerAsyncRounds: [asyncRound({ replies: [] })] })).toEqual([]);
    expect(
      ids("planning-poker", { pokerAsyncRounds: [asyncRound({ id: "example-async-1" })] })
    ).toEqual([]);
    expect(
      ids("planning-poker", { pokerAsyncRounds: [asyncRound({ status: "revealed" })] })
    ).toEqual([]);
  });

  it("estimation-guide: estimate a waiting queue", () => {
    expect(
      ids("estimation-guide", { pokerEstimationLogs: log([{ id: "q", title: "A" }]) })
    ).toEqual(["guide-poker"]);
    expect(ids("estimation-guide", { pokerEstimationLogs: log([]) })).toEqual([]);
  });

  it("estimation-guide: a queued story an async round holds isn't waiting", () => {
    const held = { id: "q", title: "A", sessionStoryId: "s1" };
    expect(
      ids("estimation-guide", {
        pokerEstimationLogs: log([held]),
        pokerAsyncRounds: [asyncRound()],
      })
    ).toEqual([]);
    expect(
      steps("estimation-guide", {
        pokerEstimationLogs: log([held, { id: "q2", title: "B" }]),
        pokerAsyncRounds: [asyncRound()],
      })[0].detail
    ).toMatch(/^1 story is waiting\./);
    // A closed round holds nothing.
    expect(
      ids("estimation-guide", {
        pokerEstimationLogs: log([held]),
        pokerAsyncRounds: [asyncRound({ status: "closed" })],
      })
    ).toEqual(["guide-poker"]);
  });

  it("refinement: estimate the queue, then plan the ready stories", () => {
    expect(
      ids("refinement", {
        pokerEstimationLogs: log([{ id: "q", title: "A" }]),
        stories: [story({ readiness: { checked: [], ready: true, updatedAt: "x" } })],
      })
    ).toEqual(["refinement-poker", "refinement-plan"]);
    // Ready but unsized isn't plannable yet.
    expect(
      ids("refinement", {
        stories: [
          story({ points: undefined, readiness: { checked: [], ready: true, updatedAt: "x" } }),
        ],
      })
    ).toEqual([]);
  });

  it("refinement: a queued story an estimate without a meeting holds isn't waiting", () => {
    const held = { id: "q", title: "A", sessionStoryId: "s1" };
    expect(
      ids("refinement", { pokerEstimationLogs: log([held]), pokerAsyncRounds: [asyncRound()] })
    ).toEqual([]);
    expect(
      steps("refinement", {
        pokerEstimationLogs: log([held, { id: "q2", title: "B" }]),
        pokerAsyncRounds: [asyncRound()],
      })[0].detail
    ).toBe("1 story is waiting in Planning Poker.");
    // A closed round holds nothing.
    expect(
      ids("refinement", {
        pokerEstimationLogs: log([held]),
        pokerAsyncRounds: [asyncRound({ status: "closed" })],
      })
    ).toEqual(["refinement-poker"]);
  });

  it("refinement: size five or more unsized backlog stories together", () => {
    const unsized = Array.from({ length: 5 }, (_, i) => story({ id: `u${i}`, points: undefined }));
    const out = steps("refinement", { stories: unsized });
    expect(out.map((s) => s.id)).toEqual(["refinement-size-together"]);
    expect(out[0]).toMatchObject({
      label: "Size 5 unsized stories together",
      detail: "5 backlog stories have no points. Relative Sizing sizes them in one sitting.",
      href: "/relative-sizing?stories=unsized",
    });
    expect(ids("refinement", { stories: unsized.slice(0, 4) })).toEqual([]);
    // The example's stories aren't the team's backlog.
    const examples = unsized.map((s) => ({ ...s, id: `example-${s.id}` }));
    expect(ids("refinement", { stories: examples })).toEqual([]);
  });
});

describe("story-mapper and walking-skeleton", () => {
  const map = (estimates: (string | undefined)[]) => ({
    id: "story-mapper:current",
    steps: [{ id: "step", name: "Browse" }],
    slices: [
      {
        id: "mvp",
        name: "MVP",
        cards: {
          step: estimates.map((estimate, i) => ({
            id: `c${i}`,
            title: `Card ${i}`,
            description: "",
            color: "",
            estimate,
          })),
        },
      },
    ],
  });

  it("asks to size unestimated cards and to plan the first priced slice", () => {
    const out = steps("story-mapper", { storyMaps: [map(["3", "5", "", "L"])] });
    expect(out.map((s) => s.id)).toEqual(["map-estimate", "map-release"]);
    // "L" is a custom (T-shirt) estimate, shown as such on the slice; only the blank card is unsized.
    expect(out[0].detail).toMatch(/^1 story on the map has no points/);
    expect(out[1]).toMatchObject({
      detail: "“MVP” totals 8 points. See when it can ship at your velocity.",
      href: "/release-planner?slice=mvp",
    });
  });

  it("stays quiet with no map", () => {
    expect(ids("story-mapper", { storyMaps: [] })).toEqual([]);
  });

  it("walking-skeleton: plan open steps sent to the backlog", () => {
    const src = { tool: "walking-skeleton", id: "w1" };
    expect(ids("walking-skeleton", { stories: [story({ sourceRef: src })] })).toEqual([
      "skeleton-plan",
    ]);
    expect(
      ids("walking-skeleton", { stories: [story({ sourceRef: src, status: "done" })] })
    ).toEqual([]);
  });
});

describe("release-planner, jtbd-mapper and epic-roadmap", () => {
  it("release-planner: unsized open stories and too little history", () => {
    expect(
      ids("release-planner", {
        sprints: [sprint({ status: "completed", pointsCompleted: 10 })],
        stories: [story({ points: undefined })],
      })
    ).toEqual(["release-estimate", "release-history"]);
    const four = Array.from({ length: 4 }, (_, i) =>
      sprint({ id: `c${i}`, status: "completed", pointsCompleted: 0 })
    );
    expect(ids("release-planner", { sprints: four, stories: [story()] })).toEqual([]);
  });

  it("release-planner: the page's own step wins, none included (J02, T013)", () => {
    const rule = getNextStepRule("release-planner")!;
    // No completed sprints and an unsized story: the workspace alone asks for both.
    const ws: Partial<Workspace> = { sprints: [], stories: [story({ points: undefined })] };
    const slices = rule.select(ws as Workspace);
    const cut = {
      id: "release-cut-scope",
      label: "Decide what to cut",
      detail: "The target date is a long shot.",
      href: "/moscow",
    };
    const page: ReleasePlannerNextStepPage = { step: cut };
    expect(rule.steps(slices, page)).toEqual([cut]);
    // The page's forecast needs nothing (four typed velocities, a typed scope).
    expect(rule.steps(slices, { step: null } satisfies ReleasePlannerNextStepPage)).toEqual([]);
  });

  it("jtbd-mapper: size stories from jobs, else choose jobs to build", () => {
    const src = { tool: "jtbd-mapper", id: "j1" };
    expect(
      ids("jtbd-mapper", {
        jobStories: [],
        stories: [story({ sourceRef: src, points: undefined })],
      })
    ).toEqual(["jobs-estimate"]);
    const jobs = ["a", "b", "c"].map(
      (id) => ({ id, situation: "s", motivation: "m", outcome: "o" }) as never
    );
    expect(ids("jtbd-mapper", { jobStories: jobs, stories: [] })).toEqual(["jobs-choose"]);
    expect(ids("jtbd-mapper", { jobStories: jobs, stories: [story({ sourceRef: src })] })).toEqual(
      []
    );
  });

  it("epic-roadmap: break down epics with no linked stories", () => {
    const docs = [
      {
        id: "epicRoadmap:current",
        epics: [
          {
            id: "e1",
            title: "Checkout",
            startQuarter: "2026-Q4",
            endQuarter: "2026-Q4",
            progress: 0,
          },
          {
            id: "e2",
            title: "Search",
            startQuarter: "2026-Q4",
            endQuarter: "2027-Q1",
            progress: 0,
          },
        ],
      },
    ];
    expect(
      steps("epic-roadmap", { epicRoadmaps: docs, stories: [story({ epicId: "e1" })] })[0].detail
    ).toBe("1 epic has no linked stories, so its progress is typed by hand.");
    expect(
      ids("epic-roadmap", {
        epicRoadmaps: docs,
        stories: [story({ epicId: "e1" }), story({ id: "b", epicId: "e2" })],
      })
    ).toEqual([]);
  });

  it("epic-roadmap: Now holds 4 or more epics", () => {
    // Today's quarter, so the case can't go red on a later date.
    const q = currentQuarter();
    const epics = ["a", "b", "c", "d"].map((id) => ({
      id,
      title: id,
      startQuarter: q,
      endQuarter: q,
      progress: 0,
    }));
    const stories = epics.map((e) => story({ id: `s-${e.id}`, epicId: e.id, status: "todo" }));
    const epicRoadmaps = [{ id: "epicRoadmap:current", epics }];
    const out = steps("epic-roadmap", { epicRoadmaps, stories });
    expect(out.map((s) => s.id)).toEqual(["epics-now-crowded"]);
    expect(out[0].detail).toBe("Now holds 4 epics on the Now, Next, Later board.");
    // A done epic leaves Now, and three is not crowded.
    const oneDone = stories.map((s, i) => (i === 0 ? { ...s, status: "done" as const } : s));
    expect(ids("epic-roadmap", { epicRoadmaps, stories: oneDone })).toEqual([]);
    // Example epics don't count.
    const examples = [
      { id: "epicRoadmap:current", epics: epics.map((e) => ({ ...e, id: `example-${e.id}` })) },
    ];
    expect(ids("epic-roadmap", { epicRoadmaps: examples, stories: [] })).toEqual([]);
  });
});

describe("dependencies", () => {
  const depMap = (edges: DependencyMap["edges"]): DependencyMap[] => [
    {
      id: "dependency-map:current",
      nodes: [
        { id: "a", label: "Checkout" },
        { id: "b", label: "Payments" },
      ],
      edges,
    },
  ];

  it("dependency-map: chase overdue edges at the Scrum of Scrums", () => {
    expect(
      ids("dependency-map", {
        dependencyMaps: depMap([{ id: "e", from: "a", to: "b", kind: "needs", due: "2000-01-01" }]),
      })
    ).toEqual(["deps-overdue"]);
    expect(
      ids("dependency-map", {
        dependencyMaps: depMap([
          { id: "e", from: "a", to: "b", kind: "needs", due: "2000-01-01", status: "resolved" },
        ]),
      })
    ).toEqual([]);
  });

  it("pi-planning: review open edges that came from the PI board", () => {
    const fromPi = { tool: "pi-planning", id: "item1" };
    expect(
      ids("pi-planning", {
        dependencyMaps: depMap([{ id: "e", from: "a", to: "b", kind: "needs", sourceRef: fromPi }]),
      })
    ).toEqual(["pi-dependencies"]);
    expect(
      ids("pi-planning", {
        dependencyMaps: depMap([
          {
            id: "e",
            from: "a",
            to: "b",
            kind: "needs",
            sourceRef: { tool: "pi-planning", id: "example-1" },
          },
        ]),
      })
    ).toEqual([]);
  });

  it("scrum-of-scrums: raise open blockers that have no impediment", () => {
    const entry = {
      id: "b1",
      meetingDate: "2026-10-23",
      team: "Checkout",
      kind: "blocker" as const,
      text: "Waiting on the payments sandbox",
      status: "open" as const,
      loggedAt: "2026-10-23T09:00:00Z",
    };
    expect(ids("scrum-of-scrums", { sosEntries: [entry], impediments: [] })).toEqual([
      "sos-impediments",
    ]);
    expect(
      ids("scrum-of-scrums", {
        sosEntries: [entry],
        impediments: [
          {
            id: "i",
            title: "x",
            severity: "high",
            raisedAt: "2026-10-23",
            sourceRef: { tool: "scrum-of-scrums", id: "b1" },
          },
        ],
      })
    ).toEqual([]);
  });
});

describe("product-goal and backlog-health (tools plan phase 1)", () => {
  const productGoal = {
    id: "goal_a",
    statement: "Shop owners take payments anywhere",
    measures: [],
    status: "active" as const,
    createdAt: "2026-09-01T00:00:00.000Z",
    updatedAt: "2026-09-01T00:00:00.000Z",
  };

  it("product-goal points at the goal of the sprint being planned", () => {
    expect(
      ids("product-goal", { productGoals: [productGoal], sprints: [sprint()], stories: [] })
    ).toEqual(["product-goal-sprint-goal"]);
    expect(ids("product-goal", { productGoals: [], sprints: [sprint()], stories: [] })).toEqual([]);
  });

  it("backlog-health asks to estimate the top stories and for a Product Goal", () => {
    const fresh = new Date().toISOString();
    expect(
      ids("backlog-health", {
        stories: [
          story({
            id: "a",
            title: "Pay with a saved card",
            points: undefined,
            acceptanceCriteria: "Charged once.",
            backlogRank: 1,
            createdAt: fresh,
          }),
        ],
        backlogItems: [],
        productGoals: [],
      })
    ).toEqual(["backlog-health-estimate", "backlog-health-product-goal"]);
    expect(ids("backlog-health", { stories: [], backlogItems: [], productGoals: [] })).toEqual([]);
  });
});
