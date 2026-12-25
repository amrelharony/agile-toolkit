import { describe, expect, it } from "vitest";
import type { Impediment, RetroBoard, Sprint, StandupEntry } from "@/lib/stores/workspace-types";
import { sprintStatus } from "@/lib/sprints/metrics";
import { retroFormats } from "@/lib/constants/retro-formats";
import {
  blockersTile,
  daysLeftLine,
  flowCards,
  gatherCockpitData,
  openImpediments,
  RETRO_CURRENT_ID,
  upcomingCeremonies,
  type CockpitInput,
} from "@/app/(tools)/sprint/view";
import { cockpitVerdict } from "@/app/(tools)/sprint/verdict";
import { DEFAULT_CADENCE } from "@/lib/sprints/cadence";

const SPRINT: Sprint = {
  id: "s2",
  name: "Sprint 2",
  startDate: "2026-10-15",
  endDate: "2026-10-25",
  goal: "Checkout works end to end",
  pointsPlanned: 30,
  status: "active",
};

const base: CockpitInput = {
  sprint: SPRINT,
  status: sprintStatus(SPRINT, undefined),
  sprintStories: [],
  backlogUnestimated: 0,
  standup: { posted: 0, members: 0, blockers: 0 },
  openImpediments: [],
  review: { demoItems: 0, feedback: 0 },
  retro: { hasRetro: false, openActions: 0, overdue: 0, currentCards: 0 },
};

const card = (input: CockpitInput, kind: string) => flowCards(input).find((c) => c.kind === kind)!;

describe("flowCards", () => {
  it("lists the five ceremonies in sprint order", () => {
    expect(flowCards(base).map((c) => c.kind)).toEqual([
      "planning",
      "daily",
      "refinement",
      "review",
      "retro",
    ]);
  });

  it("planning: goal and commitment make it done; either alone is in progress", () => {
    expect(card(base, "planning")).toMatchObject({
      state: "done",
      line: "Goal set · 30 pts committed",
      href: "/sprint-planning",
    });
    expect(
      card(
        { ...base, sprintStories: [{ id: "a", title: "A", status: "todo", points: 3 }] },
        "planning"
      ).line
    ).toBe("Goal set · 30 pts committed · 1 story");
    expect(card({ ...base, sprint: { ...SPRINT, goal: "" } }, "planning")).toMatchObject({
      state: "doing",
      line: "30 pts committed · no goal yet",
      href: "/sprint-planning",
    });
    expect(card({ ...base, sprint: { ...SPRINT, pointsPlanned: 0 } }, "planning")).toMatchObject({
      state: "doing",
      href: "/sprint-planning",
    });
    expect(
      card({ ...base, sprint: { ...SPRINT, goal: undefined, pointsPlanned: 0 } }, "planning")
    ).toMatchObject({ state: "todo", line: "No goal or commitment yet" });
  });

  it("daily: counts today's updates against the roster", () => {
    expect(card(base, "daily")).toMatchObject({ state: "todo", line: "No updates yet today" });
    expect(
      card({ ...base, standup: { posted: 3, members: 6, blockers: 1 } }, "daily")
    ).toMatchObject({ state: "doing", line: "3 of 6 updated today · 1 blocker" });
    expect(
      card({ ...base, standup: { posted: 6, members: 6, blockers: 0 } }, "daily")
    ).toMatchObject({ state: "done", line: "Everyone updated today" });
    expect(card({ ...base, standup: { posted: 2, members: 0, blockers: 0 } }, "daily").line).toBe(
      "2 updates today"
    );
  });

  it("refinement: unestimated sprint stories first, then the backlog", () => {
    const stories = [
      { id: "a", title: "A", status: "todo" as const, points: 3 },
      { id: "b", title: "B", status: "todo" as const },
    ];
    expect(card({ ...base, sprintStories: stories }, "refinement")).toMatchObject({
      state: "doing",
      line: "1 sprint story without points",
      href: "/planning-poker",
    });
    expect(card({ ...base, backlogUnestimated: 4 }, "refinement")).toMatchObject({
      state: "todo",
      line: "4 backlog stories to size",
      href: "/refinement",
    });
    // Sized isn't ready: without a readiness check it says so, never done.
    expect(card({ ...base, sprintStories: [stories[0]] }, "refinement")).toMatchObject({
      state: "doing",
      line: "All 1 sprint story sized · readiness unchecked",
      cta: "Check readiness",
    });
    // Every story done: nothing left to refine.
    const done = { ...stories[0], status: "done" as const };
    expect(card({ ...base, sprintStories: [done] }, "refinement")).toMatchObject({
      state: "done",
      line: "All 1 sprint story sized",
    });
  });

  it("refinement: reads readiness once the team checks it (J08)", () => {
    const ready = { checked: ["ac"], ready: true, updatedAt: "2026-10-16T10:00:00.000Z" };
    const sized = [
      { id: "a", title: "A", status: "todo" as const, points: 8 },
      { id: "b", title: "B", status: "todo" as const, points: 5 },
    ];
    const tracked = { ...base, readinessTracked: true };
    expect(card({ ...tracked, sprintStories: sized }, "refinement")).toMatchObject({
      state: "doing",
      line: "0 of 2 open sprint stories ready",
    });
    const one = [{ ...sized[0], readiness: ready }, sized[1]];
    expect(card({ ...tracked, sprintStories: one }, "refinement")).toMatchObject({
      state: "doing",
      line: "1 of 2 open sprint stories ready",
    });
    const both = sized.map((s) => ({ ...s, readiness: ready }));
    expect(card({ ...tracked, sprintStories: both }, "refinement")).toMatchObject({
      state: "done",
      line: "All 2 sprint stories sized and ready",
    });
    // The cockpit reads "tracked" from any story with a readiness record.
    const data = gatherCockpitData({
      sprint: SPRINT,
      series: undefined,
      stories: [...one.map((s) => ({ ...s, sprintId: "s2" }))],
      impediments: [],
      standupEntries: [],
      teamMembers: [],
      retroBoards: [],
      reviews: [],
      today: "2026-10-16",
    });
    expect(data.readinessTracked).toBe(true);
    expect(card(data, "refinement").line).toBe("1 of 2 open sprint stories ready");
  });

  it("review and retro follow their tools' state", () => {
    expect(card(base, "review")).toMatchObject({ state: "todo", line: "No demo script yet" });
    expect(card({ ...base, review: { demoItems: 2, feedback: 1 } }, "review").line).toBe(
      "2 demo items · 1 feedback note"
    );
    expect(card(base, "retro")).toMatchObject({
      state: "todo",
      line: "No retro for this sprint yet",
    });
    expect(
      card(
        { ...base, retro: { hasRetro: true, openActions: 3, overdue: 1, currentCards: 0 } },
        "retro"
      )
    ).toMatchObject({ state: "doing", line: "3 open actions (1 overdue)", href: "/retro-actions" });
    expect(
      card(
        { ...base, retro: { hasRetro: true, openActions: 3, overdue: 0, currentCards: 5 } },
        "retro"
      )
    ).toMatchObject({ state: "doing", line: "Retro in progress · 5 cards" });
    expect(
      card(
        { ...base, retro: { hasRetro: true, openActions: 0, overdue: 0, currentCards: 0 } },
        "retro"
      ).state
    ).toBe("done");
  });
});

