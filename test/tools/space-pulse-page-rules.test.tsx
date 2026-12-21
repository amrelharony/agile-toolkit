import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * SPACE Pulse: the page's Add pulse and the agent's add_score file a quarter
 * by one rule (lib/space-pulse/score), so a pulse the page logged and one an
 * agent logged for the same quarter are one pulse, whichever writes second.
 * The page takes its quarter from a picker of YYYY-Q1..Q4 quarters and saves
 * no other (audit E10/T054: a typed "2026-Q5" was kept with a warning).
 */

const toasts = vi.hoisted(() => ({ warnings: [] as string[] }));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(() => {}, {
    success: () => {},
    error: () => {},
    info: () => {},
    message: () => {},
    dismiss: () => {},
    warning: (m: string) => toasts.warnings.push(m),
  }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { SpacePulseClient } from "@/app/(tools)/space-pulse/space-pulse-client";
import { registry } from "@/lib/actions/registry";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { QUARTER_FORMAT } from "@/lib/space-pulse/score";
import "@/lib/actions/tools/space-pulse";

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
const scores = () => (useWorkspaceStore.getState().spacePulses ?? [])[0]?.scores ?? [];

const picker = () => screen.getByLabelText(/^Quarter/) as HTMLSelectElement;

function addOnPage(quarter: string) {
  fireEvent.change(picker(), { target: { value: quarter } });
  fireEvent.click(screen.getByRole("button", { name: /Add pulse/ }));
}

beforeEach(() => {
  // 2026-Q4, so the picker's years hold every quarter these tests pick.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 2, 12));
  toasts.warnings = [];
  useWorkspaceStore.setState({ spacePulses: [] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("SPACE Pulse: page and agent share the quarter rules", () => {
  it("an agent's pulse for a quarter the page logged replaces it", async () => {
    render(<SpacePulseClient />);
    addOnPage("2026-Q1");
    expect(scores().map((s) => s.quarter)).toEqual(["2026-Q1"]);

    const action = registry.get("tool.space_pulse.add_score")!;
    const r = (await action.handler(
      action.paramsSchema.parse({
        quarter: "2026-Q1",
        satisfaction: 5,
        performance: 5,
        activity: 5,
        communication: 5,
        efficiency: 5,
      }),
      ctx
    )) as { replaced: string[] };
    expect(r.replaced).toHaveLength(1);
    expect(scores()).toHaveLength(1);
    expect(scores()[0].satisfaction).toBe(5);
  });

  it("the page replaces an agent's pulse for the same quarter", async () => {
    const action = registry.get("tool.space_pulse.add_score")!;
    await action.handler(
      action.paramsSchema.parse({
        quarter: "2026-q2",
        satisfaction: 1,
        performance: 1,
        activity: 1,
        communication: 1,
        efficiency: 1,
      }),
      ctx
    );
    render(<SpacePulseClient />);
    addOnPage("2026-Q2");
    // The page asks first (space-pulse-pulses.test.tsx covers the dialog).
    fireEvent.click(screen.getByRole("button", { name: "Replace pulse" }));
    expect(scores().map((s) => [s.quarter, s.satisfaction])).toEqual([["2026-Q2", 3]]);
    expect(toasts.warnings).toEqual([]);
  });

  it("offers only YYYY-Q1..Q4 quarters and saves no other, saying why inline", () => {
    render(<SpacePulseClient />);
    addOnPage("2026-Q5");
    expect(scores()).toEqual([]);
    expect(screen.getByRole("alert")).toHaveTextContent("Pick a quarter.");
    expect(picker()).toHaveAttribute("aria-invalid", "true");
    expect(toasts.warnings).toEqual([]);

    const offered = Array.from(picker().options)
      .map((o) => o.value)
      .filter(Boolean);
    expect(offered).toContain("2026-Q4");
    for (const q of offered) expect(q).toMatch(QUARTER_FORMAT);
    expect(offered).not.toContain("2026-Q5");

    // Picking a quarter clears the message, and that quarter saves.
    fireEvent.change(picker(), { target: { value: "2026-Q3" } });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Add pulse/ }));
    expect(scores().map((s) => s.quarter)).toEqual(["2026-Q3"]);
  });

  it("replaces every pulse an older write left for the quarter, and says how many", () => {
    const ones = { satisfaction: 1, performance: 1, activity: 1, communication: 1, efficiency: 1 };
    useWorkspaceStore.setState({
      spacePulses: [
        {
          id: "spacePulse:current",
          scores: [
            { id: "a", quarter: "2026-Q2", ...ones },
            { id: "b", quarter: "2026-q2", ...ones },
          ],
        },
      ],
    });
    render(<SpacePulseClient />);
    addOnPage("2026-Q2");
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "2026-Q2 has 2 pulses. Saving this one replaces all of them."
    );
    // Not "saved before one pulse per quarter was kept": the generic
    // workspace.space_pulse CRUD can still write a second one.
    expect(screen.getByRole("dialog")).not.toHaveTextContent(/saved before/);
    fireEvent.click(screen.getByRole("button", { name: "Replace pulse" }));
    expect(scores().map((s) => [s.quarter, s.satisfaction])).toEqual([["2026-Q2", 3]]);
  });
});
