import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/token-cost-tracker";
import { isoDayNumber, isoFromDayNumber } from "@/lib/sprints/calendar";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { TokenSpend } from "@/lib/stores/workspace-types";

/**
 * Token-Cost Tracker: By feature covers the 30 days the budget covers, with
 * all time one press away, and the page, the agent and the AI prompt give the
 * same figures for those days.
 */

const seen = vi.hoisted(() => ({ prompts: [] as { prompt: string }[] }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: ({ config }: { config: { prompts: { prompt: string }[] } }) => {
    seen.prompts = config.prompts;
    return null;
  },
}));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: () => {} }),
}));

import { TokenCostTrackerClient } from "@/app/(tools)/token-cost-tracker/token-cost-tracker-client";

const TODAY = "2026-12-23";
let n = 0;
const days = (from: number, to: number, costUsd: number, feature: string): TokenSpend[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({
    id: `r${n++}`,
    feature,
    model: "custom",
    date: isoFromDayNumber(isoDayNumber(TODAY)! - from - i),
    inputTokens: 100,
    outputTokens: 10,
    costUsd,
  }));
const OLD = "Old search (switched off)";
const EXAMPLE = () => [...days(61, 90, 30, OLD), ...days(0, 29, 20, "Chat")];
const unknown = (daysAgo: number): TokenSpend[] =>
  days(daysAgo, daysAgo, 0, "BYOK: Retro").map((x) => ({ ...x, costUnknown: true }));

const show = (rows: TokenSpend[], budget = "500") => {
  useWorkspaceStore.setState({ tokenSpend: rows });
  render(<TokenCostTrackerClient />);
  const field = screen.getByLabelText("Monthly budget USD");
  fireEvent.change(field, { target: { value: budget } });
  act(() => fireEvent.blur(field));
};
const features = () => screen.queryAllByRole("listitem").map((li) => li.textContent);
const tile = (label: string) => screen.getByText(label).nextElementSibling?.textContent ?? "";
const usd = (text: string) => Number(text.replace(/[^0-9.]/g, ""));
const period = (name: string) => screen.getByRole("radio", { name });
/** What the AI prompt says about the last 30 days. */
const last30InPrompt = () => {
  const { prompt } = seen.prompts[0];
  return prompt.slice(prompt.indexOf("## The Last 30 Days"), prompt.indexOf("## Questions"));
};

type Totals = {
  totalCostUsd: number;
  byFeature: { name: string; costUsd: number }[];
};
type State = Totals & {
  last30Days: Totals & {
    from: string;
    to: string;
    daysCounted: number;
    projectedNext30DaysUsd: number;
    last7DaysPerDayUsd: number | null;
  };
};
const call = async <T,>(action: string, params: object = {}) =>
  (await registry
    .get(`tool.token_cost_tracker.${action}`)!
    .handler(params, { userId: "u", source: "agent", squadProfileIds: [] })) as T;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 23, 15));
});
afterEach(() => vi.useRealTimers());

describe("Token-Cost Tracker: By feature", () => {
  it("lists the last 30 days, and adds up to that tile", () => {
    show(EXAMPLE());
    expect(screen.getByText("By feature, last 30 days")).toBeInTheDocument();
    expect(features()).toEqual(["Chat$600.00"]);
    expect(tile("Last 30d")).toBe("$600.00");
    expect(period("Last 30 days")).toBeChecked();
  });

  it("brings all time back with the switch", () => {
    show(EXAMPLE());
    fireEvent.click(period("All time"));
    expect(screen.getByText("By feature, all time")).toBeInTheDocument();
    expect(features()).toEqual([`${OLD}$900.00`, "Chat$600.00"]);
    fireEvent.click(period("Last 30 days"));
    expect(features()).toEqual(["Chat$600.00"]);
  });

  it("offers no switch when there is nothing older to show", () => {
    show(days(0, 29, 20, "Chat"));
    expect(features()).toEqual(["Chat$600.00"]);
    expect(screen.queryByRole("radiogroup", { name: "Period for By feature" })).toBeNull();
  });

  it("says when nothing was logged in the last 30 days, and offers all time", () => {
    show(days(61, 90, 30, OLD));
    expect(
      screen.getByText("No spend was logged in the last 30 days. All time shows the rest.")
    ).toBeInTheDocument();
    expect(features()).toEqual([]);
    fireEvent.click(period("All time"));
    expect(features()).toEqual([`${OLD}$900.00`]);
    expect(screen.queryByText(/No spend was logged/)).toBeNull();
  });

  it("isn't there with nothing logged at all", () => {
    show([]);
    expect(screen.queryByText(/^By feature/)).toBeNull();
  });
});

