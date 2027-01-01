import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { TokenSpend } from "@/lib/stores/workspace-types";
import { todayLocalISO } from "@/lib/utils/formatters";

/**
 * Token-Cost Tracker, audit E07 / T090: a run on a cheap model costs well
 * under a cent, and every money figure on the page rounded it to "$0.00"
 * (spend-log rows, By feature, Total spend, Last 30d) while the projection
 * showed cents. All of them now go through one formatter
 * (formatSignedCostUsd: the AI run panel's formatCostUsd with the sign
 * kept): sub-cent amounts keep their digits, only under a tenth of a cent
 * does it say "<$0.001", and a negative row (a refund the generic CRUD
 * action accepts) reads "-$2.00", not "$0".
 * The projection also says how many days of spend it extrapolates from,
 * and the JSON download carries the monthly budget.
 */

const seen = vi.hoisted(() => ({
  tooltipFormatter: null as null | ((v: unknown) => unknown),
  exportJson: undefined as unknown,
}));

vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (p: { jsonData?: unknown }) => {
    seen.exportJson = p.jsonData;
    return null;
  },
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));
vi.mock("recharts", () => {
  const Box = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    ResponsiveContainer: Box,
    AreaChart: Box,
    CartesianGrid: () => null,
    XAxis: () => null,
    YAxis: () => null,
    ReferenceLine: () => null,
    Area: () => null,
    Tooltip: (p: { formatter?: (v: unknown) => unknown }) => {
      seen.tooltipFormatter = p.formatter ?? null;
      return null;
    },
  };
});
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { TokenCostTrackerClient } from "@/app/(tools)/token-cost-tracker/token-cost-tracker-client";
import { DailySpendChart } from "@/app/(tools)/token-cost-tracker/charts";

const today = todayLocalISO();
const row = (id: string, costUsd: number): TokenSpend => ({
  id,
  feature: "Summarize",
  model: "custom",
  date: today,
  inputTokens: 300,
  outputTokens: 100,
  costUsd,
});

const kpi = (label: string) =>
  (screen.getByText(label, { selector: "div" }).nextElementSibling as HTMLElement).textContent;
const costCells = () =>
  within(screen.getByRole("table"))
    .getAllByRole("row")
    .slice(1)
    .map((r) => within(r).getAllByRole("cell")[4].textContent);
const featureTotal = (feature: string) =>
  screen.getByText(feature, { selector: "li > span" }).nextElementSibling?.textContent;
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  seen.tooltipFormatter = null;
  seen.exportJson = undefined;
  useWorkspaceStore.setState({ tokenSpend: [] });
});

describe("Token-Cost Tracker: sub-cent spend keeps its digits", () => {
  it("shows $0.0024 in the totals and by feature, not $0.00", () => {
    useWorkspaceStore.setState({
      tokenSpend: [row("a", 0.0007), row("b", 0.0011), row("c", 0.0006)],
    });
    render(<TokenCostTrackerClient />);

    expect(kpi("Total spend")).toBe("$0.0024");
    expect(kpi("Last 30d")).toBe("$0.0024");
    expect(kpi("Projected next 30d")).toBe("$0.072");
    expect(featureTotal("Summarize")).toBe("$0.0024");
    expect(costCells()).toEqual(["<$0.001", "$0.0011", "<$0.001"]);
    expect(screen.queryAllByText("$0.00")).toHaveLength(0);
  });

  it("rows add up to the total shown", () => {
    useWorkspaceStore.setState({
      tokenSpend: Array.from({ length: 6 }, (_, i) => row(`s${i}`, 0.001)),
    });
    render(<TokenCostTrackerClient />);

    const cells = costCells();
    expect(cells).toEqual(Array(6).fill("$0.0010"));
    expect(kpi("Total spend")).toBe("$0.0060");
    const sumShown = cells.reduce((s, c) => s + Number((c ?? "").replace("$", "")), 0);
    expect(sumShown).toBeCloseTo(Number(kpi("Total spend")!.replace("$", "")), 6);
  });

  it("accepts only whole token counts and leaves fractional costs alone", () => {
    render(<TokenCostTrackerClient />);
    type("Feature", "Support");
    type("Model", "QA");
    type("Input tokens", "2.75");
    type("Output tokens", "68.2");
    type("Cost USD", "0.006");
    const submit = () => fireEvent.click(screen.getByRole("button", { name: "Log" }));
    submit();
    expect(screen.getByText(/Input tokens must be a whole number/)).toBeVisible();
    type("Input tokens", "2");
    submit();
    expect(screen.getByText(/Output tokens must be a whole number/)).toBeVisible();
    expect(useWorkspaceStore.getState().tokenSpend).toHaveLength(0);
    type("Output tokens", "68");
    submit();
    expect(useWorkspaceStore.getState().tokenSpend).toMatchObject([
      { inputTokens: 2, outputTokens: 68, costUsd: 0.006 },
    ]);
  });

  it("the auto-cost preview names the amount the logged row then shows", () => {
    render(<TokenCostTrackerClient />);
    type("Feature", "Search");
    type("Model", "claude-sonnet-4-6");
    type("Input tokens", "1000");
    type("Output tokens", "500");

    const hint = screen.getByText(/Price-table match/).textContent ?? "";
    const amount = /auto-fill with (\S+)\. /.exec(hint)?.[1];
    expect(amount).toMatch(/^\$\d/);
    expect(screen.getByLabelText("Cost USD")).toHaveAttribute(
      "placeholder",
      `Cost USD (auto ≈ ${amount})`
    );

    fireEvent.click(screen.getByRole("button", { name: "Log" }));
    expect(costCells()).toEqual([amount]);
  });

  it("a negative (refund) row keeps its sign in the rows and every total", () => {
    // workspace.token_spend.create/update take any number for costUsd, and
    // synced data can carry one; the page used to show "$-2.00" and a
    // "$-0.50" total, and must not turn either into "$0".
    useWorkspaceStore.setState({ tokenSpend: [row("a", 1.5), row("b", -2)] });
    render(<TokenCostTrackerClient />);

    expect([...costCells()].sort()).toEqual(["$1.50", "-$2.00"]);
    expect(kpi("Total spend")).toBe("-$0.500");
    expect(kpi("Last 30d")).toBe("-$0.500");
    expect(kpi("Projected next 30d")).toBe("-$15.00");
    expect(featureTotal("Summarize")).toBe("-$0.500");
    expect(screen.queryAllByText("$0")).toHaveLength(0);
  });

  it("the daily chart's tooltip shows the day's spend in the same format", () => {
    render(
      <DailySpendChart
        data={[{ date: today, cost: 0.0007 + 0.0011 + 0.0006, tokens: 1200 }]}
        dailyBudgetUsd={1}
      />
    );
    expect(seen.tooltipFormatter).toBeTypeOf("function");
    expect(seen.tooltipFormatter!(0.0007 + 0.0011 + 0.0006)).toBe("$0.0024");
    expect(seen.tooltipFormatter!(-0.5)).toBe("-$0.500");
  });
});

