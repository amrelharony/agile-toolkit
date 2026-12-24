/** What the kudos prompts say about the sprints that were completed. */
import { describe, expect, it } from "vitest";
import { generateKudosPrompts } from "@/lib/ai-prompts/kudos";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Sprint } from "@/lib/stores/workspace-types";

const finished = (n: number, pointsPlanned: number, pointsCompleted?: number): Sprint => ({
  id: `s${n}`,
  name: `Sprint ${n}`,
  startDate: "2026-12-14",
  endDate: "2026-12-27",
  status: "completed",
  pointsPlanned,
  ...(pointsCompleted === undefined ? {} : { pointsCompleted }),
});

const winsOf = (...sprints: Sprint[]) =>
  generateKudosPrompts({ ...useWorkspaceStore.getState(), sprints }).find(
    (p) => p.id === "kudos-this-weeks-wins"
  )?.prompt ?? "";

describe("the kudos prompt's completed sprints", () => {
  it("don't give a sprint nobody committed to as one that promised 0", () => {
    const wins = winsOf(finished(3, 0, 13), finished(4, 20, 18));
    expect(wins).toContain("- Sprint Sprint 3 — 13 pts");
    expect(wins).not.toContain("/0");
    // One that has a commitment keeps it.
    expect(wins).toContain("- Sprint Sprint 4 — 18/20 pts");
  });
});
