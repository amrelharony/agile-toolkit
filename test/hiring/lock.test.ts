/**
 * The lock (lib/hiring/lock, the base's) against the page's own changes
 * (lib/hiring/model): on a locked plan every change to what candidates are
 * scored against is refused with the one sentence, while the role, the
 * summary, why a competency matters, follow-ups, stage names, minutes,
 * interviewers and the status still change; Save a copy is never locked;
 * Unlock only while nobody has submitted scores.
 */

import { describe, expect, it } from "vitest";
import { HIRING_LOCKED_TEXT, hiringPlanLockProblem, unlockedPlan } from "@/lib/hiring/lock";
import {
  copyHiringPlan,
  withCompetency,
  withCompetencyChanged,
  withQuestionChanged,
  withQuestions,
  withStage,
  withStageChanged,
  withStatus,
  withoutCompetency,
  withoutQuestion,
  withoutStage,
} from "@/lib/hiring/model";
import type { HiringPlan } from "@/lib/stores/workspace-types";
import { HIRING_PLAN, LATER } from "../stores/phase44-fixtures";

const locked = HIRING_PLAN;
const ids = () => "new1";
const asPlan = (x: HiringPlan | string | { plan: HiringPlan } | null): HiringPlan => {
  if (x === null || typeof x === "string") throw new Error(String(x));
  return "plan" in x ? x.plan : x;
};
const problem = (next: HiringPlan) => hiringPlanLockProblem(next, locked);

describe("a locked plan", () => {
  it("refuses every change to what candidates are scored against", () => {
    const q = locked.questions[0];
    const c = locked.competencies[0];
    const refused = [
      asPlan(withCompetency(locked, { name: "Another", weight: 2 }, "c9")),
      asPlan(withoutCompetency(locked, c.id)),
      asPlan(
        withCompetencyChanged(locked, c.id, {
          name: c.name,
          weight: 1,
          why: c.why,
          low: c.low,
          high: c.high,
        })
      ),
      asPlan(
        withCompetencyChanged(locked, c.id, {
          name: c.name,
          weight: c.weight,
          why: c.why,
          low: "New low",
          high: c.high,
        })
      ),
      asPlan(
        withQuestions(
          locked,
          c.id,
          [{ text: "Tell me about a hard Sprint Review you ran.", kind: "past", lookFor: ["x"] }],
          ids
        )
      ),
      asPlan(withoutQuestion(locked, q.id)),
      asPlan(
        withQuestionChanged(locked, q.id, {
          text: "Tell me about another meeting entirely.",
          kind: q.kind,
          lookFor: q.lookFor,
          followUps: q.followUps ?? [],
        })
      ),
      asPlan(
        withQuestionChanged(locked, q.id, {
          text: q.text,
          kind: q.kind,
          lookFor: [...q.lookFor, "One more"],
          followUps: q.followUps ?? [],
        })
      ),
      asPlan(
        withStage(locked, { name: "Extra", minutes: 30, interviewers: [], questionIds: [] }, "s9")
      ),
      asPlan(withoutStage(locked, "st1")),
      asPlan(
        withStageChanged(locked, "st1", {
          name: "Panel",
          minutes: 60,
          interviewers: [],
          questionIds: [],
        })
      ),
      { ...locked, lockedAt: undefined },
    ];
    for (const next of refused) expect(problem(next)).toEqual([HIRING_LOCKED_TEXT]);
  });

  it("lets the role, summary, why, follow-ups, stage names, minutes, interviewers and status change", () => {
    const q = locked.questions[0];
    const c = locked.competencies[0];
    const allowed = [
      { ...locked, role: "Senior Scrum Master", summary: "New summary" },
      asPlan(
        withCompetencyChanged(locked, c.id, {
          name: c.name,
          weight: c.weight,
          why: "New why",
          low: c.low,
          high: c.high,
        })
      ),
      asPlan(
        withQuestionChanged(locked, q.id, {
          text: q.text,
          kind: q.kind,
          lookFor: q.lookFor,
          followUps: ["A new follow-up"],
        })
      ),
      asPlan(
        withStageChanged(locked, "st1", {
          name: "Final panel",
          minutes: 90,
          interviewers: ["Priya"],
          questionIds: ["hq1"],
        })
      ),
      withStatus(locked, "open", LATER),
    ];
    for (const next of allowed) expect(problem(next)).toEqual([]);
  });

  it("is never what Save a copy makes, and unlocks only with no submitted scores", () => {
    const copy = copyHiringPlan(locked, "hire_c", LATER);
    expect(hiringPlanLockProblem(copy, undefined)).toEqual([]);
    expect(copy.lockedAt).toBeUndefined();
    expect(unlockedPlan(locked, true)).toBeNull();
    expect(unlockedPlan(locked, false)?.lockedAt).toBeUndefined();
  });
});
