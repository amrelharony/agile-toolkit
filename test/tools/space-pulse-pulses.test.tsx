import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import type { SpaceScore } from "@/lib/stores/workspace-types";

/**
 * SPACE Pulse's cards, radar and table read stored pulses as the quarter
 * rule allows (lib/space-pulse/score). A quarter an older write kept outside
 * YYYY-Q1..Q4 ("2026-Q5") sorted after 2026-Q4 as text and drove the cards,
 * the radar and the AI prompts as the latest pulse (audit E10/T054). Such a
 * pulse now stays in the table, flagged, and in the export, and the cards,
 * the radar and the prompts read only the pulses placed in time.
 */

const seen = vi.hoisted(() => ({
  csv: null as null | { rows: unknown[][] },
  prompts: [] as { prompt: string }[],
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(() => {}, {
    success: () => {},
    error: () => {},
    info: () => {},
    message: () => {},
    dismiss: () => {},
    warning: () => {},
  }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: ({ config }: { config: { prompts: { prompt: string }[] } }) => {
    seen.prompts = config.prompts;
    return null;
  },
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ csvData }: { csvData: { rows: unknown[][] } }) => {
    seen.csv = csvData;
    return null;
  },
}));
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
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const rated = (n: number) => ({
  satisfaction: n,
  performance: n,
  activity: n,
  communication: n,
  efficiency: n,
});

const seed = (scores: SpaceScore[]) =>
  useWorkspaceStore.setState({ spacePulses: [{ id: "spacePulse:current", scores }] });
const stored = () => (useWorkspaceStore.getState().spacePulses ?? [])[0]?.scores ?? [];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 2, 12));
  seen.csv = null;
  seen.prompts = [];
  useWorkspaceStore.setState({ spacePulses: [] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("SPACE Pulse: a pulse whose quarter isn't YYYY-Qn", () => {
  it("is left out of the cards, the radar and the prompts, and flagged in the table", () => {
    // As older writes left them: 2026-Q5 and "next spring" sort after 2026-Q4.
    seed([
      { id: "q3", quarter: "2026-Q3", ...rated(3) },
      { id: "q5", quarter: "2026-Q5", ...rated(1) },
      { id: "q4", quarter: "2026-Q4", ...rated(4) },
      { id: "spring", quarter: "next spring", ...rated(1) },
    ]);
    render(<SpacePulseClient />);

    // Latest is 2026-Q4 (4s), prior 2026-Q3 (3s).
    expect(screen.getByText(/^Radar — /)).toHaveTextContent("Radar — 2026-Q4");
    expect(screen.getAllByText("+1 vs prior")).toHaveLength(5);
    expect(seen.prompts[0].prompt).toContain("Latest scores (2026-Q4)");
    expect(seen.prompts[0].prompt).not.toContain("2026-Q5");

    // The table keeps every pulse: the flagged ones first, then newest first.
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getAllByRole("cell")[0].textContent)).toEqual([
      "2026-Q5Not a quarter: not charted",
      "next springNot a quarter: not charted",
      "2026-Q4",
      "2026-Q3",
    ]);
    expect(
      screen.getByText(/^2 pulses have a quarter that isn't YYYY-Q1 to Q4/)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove pulse for 2026-Q5" })).toBeInTheDocument();

    // Nothing is dropped from the store or the export.
    expect(stored()).toHaveLength(4);
    expect(seen.csv!.rows.map((r) => r[0])).toEqual([
      "2026-Q3",
      "2026-Q4",
      "2026-Q5",
      "next spring",
    ]);
  });

  it("leaves the cards empty when no pulse can be placed in time", () => {
    seed([{ id: "q5", quarter: "2026-Q5", ...rated(2) }]);
    render(<SpacePulseClient />);
    expect(screen.getByText("Radar")).toBeInTheDocument();
    expect(screen.getAllByText("No data")).toHaveLength(5);
    expect(screen.getByText(/^1 pulse has a quarter that isn't YYYY-Q1 to Q4/)).toBeInTheDocument();
  });

  it("reads a quarter stored in lower case as that quarter", () => {
    seed([
      { id: "q1", quarter: "2026-q1", ...rated(2) },
      { id: "q2", quarter: "2026-Q2", ...rated(5) },
    ]);
    render(<SpacePulseClient />);
    expect(screen.getByText(/^Radar — /)).toHaveTextContent("Radar — 2026-Q2");
    expect(screen.getAllByText("+3 vs prior")).toHaveLength(5);
    expect(screen.queryByText(/Not a quarter/)).not.toBeInTheDocument();
  });
});
