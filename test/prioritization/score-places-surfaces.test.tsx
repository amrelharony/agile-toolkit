import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { BacklogItem, PrioritizationItem } from "@/lib/stores/workspace-types";

/**
 * Audit V3 R05, the surfaces the first fix missed: the Prioritizer's RICE,
 * WSJF and All methods tabs, its Markdown, CSV and AI prompt, and the bars
 * of the RICE, Cost of Delay and WSJF charts still rounded to the method's
 * own places, so 0.6265625 and 0.628125 read "0.6" twice. They now show
 * the ranking's extra places too.
 */

// The chart's bars as the page hands them to Recharts.
vi.mock("next/dynamic", () => ({
  default: () =>
    function FakeChart(props: { data?: unknown }) {
      return props.data ? <pre data-testid="chart-data">{JSON.stringify(props.data)}</pre> : null;
    },
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
// What the page hands its export.
const exported = vi.hoisted(() => ({
  csv: undefined as { rows: (string | number)[][] } | undefined,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ csvData }: { csvData?: { rows: (string | number)[][] } }) => {
    exported.csv = csvData;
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

import { TooltipProvider } from "@/components/ui/tooltip";
import { RICETab } from "@/app/(tools)/prioritizer/components/rice-tab";
import { WSJFTab } from "@/app/(tools)/prioritizer/components/wsjf-tab";
import { ScoresTab } from "@/app/(tools)/prioritizer/components/scores-tab";
import { PrioritizerClient } from "@/app/(tools)/prioritizer/prioritizer-client";
import { toMarkdown as hubMarkdown } from "@/app/(tools)/prioritizer/markdown";
import { analyseOrder } from "@/app/(tools)/prioritizer/verdict";
import { generatePrioritizerPrompts } from "@/lib/ai-prompts/prioritizer";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { RICE_TOOL } from "@/app/(tools)/rice-scoring/rice-scoring-client";
import { COD_TOOL } from "@/app/(tools)/cost-of-delay/cost-of-delay-client";
import { WSJF_TOOL } from "@/app/(tools)/wsjf/wsjf-client";
import { rankMethodRows, type RankedRow } from "@/lib/prioritization/rank";

afterEach(() => cleanup());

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
const RICE_FIELDS = (reach: number) => ({
  reach,
  reachPeriod: "year" as const,
  impact: 0.25,
  confidence: 50,
  effort: 20,
});
// WSJF 23 ÷ 20 = 1.15 and 15 ÷ 13 = 1.1538…: both "1.15" at 2 places.
const WSJF_A = { businessValue: 1, timeCriticality: 2, riskReduction: 20, jobSize: 20 };
const WSJF_B = { businessValue: 1, timeCriticality: 1, riskReduction: 13, jobSize: 13 };

const tab = (ui: ReactNode) => render(<TooltipProvider>{ui}</TooltipProvider>);

function bars(Panels: NonNullable<typeof RICE_TOOL.Panels>, rows: RankedRow[]): number[] {
  render(<Panels rows={rows} />);
  const data = JSON.parse(screen.getByTestId("chart-data").textContent ?? "[]") as Record<
    string,
    number | string
  >[];
  return data.map((d) => Number(d.score ?? d.cd3));
}

describe("R05: the Prioritizer tabs read different scores differently", () => {
  it("RICE tab", () => {
    const items: BacklogItem[] = [
      { id: "a", name: "Alpha", ...RICE_FIELDS(401) },
      { id: "b", name: "Bravo", ...RICE_FIELDS(402) },
    ];
    tab(<RICETab items={items} />);
    expect(screen.getAllByText("0.628").length).toBeGreaterThan(0);
    expect(screen.getAllByText("0.627").length).toBeGreaterThan(0);
    expect(screen.queryByText("0.6")).toBeNull();
  });

  it("WSJF tab", () => {
    const items: BacklogItem[] = [
      { id: "a", name: "Alpha", ...WSJF_A },
      { id: "b", name: "Bravo", ...WSJF_B },
    ];
    tab(<WSJFTab items={items} />);
    expect(screen.getAllByText("1.154").length).toBeGreaterThan(0);
    expect(screen.getAllByText("1.150").length).toBeGreaterThan(0);
    expect(screen.queryByText("1.15")).toBeNull();
  });

  it("All methods tab: each method's column reads its own ranking's places", () => {
    const items: BacklogItem[] = [
      { id: "a", name: "Alpha", ...RICE_FIELDS(401), ...WSJF_A },
      { id: "b", name: "Bravo", ...RICE_FIELDS(402), ...WSJF_B },
    ];
    tab(<ScoresTab items={items} rows={[]} />);
    expect(screen.getAllByText("0.628").length).toBeGreaterThan(0);
    expect(screen.getAllByText("0.627").length).toBeGreaterThan(0);
    expect(screen.getAllByText("1.154").length).toBeGreaterThan(0);
    expect(screen.getAllByText("1.150").length).toBeGreaterThan(0);
    expect(screen.queryByText("0.6")).toBeNull();
    expect(screen.queryByText("1.15")).toBeNull();
  });
});

describe("R05: the hub's Markdown, CSV and AI prompt read each method's places", () => {
  // Alpha is ordered, Bravo not yet: one ranking per method across both tables.
  const items: BacklogItem[] = [
    { id: "a", name: "Alpha", rank: 1, ...RICE_FIELDS(401), ...WSJF_A },
    { id: "b", name: "Bravo", ...RICE_FIELDS(402), ...WSJF_B },
  ];

  it("Markdown", () => {
    const md = hubMarkdown({ items, rows: [], analysis: analyseOrder(items, []), verdict: "v" });
    expect(md).toMatch(/\| 1 \| Alpha \|[^\n]*\| 1\.150 \| 0\.627 \|/);
    expect(md).toMatch(/\| Bravo \|[^\n]*\| 1\.154 \| 0\.628 \|/);
  });

  it("CSV", () => {
    useWorkspaceStore.setState({ backlogItems: items, prioritizations: [] });
    tab(<PrioritizerClient />);
    // Order, Name, Description, then MoSCoW, WSJF, RICE and the rest.
    expect(exported.csv!.rows.map((r) => [r[1], r[4], r[5]])).toEqual([
      ["Alpha", "1.150", "0.627"],
      ["Bravo", "1.154", "0.628"],
    ]);
  });

  it("AI prompt", () => {
    const prompt = generatePrioritizerPrompts({ items, rows: [] })
      .map((p) => p.prompt)
      .join("\n");
    for (const score of ["1.150", "1.154", "0.627", "0.628"]) expect(prompt).toContain(score);
  });
});

describe("R05: chart bars read different scores differently", () => {
  it("RICE", () => {
    const rows = rankMethodRows("rice", [
      mk("rice", "r-a", "Alpha", RICE_FIELDS(401)),
      mk("rice", "r-b", "Bravo", RICE_FIELDS(402)),
    ]);
    expect(bars(RICE_TOOL.Panels!, rows)).toEqual([0.628, 0.627]);
  });

  it("Cost of Delay", () => {
    const rows = rankMethodRows("cost-of-delay", [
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
    ]);
    expect(bars(COD_TOOL.Panels!, rows)).toEqual([200.004, 200.002]);
  });

  it("WSJF", () => {
    const parts = (p: typeof WSJF_A) => ({
      businessValue: p.businessValue,
      timeCriticality: p.timeCriticality,
      rrOe: p.riskReduction,
      jobSize: p.jobSize,
    });
    const rows = rankMethodRows("wsjf", [
      mk("wsjf", "w-a", "Alpha", parts(WSJF_A)),
      mk("wsjf", "w-b", "Bravo", parts(WSJF_B)),
    ]);
    expect(bars(WSJF_TOOL.Panels!, rows)).toEqual([1.154, 1.15]);
  });
});
