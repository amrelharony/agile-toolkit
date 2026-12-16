import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * SPACE Pulse: the page's Add pulse and the agent's add_score file a quarter
 * by one rule (lib/space-pulse/score), so a pulse the page logged and one an
 * agent logged for the same quarter are one pulse, whichever writes second.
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
import { QUARTER_FORMAT_WARNING } from "@/lib/space-pulse/score";
import "@/lib/actions/tools/space-pulse";

const ctx = { userId: "u", source: "agent" as const, squadProfileIds: [] as string[] };
const scores = () => (useWorkspaceStore.getState().spacePulses ?? [])[0]?.scores ?? [];

function addOnPage(quarter: string) {
  fireEvent.change(screen.getByLabelText("Quarter"), { target: { value: quarter } });
  fireEvent.click(screen.getByRole("button", { name: /Add pulse/ }));
}

beforeEach(() => {
  toasts.warnings = [];
  useWorkspaceStore.setState({ spacePulses: [] });
});

describe("SPACE Pulse: page and agent share the quarter rules", () => {
  it("an agent's pulse for a quarter the page logged replaces it", async () => {
    render(<SpacePulseClient />);
    addOnPage("2026-q1");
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

  it("the page replaces an agent's pulse for the same quarter and warns on a bad one", async () => {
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
    expect(scores().map((s) => [s.quarter, s.satisfaction])).toEqual([["2026-Q2", 3]]);
    expect(toasts.warnings).toEqual(["Replaced existing entry for 2026-Q2"]);

    addOnPage("2026-Q5");
    expect(toasts.warnings).toContain(QUARTER_FORMAT_WARNING);
    expect(scores().map((s) => s.quarter)).toEqual(["2026-Q2", "2026-Q5"]);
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
    expect(scores().map((s) => [s.quarter, s.satisfaction])).toEqual([["2026-Q2", 3]]);
    expect(toasts.warnings).toEqual(["Replaced 2 existing entries for 2026-Q2"]);
  });
});