const IMPS: Impediment[] = [
  { id: "low", title: "Low", severity: "low", raisedAt: "2026-10-10" },
  { id: "crit", title: "Crit", severity: "critical", raisedAt: "2026-10-18" },
  {
    id: "done",
    title: "Done",
    severity: "critical",
    raisedAt: "2026-10-01",
    resolvedAt: "2026-10-05",
  },
  { id: "high-old", title: "High old", severity: "high", raisedAt: "2026-10-12" },
  { id: "high-new", title: "High new", severity: "high", raisedAt: "2026-10-16" },
];

describe("blockers", () => {
  it("lists open impediments worst and oldest first", () => {
    expect(openImpediments(IMPS).map((i) => i.id)).toEqual(["crit", "high-old", "high-new", "low"]);
  });

  it("tiles the count with the high-or-critical warning", () => {
    expect(blockersTile(openImpediments(IMPS))).toMatchObject({
      id: "blockers",
      value: "4",
      unit: "impediments",
      hint: "3 high or critical",
      tone: "warning",
    });
    expect(blockersTile([])).toMatchObject({ value: "0", tone: "success" });
    expect(blockersTile([IMPS[0]])).toMatchObject({ unit: "impediment", tone: "default" });
  });
});

describe("daysLeftLine", () => {
  it("adds the days left to the hub's day line", () => {
    expect(daysLeftLine("Day 3 of 10")).toBe("Day 3 of 10 · 7 days left");
    expect(daysLeftLine("Day 10 of 10")).toBe("Day 10 of 10 · last day");
    expect(daysLeftLine("No dates set")).toBe("No dates set");
  });
});

