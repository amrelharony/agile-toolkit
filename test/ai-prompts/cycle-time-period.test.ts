import { describe, expect, it } from "vitest";
import { generateCycleTimePrompts } from "@/lib/ai-prompts/cycle-time";
import { generateKanbanPrompts } from "@/lib/ai-prompts/kanban";
import { WORKFLOW_DEFINITION_ID, type WorkflowDefinition } from "@/lib/stores/workspace-types";

/**
 * A cycle time figure depends on the days it reads, so the prompts name
 * them; and a period with too few finished cards has no figure at all,
 * where the prompts used to say the P85 was 0.0 days.
 */

const kanban = (
  figures: { cycleAvg: number | null; cycleP85: number | null },
  workflow: WorkflowDefinition = { id: WORKFLOW_DEFINITION_ID, sle: { pct: 85, days: 8 } }
) =>
  generateKanbanPrompts({
    cards: [{ title: "A", column: "review", class: "standard", createdAt: "2026-10-01" }],
    wipLimits: { review: 2 },
    throughputLast7: 1,
    windowDays: 90,
    workflow,
    ...figures,
  });
const byId = (prompts: { id: string; prompt: string }[], id: string) =>
  prompts.find((p) => p.id === id)!.prompt;

describe("Kanban prompts", () => {
  it("name the period of the average and the P85", () => {
    const prompts = kanban({ cycleAvg: 4.25, cycleP85: 8 });
    expect(byId(prompts, "kanban-flow")).toContain(
      "Cycle avg 4.3d in the last 90 days. P85 cycle time is 8.0d (cards finished in the last 90 days). Throughput last 7 days: 1."
    );
    expect(byId(prompts, "kanban-flow")).toContain("is P85 too far from avg");
    expect(byId(prompts, "kanban-workflow")).toContain("P85 cycle time is 8.0d");
    expect(byId(prompts, "kanban-workflow")).toContain("Does the SLE match the P85");
  });

  it("say when a quiet period has none, and ask nothing about it", () => {
    for (const cycleAvg of [null, 4]) {
      const prompts = kanban({ cycleAvg, cycleP85: null });
      for (const id of ["kanban-flow", "kanban-workflow"]) {
        const prompt = byId(prompts, id);
        expect(prompt).toContain(
          "Too few cards with a start date finished in the last 90 days to quote a P85 cycle time."
        );
        expect(prompt).not.toMatch(/0\.0d|match the P85|P85 too far/);
      }
    }
  });

  it("ask what the SLE could be when there is none, not whether it fits", () => {
    for (const cycleP85 of [null, 8]) {
      const prompts = kanban({ cycleAvg: 4, cycleP85 }, { id: WORKFLOW_DEFINITION_ID });
      const prompt = byId(prompts, "kanban-workflow");
      expect(prompt).toContain("No SLE yet.");
      expect(prompt).toContain("What SLE could we set");
      expect(prompt).not.toMatch(/the SLE/);
    }
  });
});

describe("Cycle Time prompts", () => {
  const prompts = (period: string | null) =>
    generateCycleTimePrompts({
      period,
      items: [{ name: "A", startDate: "2026-10-01", endDate: "2026-10-02", cycleTimeDays: 2 }],
      stats: { mean: 2, median: 2, p85: 2, p95: 2, stdDev: 0 },
    });

  it("name the period the statistics read", () => {
    for (const p of prompts("the last 90 days"))
      expect(p.prompt).toContain("Period: items finished in the last 90 days");
    for (const p of prompts(null)) expect(p.prompt).toContain("Period: every finished item");
  });

  it("quote no figure the page shows a dash for", () => {
    const few = generateCycleTimePrompts({
      period: "the last 90 days",
      items: [{ name: "A", startDate: "2026-10-01", endDate: "2026-10-02", cycleTimeDays: 2 }],
      stats: { mean: null, median: null, p85: null, p95: null, stdDev: null },
    });
    for (const p of few) {
      expect(p.prompt).toContain("Mean: too few items to quote");
      expect(p.prompt).toContain("85th Percentile: too few items to quote");
      expect(p.prompt).toContain("Only 1 finished item here, and percentiles need 5");
      expect(p.prompt).not.toMatch(/null|: 0 days/);
    }
    for (const p of prompts(null)) expect(p.prompt).not.toContain("too few items");
  });
});
