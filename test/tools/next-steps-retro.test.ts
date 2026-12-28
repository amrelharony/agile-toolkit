import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getNextStepRule, loadAllNextStepRules } from "@/lib/tools/next-steps";
import type {
  Impediment,
  RetroBoard,
  RetroCard,
  Risk,
  RootCauseAnalysis,
  Sprint,
  Story,
  Workspace,
  WorkshopRun,
} from "@/lib/stores/workspace-types";
import { blankRetroBoard } from "@/lib/retro/board";
import { customFormatFrom } from "@/lib/retro/custom-format";
import { OVERALL_RETRO_FORMAT, retroFormats } from "@/lib/constants/retro-formats";
import { LS_CATALOG } from "@/lib/liberating-structures/catalog";
import { buildRunsExample } from "@/app/(tools)/liberating-structures/example";

/**
 * Next steps for the Retrospect & improve tools (Phase 4): each reads the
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
const action = (id: string, over: Partial<RetroCard> = {}): RetroCard => ({
  id,
  columnKey: "start",
  text: `Action ${id}`,
  votes: 0,
  groupedWith: null,
  isActionItem: true,
  assignee: "",
  discussing: false,
  ...over,
});
const board = (id: string, cards: RetroCard[], over: Partial<RetroBoard> = {}): RetroBoard => ({
  ...blankRetroBoard(retroFormats[0]),
  id,
  cards,
  ...over,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-10-24T09:00:00"));
});
afterEach(() => vi.useRealTimers());

describe("retro", () => {
  it("follows up the board's actions, saying how many lack an owner", () => {
    const out = steps("retro", {
      retroBoards: [board("retro:current", [action("a", { assignee: "Sam" }), action("b")])],
      sprints: [],
    });
    expect(out.map((s) => s.id)).toEqual(["retro-follow-up"]);
    expect(out[0].label).toBe("Follow up the 2 actions in Retro Actions");
    expect(out[0].detail).toBe(
      "1 action has no owner yet. An action without one rarely gets done."
    );
  });

  it("offers to plan the next sprint once the retro reaches its actions", () => {
    const out = steps("retro", {
      retroBoards: [
        board("retro:current", [action("a", { assignee: "Sam" })], { phase: "actions" }),
      ],
      sprints: [
        sprint({ status: "completed" }),
        sprint({ id: "s3", name: "Sprint 3", status: "planned" }),
      ],
    });
    expect(out.map((s) => [s.id, s.href])).toEqual([
      ["retro-follow-up", "/retro-actions"],
      ["retro-plan-next", "/sprint-planning?sprint=s3"],
    ]);
  });

  it("follows up an overall retro's actions, but never plans a team's sprint from it", () => {
    const out = steps("retro", {
      retroBoards: [
        {
          ...blankRetroBoard(OVERALL_RETRO_FORMAT, { teams: ["Checkout", "Payments"] }),
          cards: [action("a", { assignee: "Sam", columnKey: "system" })],
          phase: "actions",
        },
      ],
      sprints: [
        sprint({ status: "completed" }),
        sprint({ id: "s3", name: "Sprint 3", status: "planned" }),
      ],
    });
    expect(out.map((s) => s.id)).toEqual(["retro-follow-up"]);
  });

  it("follows up only the actions still open, as Retro Actions counts them", () => {
    // Audit V3 J09: a done action was still "Follow up the 1 action".
    const done = action("a", { assignee: "Sam", done: true, doneAt: "2026-10-23T09:00:00Z" });
    expect(ids("retro", { retroBoards: [board("retro:current", [done])], sprints: [] })).toEqual(
      []
    );
    // An action whose hand-off target finished is done too (Retro Actions' closedByTarget).
    const sent = action("b", {
      assignee: "Ana",
      sentTo: [{ route: "impediment", targetId: "imp1", at: "2026-10-22T09:00:00Z" }],
    });
    const open = action("c");
    const out = steps("retro", {
      retroBoards: [board("retro:current", [done, sent, open])],
      impediments: [
        {
          id: "imp1",
          title: "Staging down",
          severity: "high",
          raisedAt: "2026-10-22",
          resolvedAt: "2026-10-23",
        },
      ],
      sprints: [],
    });
    expect(out.map((s) => s.id)).toEqual(["retro-follow-up"]);
    expect(out[0].label).toBe("Follow up the 1 action in Retro Actions");
    expect(out[0].detail).toBe(
      "1 action has no owner yet. An action without one rarely gets done."
    );
  });

  it("ignores example cards and stays quiet without a board", () => {
    expect(
      ids("retro", { retroBoards: [board("retro:current", [action("example-a")])], sprints: [] })
    ).toEqual([]);
    expect(ids("retro", { retroBoards: [], sprints: [] })).toEqual([]);
  });
});

describe("retro-actions", () => {
  it("raises overdue actions and a low follow-through", () => {
    const archived = (n: number, cards: RetroCard[]) =>
      board(`retro:2026-0${n}-01`, cards, { archivedAt: `2026-0${n}-01T10:00:00Z` });
    const out = steps("retro-actions", {
      retroBoards: [
        archived(7, [action("a1"), action("a2", { done: true })]),
        archived(8, [action("b1"), action("b2")]),
        archived(9, [action("c1", { dueDate: "2026-10-01" }), action("c2")]),
        // The next retro has started, so all three are rated.
        board("retro:current", []),
      ],
    });
    expect(out.map((s) => s.id)).toEqual([
      "retro-actions-overdue",
      "retro-actions-low-follow-through",
    ]);
    expect(out[1].detail).toBe("The last 3 retros got 1 of 6 actions done.");
    expect(ids("retro-actions", { retroBoards: [] })).toEqual([]);
  });

  it("reads an action finished where it was sent, and leaves thanks alone", () => {
    const say = (id: string, text: string, columnKey: string): RetroCard => ({
      ...action(id, { columnKey, text }),
      isActionItem: false,
    });
    const past = (day: string, cards: RetroCard[]) =>
      board(`retro:${day}`, cards, { archivedAt: `${day}T10:00:00Z` });
    const boards = (last: RetroCard) => [
      past("2026-10-13", [last]),
      past("2026-09-29", [
        action("fix", {
          text: "Get the staging sandbox fixed",
          sentTo: [{ route: "impediment", targetId: "imp", at: "2026-10-01" }],
        }),
      ]),
      past("2026-09-01", [say("a", "Staging was down", "stop")]),
    ];
    const impediments = [
      {
        id: "imp",
        title: "Staging",
        severity: "high",
        raisedAt: "2026-10-01",
        resolvedAt: "2026-10-08",
      } as Impediment,
    ];
    const waited = boards(say("b", "Waited two days for staging", "stop"));
    expect(steps("retro-actions", { retroBoards: waited, impediments })).toContainEqual(
      expect.objectContaining({
        id: "retro-actions-came-back",
        detail: "It came up again after “Get the staging sandbox fixed” was done.",
      })
    );
    const thanks = boards(say("b", "Staging held all sprint, thank you", "glad"));
    expect(ids("retro-actions", { retroBoards: thanks, impediments })).toEqual([]);
    // In the team's own columns too, and a problem there still counts.
    const format = customFormatFrom({ name: "Ours", columns: ["Stop", "Wins"] }, "custom-ours");
    const ours = (last: RetroCard) => boards(last).map((b) => ({ ...b, format }));
    const wins = ours(say("b", "Staging held all sprint, thank you", "wins"));
    expect(ids("retro-actions", { retroBoards: wins, impediments })).toEqual([]);
    const stop = ours(say("b", "Waited two days for staging", "stop"));
    expect(ids("retro-actions", { retroBoards: stop, impediments })).toEqual([
      "retro-actions-came-back",
    ]);
  });

  it("counts an action finished where it was sent on to as done, as the page does", () => {
    const archived = (n: number, cards: RetroCard[]) =>
      board(`retro:2026-0${n}-01`, cards, { archivedAt: `2026-0${n}-01T10:00:00Z` });
    const sent = (id: string) =>
      action(id, {
        dueDate: "2026-10-01",
        sentTo: [{ route: "impediment", targetId: "imp1", at: "2026-09-30T09:00:00Z" }],
      });
    const retroBoards = [
      archived(7, [sent("a1")]),
      archived(8, [sent("b1")]),
      archived(9, [sent("c1")]),
      // The next retro has started, so all three are rated.
      board("retro:current", []),
    ];
    const impediment = {
      id: "imp1",
      title: "Staging down",
      severity: "high" as const,
      raisedAt: "2026-09-30",
    };
    expect(ids("retro-actions", { retroBoards, impediments: [impediment] })).toEqual([
      "retro-actions-overdue",
      "retro-actions-low-follow-through",
    ]);
    const resolved = { ...impediment, resolvedAt: "2026-10-02" };
    expect(ids("retro-actions", { retroBoards, impediments: [resolved] })).toEqual([]);
  });

  it("sends a theme that came back after its action was done to Root Cause", () => {
    const past = (day: string, cards: RetroCard[]) =>
      board(`retro:${day}`, cards, { archivedAt: `${day}T10:00:00Z` });
    const boards = [
      past("2026-09-01", [
        action("a1", { text: "Fix staging data", done: true, doneAt: "2026-09-10T09:00:00Z" }),
        action("a2", { text: "Staging was down", isActionItem: false }),
      ]),
      past("2026-09-15", [action("b1", { text: "Staging data stale", isActionItem: false })]),
      past("2026-09-29", [action("c1", { text: "Waited for staging", isActionItem: false })]),
    ];
    expect(steps("retro-actions", { retroBoards: boards })).toContainEqual({
      id: "retro-actions-came-back",
      label: "Find the root cause of “staging”",
      detail: "It came up again after “Fix staging data” was done.",
      href: "/root-cause",
    });
  });
});

describe("squad-session", () => {
  const sourceRef = { tool: "squad-session", id: "s1-0" };
  const past = (cards: RetroCard[]) =>
    board("retro:2026-10-01", cards, { archivedAt: "2026-10-01T10:00:00Z" });

  it("counts an action carried onto a later retro once, until its copy is done", () => {
    const first = action("a1", { sourceRef });
    const copy = action("a2", { sourceRef, carriedFrom: "a1" });
    const open = steps("squad-session", {
      retroBoards: [board("retro:current", [copy]), past([first])],
    });
    expect(open.map((s) => s.detail)).toEqual(["1 action from your squad sessions is still open."]);
    expect(
      ids("squad-session", {
        retroBoards: [board("retro:current", [{ ...copy, done: true }]), past([first])],
      })
    ).toEqual([]);
  });

  it("is quiet once the action is finished where it was sent on to", () => {
    const sent = action("a1", {
      sourceRef,
      sentTo: [{ route: "impediment", targetId: "imp1", at: "2026-10-02T09:00:00Z" }],
    });
    const impediment = {
      id: "imp1",
      title: "Staging down",
      severity: "high" as const,
      raisedAt: "2026-10-02",
    };
    const retroBoards = [board("retro:current", [sent])];
    expect(ids("squad-session", { retroBoards, impediments: [impediment] })).toEqual([
      "squad-session-follow-up",
    ]);
    expect(
      ids("squad-session", {
        retroBoards,
        impediments: [{ ...impediment, resolvedAt: "2026-10-05" }],
      })
    ).toEqual([]);
  });
});

describe("premortem", () => {
  const risk = (id: string, over: Partial<Risk> = {}): Risk => ({
    id,
    title: id,
    probability: 3,
    impact: 3,
    raisedAt: "2026-10-20",
    status: "open",
    sourceRef: { tool: "premortem", id: `c-${id}` },
    ...over,
  });
  const planned = (id: string, over: Partial<Risk> = {}) =>
    risk(id, { mitigation: "Pair on it", ...over });

  it("asks for mitigations first", () => {
    expect(steps("premortem", { risks: [risk("r0")] })[0]).toMatchObject({
      id: "premortem-mitigations",
      detail: "1 risk from the premortem has no mitigation yet.",
    });
  });

  it("then asks for mitigation dates on the open ones", () => {
    expect(
      steps("premortem", {
        risks: [
          planned("r1"),
          planned("r2", { mitigationDueAt: "2026-11-01" }),
          planned("r3", { status: "closed" }),
        ],
      })[0].detail
    ).toBe("1 risk from the premortem is open with no due date.");
    expect(ids("premortem", { risks: [planned("r2", { mitigationDueAt: "2026-11-01" })] })).toEqual(
      []
    );
  });
});

describe("liberating-structures", () => {
  const favourites = (ids: string[]) => [
    {
      id: "liberatingStructures:current",
      favorites: ids.map((structureId, i) => ({ id: `f${i}`, structureId, ts: "2026-10-01" })),
    },
  ];
  // The sprint's last day at 14:30: review is done, the retro is at 15:30.
  const lastDay = sprint({ startDate: "2026-10-13", endDate: "2026-10-26" });
  const at = () => vi.setSystemTime(new Date("2026-10-26T14:30:00"));

  it("suggests a saved structure that suits the next ceremony", () => {
    at();
    const forRetro = LS_CATALOG.find((x) => x.ceremonies.includes("retro"));
    expect(forRetro).toBeDefined();
    const [step] = steps("liberating-structures", {
      liberatingStructures: favourites([forRetro!.id]),
      sprints: [lastDay],
      ceremonyCadences: [],
    });
    expect(step).toMatchObject({
      id: "ls-use-in-ceremony",
      label: `Use ${forRetro!.name} in the Sprint Retrospective`,
    });
    expect(step.href).toBe(
      forRetro!.ceremonyTimerAgenda
        ? `/ceremony-timer?agenda=${forRetro!.ceremonyTimerAgenda}`
        : "/retro?sprint=s2"
    );
  });

  it("stays quiet with no fitting favourite, or none at all", () => {
    at();
    const notForRetro = LS_CATALOG.find((x) => !x.ceremonies.includes("retro"));
    expect(
      ids("liberating-structures", {
        liberatingStructures: favourites([notForRetro!.id, "not-a-structure"]),
        sprints: [lastDay],
        ceremonyCadences: [],
      })
    ).toEqual([]);
    expect(
      ids("liberating-structures", {
        liberatingStructures: [],
        sprints: [lastDay],
        ceremonyCadences: [],
      })
    ).toEqual([]);
  });

  // Workshop runs (P3.8 a2): a done run's lines never sent on, and How-Now-Wow's Wow ideas.
  const real = (run: WorkshopRun, id: string): WorkshopRun => ({ ...run, id });
  const [ldj, force, hnw] = buildRunsExample(new Date("2026-12-06T10:00:00Z"));

  it("points a done run's lines never sent on to the run", () => {
    const run = real(ldj, "wsrun_ldj");
    const [step] = steps("liberating-structures", { workshopRuns: [run] });
    expect(step).toMatchObject({
      id: "ls-run-send-wsrun_ldj",
      label: "Send the Lightning Decision Jam run's “First steps” on",
      detail: "3 lines from “Releases slip every sprint” haven't been sent anywhere yet.",
      href: "/liberating-structures?run=wsrun_ldj",
    });
    // Once each line has a link on one of its routes, the run is quiet.
    const sent = {
      ...run,
      sections: {
        ...run.sections,
        steps: run.sections.steps.map((i) => ({
          ...i,
          sentTo: [{ route: "retro-action" as const, targetId: `c-${i.id}`, at: "2026-12-06" }],
        })),
      },
    };
    expect(ids("liberating-structures", { workshopRuns: [sent] })).toEqual([]);
  });

  it("asks to test How-Now-Wow's Wow ideas, and to send its Now ideas on", () => {
    const run = real(hnw, "wsrun_hnw");
    const out = steps("liberating-structures", { workshopRuns: [run] });
    expect(out.map((s) => s.id)).toEqual(["ls-run-test-wow-wsrun_hnw", "ls-run-send-wsrun_hnw"]);
    expect(out[0]).toMatchObject({
      label: "Test the Wow ideas in the Hypothesis Tracker",
      detail: "3 Wow ideas from “Experiments for next quarter” aren't being tested yet.",
      href: "/liberating-structures?run=wsrun_hnw",
    });
    expect(out[1].detail).toBe(
      "3 lines from “Experiments for next quarter” haven't been sent anywhere yet."
    );
  });

  it("never counts an open run or an example run", () => {
    expect(ids("liberating-structures", { workshopRuns: [real(force, "wsrun_ff")] })).toEqual([]);
    expect(ids("liberating-structures", { workshopRuns: [ldj, hnw] })).toEqual([]);
  });
});

describe("six-hats", () => {
  it("leads a proposed decision to the Decision Log and a risky session to a premortem", () => {
    const out = steps("six-hats", {
      decisions: [
        {
          id: "d1",
          title: "Monorepo",
          decision: "Move",
          status: "proposed",
          sourceRef: { tool: "six-hats", id: "sh1" },
        } as never,
      ],
      sixHatsSessions: [
        {
          id: "sh1",
          topic: "Monorepo",
          order: ["black"],
          roundMinutes: 5,
          startedAt: "2026-10-24T08:00:00Z",
        },
      ],
      sixHatsThoughts: ["1", "2", "3"].map((n) => ({
        id: `t${n}`,
        hat: "black" as const,
        text: `Risk ${n}`,
        loggedAt: "2026-10-24T08:10:00Z",
        sessionId: "sh1",
      })),
    });
    expect(out.map((s) => [s.id, s.href])).toEqual([
      ["six-hats-decide", "/decision-log?id=d1"],
      ["six-hats-premortem", "/premortem"],
    ]);
    expect(out[0].label).toBe("Record the decision on “Monorepo”");
  });
});

describe("design-sprint", () => {
  it("points drafted hypotheses and unrefined stories onward", () => {
    const out = steps("design-sprint", {
      hypothesisTrackers: [
        {
          id: "hypothesisTracker:current",
          hypotheses: [
            {
              id: "h1",
              status: "drafted",
              sourceRef: { tool: "design-sprint", id: "o1" },
            } as never,
          ],
        },
      ],
      stories: [
        { id: "st", title: "S", status: "backlog", sourceRef: { tool: "design-sprint", id: "o2" } },
      ],
    });
    expect(out.map((s) => s.id)).toEqual(["design-sprint-hypotheses", "design-sprint-refine"]);
  });
});

describe("root-cause", () => {
  const analysis = (id: string, over: Partial<RootCauseAnalysis> = {}): RootCauseAnalysis => ({
    id,
    title: `Problem ${id}`,
    problem: "",
    method: "five-whys",
    whys: [],
    causes: [],
    createdAt: "2026-10-20T09:00:00.000Z",
    updatedAt: "2026-10-20T09:00:00.000Z",
    ...over,
  });

  it("asks for a countermeasure once a root cause is named, newest first", () => {
    expect(
      steps("root-cause", {
        rootCauseAnalyses: [
          analysis("rca_old", { rootCause: "A", updatedAt: "2026-10-01T09:00:00.000Z" }),
          analysis("rca_new", { rootCause: "B", updatedAt: "2026-10-22T09:00:00.000Z" }),
        ],
      })
    ).toEqual([
      {
        id: "root-cause-countermeasure",
        label: "Agree a countermeasure for “Problem rca_new”",
        detail: "2 analyses have a root cause and nothing agreed yet to change it.",
        href: "/root-cause?analysis=rca_new",
      },
    ]);
  });

  it("sends an agreed countermeasure to Retro Actions, and stops once it's there", () => {
    const agreed = analysis("rca_1", { rootCause: "A", countermeasure: "Do B" });
    expect(steps("root-cause", { rootCauseAnalyses: [agreed] })).toEqual([
      expect.objectContaining({ id: "root-cause-send", href: "/root-cause?analysis=rca_1" }),
    ]);
    const sent = {
      ...agreed,
      sentTo: [{ route: "retro-action" as const, targetId: "c1", at: "2026-10-23T09:00:00Z" }],
    };
    const retroBoards = [board("retro:current", [action("c1", { text: "Do B" })])];
    expect(ids("root-cause", { rootCauseAnalyses: [sent], retroBoards })).toEqual([]);
    // The action was deleted in Retro Actions: the countermeasure is to send again.
    expect(ids("root-cause", { rootCauseAnalyses: [sent], retroBoards: [] })).toEqual([
      "root-cause-send",
    ]);
  });

  it("asks where to act in a causal loop that closes with no root cause yet", () => {
    const loop = {
      nodes: [
        { id: "e", text: "Errors" },
        { id: "t", text: "Tickets" },
        { id: "a", text: "Alerts" },
      ],
      links: [
        { id: "l1", from: "e", to: "t", polarity: "same" as const },
        { id: "l2", from: "t", to: "e", polarity: "same" as const },
        { id: "l3", from: "t", to: "a", polarity: "opposite" as const },
        { id: "l4", from: "a", to: "t", polarity: "same" as const },
      ],
    };
    expect(steps("root-cause", { rootCauseAnalyses: [analysis("rca_loop", { loop })] })).toEqual([
      {
        id: "root-cause-loop",
        label: "Pick where to act in “Problem rca_loop”",
        detail:
          "“Tickets” sits in the most of its 2 loops: mark it as the root cause if that's where to act.",
        href: "/root-cause?analysis=rca_loop",
      },
    ]);
    // One loop has no busiest thing; a named root cause, or no loop closing, asks nothing.
    const one = { nodes: loop.nodes.slice(0, 2), links: loop.links.slice(0, 2) };
    expect(
      steps("root-cause", { rootCauseAnalyses: [analysis("rca_one", { loop: one })] })[0]
    ).toMatchObject({
      id: "root-cause-loop",
      detail: "Its causal loop closes 1 loop: mark the thing to act on as the root cause.",
    });
    expect(
      ids("root-cause", { rootCauseAnalyses: [analysis("rca_x", { loop, rootCause: "Tickets" })] })
    ).toEqual(["root-cause-countermeasure"]);
    const open = { nodes: loop.nodes, links: loop.links.slice(0, 1) };
    expect(ids("root-cause", { rootCauseAnalyses: [analysis("rca_y", { loop: open })] })).toEqual(
      []
    );
    expect(ids("root-cause", { rootCauseAnalyses: [analysis("example-rca", { loop })] })).toEqual(
      []
    );
  });

  it("ignores example analyses and stays quiet with nothing to do", () => {
    expect(
      ids("root-cause", { rootCauseAnalyses: [analysis("example-rca", { rootCause: "A" })] })
    ).toEqual([]);
    expect(ids("root-cause", { rootCauseAnalyses: [analysis("rca_2")] })).toEqual([]);
    expect(ids("root-cause", {})).toEqual([]);
  });

  it("reads malformed synced rows as the page does instead of throwing", () => {
    // A synced row can hold anything: an object for sentTo, a number for the
    // root cause or the date, and rows that aren't analyses at all.
    const odd = [
      {
        ...analysis("rca_obj"),
        countermeasure: "Do B",
        sentTo: { route: "retro-action", targetId: "c1" },
      },
      { ...analysis("rca_num"), rootCause: 42, updatedAt: 7 },
      { ...analysis("rca_named"), rootCause: "A" },
      null,
      "rca_text",
      { title: "no id" },
    ] as unknown as RootCauseAnalysis[];
    expect(() => steps("root-cause", { rootCauseAnalyses: odd })).not.toThrow();
    expect(ids("root-cause", { rootCauseAnalyses: odd })).toEqual([
      "root-cause-countermeasure",
      "root-cause-send",
    ]);
    expect(steps("root-cause", { rootCauseAnalyses: odd })[1].href).toBe(
      "/root-cause?analysis=rca_obj"
    );
  });
});

describe("icebreaker", () => {
  it("leads on to a ceremony starting within the hour", () => {
    // Monday 26 Oct at 09:00; the default Daily Scrum is at 09:30.
    vi.setSystemTime(new Date("2026-10-26T09:00:00"));
    expect(steps("icebreaker", { sprints: [sprint()], ceremonyCadences: [] })[0]).toMatchObject({
      id: "icebreaker-ceremony",
      label: "Go on to the Daily Scrum",
      href: "/standup?sprint=s2",
    });
    vi.setSystemTime(new Date("2026-10-24T09:00:00"));
    expect(ids("icebreaker", { sprints: [sprint()], ceremonyCadences: [] })).toEqual([]);
  });
});

describe("card-decks", () => {
  const story = (id: string, over: Partial<Story> = {}): Story => ({
    id,
    title: `Story ${id}`,
    status: "backlog",
    points: 3,
    ...over,
  });

  it("leads on to a ceremony starting within the hour", () => {
    // Monday 26 Oct at 09:00; the default Daily Scrum is at 09:30.
    vi.setSystemTime(new Date("2026-10-26T09:00:00"));
    expect(
      steps("card-decks", { sprints: [sprint()], ceremonyCadences: [], stories: [] })[0]
    ).toMatchObject({
      id: "card-decks-ceremony",
      label: "Go on to the Daily Scrum",
      href: "/standup?sprint=s2",
    });
    vi.setSystemTime(new Date("2026-10-24T09:00:00"));
    expect(ids("card-decks", { sprints: [sprint()], ceremonyCadences: [], stories: [] })).toEqual(
      []
    );
  });

  it("takes the story-splitting cards to the big backlog stories, examples, done and planned ones left out", () => {
    const out = steps("card-decks", {
      sprints: [],
      ceremonyCadences: [],
      stories: [
        story("a", { points: 13 }),
        story("b", { points: 20 }),
        story("c", { points: 5 }),
        story("d", { points: 21, status: "done" }),
        story("e", { points: 13, sprintId: "s2" }),
        story("example-f", { points: 40 }),
      ],
    });
    expect(out).toEqual([
      {
        id: "card-decks-split",
        label: "Split the big stories in Refinement",
        detail:
          "2 stories on the backlog are 13 points or more. Take the story-splitting cards along.",
        href: "/refinement",
      },
    ]);
  });
});
