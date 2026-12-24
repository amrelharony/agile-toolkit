import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { generatePlatformMaturityPrompts } from "@/lib/ai-prompts/platform-maturity";

/**
 * Platform maturity:
 * - Reset wiped every score and note with one click. It now asks first,
 *   with what will be lost, and offers Undo.
 * - The 1-5 scores didn't say what a level means. Each shows the level's
 *   meaning (the roadmap's criteria) as text and on each level option.
 * - Audit T057: every dimension started at level 1, so rating only Golden
 *   paths 5 read as an average of 1.50 and a roadmap of the other seven. A
 *   dimension now stays "Not assessed" until scored; the average, the
 *   roadmap, the export and the AI prompt count assessed dimensions only.
 */

const undo = vi.hoisted(() => ({
  last: null as null | { label: string; apply: () => void; revert: () => void },
}));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { label: string; apply: () => void; revert: () => void }) => {
    undo.last = a;
    a.apply();
  },
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ csvData }: { csvData?: { rows: unknown[][] } }) => (
    <pre data-testid="export-csv">{JSON.stringify(csvData?.rows)}</pre>
  ),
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

import { PlatformMaturityClient } from "@/app/(tools)/platform-maturity/platform-maturity-client";

const doc = () => (useWorkspaceStore.getState().platformMaturities ?? [])[0];
const levelGroup = (label: string) =>
  screen.getByRole("radiogroup", { name: `${label} maturity score` });

const LEGACY_FULL = {
  id: "platformMaturity:current",
  dimensions: {
    goldenPaths: 3,
    internalDevPlatform: 1,
    runbookHygiene: 4,
    onCallMaturity: 2,
    selfServiceProvisioning: 1,
    observabilityDefaults: 5,
    deploymentAutomation: 3,
    cognitiveLoadReduction: 2,
  },
  notes: { goldenPaths: "3 paths live", runbookHygiene: "Quarterly review" },
};

describe("Platform maturity reset", () => {
  beforeEach(() => {
    undo.last = null;
    useWorkspaceStore.setState({ platformMaturities: [LEGACY_FULL] as never });
  });

  it("asks first, names what is lost, and can be undone", () => {
    render(<PlatformMaturityClient />);
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));

    // Nothing is lost until confirmed.
    expect(doc()?.dimensions.goldenPaths).toBe(3);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("Reset the assessment?");
    expect(dialog).toHaveTextContent(
      "All 8 dimensions go back to not assessed and 2 notes are cleared"
    );

    fireEvent.click(within(dialog).getByRole("button", { name: "Reset assessment" }));
    expect(doc()?.dimensions).toEqual({});
    expect(doc()?.notes).toEqual({});
    expect(undo.last?.label).toBe("Reset the assessment");

    act(() => undo.last!.revert());
    expect(doc()?.dimensions.goldenPaths).toBe(3);
    expect(doc()?.dimensions.observabilityDefaults).toBe(5);
    expect(doc()?.notes.goldenPaths).toBe("3 paths live");
  });

  it("Undo keeps a score and a note entered since", () => {
    render(<PlatformMaturityClient />);
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Reset assessment" })
    );
    fireEvent.click(within(levelGroup("Golden paths")).getByRole("radio", { name: "5" }));
    act(() => {
      const now = doc()!;
      useWorkspaceStore.getState().upsertPlatformMaturity({
        ...now,
        notes: { onCallMaturity: "New rota", runbookHygiene: "" },
      });
    });

    act(() => undo.last!.revert());
    expect(doc()?.dimensions).toEqual({ ...LEGACY_FULL.dimensions, goldenPaths: 5 });
    expect(doc()?.notes).toEqual({ ...LEGACY_FULL.notes, onCallMaturity: "New rota" });
  });

  it("Cancel keeps everything", () => {
    render(<PlatformMaturityClient />);
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(doc()?.dimensions.goldenPaths).toBe(3);
    expect(undo.last).toBeNull();
  });
});

