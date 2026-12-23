import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { TEST_PYRAMID_ID } from "@/lib/quality/pyramid";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { TestPyramid } from "@/lib/stores/workspace-types";

/**
 * Audit V3 E11: the CSV holds the current counts only (the snapshots are
 * in the JSON and the Markdown), and didn't say when they were saved. It
 * now has a "Last saved" column, the page's words: Save minutes stamps
 * the day too, so "Counts last saved" could name a day the counts weren't.
 */

type Csv = { headers: string[]; rows: (string | number)[][] };
const exported = vi.hoisted(() => ({ last: null as null | { csvData?: Csv } }));
const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (p: { csvData?: Csv }) => {
    exported.last = p;
    return null;
  },
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/app/(tools)/test-pyramid/charts", () => ({ ShapeOverTimeChart: () => null }));

import { TestPyramidClient } from "@/app/(tools)/test-pyramid/test-pyramid-client";

const seed = (d: TestPyramid | null) => useWorkspaceStore.setState({ testPyramids: d ? [d] : [] });
const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <TestPyramidClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );

beforeEach(() => {
  exported.last = null;
  seed(null);
});

describe("Test Pyramid: the CSV says when its counts were saved (E11)", () => {
  it("adds a Last saved column to each layer's row", () => {
    seed({
      id: TEST_PYRAMID_ID,
      unit: 80,
      integration: 15,
      e2e: 5,
      updatedOn: "2026-12-10",
      snapshots: [{ id: "s1", takenOn: "2026-11-01", unit: 60, integration: 20, e2e: 20 }],
    });
    renderPage();
    const csv = exported.last!.csvData!;
    expect(csv.headers).not.toContain("Counts last saved");
    const col = csv.headers.indexOf("Last saved");
    expect(col).toBeGreaterThan(-1);
    expect(csv.rows).toHaveLength(3);
    expect(csv.rows.map((r) => r[col])).toEqual(["2026-12-10", "2026-12-10", "2026-12-10"]);
  });

  it("leaves the column blank for counts saved before the page stamped a day", () => {
    seed({ id: TEST_PYRAMID_ID, unit: 80, integration: 15, e2e: 5 });
    renderPage();
    const csv = exported.last!.csvData!;
    expect(csv.rows.map((r) => r[csv.headers.indexOf("Last saved")])).toEqual(["", "", ""]);
  });
});
