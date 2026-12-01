// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  SPREAD_TO_TALK,
  compareRows,
  debriefGate,
  debriefOf,
  meanText,
} from "@/lib/hiring/candidates/debrief";
import type { HiringCandidate, HiringScorecard } from "@/lib/hiring/candidates/model";
import type { HiringPlan } from "@/lib/stores/workspace-types";
import { buildExample } from "@/app/(tools)/hiring-kit/example";
import { buildExampleCandidates } from "@/app/(tools)/hiring-kit/candidates/example";

/**
 * The debrief maths (lib/hiring/candidates/debrief): the gate (every
 * interviewer on the stages the candidate went through, drafts included,
 * named while missing), each interviewer's mean and the panel's, the
 * "Talk about this first" spread at 2 points, the weighted evidence over
 * the competencies scored, Compare's rows, and the example's two
 * candidates (one open with a spread, one waiting).
 */

const AT = "2026-11-30T09:00:00.000Z";
const LATER = "2026-11-30T10:00:00.000Z";

const plan: HiringPlan = {
  id: "hire_a",
  role: "Product Owner",
  template: "product-owner",
  status: "open",
  competencies: [
    { id: "c1", name: "Ordering the backlog", weight: 3 },
    { id: "c2", name: "Working with stakeholders", weight: 1 },
    { id: "c3", name: "Releases", weight: 2 },
  ],
  questions: [
    { id: "q1", competencyId: "c1", text: "Q one about ordering.", kind: "past", lookFor: ["a"] },
    { id: "q2", competencyId: "c1", text: "Q two about ordering.", kind: "past", lookFor: ["a"] },
    { id: "q3", competencyId: "c2", text: "Q three about people.", kind: "past", lookFor: ["a"] },
    { id: "q4", competencyId: "c3", text: "Q four about releases.", kind: "past", lookFor: ["a"] },
  ],
  stages: [
    {
      id: "s1",
      name: "Panel",
      minutes: 60,
      questionIds: ["q1", "q2", "q3"],
      interviewers: ["Ana", "Ben"],
    },
    { id: "s2", name: "Team chat", minutes: 30, questionIds: ["q4"], interviewers: ["Cy"] },
  ],
  createdAt: AT,
  updatedAt: AT,
};

const card = (over: Partial<HiringScorecard>): HiringScorecard => ({
  id: "x",
  stageId: "s1",
  interviewer: "Ana",
  scores: {},
  evidence: {},
  updatedAt: AT,
  ...over,
});

