import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

/**
 * AI Feature Spec's history: "section updated" was logged each time a field
 * lost focus, so tabbing through the form to read it put eleven entries in
 * the history of a spec nobody had touched. Only a change is logged, once
 * per visit to the field.
 */

const h = vi.hoisted(() => ({ logs: [] as { action: string; payload: unknown }[] }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload: unknown) => h.logs.push({ action, payload }),
  }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));

import { AIFeatureSpecClient } from "@/app/(tools)/ai-feature-spec/ai-feature-spec-client";

const visit = (el: HTMLElement, ...typed: string[]) => {
  fireEvent.focus(el);
  for (const value of typed) fireEvent.change(el, { target: { value } });
  fireEvent.blur(el);
};

beforeEach(() => {
  h.logs.length = 0;
  useWorkspaceStore.setState({ aiFeatureSpecs: [] });
});

describe("AI Feature Spec: the history", () => {
  it("logs nothing for reading through the form", () => {
    render(<AIFeatureSpecClient />);
    const boxes = screen.getAllByRole("textbox");
    expect(boxes).toHaveLength(11);
    for (const box of boxes) visit(box);
    expect(h.logs).toEqual([]);
  });

  it("logs a change once, and not the visits after it", () => {
    render(<AIFeatureSpecClient />);
    const name = screen.getByLabelText("Feature name");
    const problem = screen.getByLabelText("Problem & user goal");
    visit(name, "S", "Sm", "Smart triage");
    for (let i = 0; i < 4; i++) visit(name);
    visit(problem, "Tickets wait");
    expect(h.logs).toEqual([
      { action: "section_updated", payload: { section: "featureName" } },
      { action: "section_updated", payload: { section: "problem" } },
    ]);
    // Clearing is a change; typing something and taking it back isn't.
    visit(name, "Smart triage 2", "Smart triage");
    expect(h.logs).toHaveLength(2);
    visit(name, "");
    expect(h.logs).toHaveLength(3);
    expect(useWorkspaceStore.getState().aiFeatureSpecs?.[0]).toMatchObject({
      featureName: "",
      problem: "Tickets wait",
    });
  });
});
