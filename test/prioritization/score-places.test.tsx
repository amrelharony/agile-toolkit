import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { PrioritizationItem } from "@/lib/stores/workspace-types";

/**
 * Audit V3 R05: two different scores ranked 1 and 2 could read the same
 * (RICE 0.6 and 0.6, CD3 200 and 200) in the list, the chart, the
 * Markdown, the CSV and the verdict. A ranking now shows its scores with
 * as many more places as it takes to tell them apart (at most 3), the
 * same on every surface; float noise still reads as one score.
 */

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

import { MethodTool } from "@/components/prioritization/method-tool";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { RICE_TOOL } from "@/app/(tools)/rice-scoring/rice-scoring-client";
import { COD_TOOL } from "@/app/(tools)/cost-of-delay/cost-of-delay-client";
import { toMarkdown as riceMarkdown } from "@/app/(tools)/rice-scoring/markdown";
import { toMarkdown as codMarkdown } from "@/app/(tools)/cost-of-delay/markdown";
import { riceVerdict } from "@/app/(tools)/rice-scoring/verdict";
import { codVerdict } from "@/app/(tools)/cost-of-delay/verdict";
import { generateRicePrompts } from "@/lib/ai-prompts/rice-scoring";
import { COST_OF_DELAY, RICE } from "@/lib/prioritization/methods";
import { extraPlaces, rankMethodRows, type RankedRow } from "@/lib/prioritization/rank";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

afterEach(() => cleanup());
beforeEach(() => useWorkspaceStore.setState({ backlogItems: [], prioritizations: [] }));

const mk = (
  framework: PrioritizationItem["framework"],
  id: string,
  title: string,
  fields: Record<string, number | string>
): PrioritizationItem => ({
  id,
  framework,
  title,
  fields,
  status: "scored",
  updatedAt: "2026-12-01T09:00:00.000Z",
});

// RICE 0.6265625 and 0.628125: both "0.6" at RICE's 1 place.
const RICE_ITEMS = [
  mk("rice", "r-a", "Alpha", {
    reach: 401,
    reachPeriod: "year",
    impact: 0.25,
    confidence: 50,
    effort: 20,
  }),
  mk("rice", "r-b", "Bravo", {
    reach: 402,
    reachPeriod: "year",
    impact: 0.25,
    confidence: 50,
    effort: 20,
  }),
];
// CD3 200.002 and 200.004: both "200" at 2 places.
const COD_ITEMS = [
  mk("cost-of-delay", "c-a", "Alpha", {
    perWeekUsd: 1000.01,
    durationWeeks: 5,
    urgency: "standard",
  }),
  mk("cost-of-delay", "c-b", "Bravo", {
    perWeekUsd: 1000.02,
    durationWeeks: 5,
    urgency: "standard",
  }),
];

function chartSummary(Panels: NonNullable<typeof RICE_TOOL.Panels>, rows: RankedRow[]): string {
  const { container } = render(<Panels rows={rows} />);
  const s = container.querySelector("figure p")?.textContent ?? "";
  cleanup();
  return s;
}

describe("extraPlaces", () => {
  it("adds the fewest places that tell different scores apart", () => {
    expect(extraPlaces(RICE, [0.6265625, 0.628125])).toBe(2);
    expect(extraPlaces(COST_OF_DELAY, [200.002, 200.004])).toBe(1);
    expect(extraPlaces(RICE, [2400, 1200.5, 7])).toBe(0);
    expect(extraPlaces(RICE, [])).toBe(0);
  });

  it("reads equal scores and float noise as one score, and stops at 3", () => {
    expect(extraPlaces(RICE, [0.6, 0.6])).toBe(0);
    expect(extraPlaces(COST_OF_DELAY, [0.1 + 0.2, 0.3])).toBe(0);
    expect(extraPlaces(RICE, [1.00001, 1.00002])).toBe(0);
  });
});

describe("R05: scores ranked 1 and 2 read differently everywhere", () => {
  it("RICE: rows, list, chart, Markdown, CSV, verdict and AI prompt", () => {
    const rows = rankMethodRows("rice", RICE_ITEMS);
    expect(rows.map((r) => [r.row.title, r.rank, r.extraPlaces])).toEqual([
      ["Bravo", 1, 2],
      ["Alpha", 2, 2],
    ]);

    expect(chartSummary(RICE_TOOL.Panels!, rows)).toContain("0.628");
    const md = riceMarkdown(rows, new Date(2026, 11, 15, 12));
    expect(md).toMatch(/Bravo[^\n]*\| 0\.628 \|/);
    expect(md).toMatch(/Alpha[^\n]*\| 0\.627 \|/);
    const csv = RICE_TOOL.csv!(rows);
    const riceColumn = csv.headers.indexOf("RICE");
    expect(csv.rows.map((x) => x[riceColumn])).toEqual([0.628, 0.627]);
    expect(riceVerdict(rows)).toContain("RICE 0.628");
    const prompt = generateRicePrompts({ rows, verdict: riceVerdict(rows) })
      .map((p) => p.prompt)
      .join("\n");
    expect(prompt).toContain("0.627");

    useWorkspaceStore.setState({ prioritizations: RICE_ITEMS });
    render(
      <LiveAnnouncerProvider>
        <TooltipProvider>
          <MethodTool config={RICE_TOOL} />
        </TooltipProvider>
      </LiveAnnouncerProvider>
    );
    const list = screen.getByRole("list", { name: RICE_TOOL.listLabel });
    expect(list).toHaveTextContent("RICE 0.628");
    expect(list).toHaveTextContent("RICE 0.627");
  });

  it("Cost of Delay: chart, Markdown, CSV and verdict", () => {
    const rows = rankMethodRows("cost-of-delay", COD_ITEMS);
    const summary = chartSummary(COD_TOOL.Panels!, rows);
    expect(summary).toContain("200.004");
    expect(summary).toContain("200.002");
    const md = codMarkdown(rows, new Date(2026, 11, 15, 12));
    expect(md).toContain("200.004");
    expect(md).toContain("200.002");
    const csv = COD_TOOL.csv!(rows);
    expect(csv.rows.map((x) => x[4])).toEqual([200.004, 200.002]);
    expect(codVerdict(rows, "2026-12-15")).toContain("CD3 200.004");
  });

  it("keeps the usual places when the scores already read differently", () => {
    const rows = rankMethodRows("rice", [
      mk("rice", "r-a", "Alpha", {
        reach: 100,
        reachPeriod: "quarter",
        impact: 1,
        confidence: 100,
        effort: 1,
      }),
      mk("rice", "r-b", "Bravo", {
        reach: 50,
        reachPeriod: "quarter",
        impact: 1,
        confidence: 100,
        effort: 3,
      }),
    ]);
    expect(rows.every((r) => r.extraPlaces === 0)).toBe(true);
    expect(riceVerdict(rows)).toContain("RICE 100");
    const csv = RICE_TOOL.csv!(rows);
    expect(csv.rows.map((x) => x[csv.headers.indexOf("RICE")])).toEqual([100, 16.7]);
  });
});