describe("Platform maturity level meanings", () => {
  beforeEach(() => {
    useWorkspaceStore.setState({ platformMaturities: [LEGACY_FULL] as never });
  });

  it("says what the current level means, visibly and to screen readers", () => {
    render(<PlatformMaturityClient />);
    expect(screen.getByTestId("level-goldenPaths")).toHaveTextContent(
      "Level 3: ≥3 golden paths exist with starter templates"
    );
    expect(screen.getByTestId("level-internalDevPlatform")).toHaveTextContent(
      "Level 1: Ad hoc or missing"
    );
    const three = within(levelGroup("Golden paths")).getByRole("radio", { name: "3" });
    expect(three).toHaveAttribute("aria-checked", "true");
    expect(three).toHaveAttribute("title", expect.stringMatching(/^≥3 golden paths exist/));
  });
});

describe("Platform maturity: not assessed is not level 1 (T057)", () => {
  beforeEach(() => {
    useWorkspaceStore.setState({ platformMaturities: [] });
  });

  it("a fresh assessment has nothing scored and no roadmap of level-1 gaps", () => {
    render(<PlatformMaturityClient />);
    expect(screen.getByTestId("level-goldenPaths")).toHaveTextContent("Not assessed yet.");
    expect(screen.getByText(/No dimension assessed yet/)).toBeInTheDocument();
    for (const radio of within(levelGroup("Golden paths")).getAllByRole("radio")) {
      expect(radio).toHaveAttribute("aria-checked", "false");
    }
    expect(screen.queryByText(/level 1 → 2/)).not.toBeInTheDocument();
    expect(screen.getByText(/8 of 8 dimensions not assessed yet/)).toBeInTheDocument();
  });

  it("rating only Golden paths 5 averages 5.00 over 1 of 8, with no unrated gaps", () => {
    render(<PlatformMaturityClient />);
    fireEvent.click(within(levelGroup("Golden paths")).getByRole("radio", { name: "5" }));
    expect(doc()?.dimensions).toEqual({ goldenPaths: 5 });
    expect(screen.getByText(/Average maturity:/).closest("div")).toHaveTextContent(
      "Average maturity: 5.00 / 5 across 1 of 8 dimensions assessed (provisional until all are scored)."
    );
    expect(screen.queryByText(/level 1 → 2/)).not.toBeInTheDocument();
    expect(screen.getByText(/7 of 8 dimensions not assessed yet/)).toBeInTheDocument();
    const csv = JSON.parse(screen.getByTestId("export-csv").textContent ?? "[]") as unknown[][];
    expect(csv[0]).toEqual(["Golden paths", 5, ""]);
    expect(csv[1]).toEqual(["Internal Developer Platform", "Not assessed", ""]);
  });

  it("Clear takes a score back to not assessed", () => {
    render(<PlatformMaturityClient />);
    fireEvent.click(within(levelGroup("Golden paths")).getByRole("radio", { name: "2" }));
    expect(screen.getByText(/level 2 → 3/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear Golden paths" }));
    expect(doc()?.dimensions).toEqual({});
    expect(screen.getByTestId("level-goldenPaths")).toHaveTextContent("Not assessed yet.");
  });

  it("Clear leaves focus on the scale's first level, not on the page", () => {
    render(<PlatformMaturityClient />);
    fireEvent.click(within(levelGroup("Golden paths")).getByRole("radio", { name: "4" }));
    const clear = screen.getByRole("button", { name: "Clear Golden paths" });
    clear.focus(); // as a keyboard user reaches it
    fireEvent.click(clear);
    expect(doc()?.dimensions).toEqual({});
    // Clear goes with the score. Focus moves to level 1, the group's tab stop
    // now, without picking it.
    expect(screen.queryByRole("button", { name: "Clear Golden paths" })).toBeNull();
    const first = within(levelGroup("Golden paths")).getByRole("radio", { name: "1" });
    expect(first).toHaveFocus();
    expect(first).toHaveAttribute("aria-checked", "false");
    expect(first).toHaveAttribute("tabindex", "0");
  });

  it("the AI prompt counts assessed dimensions only and names the rest", () => {
    const [gaps] = generatePlatformMaturityPrompts({
      dimensions: [
        { id: "goldenPaths", label: "Golden paths", score: 5 },
        { id: "onCallMaturity", label: "On-call maturity", score: null },
      ],
    });
    expect(gaps.prompt).toContain("Average maturity 5.00/5 across 1 of 2 dimensions assessed");
    expect(gaps.prompt).toMatch(/On-call maturity\s*\|\s*not assessed/);
    expect(
      generatePlatformMaturityPrompts({
        dimensions: [{ id: "goldenPaths", label: "Golden paths", score: null }],
      })
    ).toEqual([]);
  });
});
