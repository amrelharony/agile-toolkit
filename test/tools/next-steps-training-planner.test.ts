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
import { SKILLS_MATRIX_ID } from "@/lib/skills/coverage";
import {
  emptyWorkspace,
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
