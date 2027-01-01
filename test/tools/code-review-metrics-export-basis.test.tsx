import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { draftFromSample, validateSample } from "@/app/(tools)/code-review-metrics/sample-form";
import { reviewTimes, parseReviewCsv } from "@/lib/quality/review";
import { csvCell } from "@/lib/utils/csv";
import type { CodeReviewLog } from "@/lib/stores/workspace-types";

/**
 * Audit V3 E05: the working hours were worked out right, but the CSV and
 * JSON exports didn't say on what: the working days, the holidays and the
 * working window (the Markdown did). The CSV now has a "Working hours
 * basis" column and the JSON a workingBasis with the calendar, so an
 * export read on its own says what its working hours count.
 */

type Csv = { headers: string[]; rows: (string | number)[][] };
const exported = vi.hoisted(() => ({ last: null as null | { csvData?: Csv; jsonData?: unknown } }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (p: { csvData?: Csv; jsonData?: unknown }) => {
    exported.last = p;
    return null;
  },
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("@/app/(tools)/code-review-metrics/charts", () => ({
  BandChart: () => null,
  WeeklyMedianChart: () => null,
  PrSizeScatterChart: () => null,
}));

import { CodeReviewMetricsClient } from "@/app/(tools)/code-review-metrics/code-review-metrics-client";

const LOG: CodeReviewLog = {
  id: "codeReviewLog:current",
  workingWindow: { start: "09:00", end: "17:00" },
  samples: [
    {
      id: "pr_1",
      prNumber: "412",
      author: "Alice",
      openedAt: "2026-10-16T16:30",
      mergedAt: "2026-10-19T14:00",
      reviewerCount: 2,
      commentCount: 5,
      linesChanged: 180,
    },
  ],
};

beforeEach(() => {
  exported.last = null;
  useWorkspaceStore.setState({ codeReviewLogs: [LOG], ceremonyCadences: [] });
});

const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <CodeReviewMetricsClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );

describe("Code Review Metrics exports say what working hours count (E05)", () => {
  it("adds the basis to each CSV row", () => {
    renderPage();
    const csv = exported.last!.csvData!;
    const col = csv.headers.indexOf("Working hours basis");
    expect(col).toBeGreaterThan(-1);
    expect(csv.rows[0][col]).toBe("Mon–Fri, 09:00–17:00");
    // Opened Fri 16:30, merged Mon 14:00: 0.5 + 5 working hours.
    expect(csv.rows[0][csv.headers.indexOf("Cycle hours (working)")]).toBe("5.5");
  });

  it("adds the calendar and the window to the JSON, beside the log", () => {
    renderPage();
    expect(exported.last!.jsonData).toEqual({
      ...LOG,
      workingBasis: {
        label: "Mon–Fri, 09:00–17:00",
        workingDays: [1, 2, 3, 4, 5],
        holidays: [],
        window: { start: "09:00", end: "17:00" },
      },
    });
  });

  it("retains both repeated hours through an unrelated edit, CSV export and reimport", () => {
    const original = {
      ...LOG.samples[0],
      openedAt: "2026-11-01T01:45-04:00",
      firstReviewAt: "2026-11-01T01:00-05:00",
      mergedAt: "2026-11-01T01:15-05:00",
    };
    const edit = validateSample(
      { ...draftFromSample(original), author: "Jo" },
      "2026-12-29T10:00",
      [original],
      original.id
    );
    expect(edit.ok && edit.values.openedAt).toBe(original.openedAt);
    expect(edit.ok && edit.values.mergedAt).toBe(original.mergedAt);
    useWorkspaceStore.setState({ codeReviewLogs: [{ ...LOG, samples: [original] }] });
    renderPage();
    const csv = exported.last!.csvData!;
    const text = [csv.headers, ...csv.rows].map((r) => r.map(csvCell).join(",")).join("\n");
    const back = parseReviewCsv(text, { localize: true });
    expect(back.errors).toEqual([]);
    expect(reviewTimes(back.samples[0])).toMatchObject({ cycleH: 0.5, toFirstReviewH: 0.25 });
  });

  it("leaves the new column out when the CSV is imported again", () => {
    renderPage();
    const csv = exported.last!.csvData!;
    const cell = (c: string | number) => `"${String(c).replace(/"/g, `""`)}"`;
    const text = [csv.headers, ...csv.rows].map((r) => r.map(cell).join(",")).join("\n");
    const back = parseReviewCsv(text, { existing: [] });
    expect(back.errors).toEqual([]);
    expect(back.samples).toHaveLength(1);
  });

  it("is known as the page's own file, so a guarded text comes back as it was typed", () => {
    const description = "- drops the users' cache";
    const samples = [{ ...LOG.samples[0], description }];
    useWorkspaceStore.setState({ codeReviewLogs: [{ ...LOG, samples }] });
    renderPage();
    const csv = exported.last!.csvData!;
    const text = [csv.headers, ...csv.rows].map((r) => r.map(csvCell).join(",")).join("\n");
    expect(text).toContain(`'${description}`);
    expect(parseReviewCsv(text).samples[0].description).toBe(description);
  });
});
