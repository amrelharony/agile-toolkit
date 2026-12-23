import { describe, expect, it } from "vitest";
import { retroFacts } from "@/lib/retro/facts";
import { reviewFacts, reviewNumbers } from "@/lib/sprints/review-doc";
import { factLines } from "@/app/(tools)/retro/facts-text";
import { withClosedSprintSayDo } from "@/app/(tools)/retro/use-board-facts";
import { sourceNote } from "@/app/(tools)/sprint-review/numbers";
import type { Sprint, Story } from "@/lib/stores/workspace-types";

/**
 * J05: the retro's say/do reads the commitment recorded on the sprint (the
 * Cockpit's Committed), not the stories' points now, and grades a sprint
 * only once it is over.
 */

const QA: Sprint = {
  id: "qa",
  name: "QA Sprint",
  startDate: "2026-12-10",
  endDate: "2026-12-24",
  goal: "Deliver the new receipt",
  pointsPlanned: 16,
  status: "active",
};

const st = (id: string, points: number, status: Story["status"] = "todo"): Story => ({
  id,
  title: id,
  points,
  status,
  sprintId: "qa",
  ...(status === "done" ? { doneAt: "2026-12-15T10:00:00Z" } : {}),
});

// 16 points committed; A4 (5) was added after the commitment: scope 21.
const A4 = st("A4", 5);
const DAY5 = [st("A1", 8, "done"), st("A2", 5), st("A3", 3), A4];

/** The Retro page's path: retroFacts, then the closed-sprint numbers, then the lines. */
function retroPage(sprint: Sprint, stories: Story[], today: string) {
  const facts = withClosedSprintSayDo(
    retroFacts({ sprint, sprints: [sprint], stories, today }),
    sprint
  );
  return { facts, line: factLines(facts).find((l) => l.key === "sayDo")!.sentence };
}

describe("retro say/do against the recorded commitment", () => {
  it("doesn't grade a sprint on day 5, and names the commitment and the scope apart", () => {
    const { facts, line } = retroPage(QA, DAY5, "2026-12-15");
    expect(facts).toMatchObject({ committed: 16, scope: 21, completed: 8, ended: false });
    expect(facts.sayDo).toBeNull();
    expect(line).toBe(
      "8 of 16 committed points done so far (its stories hold 21 now); say/do is graded once QA Sprint ends."
    );
    expect(line).not.toMatch(/missed|met the commitment|close to the commitment/i);
  });

  it("grades it on its last day against the 16 committed, not the 21 in scope", () => {
    const allCommittedDone = [st("A1", 8, "done"), st("A2", 5, "done"), st("A3", 3, "done"), A4];
    const { facts, line } = retroPage(QA, allCommittedDone, "2026-12-24");
    expect(facts.ended).toBe(true);
    expect(facts.sayDo).toMatchObject({ pct: 100, grade: "met" });
    expect(line).toBe(
      "16 of 16 committed points done (its stories hold 21 now): say/do 100%, met the commitment."
    );
  });

  it("reads the same say/do before and after Close sprint on the same day", () => {
    const before = retroPage(QA, DAY5, "2026-12-24").facts;
    const closed: Sprint = { ...QA, status: "completed", pointsCompleted: 8 };
    const after = retroPage(closed, DAY5, "2026-12-24").facts;
    expect([before.committed, before.completed, before.sayDo?.pct]).toEqual([16, 8, 50]);
    expect([after.committed, after.completed, after.sayDo?.pct]).toEqual([16, 8, 50]);
  });

  it("doesn't grade a typed commitment without stories before the sprint ends either", () => {
    const { line } = retroPage({ ...QA, pointsCompleted: 10 }, [], "2026-12-15");
    expect(line).toBe("16 points committed; say/do is graded once QA Sprint ends.");
  });
});

describe("retro burndown before the sprint ends", () => {
  const burndown = (sprint: Sprint, stories: Story[], today: string) => {
    const facts = retroFacts({ sprint, sprints: [sprint], stories, today });
    return { facts, line: factLines(facts).find((l) => l.key === "burndown")!.sentence };
  };

  it("reads no shape on day 5: the sprint's last third hasn't started", () => {
    const { facts, line } = burndown(QA, DAY5, "2026-12-15");
    expect(facts.ended).toBe(false);
    expect(facts.burndown).toEqual({
      shape: null,
      lateShare: null,
      sentence: "8 points done so far; the burndown's shape is read once the sprint ends.",
    });
    expect(line).toBe(facts.burndown!.sentence);
    expect(line).not.toMatch(/through the sprint|last third|was finished/i);
  });

  it("says nothing is finished yet, not that nothing was finished", () => {
    const { facts, line } = burndown(QA, [st("A1", 8), st("A2", 5)], "2026-12-15");
    expect(facts.burndown).toMatchObject({ shape: null, lateShare: null });
    expect(line).toBe(
      "No pointed story is finished yet; the burndown's shape is read once the sprint ends."
    );
  });

  it("reads the shape once the sprint is over", () => {
    expect(burndown(QA, DAY5, "2026-12-24").facts.burndown).toEqual({
      shape: "steady",
      lateShare: 0,
      sentence: "Points were finished through the sprint (0% in its last third).",
    });
    const closedEarly: Sprint = { ...QA, status: "completed" };
    expect(burndown(closedEarly, [st("A1", 8)], "2026-12-15").facts.burndown).toMatchObject({
      shape: "none",
      sentence: "No pointed story was finished.",
    });
  });
});

describe("Sprint Review's numbers say where the commitment comes from", () => {
  it("names the recorded commitment beside the stories' points when they differ", () => {
    const blank = { committed: 0, completed: 0 };
    const n = reviewNumbers(blank, reviewFacts(QA, DAY5, undefined), QA);
    expect(n).toMatchObject({ source: "stories", committed: 16, completed: 8, scope: 21 });
    expect(sourceNote(n, "QA Sprint")).toBe(
      "From the 4 stories planned into QA Sprint. Committed is the 16 pts recorded on the sprint; its stories hold 21 pts now."
    );
    // No scope change since the plan: the plain note.
    const same = reviewNumbers(blank, reviewFacts(QA, DAY5.slice(0, 3), undefined), QA);
    expect(same.scope).toBeUndefined();
    expect(sourceNote(same, "QA Sprint")).toBe("From the 3 stories planned into QA Sprint.");
  });
});
