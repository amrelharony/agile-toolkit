import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { perVariantSize } from "@/lib/experiments/ab";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ModelMigration } from "@/lib/stores/workspace-types";
import { getGuide } from "@/lib/tools/guides";

/**
 * AI-12: the starter steps ran every test and only then said to change the
 * prompt, with the canary next, so users got a pair of model and prompt that
 * nobody had tested. AI-13: they fixed the canary at 1% for 7 days and the
 * comparison at 50 inputs, whatever the traffic.
 */

vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: () => null,
}));

import { ModelMigrationClient } from "@/app/(tools)/model-migration/model-migration-client";

const steps = () =>
  screen
    .getAllByRole("listitem")
    .map((li) => [li.textContent!.trim(), li.querySelector("[aria-pressed]")!.ariaPressed]);
const texts = () => steps().map(([text]) => text as string);
const at = (pattern: RegExp) => texts().findIndex((t) => pattern.test(t));

beforeEach(() => {
  useWorkspaceStore.setState({ modelMigrations: [] });
});

describe("Model migration: the starter steps test the pair that ships (AI-12)", () => {
  it("adapts the prompt before the last evals, cost, latency and golden answers", () => {
    render(<ModelMigrationClient />);
    expect(texts()).toHaveLength(10);
    const prompt = at(/^Adapt the prompt/);
    const canary = at(/^Canary/);
    // The first two runs show what the model alone changes.
    expect(at(/current model, as the baseline/)).toBe(0);
    expect(at(/new model with today's prompt/)).toBe(1);
    expect(prompt).toBe(2);
    for (const test of [/eval suite again/, /cost per request/, /latency/, /golden inputs/]) {
      expect(at(test)).toBeGreaterThan(prompt);
      expect(at(test)).toBeLessThan(canary);
      expect(texts()[at(test)]).toMatch(/with the final prompt$/);
    }
    // Nothing touches the prompt once the last tests have run.
    expect(
      texts()
        .slice(prompt + 1)
        .filter((t) => /adapt|update|change/i.test(t))
    ).toEqual([]);
  });

  it("ends the canary on judged answers, with no fixed share, days or sample (AI-13)", () => {
    render(<ModelMigrationClient />);
    expect(texts().join("\n")).not.toMatch(/\b1%|7 days|sample 50/);
    expect(texts()[at(/^Canary/)]).toBe(
      "Canary: a small share of traffic, until enough answers are judged on both models in the same days. Little traffic? Replay saved requests through both models instead"
    );
  });

  it("a saved migration keeps its own steps, order and ticks", () => {
    const saved: ModelMigration = {
      id: "modelMigration:current",
      fromModel: "alpha-1",
      toModel: "alpha-2",
      evalDeltaPct: "+2.1",
      costDeltaPct: "-18",
      steps: [
        { id: "default-step-4", text: "Behaviour-diff golden inputs (sample 50)", done: true },
        { id: "default-step-5", text: "Update prompt for new model conventions", done: false },
        { id: "default-step-6", text: "Canary roll to 1% traffic", done: false },
      ],
    };
    useWorkspaceStore.setState({ modelMigrations: [saved] });
    render(<ModelMigrationClient />);
    expect(steps()).toEqual([
      ["Behaviour-diff golden inputs (sample 50)", "true"],
      ["Update prompt for new model conventions", "false"],
      ["Canary roll to 1% traffic", "false"],
    ]);
    fireEvent.click(
      screen.getByRole("button", { name: "Update prompt for new model conventions" })
    );
    const [after] = useWorkspaceStore.getState().modelMigrations ?? [];
    expect(after.steps.map((s) => [s.id, s.done])).toEqual([
      ["default-step-4", true],
      ["default-step-5", true],
      ["default-step-6", false],
    ]);
  });

  it("the guide gives the same order, and its sample sizes are the A/B calculator's", async () => {
    const guide = (await getGuide("model-migration"))!;
    const order = guide.steps.find((s) => s.startsWith("Work through the starter steps"))!;
    const places = [
      "current model",
      "today's prompt",
      "adapt the prompt",
      "final prompt",
      "canary",
    ];
    const found = places.map((p) => order.indexOf(p));
    expect(found.every((i) => i >= 0)).toBe(true);
    expect([...found].sort((a, b) => a - b)).toEqual(found);
    expect(JSON.stringify(guide)).not.toMatch(/\b1% canary|7 days|50 golden/);

    // A fall from 95% to 92% takes as many as a rise from 92% to 95%.
    const size = (drop: number) =>
      perVariantSize({
        baseline: 0.95 - drop,
        mde: drop,
        mdeMode: "absolute",
        confidence: 0.95,
        power: 0.8,
        sided: "two",
      });
    const tip = guide.tips!.find((t) => t.startsWith("How many judged answers"))!;
    expect(tip).toContain("a 3-point drop takes about 1,000 on each model");
    expect(size(0.03)).toBeGreaterThan(950);
    expect(size(0.03)).toBeLessThan(1100);
    expect(tip).toContain("a 10-point drop about 140");
    expect(Math.round(size(0.1) / 10) * 10).toBe(140);
  });

  it("the AI Feature Spec no longer gives a fixed 1%", async () => {
    const guide = (await getGuide("ai-feature-spec"))!;
    expect(JSON.stringify(guide)).toContain("a small canary until enough answers are judged");
    expect(JSON.stringify(guide)).not.toContain("1% canary");
  });
});
