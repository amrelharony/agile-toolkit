/**
 * lib/hiring/lock.ts — the Hiring Kit's lock (a contract module, frozen
 * after the base). Once a plan has scores, every candidate is scored against
 * the same competencies and questions: the page, Amr's verbs and the
 * workspace.hiring_plan CRUD all refuse a change to them, and to the lock.
 */

import { describe, expect, it } from "vitest";
import {
  HIRING_LOCKED_TEXT,
  hiringPlanLockProblem,
  isLocked,
  unlockedPlan,
} from "@/lib/hiring/lock";
import type { HiringPlan } from "@/lib/stores/workspace-types";
import { HIRING_PLAN, LATER } from "../stores/phase44-fixtures";

const locked = HIRING_PLAN;
const comp = locked.competencies[0];
const q = locked.questions[0];
const stage = locked.stages[0];
const with_ = (over: Partial<HiringPlan>): HiringPlan => ({ ...locked, ...over });

describe("the lock sentence", () => {
  it("is one plain sentence the CRUD builds its refusal from", () => {
    expect(HIRING_LOCKED_TEXT).toBe(
      "This plan has scores, so its competencies and questions stay as they are: every candidate gets the same. Save a copy to change them."
    );
  });
});

describe("isLocked", () => {
  it("is true only while lockedAt is set", () => {
    expect(isLocked(locked)).toBe(true);
    expect(isLocked({ lockedAt: undefined })).toBe(false);
    expect(isLocked({ lockedAt: "" })).toBe(false);
  });
});

describe("hiringPlanLockProblem", () => {
  const refused = (next: HiringPlan) =>
    expect(hiringPlanLockProblem(next, locked)).toEqual([HIRING_LOCKED_TEXT]);
  const allowed = (next: HiringPlan, current: HiringPlan | undefined) =>
    expect(hiringPlanLockProblem(next, current)).toEqual([]);

  it("lets a create and an unlocked plan change anything, the lock included", () => {
    allowed(with_({ competencies: [] }), undefined);
    const open = with_({ lockedAt: undefined });
    allowed(with_({ questions: [{ ...q, text: "Another question" }], lockedAt: undefined }), open);
    allowed(with_({ lockedAt: LATER }), open);
  });

  it("refuses a change to a competency's name, weight or anchors, or to which competencies there are", () => {
    refused(with_({ competencies: [{ ...comp, name: "Coaching" }] }));
    refused(with_({ competencies: [{ ...comp, weight: 1 }] }));
    refused(with_({ competencies: [{ ...comp, low: "Reads the agenda." }] }));
    refused(with_({ competencies: [{ ...comp, high: undefined }] }));
    refused(with_({ competencies: [comp, { ...comp, id: "c2" }] }));
  });

  it("refuses a change to a question's competency, words, kind or look-fors, or to which questions there are", () => {
    refused(with_({ questions: [{ ...q, competencyId: "c2" }] }));
    refused(with_({ questions: [{ ...q, text: `${q.text} Why?` }] }));
    refused(with_({ questions: [{ ...q, kind: "situation" }] }));
    refused(with_({ questions: [{ ...q, lookFor: [q.lookFor[0]] }] }));
    refused(with_({ questions: [] }));
  });

  it("refuses a change to which stages there are and the questions each asks", () => {
    refused(with_({ stages: [{ ...stage, questionIds: [] }] }));
    refused(with_({ stages: [stage, { ...stage, id: "st2" }] }));
  });

  it("refuses a write that clears or moves lockedAt", () => {
    refused(with_({ lockedAt: undefined }));
    refused(with_({ lockedAt: LATER }));
  });

  it("lets the rest change: the role, why, follow-ups, stage names, minutes, interviewers and status", () => {
    allowed(
      with_({ role: "Senior Scrum Master", summary: "Another summary.", status: "open" }),
      locked
    );
    allowed(with_({ closedAt: undefined }), locked);
    allowed(with_({ competencies: [{ ...comp, why: "Another reason." }] }), locked);
    allowed(with_({ questions: [{ ...q, followUps: [] }] }), locked);
    allowed(
      with_({ stages: [{ ...stage, name: "Final panel", minutes: 90, interviewers: ["Ana"] }] }),
      locked
    );
  });

  it("doesn't count order", () => {
    const two = with_({
      competencies: [comp, { ...comp, id: "c2", name: "Coaching" }],
      questions: [q, { ...q, id: "hq2", lookFor: ["One", "Two"] }],
      stages: [{ ...stage, questionIds: ["hq1", "hq2"] }],
    });
    const reordered = with_({
      competencies: [...two.competencies].reverse(),
      questions: [...two.questions]
        .reverse()
        .map((x) => ({ ...x, lookFor: [...x.lookFor].reverse() })),
      stages: [{ ...stage, questionIds: ["hq2", "hq1"] }],
    });
    expect(hiringPlanLockProblem(reordered, two)).toEqual([]);
  });
});

describe("unlockedPlan", () => {
  it("unlocks a plan nobody has scored yet, and never one with submitted scores", () => {
    const open = unlockedPlan(locked, false);
    expect(open).not.toBeNull();
    expect(open).not.toHaveProperty("lockedAt");
    expect({ ...open, lockedAt: locked.lockedAt }).toEqual(locked);
    expect(unlockedPlan(locked, true)).toBeNull();
  });
});
