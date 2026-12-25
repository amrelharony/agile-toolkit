/**
 * Team Assessments' next steps (lib/team-assessments/next-steps), through
 * the tool's lazy rule: talk about a recent round nobody took anywhere
 * (a send counts while its card or impediment is there), follow up focus
 * lines sent on and not done (a Kanban-done action, a deleted card and a
 * deleted impediment included), ask stakeholders about a recent Zombie
 * Scrum round nobody paired (P3.1b), and run a check again after three
 * months. Example rounds and a coach's own conflict views never count.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { getNextStepRule, loadNextStepRule, type NextStep } from "@/lib/tools/next-steps";
import { teamAssessmentSteps } from "@/lib/team-assessments/next-steps";
import {
  emptyWorkspace,
  type AssessmentRound,
  type HandoffLink,
  type Impediment,
  type KanbanBoard,
  type RetroBoard,
  type RetroCard,
  type Workspace,
} from "@/lib/stores/workspace-types";
import type { AssessmentInstrument } from "@/lib/assessments/types";
import { exampleId } from "@/lib/utils/example-id";
import { todayIso } from "@/lib/sprints/series";
import { check, conflictView, every, teamRound } from "../team-assessments/fixtures";

const TODAY = "2026-11-30";

let five: AssessmentInstrument;
let fluency: AssessmentInstrument;
beforeAll(async () => {
  five = await check("five-layers");
  fluency = await check("fluency-zones");
  await loadNextStepRule("team-assessments");
});

const link = (route: HandoffLink["route"], targetId: string): HandoffLink => ({
  route,
  targetId,
  at: "2026-11-20T10:00:00.000Z",
});
const card = (id: string, o: Partial<RetroCard> = {}): RetroCard =>
  ({ id, column: "went-well", text: id, votes: 0, ...o }) as RetroCard;
const board = (cards: RetroCard[]): RetroBoard =>
  ({ id: "retro-current", cards, columns: [], createdAt: TODAY }) as unknown as RetroBoard;

const round = (id: string, date: string, o: Partial<AssessmentRound> = {}) =>
  teamRound(five, every(five, 3), {
    id,
    name: "Q4 check",
    date,
    createdAt: `${date}T10:00:00.000Z`,
    updatedAt: `${date}T10:00:00.000Z`,
    ...o,
  });

const withFocus = (r: AssessmentRound, sentTo: HandoffLink[]): AssessmentRound => ({
  ...r,
  summary: {
    text: "Debate is low.",
    focus: [{ dimensionId: "debate", text: "Hear every view.", sentTo }],
    source: "fallback",
    at: r.createdAt,
  },
});

function steps(o: Partial<Workspace>): NextStep[] {
  return teamAssessmentSteps(
    {
      rounds: o.assessmentRounds,
      boards: o.retroBoards,
      impediments: o.impediments ?? [],
      kanbanBoards: o.kanbanBoards,
      stories: o.stories ?? [],
    },
    TODAY
  );
}
const ids = (s: NextStep[]) => s.map((x) => x.id);

describe("Team Assessments' next steps", () => {
  it("has none without rounds, and none from example rounds", () => {
    expect(steps({})).toEqual([]);
    expect(steps({ assessmentRounds: [round(exampleId("r1"), "2026-11-20")] })).toEqual([]);
  });

  it("runs through the tool's lazy rule", () => {
    const rule = getNextStepRule("team-assessments")!;
    // The rule reads the real day: a round taken today is recent.
    const ws = { ...emptyWorkspace, assessmentRounds: [round("asmt_a", todayIso())] } as Workspace;
    expect(ids(rule.steps(rule.select(ws)))).toContain("team-assessments-talk");
  });

  it("asks to talk about the newest recent round nobody took anywhere", () => {
    const s = steps({
      assessmentRounds: [round("asmt_old", "2026-09-01"), round("asmt_new", "2026-11-20")],
    });
    expect(s[0]).toEqual({
      id: "team-assessments-talk",
      label: "Talk about Five layers of teamwork at the retro",
      detail: "Q4 check, 20 Nov 2026: 10 answered.",
      href: "/team-assessments?round=asmt_new",
    });
    // Older than 30 days: no talk step.
    expect(ids(steps({ assessmentRounds: [round("asmt_old", "2026-10-01")] }))).toEqual([]);
  });

  it("counts a retro topic only while its card is on a board", () => {
    const sent = round("asmt_a", "2026-11-20", { sentTo: [link("retro-topic", "c1")] });
    expect(ids(steps({ assessmentRounds: [sent], retroBoards: [board([card("c1")])] }))).toEqual(
      []
    );
    // The card was deleted: it can be raised again.
    expect(ids(steps({ assessmentRounds: [sent], retroBoards: [board([])] }))).toEqual([
      "team-assessments-talk",
    ]);
  });

  it("follows up focus lines sent on and not done", () => {
    const r = withFocus(round("asmt_a", "2026-11-20"), [link("retro-action", "c1")]);
    const s = steps({
      assessmentRounds: [r],
      retroBoards: [board([card("c1", { isActionItem: true })])],
    });
    expect(s).toEqual([
      {
        id: "team-assessments-follow-up",
        label: "Follow up 1 focus line from team checks",
        detail: "Sent on from a round's summary and not done yet.",
        href: "/retro-actions",
      },
    ]);
  });

  it("reads an action done when its card is, or when what it went on to finished", () => {
    const r = withFocus(round("asmt_a", "2026-11-20"), [link("retro-action", "c1")]);
    const done = steps({
      assessmentRounds: [r],
      retroBoards: [board([card("c1", { isActionItem: true, done: true })])],
    });
    expect(ids(done)).toEqual([]);
    const onKanban = steps({
      assessmentRounds: [r],
      retroBoards: [board([card("c1", { isActionItem: true, sentTo: [link("kanban", "k1")] })])],
      kanbanBoards: [
        { id: "kb", name: "Flow", cards: [{ id: "k1", column: "done" }] } as unknown as KanbanBoard,
      ],
    });
    expect(ids(onKanban)).toEqual([]);
  });

  it("reads an action done when a copy carried onto a later retro is, down the chain", () => {
    const r = withFocus(round("asmt_a", "2026-11-20"), [link("retro-action", "c1")]);
    const archived = (cards: RetroCard[]): RetroBoard =>
      ({
        ...board(cards),
        id: "retro-archived",
        archivedAt: "2026-11-21T10:00:00.000Z",
      }) as RetroBoard;
    const chain = (lastDone: boolean) =>
      steps({
        assessmentRounds: [r],
        retroBoards: [
          board([card("c3", { isActionItem: true, carriedFrom: "c2", done: lastDone })]),
          archived([
            card("c1", { isActionItem: true }),
            card("c2", { isActionItem: true, carriedFrom: "c1" }),
          ]),
        ],
      });
    expect(ids(chain(false))).toEqual(["team-assessments-follow-up"]);
    expect(ids(chain(true))).toEqual([]);
  });

  it("follows an action through its copy once the retro it was first sent to is deleted", () => {
    const r = withFocus(round("asmt_a", "2026-11-20"), [link("retro-action", "deleted")]);
    const later = (done: boolean) =>
      steps({
        assessmentRounds: [r],
        retroBoards: [board([card("c2", { isActionItem: true, carriedFrom: "deleted", done })])],
      });
    expect(ids(later(false))).toEqual(["team-assessments-follow-up"]);
    expect(ids(later(true))).toEqual([]);
  });

  it("leaves out a line whose card or impediment is gone, and sends to impediments on their own", () => {
    const gone = withFocus(round("asmt_a", "2026-11-20"), [
      link("retro-action", "gone"),
      link("impediment", "gone"),
    ]);
    expect(ids(steps({ assessmentRounds: [gone] }))).toEqual(["team-assessments-talk"]);

    const imp = withFocus(round("asmt_a", "2026-11-20"), [link("impediment", "i1")]);
    const open = { id: "i1", title: "Waiting on data", status: "open" } as unknown as Impediment;
    expect(steps({ assessmentRounds: [imp], impediments: [open] })).toEqual([
      expect.objectContaining({
        id: "team-assessments-follow-up",
        label: "Follow up 1 focus line from team checks",
        href: "/impediments",
      }),
    ]);
    const resolved = { ...open, resolvedAt: "2026-11-25T10:00:00.000Z" } as unknown as Impediment;
    expect(ids(steps({ assessmentRounds: [imp], impediments: [resolved] }))).toEqual([]);
  });

  it("asks to run a check again after three months, the longest waiting first", () => {
    const s = steps({
      assessmentRounds: [
        round("asmt_1", "2026-03-01"),
        round("asmt_2", "2026-06-01"),
        teamRound(fluency, every(fluency, 3), { id: "asmt_f1", date: "2026-02-01" }),
        teamRound(fluency, every(fluency, 3), { id: "asmt_f2", date: "2026-05-01" }),
      ],
    });
    expect(s).toEqual([
      {
        id: "team-assessments-run-again",
        label: "Run Fluency zones again",
        detail: "Its last round was on 1 May 2026, over three months ago.",
        href: "/team-assessments?instrument=fluency-zones",
      },
    ]);
    // Run once only: not yet a habit.
    expect(ids(steps({ assessmentRounds: [round("asmt_1", "2026-03-01")] }))).toEqual([]);
  });
});

describe("Team Assessments' next steps, P3.1b", () => {
  let zombie: AssessmentInstrument;
  let outside: AssessmentInstrument;
  let conflict: AssessmentInstrument;
  beforeAll(async () => {
    zombie = await check("zombie-scrum");
    outside = await check("zombie-scrum-outside");
    conflict = await check("conflict-level");
  });

  /** A Zombie Scrum team round already talked about at the retro (so only step 3 can show). */
  const zombieRound = (id: string, date: string, o: Partial<AssessmentRound> = {}) =>
    teamRound(zombie, every(zombie, 3), {
      id,
      name: "Sprint 14 signs of life",
      date,
      createdAt: `${date}T10:00:00.000Z`,
      updatedAt: `${date}T10:00:00.000Z`,
      sentTo: [link("retro-topic", "c1")],
      ...o,
    });
  const talked = { retroBoards: [board([card("c1")])] };

  it("asks stakeholders about a recent Zombie Scrum team round nobody paired", () => {
    const s = steps({ ...talked, assessmentRounds: [zombieRound("asmt_z", "2026-11-10")] });
    expect(s).toEqual([
      {
        id: "team-assessments-stakeholders",
        label: "Ask stakeholders how the team looks from outside",
        detail:
          "Sprint 14 signs of life, 10 Nov 2026: no stakeholders' round is paired with it yet.",
        href: "/team-assessments?round=asmt_z",
      },
    ]);
  });

  it("stays quiet once it's paired, when it's over 60 days old, or for an example", () => {
    const paired = zombieRound("asmt_z", "2026-11-10", { pairId: "pair_1" });
    const theirs = teamRound(outside, every(outside, 3), {
      id: "asmt_o",
      audience: "stakeholders",
      date: "2026-11-12",
      pairId: "pair_1",
    });
    expect(ids(steps({ ...talked, assessmentRounds: [paired, theirs] }))).toEqual([]);
    // The partner deleted: unpaired again.
    expect(ids(steps({ ...talked, assessmentRounds: [paired] }))).toEqual([
      "team-assessments-stakeholders",
    ]);
    expect(
      ids(steps({ ...talked, assessmentRounds: [zombieRound("asmt_old", "2026-09-30")] }))
    ).toEqual([]);
    expect(
      ids(steps({ ...talked, assessmentRounds: [zombieRound(exampleId("z"), "2026-11-10")] }))
    ).toEqual([]);
  });

  it("never counts or names a coach's own conflict view", () => {
    const view = conflictView(conflict, { l3: [1, 1, 1] }, { date: "2026-11-25" });
    const old1 = conflictView(conflict, {}, { id: "asmt_v1", date: "2026-03-01" });
    const old2 = conflictView(conflict, {}, { id: "asmt_v2", date: "2026-05-01" });
    expect(steps({ assessmentRounds: [view, old1, old2] })).toEqual([]);
    for (const step of steps({ assessmentRounds: [view, round("asmt_a", "2026-11-20")] })) {
      expect(JSON.stringify(step)).not.toMatch(/conflict|Release-date/i);
    }
  });
});