describe("the agent's list_state", () => {
  it("gives the last 30 days beside all time", async () => {
    useWorkspaceStore.setState({ tokenSpend: EXAMPLE() });
    const s = await call<State>("list_state");
    expect(s.totalCostUsd).toBe(1500);
    expect(s.byFeature.map((f) => f.name)).toEqual([OLD, "Chat"]);
    expect(s.last30Days).toMatchObject({
      from: "2026-11-24",
      to: TODAY,
      daysCounted: 30,
      projectedNext30DaysUsd: 600,
      last7DaysPerDayUsd: 20,
      totalCostUsd: 600,
      byFeature: [{ name: "Chat", costUsd: 600 }],
    });
  });

  it("is zeroed when empty", async () => {
    useWorkspaceStore.setState({ tokenSpend: [] });
    expect((await call<State>("list_state")).last30Days).toMatchObject({
      daysCounted: 0,
      projectedNext30DaysUsd: 0,
      last7DaysPerDayUsd: null,
      totalCostUsd: 0,
      byFeature: [],
    });
  });

  it.each([
    ["an old feature beside a new one", EXAMPLE()],
    ["one invoice a month", [...days(2, 2, 600, "Chat"), ...days(32, 32, 600, "Chat")]],
    ["the first five days of a log", days(0, 4, 50, "Chat")],
    ["a log that began 12 days ago", days(3, 11, 7, "Chat")],
    ["daily use again after a month off", [...days(0, 2, 50, "Chat"), ...days(33, 62, 50, "Chat")]],
    ["a pilot three weeks before", [...days(0, 2, 50, "Chat"), ...days(21, 25, 5, "Pilot")]],
    ["a run of unknown cost before it", [...days(0, 2, 50, "Chat"), ...unknown(20)]],
    ["a refund that cancels it out", [...days(0, 2, 50, "Chat"), ...days(20, 20, -150, "Refund")]],
  ])("projects what the page and its AI prompt project: %s", async (_name, rows) => {
    show(rows);
    const { last30Days } = await call<State>("list_state");
    const { projectedNext30DaysUsd: projected, daysCounted } = last30Days;
    expect(projected).toBeCloseTo(usd(tile("Projected next 30d")), 1);
    expect(screen.getByText(`based on ${daysCounted} days`)).toBeInTheDocument();
    expect(last30InPrompt()).toContain(
      `Projected for the next 30 days: ${tile("Projected next 30d")}, from an average over ${daysCounted} days.`
    );
    // The same through the pure action, with what its description says to pass.
    const p = await call<{ projectedMonthEndUsd: number }>("compute_monthly_projection", {
      spentUsd: projected,
      daysElapsed: 30,
    });
    expect(p.projectedMonthEndUsd).toBeCloseTo(projected, 3);
  });

  it("describes itself within the 1,024 characters the visitor chat keeps", () => {
    const { description } = registry.get("tool.token_cost_tracker.list_state")!;
    expect(description.length).toBeLessThanOrEqual(1024);
    expect(description).not.toContain('"');
  });
});

describe("the AI prompt", () => {
  it("sets the budget beside the 30 days it covers, not beside all time", () => {
    show(EXAMPLE());
    const section = last30InPrompt();
    expect(section).toContain(
      "Spent: $600.00. Projected for the next 30 days: $600.00, from an average over 30 days. Monthly budget: $500.00."
    );
    expect(section).toContain("- Chat: $600.00");
    expect(section).not.toContain(OLD);
    expect(section).toContain("Compare only these 30 days with the budget.");
  });

  it("gives a refund its sign, so the features add up to what was spent", () => {
    show([
      ...days(3, 3, 600, "Chat"),
      ...days(2, 2, 12.5, "Tags"),
      ...days(1, 1, 5, "Edge in"),
      ...days(0, 0, -20, "Refund"),
    ]);
    const section = last30InPrompt();
    expect(section).toContain("Spent: $597.50.");
    expect(section).toContain("- Refund: -$20.00");
    expect(features()).toContain("Refund-$20.00");
    const listed = Array.from(section.matchAll(/^- .*: (-?)\$([\d.]+)$/gm));
    expect(listed).toHaveLength(4);
    expect(listed.reduce((sum, m) => sum + Number(m[1] + m[2]), 0)).toBe(597.5);
  });

  it("says that a first invoice can be the month's bill", () => {
    show(days(3, 3, 600, "Chat"), "1000");
    expect(last30InPrompt()).toContain(
      "If the next 30 days go like the last 4, they cost $4500.00, over the $1000.00 budget. That pace comes mostly from 1 day, though: if that was a monthly bill, the month has cost $600.00 so far."
    );
  });

  it("doesn't bring that up when the budget covers it at any pace", () => {
    show(days(3, 3, 5, "Chat"), "1000");
    expect(last30InPrompt()).not.toContain("If the next 30 days");
  });

  it("gives a month of refunds their sign too", () => {
    show(days(3, 3, -20, "Refund"));
    expect(last30InPrompt()).toContain(
      `Spent: ${tile("Last 30d")}. Projected for the next 30 days: ${tile("Projected next 30d")}, from`
    );
    expect(tile("Last 30d")).toBe("-$20.00");
  });

  it("says so when nothing was logged in those days, or nothing with a known cost", () => {
    show(days(61, 90, 30, OLD));
    expect(seen.prompts[0].prompt).toContain("Nothing was logged in these days.");
    act(() => useWorkspaceStore.setState({ tokenSpend: [...unknown(3), ...unknown(20)] }));
    expect(last30InPrompt()).toContain("No cost is known for what was logged in these days.");
    expect(last30InPrompt()).toContain("Cost unknown for 2 runs on custom in the last 30 days.");
    expect(last30InPrompt()).not.toContain("Spent:");
  });
});
