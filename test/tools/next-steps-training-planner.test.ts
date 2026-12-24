/**
 * Training Planner's next steps (lib/training/next-step, through its lazy
 * rule in lib/tools/next-steps.ts): log a session for a plan whose day has
 * passed, take open questions to a community, and plan a session on a skill
 * nobody can do yet. Example plans, members and skills never count, a
 * question whose topic was removed counts as open again, a skill with an
 * open pair or a plan is left out, and every step links to the page.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { getNextStepRule, loadNextStepRule } from "@/lib/tools/next-steps";
import { trainingPlannerSteps, type TrainingPlannerStepsInput } from "@/lib/training/next-step";
import { questionTopicSource } from "@/lib/training/model";
import {
  COMMUNITY_TOPIC_FULL,
  COMMUNITY_TOPIC_GONE,
  COMMUNITY_TOPIC_PICK,
  COMMUNITY_TOPIC_THERE,
  COMMUNITY_TOPIC_TOO_BIG,
  communityTopicProblemIn,
} from "@/lib/handoffs/targets/community-topic";
import { SKILLS_MATRIX_ID } from "@/lib/skills/coverage";
import {
  ENTITY_ROW_MAX_BYTES,
  TOOL_LIST_MAX,
  emptyWorkspace,
  type CommunityTopic,
  type PracticeCommunity,
  type SkillsMatrix,
  type TeamMember,
  type TrainingPlan,
  type Workspace,
} from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";

const AT = "2026-11-20T09:00:00.000Z";
const TODAY = "2026-11-25";

const plan = (over: Partial<TrainingPlan> = {}): TrainingPlan => ({
  id: "tplan_a",
  title: "Scrum in a morning",
  objectives: [],
  modules: [],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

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

const member = (id: string, name: string): TeamMember => ({ id, name }) as TeamMember;

const matrix = (over: Partial<SkillsMatrix> = {}): SkillsMatrix => ({
  id: SKILLS_MATRIX_ID,
  members: [],
  skills: [
    { id: "s_k8s", name: "Kubernetes" },
    { id: "s_sql", name: "SQL" },
  ],
  grid: { s_k8s: { m1: 1, m2: 0 }, s_sql: { m1: 3, m2: 1 } },
  version: 2,
  training: [],
  ...over,
});

const input = (over: Partial<TrainingPlannerStepsInput> = {}): TrainingPlannerStepsInput => ({
  plans: [],
  communities: [],
  matrices: [],
  members: [],
  ...over,
});
const ids = (over: Partial<TrainingPlannerStepsInput>) =>
  trainingPlannerSteps(input(over), TODAY).map((s) => s.id);

describe("log how a plan went", () => {
  it("asks after a planned day has passed with nothing logged", () => {
    const steps = trainingPlannerSteps(input({ plans: [plan({ date: "2026-11-21" })] }), TODAY);
    expect(steps).toEqual([
      {
        id: "training-log",
        label: "Log how “Scrum in a morning” went",
        detail: "It was planned for 21 Nov 2026, and no session has been logged since.",
        href: "/training-planner?plan=tplan_a",
      },
    ]);
  });

  it("stays quiet once a session is logged on or after the day, before the day, and for examples", () => {
    const delivered = plan({
      date: "2026-11-21",
      deliveries: [{ id: "d1", date: "2026-11-21", source: "typed", createdAt: AT }],
    });
    expect(ids({ plans: [delivered] })).toEqual([]);
    expect(ids({ plans: [plan({ date: TODAY })] })).toEqual([]);
    expect(ids({ plans: [plan({ id: exampleId("plan-1"), date: "2026-11-01" })] })).toEqual([]);
  });
});

describe("take open questions to a community", () => {
  const asked = plan({
    questions: [
      { id: "q1", text: "How do we size spikes?" },
      { id: "q2", text: "Who owns the Definition of Done?" },
    ],
  });

  it("counts the questions not sent, once there is a real community", () => {
    const steps = trainingPlannerSteps(
      input({ plans: [asked], communities: [community()] }),
      TODAY
    );
    expect(steps).toEqual([
      {
        id: "training-questions",
        label: "Take 2 open questions to your community",
        detail: "Raised in “Scrum in a morning” and not sent yet.",
        href: "/training-planner?plan=tplan_a",
      },
    ]);
    expect(ids({ plans: [asked] })).toEqual([]);
    expect(ids({ plans: [asked], communities: [community({ id: exampleId("cop") })] })).toEqual([]);
  });

  it("leaves out a question whose topic is there, and counts it again once the topic is gone", () => {
    const sent = plan({
      questions: [
        {
          id: "q1",
          text: "How do we size spikes?",
          sentTo: [{ route: "community-topic", targetId: "t1", at: AT }],
        },
      ],
    });
    const withTopic = community({
      topics: [
        { id: "t1", title: "How do we size spikes?", votes: 0, status: "open", createdAt: AT },
      ],
    });
    expect(ids({ plans: [sent], communities: [withTopic] })).toEqual([]);
    const steps = trainingPlannerSteps(input({ plans: [sent], communities: [community()] }), TODAY);
    expect(steps[0].label).toBe("Take 1 open question to your community");
  });

  const topic = (
    id: string,
    title: string,
    over: Partial<CommunityTopic> = {}
  ): CommunityTopic => ({
    id,
    title,
    votes: 0,
    status: "open",
    createdAt: AT,
    ...over,
  });
  /** What the plan page's Send to says about each of `p`'s questions, in this workspace. */
  const pageSays = (p: TrainingPlan, communities: PracticeCommunity[]) =>
    (p.questions ?? []).map((q) => communityTopicProblemIn(communities, questionTopicSource(p, q)));

  it("leaves out a question the community already has as a topic, as the page greys it", () => {
    // Added by hand (or from another tool), in other case and spacing: never sent from the plan.
    const has = community({ topics: [topic("t9", "  how do we SIZE   spikes? ")] });
    expect(pageSays(asked, [has])).toEqual([COMMUNITY_TOPIC_THERE, null]);
    const steps = trainingPlannerSteps(input({ plans: [asked], communities: [has] }), TODAY);
    expect(steps.map((s) => s.label)).toEqual(["Take 1 open question to your community"]);
    const both = community({
      topics: [
        topic("t8", "How do we size spikes?"),
        topic("t9", "Who owns the Definition of Done?"),
      ],
    });
    expect(ids({ plans: [asked], communities: [both] })).toEqual([]);
  });

  it("asks for nothing while the community's topic list is full or its row can't hold another", () => {
    const full = community({
      topics: Array.from({ length: TOOL_LIST_MAX.communityTopics }, (_, i) =>
        topic(`t${i}`, `Topic ${i}`)
      ),
    });
    expect(pageSays(asked, [full])).toEqual([COMMUNITY_TOPIC_FULL, COMMUNITY_TOPIC_FULL]);
    expect(ids({ plans: [asked], communities: [full] })).toEqual([]);
    const big = community({
      topics: [topic("t0", "Old", { detail: "x".repeat(ENTITY_ROW_MAX_BYTES) })],
    });
    expect(pageSays(asked, [big])).toEqual([COMMUNITY_TOPIC_TOO_BIG, COMMUNITY_TOPIC_TOO_BIG]);
    expect(ids({ plans: [asked], communities: [big] })).toEqual([]);
  });

  it("still asks when the plan only has to pick a community, or another for a removed one", () => {
    const two = [community(), community({ id: "cop_2", name: "Design chapter" })];
    expect(pageSays(asked, two)).toEqual([COMMUNITY_TOPIC_PICK, COMMUNITY_TOPIC_PICK]);
    expect(trainingPlannerSteps(input({ plans: [asked], communities: two }), TODAY)[0].label).toBe(
      "Take 2 open questions to your community"
    );
    const gone = { ...asked, communityId: "cop_removed" };
    expect(pageSays(gone, [community()])).toEqual([COMMUNITY_TOPIC_GONE, COMMUNITY_TOPIC_GONE]);
    expect(ids({ plans: [gone], communities: [community()] })).toEqual(["training-questions"]);
    // The plan's own community is the one checked: a topic another community has doesn't count.
    const named = { ...asked, communityId: "cop_2" };
    const elsewhere = [community({ topics: [topic("t9", "How do we size spikes?")] }), two[1]];
    expect(pageSays(named, elsewhere)).toEqual([null, null]);
    expect(
      trainingPlannerSteps(input({ plans: [named], communities: elsewhere }), TODAY)[0].label
    ).toBe("Take 2 open questions to your community");
  });
});

