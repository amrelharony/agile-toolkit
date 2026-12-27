/**
 * The Community of Practice Kit's next steps (lib/community/next-step,
 * through the registered lazy rule): hold the next session of an active
 * community that hasn't met for twice its rhythm (or 30 days after it
 * started), take a pulse after 3 sessions with none in 90 days, and plan a
 * session in Training Planner on a top topic with 3 votes, no session and no
 * plan. Examples never count, and every step links to a page that exists.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import path from "node:path";
import { communitySteps, type CommunityStepsInput } from "@/lib/community/next-step";
import { todayIso } from "@/lib/sprints/series";
import { getNextStepRule, loadNextStepRule } from "@/lib/tools/next-steps";
import {
  COMMUNITY_PULSE_QUESTION_IDS,
  emptyWorkspace,
  type CommunityPulse,
  type CommunitySession,
  type CommunityTopic,
  type PracticeCommunity,
  type TrainingPlan,
  type Workspace,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { CAIRO_NEW_YEAR, NEW_YORK_EVENING, inZone } from "../utils/in-zone";

beforeAll(async () => {
  await loadNextStepRule("community-of-practice");
});

const TODAY = "2026-11-20";
const AT = "2026-01-01T09:00:00.000Z";
const community = (over: Partial<PracticeCommunity> = {}): PracticeCommunity => ({
  id: "cop_1",
  name: "Testing guild",
  kind: "guild",
  status: "active",
  sections: {},
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const session = (
  id: string,
  date: string,
  over: Partial<CommunitySession> = {}
): CommunitySession => ({
  id,
  communityId: "cop_1",
  date,
  title: id,
  format: "talk",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});
const topic = (id: string, votes: number, over: Partial<CommunityTopic> = {}): CommunityTopic => ({
  id,
  title: `Topic ${id}`,
  votes,
  status: "open",
  createdAt: AT,
  ...over,
});
const pulse = (at: string): CommunityPulse => ({
  id: `p-${at}`,
  at,
  source: "count",
  responses: 6,
  counts: Object.fromEntries(
    COMMUNITY_PULSE_QUESTION_IDS.map((q) => [q, [0, 0, 2, 2, 2]])
  ) as CommunityPulse["counts"],
});
const input = (over: Partial<CommunityStepsInput>): CommunityStepsInput => ({
  communities: [],
  sessions: [],
  plans: [],
  ...over,
});
const ids = (s: Partial<CommunityStepsInput>, today = TODAY) =>
  communitySteps(input(s), today).map((x) => x.id);

describe("communitySteps", () => {
  it("says nothing with no community, or before today is known", () => {
    expect(ids({})).toEqual([]);
    expect(ids({ communities: [community()] }, "")).toEqual([]);
  });

  it.each([
    ["Africa/Cairo", CAIRO_NEW_YEAR, "1 Jan 2027"],
    ["America/New_York", NEW_YORK_EVENING, "24 Dec 2026"],
  ])("says the day a community started by the clock in %s", (zone, createdAt, day) =>
    inZone(zone, () => {
      const [step] = communitySteps(
        input({ communities: [community({ createdAt })] }),
        "2027-03-01"
      );
      expect(step.detail).toBe(`It started on ${day} and hasn't met yet.`);
    })
  );

  it("asks for the next session after twice the rhythm, or 30 days after it started", () => {
    const monthly = community({ cadence: { every: "monthly", from: "2026-06-01" } });
    expect(ids({ communities: [monthly], sessions: [session("s", "2026-10-01")] })).toEqual([]);
    const [step] = communitySteps(
      input({ communities: [monthly], sessions: [session("s", "2026-08-03")] }),
      TODAY
    );
    expect(step).toEqual({
      id: "community-session",
      label: "Hold the next Testing guild session",
      detail: "The last one was on 3 Aug 2026, and it meets every month.",
      href: "/community-of-practice?community=cop_1",
    });
    const fresh = community({ cadence: { every: "weekly", from: "2026-10-01" } });
    expect(communitySteps(input({ communities: [fresh] }), TODAY)[0]).toMatchObject({
      id: "community-session",
      detail: "It started on 1 Oct 2026 and hasn't met yet.",
    });
    expect(ids({ communities: [{ ...monthly, status: "resting" }] })).toEqual([]);
  });

  it("asks for a pulse after 3 sessions and none in 90 days", () => {
    const sessions = [
      session("a", "2026-10-01"),
      session("b", "2026-10-20"),
      session("c", "2026-11-10"),
    ];
    expect(communitySteps(input({ communities: [community()], sessions }), TODAY)).toContainEqual({
      id: "community-pulse",
      label: "Take Testing guild's pulse",
      detail: "3 sessions and no pulse yet.",
      href: "/community-of-practice?community=cop_1",
    });
    expect(ids({ communities: [community({ pulses: [pulse("2026-10-15")] })], sessions })).toEqual(
      []
    );
    const old = community({ pulses: [pulse("2026-07-01")] });
    expect(communitySteps(input({ communities: [old], sessions }), TODAY)).toContainEqual(
      expect.objectContaining({ id: "community-pulse", detail: "3 sessions since the last pulse." })
    );
  });

  it("asks to plan a session on the top topic with 3 votes, no session and no plan", () => {
    const c = community({ status: "forming", topics: [topic("t1", 2), topic("t2", 4)] });
    const [step] = communitySteps(input({ communities: [c] }), TODAY);
    expect(step).toEqual({
      id: "community-topic",
      label: "Plan a session on “Topic t2”",
      detail: "4 votes, and no session or training plan yet.",
      href: "/training-planner?topic=t2",
    });
    const plan = {
      id: "tplan_1",
      title: "Plan",
      objectives: [],
      modules: [],
      sourceRef: { tool: "community-of-practice", id: "t2" },
      createdAt: AT,
      updatedAt: AT,
    } as unknown as TrainingPlan;
    expect(ids({ communities: [c], plans: [plan] })).toEqual([]);
    expect(
      ids({ communities: [c], sessions: [session("s", "2026-11-19", { topicIds: ["t2"] })] })
    ).toEqual([]);
    expect(
      ids({ communities: [community({ status: "forming", topics: [topic("t1", 2)] })] })
    ).toEqual([]);
  });

  it("never counts the example, its sessions or an example plan", () => {
    const ex = community({
      id: exampleId("cop"),
      cadence: { every: "weekly", from: "2026-01-01" },
      topics: [topic(exampleId("t"), 9)],
    });
    expect(ids({ communities: [ex] })).toEqual([]);
    const plan = {
      id: exampleId("tplan"),
      title: "Example plan",
      sourceRef: { tool: "community-of-practice", id: "t9" },
      createdAt: AT,
      updatedAt: AT,
    } as unknown as TrainingPlan;
    const c = community({ status: "forming", topics: [topic("t9", 5)] });
    expect(ids({ communities: [c], plans: [plan] })).toEqual(["community-topic"]);
    const exampleSession = session(exampleId("s"), "2026-11-19", { topicIds: ["t9"] });
    expect(ids({ communities: [c], sessions: [exampleSession] })).toEqual(["community-topic"]);
  });
});

describe("the registered rule", () => {
  it("reads the workspace and links only to pages that exist", () => {
    const rule = getNextStepRule("community-of-practice");
    if (!rule) throw new Error("no rule");
    const today = todayIso();
    const longAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 200 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const ws = {
      ...emptyWorkspace,
      practiceCommunities: [
        community({
          cadence: { every: "weekly", from: longAgo },
          topics: [topic("t1", 5)],
        }),
      ],
      communitySessions: [session("a", longAgo), session("b", longAgo), session("c", longAgo)],
    } as Workspace;
    const steps = rule.steps(rule.select(ws));
    expect(steps.map((s) => s.id)).toEqual([
      "community-session",
      "community-pulse",
      "community-topic",
    ]);
    for (const s of steps) {
      const route = s.href.split("?")[0].slice(1);
      expect(
        existsSync(path.join(process.cwd(), "src/app/(tools)", route, "page.tsx")),
        route
      ).toBe(true);
    }
  });
});
