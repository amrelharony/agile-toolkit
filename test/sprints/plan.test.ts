import { describe, expect, it } from "vitest";
import type { Story } from "@/lib/stores/workspace-types";
import {
  backlogByPriority,
  selectStoriesForCapacity,
  storyPoints,
  totalStoryPoints,
} from "@/lib/sprints/plan";

const story = (
  id: string,
  points?: number,
  priorityScore?: number,
  status: Story["status"] = "backlog"
): Story => ({ id, title: id, status, points, priorityScore });

const BACKLOG = [
  story("a", 5, 10),
  story("b", 3, 8),
  story("c", 8, 9),
  story("unsized", undefined, 20),
  story("unscored", 2),
  story("in-sprint", 5, 7, "todo"),
];

describe("selectStoriesForCapacity", () => {
  it("leaves an exact decimal remainder, even with many small tasks", () => {
    const stories = Array.from({ length: 1000 }, (_, i) => story(String(i), 0.1));
    expect(totalStoryPoints(stories)).toBe(100);
    expect(selectStoriesForCapacity([story("paid", 1.1)], 1.2).remaining).toBe(0.1);
    expect(selectStoriesForCapacity(stories, 100).selected).toHaveLength(1000);
  });
  it("does not subtract an invalid legacy estimate from the workload", () => {
    expect(totalStoryPoints([story("bad", -3), story("ok", 5)])).toBe(5);
  });
  it.each([
    [2.2, 1.8, 4],
    [1.1, 2.2, 3.3],
    [0.1, 0.2, 0.3],
    [0.15, 0.1, 0.25],
  ])("fits %s and %s against %s before taking lower priorities", (a, b, limit) => {
    const result = selectStoriesForCapacity(
      [story("a", a, 10), story("b", b, 9), story("fallback", 0.01, 1)],
      limit
    );
    expect(result.selected.map((s) => s.id)).toEqual(["a", "b"]);
    expect(result.totalPoints).toBe(limit);
    expect(result.remaining).toBe(0);
  });
  it("keeps entered point precision and distinguishes zero from missing", () => {
    expect(totalStoryPoints([story("a", 0.25)])).toBe(0.25);
    expect(
      selectStoriesForCapacity([story("zero", 0), story("unknown")], 1).selected.map((s) => s.id)
    ).toEqual(["zero"]);
  });
  it("takes backlog stories by priority while they fit, skipping unsized ones", () => {
    const { selected, totalPoints, remaining } = selectStoriesForCapacity(BACKLOG, 10);
    expect(selected.map((s) => s.id)).toEqual(["a", "b", "unscored"]);
    expect(totalPoints).toBe(10);
    expect(remaining).toBe(0);
  });

  it("agrees with the agent's original loop", () => {
    // intent.plan_sprint before it shared this module.
    const candidates = BACKLOG.filter((s) => s.status === "backlog")
      .slice()
      .sort((a, b) => (b.priorityScore ?? -Infinity) - (a.priorityScore ?? -Infinity));
    for (const capacity of [0, 3, 7, 10, 13, 100]) {
      const selected: Story[] = [];
      let remaining = capacity;
      for (const s of candidates) {
        const pts = s.points ?? 0;
        if (pts <= 0 || pts > remaining) continue;
        selected.push(s);
        remaining -= pts;
      }
      const ours = selectStoriesForCapacity(BACKLOG, capacity);
      expect(
        ours.selected.map((s) => s.id),
        `capacity ${capacity}`
      ).toEqual(selected.map((s) => s.id));
      expect(ours.totalPoints).toBe(capacity - remaining);
    }
  });

  it("returns nothing for no capacity or a bad number", () => {
    expect(selectStoriesForCapacity(BACKLOG, 0).selected).toEqual([]);
    expect(selectStoriesForCapacity(BACKLOG, Number.NaN).selected).toEqual([]);
  });
});

describe("points", () => {
  it("counts only finite points and sums to a tenth", () => {
    expect(storyPoints(story("x"))).toBe(0);
    expect(storyPoints(story("x", 2.5))).toBe(2.5);
    expect(totalStoryPoints([story("a", 5), story("b", 2.5), story("c")])).toBe(7.5);
  });

  it("leaves a story of a sprint out of the backlog, even while its status says backlog", () => {
    const inSprint: Story = { ...story("refunds", 3), priorityScore: 99, sprintId: "s11" };
    expect(backlogByPriority([inSprint, ...BACKLOG]).map((s) => s.id)).not.toContain("refunds");
  });

  it("orders the backlog by score with unscored stories last", () => {
    expect(backlogByPriority(BACKLOG).map((s) => s.id)).toEqual([
      "unsized",
      "a",
      "c",
      "b",
      "unscored",
    ]);
  });
});
