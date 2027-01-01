import { describe, expect, it } from "vitest";
import {
  blankReview,
  DRAFT_REVIEW_ID,
  reviewDocId,
  reviewFacts,
  reviewHasContent,
  reviewNumbers,
} from "@/lib/sprints/review-doc";
import type { Sprint, SprintGoal, Story } from "@/lib/stores/workspace-types";

/** One review per sprint, and what it can say without typing. */

const sprint: Sprint = {
  id: "s1",
  name: "Sprint 12",
  startDate: "2026-10-12",
  endDate: "2026-10-23",
  goal: "Typed on the sprint",
  pointsPlanned: 20,
  pointsCompleted: 15,
  status: "active",
};

const story = (id: string, status: Story["status"], points?: number): Story => ({
  id,
  title: `Story ${id}`,
  status,
  sprintId: "s1",
  ...(points === undefined ? {} : { points }),
});

describe("review documents", () => {
  it("keys each sprint's review by its id; no sprint is the draft", () => {
    expect(reviewDocId("s1")).toBe("sprint-review:sprint:s1");
    expect(reviewDocId(null)).toBe(DRAFT_REVIEW_ID);
    expect(blankReview(sprint)).toMatchObject({
      id: "sprint-review:sprint:s1",
      sprintId: "s1",
      sprintName: "Sprint 12",
      features: [],
    });
    expect("sprintId" in blankReview()).toBe(false);
    expect(reviewHasContent(blankReview(sprint))).toBe(false);
    expect(
      reviewHasContent({
        ...blankReview(sprint),
        checklistItems: [{ id: "c", label: "x", checked: false }],
      })
    ).toBe(true);
  });
});

describe("the numbers of a sprint nobody committed to", () => {
  /** Brought in from a tracker, or closed here without a plan. */
  const closed: Sprint = { ...sprint, status: "completed", pointsPlanned: 0, pointsCompleted: 10 };
  const numbersOf = (s: Sprint, typed: { committed?: number; completed?: number } = {}) =>
    reviewNumbers(
      { ...blankReview(s), ...typed },
      reviewFacts(s, [story("a", "done", 5), story("b", "done", 5)], undefined),
      s
    );

  it("are the points it closed with, and no say/do", () => {
    // They read as not recorded, and the review's prompt had 0 done of 0.
    expect(numbersOf(closed)).toMatchObject({
      source: "sprint",
      committed: 0,
      completed: 10,
      sayDo: null,
    });
    // What the review types still counts first.
    expect(numbersOf(closed, { committed: 12 })).toMatchObject({
      source: "typed",
      committed: 12,
      completed: 10,
      fromSprint: "completed",
    });
  });

  it("stay unrecorded when no points were done or known either", () => {
    for (const pointsCompleted of [0, undefined]) {
      const none = { ...closed, pointsCompleted };
      expect(
        reviewNumbers(blankReview(none), reviewFacts(none, [], undefined), none)
      ).toMatchObject({ source: "none", committed: 0, completed: null });
    }
  });
});

describe("reviewFacts", () => {
  const goals: SprintGoal[] = [
    {
      id: "sprint-goal:sprint:s1",
      sprintId: "s1",
      businessObjective: "",
      goal: "Customers can pay by card",
      criteria: [],
      keyResults: [],
      outcome: { met: "partly", decidedAt: "2026-10-23" },
    },
  ];

  it("reads an explicit zero from the board while the sprint is open", () => {
    expect(reviewFacts(sprint, [story("z", "done", 0)], goals)).toMatchObject({
      fromStories: true,
      scope: 0,
      completed: 0,
      unestimatedDone: 0,
    });
  });
  it("reads the goal, its outcome, the done stories and their points", () => {
    const facts = reviewFacts(
      sprint,
      [
        story("a", "done", 5),
        story("b", "done"),
        story("c", "in_progress", 3),
        { ...story("x", "done", 8), sprintId: "s0" },
      ],
      goals
    );
    expect(facts.goal).toBe("Customers can pay by card");
    expect(facts.goalOutcome).toMatchObject({ met: "partly" });
    expect(facts.done.map((s) => s.id)).toEqual(["a", "b"]);
    expect(facts.notDone.map((s) => s.id)).toEqual(["c"]);
    // Committed is the 20 recorded on the sprint; its stories hold 8 now.
    expect(facts).toMatchObject({
      committed: 20,
      scope: 8,
      completed: 5,
      fromStories: true,
      unestimatedDone: 1,
    });
    expect(facts.sayDo?.pct).toBe(25);
  });

  it("grades an open sprint against its recorded commitment, not its scope now (J05)", () => {
    // 16 committed; a 5-point story added later makes the scope 21.
    const open = { ...sprint, pointsPlanned: 16, pointsCompleted: undefined };
    const stories = [
      story("a", "done", 8),
      story("b", "done", 5),
      story("c", "done", 3),
      story("d", "todo", 5),
    ];
    const facts = reviewFacts(open, stories, undefined);
    expect(facts).toMatchObject({ committed: 16, scope: 21, completed: 16, fromStories: true });
    expect(facts.sayDo).toMatchObject({ pct: 100, grade: "met" });
    // Dropped scope doesn't shrink the commitment either.
    expect(reviewFacts(open, [story("a", "done", 8)], undefined)).toMatchObject({
      committed: 16,
      scope: 8,
    });
    // With no commitment recorded, the stories' points stand in for one.
    expect(reviewFacts({ ...open, pointsPlanned: 0 }, stories, undefined)).toMatchObject({
      committed: 21,
      scope: 21,
    });
  });

  it("reads a closed sprint's recorded points, not the stories left after carry-over", () => {
    // Closed at 5 of a 20-point commitment; the unfinished stories moved on.
    const closed = {
      ...sprint,
      status: "completed" as const,
      pointsPlanned: 20,
      pointsCompleted: 5,
    };
    const facts = reviewFacts(closed, [story("a", "done", 5)], undefined);
    expect(facts).toMatchObject({ committed: 20, completed: 5, fromStories: false });
    expect(facts.sayDo?.pct).toBe(25);
    expect(facts.done.map((s) => s.id)).toEqual(["a"]);
    // No commitment recorded: no say/do rather than a made-up 100%.
    expect(
      reviewFacts({ ...closed, pointsPlanned: 0 }, [story("a", "done", 5)], undefined).sayDo
    ).toBeNull();
  });

  it("falls back to the sprint's goal and typed points without pointed stories", () => {
    const facts = reviewFacts(sprint, [story("a", "done")], undefined);
    expect(facts).toMatchObject({
      goal: "Typed on the sprint",
      goalOutcome: null,
      committed: 20,
      completed: 15,
      fromStories: false,
    });
    expect(facts.sayDo?.pct).toBe(75);
    expect(reviewFacts({ ...sprint, pointsCompleted: undefined }, [], undefined).sayDo).toBeNull();
  });
});
