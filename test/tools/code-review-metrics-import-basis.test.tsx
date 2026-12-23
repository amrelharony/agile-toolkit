import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DEFAULT_CALENDAR } from "@/lib/sprints/calendar";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { CodeReviewLog, PrSample } from "@/lib/stores/workspace-types";

/**
 * Audit V3 T069: "Check rows" read a pasted CSV right but said nothing of
 * how its times would count, so a weekend or an evening counted out of
 * working hours could surprise after the import. The check now says what
 * working hours count and works one ready row's cycle time out on it.
 */

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/app/(tools)/code-review-metrics/charts", () => ({
  BandChart: () => null,
  WeeklyMedianChart: () => null,
  PrSizeScatterChart: () => null,
}));

import { CodeReviewMetricsClient } from "@/app/(tools)/code-review-metrics/code-review-metrics-client";
import { importBasisText } from "@/app/(tools)/code-review-metrics/view";

const HEADER = "prNumber,author,openedAt,mergedAt,reviewerCount,commentCount,linesChanged";
// Opened Friday 16:30, merged Monday 10:00: 65.5 hours, of which 1.5 working.
const WEEKEND = "7,ana,2026-10-16T16:30,2026-10-19T10:00,1,2,50";

const pr = (extra: Partial<PrSample>): PrSample => ({
  id: "x",
  author: "ana",
  openedAt: "2026-10-16T16:30",
  reviewerCount: 1,
  commentCount: 0,
  linesChanged: 10,
  ...extra,
});

const seed = (log: CodeReviewLog | null) =>
  useWorkspaceStore.setState({ codeReviewLogs: log ? [log] : [], ceremonyCadences: [] });
const live = () => screen.getByTestId("live-polite");

beforeEach(() => seed(null));

describe("importBasisText", () => {
  it("names the basis and works the first merged row out on it", () => {
    const window = { start: "09:00", end: "17:00" };
    expect(
      importBasisText(
        [pr({ prNumber: "6" }), pr({ prNumber: "7", mergedAt: "2026-10-19T10:00" })],
        DEFAULT_CALENDAR,
        window
      )
    ).toBe(
      "Working hours count Mon–Fri, 09:00–17:00: PR 7 comes to 1.5 working hours from open to merge (65.5 elapsed)."
    );
  });

  it("names the basis alone when no ready row is merged, and nothing for no rows", () => {
    expect(importBasisText([pr({})], DEFAULT_CALENDAR, null)).toBe(
      "Working hours count Mon–Fri, whole days."
    );
    expect(importBasisText([], DEFAULT_CALENDAR, null)).toBeNull();
  });

  it("says hour, not hours, at 1", () => {
    const merged = pr({
      prNumber: "8",
      openedAt: "2026-10-19T09:00",
      mergedAt: "2026-10-19T10:00",
    });
    expect(importBasisText([merged], DEFAULT_CALENDAR, { start: "09:00", end: "17:00" })).toBe(
      "Working hours count Mon–Fri, 09:00–17:00: PR 8 comes to 1 working hour from open to merge (1 elapsed)."
    );
  });
});

describe("Code Review Metrics: Check rows previews the working hours (T069)", () => {
  it("shows and announces the basis and a worked cycle time", async () => {
    seed({
      id: "codeReviewLog:current",
      samples: [],
      workingWindow: { start: "09:00", end: "17:00" },
    });
    render(
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <CodeReviewMetricsClient />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
    fireEvent.change(screen.getByLabelText("CSV rows"), {
      target: { value: [HEADER, WEEKEND].join("\n") },
    });
    fireEvent.click(screen.getByRole("button", { name: "Check rows" }));
    const basis =
      "Working hours count Mon–Fri, 09:00–17:00: PR 7 comes to 1.5 working hours from open to merge (65.5 elapsed).";
    expect(screen.getByText("1 row ready to import.")).toBeInTheDocument();
    expect(screen.getByText(basis)).toBeInTheDocument();
    await waitFor(() => expect(live()).toHaveTextContent(`1 row ready to import. ${basis}`));
    // A change to the rows takes the check, and the preview, away.
    fireEvent.change(screen.getByLabelText("CSV rows"), { target: { value: HEADER } });
    expect(screen.queryByText(basis)).toBeNull();
  });
});