/** The projection card's line under the value. */
const projectionNote = () =>
  (screen.getByText("Projected next 30d", { selector: "div" }).nextElementSibling as HTMLElement)
    .nextElementSibling?.textContent ?? null;
const daysAgo = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return todayLocalISO(d);
};

describe("Token-Cost Tracker: the projection says what it's based on", () => {
  it("one day of spend says 'based on 1 day'", () => {
    useWorkspaceStore.setState({ tokenSpend: [row("a", 0.0024)] });
    render(<TokenCostTrackerClient />);
    expect(kpi("Projected next 30d")).toBe("$0.072");
    expect(projectionNote()).toBe("based on 1 day");
  });

  it("counts the days from the earliest entry in the last 30 days", () => {
    useWorkspaceStore.setState({
      tokenSpend: [{ ...row("a", 2), date: daysAgo(3) }, row("b", 2)],
    });
    render(<TokenCostTrackerClient />);
    // $4 over 4 days, times 30.
    expect(kpi("Projected next 30d")).toBe("$30.00");
    expect(projectionNote()).toBe("based on 4 days");
  });

  it("says nothing when there's no spend in the last 30 days", () => {
    useWorkspaceStore.setState({ tokenSpend: [{ ...row("a", 2), date: daysAgo(45) }] });
    render(<TokenCostTrackerClient />);
    expect(kpi("Projected next 30d")).toBe("$0");
    expect(projectionNote()).toBeNull();
  });
});

describe("Token-Cost Tracker: the JSON download carries the monthly budget", () => {
  it("exports the budget beside the exact entries", () => {
    const items = [row("a", 0.0007), row("b", 0.0011)];
    useWorkspaceStore.setState({ tokenSpend: items });
    render(<TokenCostTrackerClient />);
    const budget = screen.getByLabelText("Monthly budget USD");
    fireEvent.change(budget, { target: { value: "250" } });
    fireEvent.blur(budget);

    expect(seen.exportJson).toEqual({ monthlyBudgetUsd: 250, items });
  });

  it("measures against the budget set in another tab", () => {
    useWorkspaceStore.setState({ tokenSpend: [row("a", 1)] });
    render(<TokenCostTrackerClient />);
    const key = "agile-toolkit:token-cost-cfg";
    localStorage.setItem(key, JSON.stringify({ state: { monthlyBudgetUsd: 75 }, version: 0 }));
    fireEvent(window, new StorageEvent("storage", { key, storageArea: localStorage }));

    expect(screen.getByLabelText("Monthly budget USD")).toHaveValue(75);
    expect(seen.exportJson).toMatchObject({ monthlyBudgetUsd: 75 });
  });
});
