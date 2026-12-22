import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * Audit V3 E13 / T088: AI Feature Spec took a p95 latency budget of -40 ms
 * with no word. The field stays free text (and keeps what was typed), but a
 * budget of 0 ms or less is flagged on the page, refused by update_spec with
 * the same message, and not counted as a filled section by list_state.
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

import "@/lib/actions/tools/ai-feature-spec";
import { AIFeatureSpecClient } from "@/app/(tools)/ai-feature-spec/ai-feature-spec-client";

const ctx = () => ({ userId: "u", source: "agent" as const, squadProfileIds: [] as string[] });
const SPEC_ID = "aiFeatureSpec:current";
const MESSAGE = "Latency budget must be more than 0 ms, e.g. 1500.";

const full = {
  featureName: "Triage",
  problem: "Help with ticket routing",
  modelChoice: "Fast model",
  evalCriteria: "80% coverage",
  fallback: "Manual queue",
  latencyBudgetMs: "2000",
  hallucinationTolerance: "2%",
  costBudget: "0.3 USD",
  humanLoop: "Review",
  rolloutPlan: "Canary",
  successMetric: "CSAT",
};

const stored = () => useWorkspaceStore.getState().aiFeatureSpecs?.find((s) => s.id === SPEC_ID);

beforeEach(() => {
  useWorkspaceStore.setState({ aiFeatureSpecs: [{ id: SPEC_ID, ...full }] });
});

describe("AI Feature Spec: latency budget (E13, T088)", () => {
  it("flags a negative budget on the page and keeps what was typed", () => {
    render(<AIFeatureSpecClient />);
    const input = screen.getByLabelText("Latency budget (ms p95)");
    expect(input).not.toHaveAttribute("aria-invalid");

    fireEvent.change(input, { target: { value: "-40" } });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText(MESSAGE)).toBeInTheDocument();
    expect(stored()?.latencyBudgetMs).toBe("-40");

    fireEvent.change(input, { target: { value: "0 ms" } });
    expect(screen.getByText(MESSAGE)).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "1500" } });
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByText(MESSAGE)).toBeNull();

    // Free text that isn't a number stays the author's to write.
    fireEvent.change(input, { target: { value: "under 2 s" } });
    expect(input).not.toHaveAttribute("aria-invalid");
  });

  it("update_spec refuses a budget of 0 ms or less with the page's message", async () => {
    const schema = registry.get("tool.ai_feature_spec.update_spec")!.paramsSchema;
    const bad = await schema.safeParseAsync({ latencyBudgetMs: "-40" });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0].message).toBe(MESSAGE);
    expect((await schema.safeParseAsync({ latencyBudgetMs: "0" })).success).toBe(false);
    expect((await schema.safeParseAsync({ latencyBudgetMs: "1500" })).success).toBe(true);
    expect((await schema.safeParseAsync({ latencyBudgetMs: "" })).success).toBe(true);
  });

  it("list_state doesn't count a budget of 0 ms or less as filled", async () => {
    useWorkspaceStore.setState({
      aiFeatureSpecs: [{ id: SPEC_ID, ...full, latencyBudgetMs: "-40" }],
    });
    const r = (await registry.get("tool.ai_feature_spec.list_state")!.handler({}, ctx())) as {
      filledFields: number;
      completeness: number;
    };
    expect(r.filledFields).toBe(10);
    expect(r.completeness).toBeLessThan(1);
  });
});
