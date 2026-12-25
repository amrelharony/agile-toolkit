import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import type { SpaceScore } from "@/lib/stores/workspace-types";

/**
 * SPACE Pulse's cards, radar and table read stored pulses as the quarter
 * rule allows (lib/space-pulse/score). A quarter an older write kept outside
 * YYYY-Q1..Q4 ("2026-Q5") sorted after 2026-Q4 as text and drove the cards,
 * the radar and the AI prompts as the latest pulse (audit E10/T054). Such a
 * pulse now stays in the table, flagged, and in the export, and the cards,
 * the radar and the prompts read only the pulses placed in time. A new pulse
 * for a quarter that already has one used to replace it at once, with a
 * toast after the fact (same audit); the page now shows the logged and the
 * new values and asks first.
 */

const seen = vi.hoisted(() => ({
  csv: null as null | { rows: unknown[][] },
  prompts: [] as { prompt: string }[],
  toasts: [] as { label: string; undo?: () => void }[],
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(
    (label: string, opts?: { action?: { onClick: () => void } }) =>
      void seen.toasts.push({ label, undo: opts?.action?.onClick }),
    {
      success: () => {},
      error: () => {},
      info: () => {},
      message: () => {},
      dismiss: () => {},
      warning: () => {},
    }
  ),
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
  seen.toasts = [];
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

  // Well formed, but no quarter the tools read (1900 to 2200): "9999-Q4"
  // sorted after 2026-Q4 and drove the cards and the radar for good.
  it("flags a YYYY-Qn quarter outside 1900 to 2200 and leaves it off the cards and the radar", () => {
    seed([
      { id: "q3", quarter: "2026-Q3", ...rated(3) },
      { id: "far", quarter: "9999-Q4", ...rated(1) },
      { id: "q4", quarter: "2026-Q4", ...rated(4) },
    ]);
    render(<SpacePulseClient />);
    expect(screen.getByText(/^Radar — /)).toHaveTextContent("Radar — 2026-Q4");
    expect(screen.getAllByText("+1 vs prior")).toHaveLength(5);
    expect(seen.prompts[0].prompt).not.toContain("9999-Q4");
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getAllByRole("cell")[0].textContent)).toEqual([
      "9999-Q4Not a quarter: not charted",
      "2026-Q4",
      "2026-Q3",
    ]);
    expect(
      screen.getByText(
        "1 pulse has a quarter that isn't YYYY-Q1 to Q4 with a year from 1900 to 2200, so the cards and the radar leave it out. Remove it and log the pulse again under its quarter."
      )
    ).toBeInTheDocument();
    expect(stored()).toHaveLength(3);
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

describe("SPACE Pulse: logging a quarter that already has a pulse", () => {
  const picker = () => screen.getByLabelText(/^Quarter/) as HTMLSelectElement;
  const addPulse = () => fireEvent.click(screen.getByRole("button", { name: /Add pulse/ }));
  const crunch = { id: "q4", quarter: "2026-Q4", ...rated(2), description: "Crunch" };

  it("shows the logged and the new values and asks first; Cancel keeps the pulse and the draft", () => {
    seed([crunch]);
    render(<SpacePulseClient />);
    // The current quarter is preselected, and the picker says it's logged.
    expect(picker()).toHaveValue("2026-Q4");
    expect(
      within(picker()).getByRole("option", { name: "2026-Q4 (this quarter, logged)" })
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Description/), { target: { value: "Calmer" } });
    addPulse();

    expect(stored()).toEqual([crunch]);
    const dialog = screen.getByRole("dialog", { name: "Replace the 2026-Q4 pulse?" });
    expect(dialog).toHaveTextContent("2026-Q4 already has a pulse. Saving this one replaces it.");
    const cells = within(dialog)
      .getAllByRole("row")
      .map((r) => Array.from(r.children).map((c) => c.textContent));
    expect(cells).toEqual([
      ["Dimension", "Logged", "New"],
      ["Satisfaction", "2", "3"],
      ["Performance", "2", "3"],
      ["Activity", "2", "3"],
      ["Communication", "2", "3"],
      ["Efficiency", "2", "3"],
      ["Description", "Crunch", "Calmer"],
    ]);

    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(stored()).toEqual([crunch]);
    expect(screen.getByLabelText(/^Description/)).toHaveValue("Calmer");

    addPulse();
    fireEvent.click(screen.getByRole("button", { name: "Replace pulse" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(stored()).toEqual([
      { id: expect.any(String), quarter: "2026-Q4", ...rated(3), description: "Calmer" },
    ]);
    expect(stored()[0].id).not.toBe("q4");
  });

  it("saves a pulse for a quarter with none without asking", () => {
    seed([{ id: "q3", quarter: "2026-Q3", ...rated(2) }]);
    render(<SpacePulseClient />);
    addPulse();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(stored().map((s) => s.quarter)).toEqual(["2026-Q3", "2026-Q4"]);
  });

  it("shows each pulse an older write left for the quarter, and replaces them all", () => {
    seed([
      { id: "a", quarter: "2026-Q4", ...rated(1) },
      { id: "b", quarter: "2026-q4", ...rated(5) },
    ]);
    render(<SpacePulseClient />);
    addPulse();
    const dialog = screen.getByRole("dialog", { name: "Replace the 2026-Q4 pulse?" });
    const [head, satisfaction] = within(dialog)
      .getAllByRole("row")
      .map((r) => Array.from(r.children).map((c) => c.textContent));
    expect(head).toEqual(["Dimension", "Logged 1", "Logged 2", "New"]);
    expect(satisfaction).toEqual(["Satisfaction", "1", "5", "3"]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Replace pulse" }));
    expect(stored().map((s) => [s.quarter, s.satisfaction])).toEqual([["2026-Q4", 3]]);
  });
});

describe("SPACE Pulse: removing a pulse", () => {
  const remove = (quarter: string) =>
    screen.getByRole("button", { name: `Remove pulse for ${quarter}` });
  const undo = () => act(() => seen.toasts[0].undo?.());
  const q3 = { id: "q3", quarter: "2026-Q3", ...rated(2), description: "Crunch" };
  const q4 = { id: "q4", quarter: "2026-Q4", ...rated(4) };

  it("offers Undo, and moves the keyboard on to the next pulse, then to Add pulse", async () => {
    seed([q3, q4]);
    render(<SpacePulseClient />);
    fireEvent.click(remove("2026-Q4"));
    expect(stored()).toEqual([q3]);
    expect(seen.toasts[0].label).toBe("Deleted the pulse for 2026-Q4");
    await waitFor(() => expect(remove("2026-Q3")).toHaveFocus());
    undo();
    expect(stored()).toEqual([q3, q4]);

    fireEvent.click(remove("2026-Q4"));
    fireEvent.click(remove("2026-Q3"));
    expect(stored()).toEqual([]);
    await waitFor(() => expect(screen.getByRole("button", { name: /Add pulse/ })).toHaveFocus());
  });

  it("keeps the pulse logged for the quarter since, and says so", () => {
    seed([q3, q4]);
    render(<SpacePulseClient />);
    fireEvent.click(remove("2026-Q4"));
    fireEvent.click(screen.getByRole("button", { name: /Add pulse/ }));
    expect(stored().map((s) => [s.quarter, s.satisfaction])).toEqual([
      ["2026-Q3", 2],
      ["2026-Q4", 3],
    ]);
    undo();
    expect(stored().map((s) => [s.quarter, s.satisfaction])).toEqual([
      ["2026-Q3", 2],
      ["2026-Q4", 3],
    ]);
    expect(seen.toasts.at(-1)?.label).toBe("Kept the pulse logged for 2026-Q4 since.");
  });

  it("brings back one of two pulses an older write left for a quarter", () => {
    seed([q4, { ...q4, id: "twin", satisfaction: 1 }]);
    render(<SpacePulseClient />);
    fireEvent.click(screen.getAllByRole("button", { name: "Remove pulse for 2026-Q4" })[0]);
    expect(stored()).toHaveLength(1);
    undo();
    expect(stored().map((s) => s.id)).toEqual(["q4", "twin"]);
  });
});