describe("plan a session on a skill nobody can do", () => {
  const team = [member("m1", "Dee"), member("m2", "Sam")];

  it("names the first gap, not a skill one person holds", () => {
    const steps = trainingPlannerSteps(input({ matrices: [matrix()], members: team }), TODAY);
    expect(steps).toEqual([
      {
        id: "training-gap",
        label: "Plan a session on Kubernetes",
        detail: "Nobody on the team can do Kubernetes yet, and no training plan covers it.",
        href: "/training-planner?skill=s_k8s",
      },
    ]);
  });

  it("leaves out a skill with an open pair, a plan for it, or a plan naming it", () => {
    const pair = matrix({
      training: [{ id: "p1", skillId: "s_k8s", learnerId: "m1", toLevel: 2, createdAt: AT }],
    });
    expect(ids({ matrices: [pair], members: team })).toEqual([]);
    // Its learner left the team: nobody is learning it.
    expect(
      trainingPlannerSteps(input({ matrices: [pair], members: [team[1]] }), TODAY)[0]?.label
    ).toBe("Plan a session on Kubernetes");
    expect(
      ids({ matrices: [matrix()], members: team, plans: [plan({ skillId: "s_k8s" })] })
    ).toEqual([]);
    expect(
      ids({ matrices: [matrix()], members: team, plans: [plan({ title: "Kubernetes basics" })] })
    ).toEqual([]);
    // An example plan covers nothing.
    expect(
      ids({
        matrices: [matrix()],
        members: team,
        plans: [plan({ id: exampleId("plan-1"), skillId: "s_k8s" })],
      })
    ).toEqual(["training-gap"]);
  });

  it("never counts example skills or example members", () => {
    const exampleSkill = matrix({
      skills: [{ id: exampleId("skill-k8s"), name: "Kubernetes" }],
      grid: { [exampleId("skill-k8s")]: { m1: 1, m2: 0 } },
    });
    expect(ids({ matrices: [exampleSkill], members: team })).toEqual([]);
    expect(
      ids({
        matrices: [matrix()],
        members: [member(exampleId("p1"), "Ex"), member(exampleId("p2"), "Am")],
      })
    ).toEqual([]);
  });
});

describe("through the registered rule", () => {
  beforeAll(async () => {
    await loadNextStepRule("training-planner");
  });

  it("reads the workspace's plans, communities, matrix and team", () => {
    const rule = getNextStepRule("training-planner")!;
    const ws = {
      ...emptyWorkspace,
      trainingPlans: [plan({ date: "2020-01-01" })],
      teamMembers: [member("m1", "Dee"), member("m2", "Sam")],
      skillsMatrices: [matrix()],
    } as Workspace;
    expect(rule.steps(rule.select(ws)).map((s) => s.id)).toEqual(["training-log", "training-gap"]);
    expect(rule.steps(rule.select(emptyWorkspace as Workspace))).toEqual([]);
  });
});