const candidate = (
  scorecards: HiringScorecard[],
  over: Partial<HiringCandidate> = {}
): HiringCandidate => ({
  id: "hcand_1",
  planId: "hire_a",
  label: "C-01",
  status: "interviewing",
  scorecards,
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

const ana = card({
  id: "a",
  scores: { q1: 4, q2: 4, q3: 2 },
  evidence: {
    q1: "Ordered by value.",
    q2: "Said what would change the order.",
    q3: "Listened, then decided.",
  },
  submittedAt: AT,
});
const ben = card({
  id: "b",
  interviewer: " ben ",
  scores: { q1: 2, q2: 1, q3: null },
  evidence: { q1: "Ordered by who asked.", q2: "No reason given.", q3: "Ran out of time." },
  submittedAt: LATER,
  editedAfterSubmit: true,
});

describe("debriefGate", () => {
  it("waits for everyone on the stages the candidate went through, drafts included", () => {
    expect(debriefGate(candidate([]), plan)).toEqual({ open: false, submitted: 0, missing: [] });
    expect(debriefGate(candidate([ana]), plan)).toEqual({
      open: false,
      submitted: 1,
      missing: [{ interviewer: "Ben", stage: "Panel" }],
    });
    expect(debriefGate(candidate([ana, ben]), plan)).toEqual({
      open: true,
      submitted: 2,
      missing: [],
    });
    const draftByDee = card({ id: "d", interviewer: "Dee", scores: { q1: 3 } });
    expect(debriefGate(candidate([ana, ben, draftByDee]), plan).missing).toEqual([
      { interviewer: "Dee", stage: "Panel" },
    ]);
  });

  it("waits on a second stage only once the candidate went through it, and ignores a removed stage", () => {
    const cyDraft = card({ id: "c", stageId: "s2", interviewer: "Cy" });
    expect(debriefGate(candidate([ana, ben, cyDraft]), plan).missing).toEqual([
      { interviewer: "Cy", stage: "Team chat" },
    ]);
    const onGone = card({ id: "g", stageId: "gone", interviewer: "Zed" });
    expect(debriefGate(candidate([ana, ben, onGone]), plan).open).toBe(true);
  });
});

describe("debriefOf", () => {
  const d = debriefOf(candidate([ana, ben]), plan);

  it("gives each interviewer's mean, the panel mean and the spread, furthest apart first", () => {
    expect(SPREAD_TO_TALK).toBe(2);
    const first = d.competencies[0];
    expect(first.competency.id).toBe("c1");
    expect(first.interviewers).toEqual([
      { interviewer: "Ana", mean: 4, scored: 2, edited: false },
      { interviewer: " ben ", mean: 1.5, scored: 2, edited: true },
    ]);
    expect(first.panel).toBe(2.75);
    expect(first.spread).toBe(2.5);
    expect(first.talkFirst).toBe(true);
    expect(d.competencies.map((c) => c.competency.id)).toEqual(["c1", "c2", "c3"]);
  });

  it("leaves Not asked out of the means but keeps its note, and says nobody scored a competency", () => {
    const c2 = d.competencies.find((c) => c.competency.id === "c2")!;
    expect(c2.interviewers.map((i) => i.interviewer)).toEqual(["Ana"]);
    expect(c2.panel).toBe(2);
    expect(c2.talkFirst).toBe(false);
    expect(c2.notes.map((n) => [n.interviewer, n.number, n.score, n.note])).toEqual([
      ["Ana", 3, 2, "Listened, then decided."],
      [" ben ", 3, null, "Ran out of time."],
    ]);
    const c3 = d.competencies.find((c) => c.competency.id === "c3")!;
    expect(c3.panel).toBeNull();
    expect(c3.notes).toEqual([]);
  });

  it("weighs the panel means over the competencies scored, never the unscored", () => {
    // (2.75 × 3 + 2 × 1) / 4
    expect(d.weighted).toEqual({ value: 10.25 / 4, scored: 2, of: 3 });
    expect(meanText(d.weighted.value!)).toBe("2.6");
  });

  it("flags means exactly 2 points apart that floating point puts a hair under 2", () => {
    // 11/3 − 5/3 is 1.9999999999999998 in JavaScript; the page shows 3.7 and 1.7.
    const three: HiringPlan = {
      ...plan,
      questions: [
        ...plan.questions,
        {
          id: "q5",
          competencyId: "c1",
          text: "Q five about ordering.",
          kind: "past",
          lookFor: ["a"],
        },
      ],
      stages: [{ ...plan.stages[0], questionIds: ["q1", "q2", "q5", "q3"] }, plan.stages[1]],
    };
    const high = card({ id: "h", scores: { q1: 4, q2: 4, q5: 3 }, submittedAt: AT });
    const low = card({
      id: "l",
      interviewer: "Ben",
      scores: { q1: 2, q2: 2, q5: 1 },
      submittedAt: LATER,
    });
    const row = debriefOf(candidate([high, low]), three).competencies[0];
    expect(row.competency.id).toBe("c1");
    expect(row.interviewers.map((i) => meanText(i.mean))).toEqual(["3.7", "1.7"]);
    expect(row.spread).toBe(2);
    expect(row.talkFirst).toBe(true);
  });

  it("keeps one note per scorecard, with its stage, when a question sits in two stages", () => {
    const twoStages: HiringPlan = {
      ...plan,
      stages: [plan.stages[0], { ...plan.stages[1], questionIds: ["q4", "q1"] }],
    };
    const panel = card({
      id: "p",
      scores: { q1: 3 },
      evidence: { q1: "On the panel." },
      submittedAt: AT,
    });
    const chat = card({
      id: "t",
      stageId: "s2",
      scores: { q1: 2 },
      evidence: { q1: "In the team chat." },
      submittedAt: LATER,
    });
    const notes = debriefOf(candidate([panel, chat]), twoStages).competencies[0].notes;
    expect(notes.map((n) => [n.cardId, n.stageId, n.interviewer, n.questionId, n.note])).toEqual([
      ["p", "s1", "Ana", "q1", "On the panel."],
      ["t", "s2", "Ana", "q1", "In the team chat."],
    ]);
  });

  it("counts only submitted scorecards on the plan's stages and questions", () => {
    const draft = card({ id: "dr", interviewer: "Ben", scores: { q1: 1 } });
    const removedQ = card({ id: "rq", interviewer: "Ben", scores: { gone: 1 }, submittedAt: AT });
    const out = debriefOf(candidate([ana, draft, removedQ]), plan);
    expect(out.competencies[0].interviewers.map((i) => i.interviewer)).toEqual(["Ana"]);
    expect(out.competencies.every((c) => !c.talkFirst)).toBe(true);
  });
});

describe("compareRows", () => {
  it("lists candidates with an open debrief or a decision, in the order they were added", () => {
    const rows = compareRows(
      [
        candidate([ana, ben], { id: "one", debriefOpenedAt: AT }),
        candidate([ana], { id: "two" }),
        candidate([ana], {
          id: "three",
          decision: { outcome: "no-hire", reason: "Gaps.", at: AT },
        }),
        candidate([ana], { id: "other", planId: "hire_b", debriefOpenedAt: AT }),
      ],
      plan
    );
    expect(rows.map((r) => r.candidate.id)).toEqual(["one", "three"]);
    expect(rows[0].panel).toEqual({ c1: 2.75, c2: 2, c3: null });
    expect(rows[1].weighted.value).toBe((4 * 3 + 2 * 1) / 4);
  });
});

describe("the example's candidates", () => {
  const now = new Date("2026-12-01T09:00:00.000Z");
  const [examplePlan] = buildExample(now);
  const [c01, c02] = buildExampleCandidates(now);

  it("C-01 has both panel scorecards in, the debrief open and one competency 2 points apart", () => {
    expect(debriefGate(c01, examplePlan).open).toBe(true);
    expect(c01.debriefOpenedAt).toBeTruthy();
    const d = debriefOf(c01, examplePlan);
    const talk = d.competencies.filter((c) => c.talkFirst);
    expect(talk.map((c) => [c.competency.name, c.spread])).toEqual([["Facilitation", 2]]);
    expect(d.weighted.scored).toBe(5);
    expect(compareRows([c01, c02], examplePlan).map((r) => r.candidate.label)).toEqual(["C-01"]);
  });

  it("C-02 waits for Priya's draft", () => {
    expect(debriefGate(c02, examplePlan)).toEqual({
      open: false,
      submitted: 1,
      missing: [{ interviewer: "Priya", stage: "Panel interview" }],
    });
  });
});
