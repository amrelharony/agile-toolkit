/**
 * Feedback Studio's next steps (lib/feedback-studio/next-step, through its
 * lazy rule): only rounds about you count, read through the engine (a thin
 * row is dropped), never an example; the newest with no summary kept asks
 * you to pick what to try, linking to that round, and one more than 90
 * days old says how many months it has been. A round about a colleague
 * gets none.
 */

import { beforeAll, describe, expect, it } from "vitest";
import { getNextStepRule, loadAllNextStepRules } from "@/lib/tools/next-steps";
import { feedbackStudioNextSteps } from "@/lib/feedback-studio/next-step";
import { emptyWorkspace, type AssessmentRound, type Workspace } from "@/lib/stores/workspace-types";
import { exampleId } from "@/lib/utils/example-id";
import { todayLocalISO } from "@/lib/utils/formatters";

beforeAll(loadAllNextStepRules);

const TODAY = "2026-11-30";
const counts = { s1: [0, 0, 1, 2, 3], p1: [0, 1, 1, 2, 2] };
const round = (over: Partial<AssessmentRound> = {}): AssessmentRound => ({
  id: "asmt_1",
  toolId: "feedback-studio",
  instrumentId: "feedback-scrum-master",
  version: 1,
  name: "Upward feedback (Scrum Master)",
  date: "2026-11-20",
  audience: "team",
  pairId: "fbask_1",
  source: "room",
  responses: 6,
  minN: 5,
  counts,
  createdAt: "2026-11-20T10:00:00.000Z",
  updatedAt: "2026-11-20T10:00:00.000Z",
  ...over,
});
const summary = {
  text: "Clear help; less clarity.",
  focus: [],
  source: "fallback" as const,
  at: "x",
};

const steps = (rounds: AssessmentRound[], today = TODAY) =>
  feedbackStudioNextSteps({ rounds }, today);

describe("Feedback Studio's next steps", () => {
  it("asks you to pick what to try from the newest round about you with no summary", () => {
    expect(steps([round()])).toEqual([
      {
        id: "feedback-studio-pick-what-to-try",
        label: "Pick what to try from your team's feedback",
        detail: "Read the strengths and the room to grow, and write what you'll try.",
        href: "/feedback-studio?tab=ask&ask=fbask_1",
      },
    ]);
  });

  it("is quiet once that round's summary is kept, and looks at the newest only", () => {
    expect(steps([round({ summary })])).toEqual([]);
    expect(
      steps([
        round({ id: "old", date: "2026-11-01", pairId: "fbask_old" }),
        round({ id: "new", date: "2026-11-25", summary }),
      ])
    ).toEqual([]);
  });

  it("says how many months it has been after 90 days", () => {
    const old = steps([round({ date: "2026-07-01", summary })]);
    expect(old).toEqual([
      {
        id: "feedback-studio-ask-again",
        label: "It's been 5 months since you asked your team for feedback",
        detail: "Set up a new round to see what has changed.",
        href: "/feedback-studio?tab=ask",
      },
    ]);
    expect(steps([round({ date: "2026-09-01", summary })])).toEqual([]);
  });

  it("never counts a colleague's round, an own view, a thin row or an example", () => {
    expect(steps([round({ audience: "others" })])).toEqual([]);
    expect(steps([round({ audience: "self", responses: 1, minN: 1, source: "self" })])).toEqual([]);
    expect(steps([round({ responses: 4, minN: 3 })])).toEqual([]);
    expect(steps([round({ id: exampleId("r") })])).toEqual([]);
    expect(steps([round({ pairId: exampleId("ask") })])).toEqual([]);
    expect(steps([round({ toolId: "team-assessments" })])).toEqual([]);
  });

  it("runs through its lazy rule on the workspace", () => {
    const rule = getNextStepRule("feedback-studio")!;
    // Yesterday, whatever day the suite runs on.
    const yesterday = todayLocalISO(new Date(Date.now() - 86_400_000));
    const ws = { ...emptyWorkspace, assessmentRounds: [round({ date: yesterday })] } as Workspace;
    expect(rule.steps(rule.select(ws)).map((s) => s.id)).toEqual([
      "feedback-studio-pick-what-to-try",
    ]);
    expect(rule.steps(rule.select(emptyWorkspace as Workspace))).toEqual([]);
  });
});
