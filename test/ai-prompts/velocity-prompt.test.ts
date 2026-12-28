/** What the velocity prompts, and the other prompts that name a sprint, say about a commitment nobody recorded. */
import { describe, expect, it } from "vitest";
import { velocityPrompts } from "@/app/(tools)/velocity/prompts";
import { buildWorkspaceContext } from "@/lib/ai-prompts/cross-tool-context";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const stats = {
  velocity: { average: 11.5, count: 2 },
  sayDo: { count: 0, met: 0, pct: null },
  spread: null,
  trend: "not enough sprints",
};

describe("velocity prompts", () => {
  it("say a commitment isn't recorded, not that 0 was committed and beaten", () => {
    const prompts = velocityPrompts(
      [
        { name: "Sprint 1", committed: 0, completed: 13 },
        { name: "Sprint 2", committed: 0, completed: 10 },
      ],
      stats
    );
    // Whether the team over-commits can't be asked of these.
    expect(prompts.map((p) => p.id)).toEqual(["velocity-trend", "velocity-planning"]);
    for (const { prompt } of prompts) {
      expect(prompt).toMatch(/\| Sprint 1 \| not recorded \| 13 \| +\|/);
      expect(prompt).not.toMatch(/\| 0 \|/);
      expect(prompt).toContain("no finished sprint had a commitment");
    }
  });

  it("keep the comparison for the sprints that have one", () => {
    const prompts = velocityPrompts(
      [
        { name: "Sprint 1", committed: 0, completed: 13 },
        { name: "Sprint 2", committed: 12, completed: 10 },
      ],
      { ...stats, sayDo: { count: 1, met: 0, pct: 0 } }
    );
    expect(prompts).toHaveLength(3);
    expect(prompts[1].prompt).toContain("| Sprint 2 | 12 | 10 | -2 |");
    expect(prompts[1].prompt).toMatch(/\| Sprint 1 \| not recorded \| 13 \| +\|/);
  });
});

describe("the workspace line every prompt can carry", () => {
  it("doesn't say 0 points are planned for a running sprint nobody planned here", () => {
    const sprint = {
      id: "s",
      name: "Sprint 9",
      startDate: "2026-12-14",
      endDate: "2026-12-27",
      status: "active" as const,
    };
    const of = (pointsPlanned: number) =>
      buildWorkspaceContext({
        ...useWorkspaceStore.getState(),
        sprints: [{ ...sprint, pointsPlanned }],
      });
    expect(of(0)).toContain('Active sprint: "Sprint 9"');
    expect(of(0)).not.toContain("planned");
    expect(of(30)).toContain('Active sprint: "Sprint 9" (30 pts planned)');
  });
});
