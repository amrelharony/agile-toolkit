/**
 * The Hiring Kit's next steps, through its lazy rule: a competency with no
 * question, questions that aren't about the work, and questions with no
 * stage or a stage with no interviewer. Open plans only, the latest change
 * first; example plans never count; a malformed row neither crashes nor
 * counts as more than its shape.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { getNextStepRule, loadNextStepRule, type NextStep } from "@/lib/tools/next-steps";
import { emptyWorkspace, type HiringPlan, type Workspace } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { hiringSteps } from "@/lib/hiring/next-step";

const AT = "2026-11-30T09:00:00.000Z";
const LATER = "2026-11-30T10:00:00.000Z";

const steps = (ws: Partial<Workspace>): NextStep[] => {
  const rule = getNextStepRule("hiring-kit")!;
  return rule.steps(rule.select({ ...emptyWorkspace, ...ws } as Workspace));
};

const plan = (id: string, over: Partial<HiringPlan> = {}): HiringPlan => ({
  id,
  role: "Scrum Master",
  template: "scrum-master",
  status: "open",
  competencies: [{ id: "c1", name: "Facilitation", weight: 2 }],
  questions: [
    {
      id: "q1",
      competencyId: "c1",
      text: "Tell me about a meeting you ran that went badly.",
      kind: "past",
      lookFor: ["A signal"],
    },
  ],
  stages: [{ id: "s1", name: "Panel", minutes: 60, questionIds: ["q1"], interviewers: ["Ana"] }],
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

beforeAll(async () => {
  await loadNextStepRule("hiring-kit");
});

describe("hiring-kit next steps", () => {
  it("has none with no plan, a complete plan, or only examples, drafts and closed plans", () => {
    expect(steps({})).toEqual([]);
    expect(steps({ hiringPlans: [plan("hire_1")] })).toEqual([]);
    const gappy = {
      competencies: [...plan("x").competencies, { id: "c2", name: "Coaching", weight: 2 as const }],
    };
    expect(
      steps({
        hiringPlans: [
          plan(exampleId("hire"), gappy),
          plan("hire_d", { ...gappy, status: "draft" }),
          plan("hire_c", { ...gappy, status: "closed" }),
        ],
      })
    ).toEqual([]);
  });

  it("asks for questions for a competency with none, on the plan's own link", () => {
    expect(
      steps({
        hiringPlans: [
          plan("hire_1", {
            competencies: [
              { id: "c1", name: "Facilitation", weight: 2 },
              { id: "c2", name: "Coaching the team", weight: 3 },
            ],
          }),
        ],
      })
    ).toEqual([
      {
        id: "hiring-questions",
        label: "Add questions for Coaching the team",
        detail: "Scrum Master has no question about it yet.",
        href: "/hiring-kit?plan=hire_1",
      },
    ]);
  });

  it("asks to check questions that aren't about the work, counted", () => {
    const unfair = (id: string, text: string) => ({
      id,
      competencyId: "c1",
      text,
      kind: "past" as const,
      lookFor: ["x"],
    });
    const out = steps({
      hiringPlans: [
        plan("hire_1", {
          role: "Product Owner",
          questions: [
            ...plan("x").questions,
            unfair("q2", "Tell me about your family and the hours you can work."),
            unfair("q3", "Tell me how old you are and when you started working."),
          ],
          stages: [
            { id: "s1", name: "Panel", minutes: 60, questionIds: [], interviewers: ["Ana"] },
          ],
        }),
      ],
    });
    expect(out).toEqual([
      {
        id: "hiring-check",
        label: "Check Product Owner's questions",
        detail: "2 questions ask about something that isn't the work.",
        href: "/hiring-kit?plan=hire_1",
      },
    ]);
  });

  it("asks for stages when there are questions but no stage, or a stage with nobody", () => {
    const expected = {
      id: "hiring-stages",
      label: "Set up the interview stages",
      detail: "Scrum Master has questions but no stage, or a stage with no interviewer.",
      href: "/hiring-kit?plan=hire_1",
    };
    expect(steps({ hiringPlans: [plan("hire_1", { stages: [] })] })).toEqual([expected]);
    expect(
      steps({
        hiringPlans: [
          plan("hire_1", {
            stages: [
              { id: "s1", name: "Panel", minutes: 60, questionIds: ["q1"], interviewers: [] },
            ],
          }),
        ],
      })
    ).toEqual([expected]);
    // No questions yet: the first rule speaks, not this one.
    expect(
      steps({ hiringPlans: [plan("hire_1", { questions: [], stages: [] })] }).map((s) => s.id)
    ).toEqual(["hiring-questions"]);
  });

  it("speaks for the plan changed last, once per rule, in the rules' order", () => {
    const older = plan("hire_old", { role: "Old role", stages: [] });
    const newer = plan("hire_new", {
      role: "New role",
      updatedAt: LATER,
      competencies: [...plan("x").competencies, { id: "c2", name: "Coaching", weight: 2 }],
      stages: [],
    });
    const out = steps({ hiringPlans: [older, newer] });
    expect(out.map((s) => [s.id, s.href])).toEqual([
      ["hiring-questions", "/hiring-kit?plan=hire_new"],
      ["hiring-stages", "/hiring-kit?plan=hire_new"],
    ]);
  });

  it("reads malformed rows through the kit's reader without crashing", () => {
    expect(
      hiringSteps({
        plans: [
          null,
          { id: "hire_bad", status: "open", competencies: "x" },
        ] as unknown as HiringPlan[],
      })
    ).toEqual([]);
    expect(hiringSteps({ plans: undefined })).toEqual([]);
  });
});