describe("gatherCockpitData", () => {
  const entry = (member: string, date: string, blockers = ""): StandupEntry => ({
    id: `${member}-${date}`,
    member,
    date,
    yesterday: "",
    today: "",
    blockers,
    timestamp: 0,
  });
  const retroCard = (id: string, action: boolean) => ({
    id,
    columnKey: "start",
    text: id,
    votes: 0,
    groupedWith: null,
    isActionItem: action,
    assignee: "",
    discussing: false,
  });
  const boards: RetroBoard[] = [
    {
      id: RETRO_CURRENT_ID,
      format: retroFormats[0],
      phase: "write",
      cards: [],
      userVotes: 0,
      timerSeconds: 0,
      timerRunning: false,
      discussingIndex: 0,
      previousRetroId: "retro:2026-10-10T10:00:00.000Z",
    },
    {
      id: "retro:2026-10-10T10:00:00.000Z",
      archivedAt: "2026-10-10T10:00:00.000Z",
      format: retroFormats[0],
      phase: "actions",
      cards: [retroCard("a1", true), retroCard("note", false), retroCard("a2", true)],
      userVotes: 0,
      timerSeconds: 0,
      timerRunning: false,
      discussingIndex: 0,
    },
  ];

  it("reads the sprint's stories, today's standup, open blockers, the review and the last retro", () => {
    const data = gatherCockpitData({
      sprint: SPRINT,
      series: undefined,
      stories: [
        { id: "in", title: "In", status: "todo", sprintId: "s2", points: 5 },
        { id: "other", title: "Other sprint", status: "todo", sprintId: "s1", points: 5 },
        { id: "bl", title: "Backlog unsized", status: "backlog" },
        { id: "bl2", title: "Backlog sized", status: "backlog", points: 3 },
      ],
      impediments: IMPS,
      standupEntries: [
        entry("Ann", "2026-10-19", "Waiting on API"),
        entry("ann", "2026-10-19"),
        entry("Bob", "2026-10-18"),
      ],
      teamMembers: [
        { id: "m1", name: "Ann" },
        { id: "m2", name: "Bob" },
      ],
      retroBoards: boards,
      reviews: [
        {
          id: "sprint-review:current",
          sprintName: "",
          sprintNumber: "",
          features: [
            { id: "f", name: "F", description: "", acceptanceCriteria: "", timeMinutes: 5 },
          ],
          meetingDate: "",
          feedbackItems: [],
          checklistItems: [],
          committed: 0,
          completed: 0,
          totalBacklog: 0,
          backlogDone: 0,
        },
      ],
      today: "2026-10-19",
    });
    expect(data.sprintStories.map((s) => s.id)).toEqual(["in"]);
    expect(data.backlogUnestimated).toBe(1);
    expect(data.standup).toEqual({ posted: 1, members: 2, blockers: 1 });
    expect(data.openImpediments.map((i) => i.id)).toEqual(["crit", "high-old", "high-new", "low"]);
    // Sprint 2 has no review of its own, so the draft's is read (and says so).
    expect(data.review).toEqual({ demoItems: 1, feedback: 0, started: true, fromDraft: true });
    // The archived retro is from before Sprint 2 started, so it isn't this
    // sprint's retro; its open actions still count.
    expect(data.retro).toEqual({ hasRetro: false, openActions: 2, overdue: 0, currentCards: 0 });
    expect(data.openActions.map((c) => c.id)).toEqual(["a1", "a2"]);
    expect(data.status.committed).toBe(30);
  });
});

describe("upcomingCeremonies", () => {
  const sprint: Sprint = {
    id: "s1",
    name: "Sprint 1",
    startDate: "2026-10-12",
    endDate: "2026-10-23",
    pointsPlanned: 20,
    status: "active",
  };
  const now = new Date(2026, 9, 14, 8, 0);
  const kinds = (status: Sprint["status"]) =>
    upcomingCeremonies({ ...sprint, status }, DEFAULT_CADENCE, now).map((o) => o.kind);

  it("lists a running sprint's next two", () => {
    expect(kinds("active")).toHaveLength(2);
    expect(kinds("active")[0]).toBe("daily");
  });

  it("leaves a sprint closed early its review and retro, and a cancelled one nothing", () => {
    expect(kinds("completed")).toEqual(["review", "retro"]);
    expect(kinds("cancelled")).toEqual([]);
  });
});

describe("cockpitVerdict", () => {
  it("doesn't count points out of 0 when 0 is logged and nothing is committed", () => {
    const sprint: Sprint = {
      id: "s1",
      name: "Sprint 1",
      startDate: "2026-10-12",
      endDate: "2026-10-23",
      pointsPlanned: 0,
      status: "active",
    };
    const data = gatherCockpitData({
      sprint,
      series: { id: "s1", days: [{ day: 0, remaining: 0 }] },
      stories: [],
      impediments: [],
      standupEntries: [],
      teamMembers: [],
      retroBoards: [],
      reviews: [],
      today: "2026-10-14",
    });
    expect(cockpitVerdict(data, "2026-10-14")).toBe(
      "Day 2 of 11: no points are committed or left in the log yet, and nothing is blocking the team."
    );
  });
});
