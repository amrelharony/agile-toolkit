import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { isoDayNumber, isoFromDayNumber } from "@/lib/sprints/calendar";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { TokenSpend } from "@/lib/stores/workspace-types";
import { todayLocalISO } from "@/lib/utils/formatters";

/**
 * Token-Cost Tracker: runs on a model without a price are counted beside the
 * totals, until somebody says what they cost. They used to read $0.00, so the
 * budget never warned and nobody knew.
 */

const seen = vi.hoisted(() => ({
  prompts: [] as { prompt: string }[],
  csv: { headers: [] as string[], rows: [] as unknown[][] },
  undos: [] as { label: string; revert: () => void }[],
  log: vi.fn(),
}));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: { label: string; apply: () => void; revert: () => void }) => {
    a.apply();
    seen.undos.push(a);
  },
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
  ExportButton: (p: { csvData: typeof seen.csv }) => {
    seen.csv = p.csvData;
    return null;
  },
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: seen.log }),
}));

import { TokenCostTrackerClient } from "@/app/(tools)/token-cost-tracker/token-cost-tracker-client";

const row = (id: string, p: Partial<TokenSpend> = {}): TokenSpend => ({
  id,
  feature: "BYOK: LLM Eval Tracker",
  model: "claude-opus-5-6",
  date: todayLocalISO(),
  inputTokens: 8_000,
  outputTokens: 1_000,
  costUsd: 0,
  ...p,
});
const show = (rows: TokenSpend[]) => {
  useWorkspaceStore.setState({ tokenSpend: rows });
  return render(<TokenCostTrackerClient />);
};

beforeEach(() => {
  seen.undos = [];
  seen.log.mockClear();
  useWorkspaceStore.setState({ tokenSpend: [] });
});

describe("Token-Cost Tracker: runs without a known cost", () => {
  it("names the 1,200 runs and never calls them $0.00", () => {
    const rows = Array.from({ length: 1_200 }, (_, i) => row(`r${i}`));
    show(rows);
    expect(
      screen.getByText(
        "Cost unknown for 1,200 runs on claude-opus-5-6 in the last 30 days. The totals, the chart and the projection leave them out."
      )
    ).toBeInTheDocument();
    expect(screen.getByText("1,200 runs, cost unknown")).toBeInTheDocument();
    const table = within(screen.getByRole("table"));
    expect(table.queryByText(/^\$0(\.00)?$/)).toBeNull();
    expect(table.getAllByText("cost unknown")).toHaveLength(50);
    // Saved rows are read differently, not rewritten.
    expect(useWorkspaceStore.getState().tokenSpend).toEqual(rows);
    expect(seen.csv.rows[0].slice(-1)).toEqual(["unknown"]);
    expect(seen.prompts[0].prompt).toContain(
      "Cost unknown for 1,200 runs on claude-opus-5-6 in the last 30 days."
    );
  }, 15_000);

  it("keeps known amounts apart from them", () => {
    show([
      row("a", { feature: "Chat", model: "custom", costUsd: 12 }),
      row("b", { model: "my-model", costUnknown: true }),
      row("c", { model: "glm-4.5-flash" }),
    ]);
    expect(
      screen.getByText(/^Cost unknown for 1 run on my-model in the last 30 days\./)
    ).toBeInTheDocument();
    // By feature is the page's only list.
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Chat$12.00",
      expect.stringMatching(/^BYOK: LLM Eval Tracker\$0(\.00)?$/), // the free model's run
      "BYOK: LLM Eval Tracker1 run, cost unknown",
    ]);
  });

  it("says nothing when every cost is known", () => {
    show([row("a", { feature: "Chat", model: "custom", costUsd: 12 })]);
    expect(screen.queryByText(/Cost unknown/)).toBeNull();
    expect(screen.queryByText(/cost unknown/)).toBeNull();
    expect(screen.queryByRole("button", { name: /^Set their cost/ })).toBeNull();
    expect(seen.csv.rows[0].slice(-1)).toEqual([12]);
  });

  it("leaves them out of the days the projection counts, as the note says", () => {
    const ago = (days: number) => isoFromDayNumber(isoDayNumber(todayLocalISO())! - days);
    const use = [0, 1].map((d) =>
      row(`use${d}`, { feature: "Chat", model: "custom", costUsd: 50, date: ago(d) })
    );
    const old = [8, 9, 15, 20].map((d) =>
      row(`old${d}`, { model: "my-model", costUnknown: true, date: ago(d) })
    );
    show([...use, ...old]);
    const budget = screen.getByLabelText("Monthly budget USD");
    fireEvent.change(budget, { target: { value: "1000" } });
    act(() => fireEvent.blur(budget));
    expect(
      screen.getByText(/^Cost unknown for 4 runs on my-model.* the projection leave them out\.$/)
    ).toBeInTheDocument();
    expect(screen.getByText("Projected next 30d").nextElementSibling).toHaveTextContent("$1500.00");
    expect(screen.getByText("based on 2 days")).toBeInTheDocument();
    expect(screen.getByText(/they cost \$1500\.00, over the \$1000\.00 budget/)).toHaveTextContent(
      "That pace comes mostly from 2 days, though: if those were monthly bills, the month has cost $100.00 so far."
    );
  });
});

describe("Token-Cost Tracker: setting what those runs cost", () => {
  const rows = () => useWorkspaceStore.getState().tokenSpend ?? [];
  const field = () => screen.getByRole<HTMLInputElement>("spinbutton", { name: /^Cost in USD of/ });
  const save = (name = "Set their cost") => fireEvent.click(screen.getByRole("button", { name }));
  const tile = (label: string) => screen.getByText(label).nextElementSibling?.textContent;
  const budget = (value: string) => {
    const input = screen.getByLabelText("Monthly budget USD");
    fireEvent.change(input, { target: { value } });
    act(() => fireEvent.blur(input));
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 23, 12));
  });
  afterEach(() => vi.useRealTimers());

  it("fills in what the table makes of them now, and counts them once it's saved", () => {
    const old = Array.from({ length: 1_200 }, (_, i) => row(`r${i}`));
    show(old);
    budget("50");
    expect(tile("Last 30d")).toMatch(/^\$0(\.00)?$/);
    expect(screen.getByLabelText("Cost in USD of these 1,200 runs")).toBe(field());
    expect(field().value).toBe("62.40");
    expect(field()).toHaveAccessibleDescription(
      "Worked out from their tokens and our price table. Change it if your bill says otherwise."
    );
    save();
    expect(tile("Total spend")).toBe("$62.40");
    expect(tile("Last 30d")).toBe("$62.40");
    expect(
      screen.getByText("Projected spend $1872.00 exceeds monthly budget $50.00.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/cost unknown/i)).toBeNull();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "BYOK: LLM Eval Tracker$62.40",
    ]);
    expect(rows()[0]).toEqual({ ...old[0], costUsd: 0.052, costUnknown: false });
    expect(seen.csv.rows[0].slice(-1)).toEqual([0.052]);
    expect(seen.prompts[0].prompt).not.toContain("Cost unknown");
    expect(seen.log).toHaveBeenCalledWith("cost_set", {
      runs: 1_200,
      costUsd: expect.closeTo(62.4, 9),
    });

    expect(seen.undos.map((u) => u.label)).toEqual(["Set the cost of 1,200 runs to $62.40"]);
    act(() => seen.undos[0].revert());
    expect(rows()).toEqual(old);
    expect(rows()[0]).toBe(old[0]);
    expect(field().value).toBe("62.40");
    expect(screen.queryByText(/is set:/)).toBeNull();
  }, 15_000);

  it("takes one amount for runs without a price, and shares it out by their tokens", () => {
    show([
      row("a", { model: "claude-in-house-9", feature: "BYOK: Retro" }),
      row("b", { model: "claude-in-house-9", inputTokens: 20_000, outputTokens: 7_000 }),
      row("c", { feature: "Chat", model: "custom", costUsd: 12 }),
    ]);
    expect(field().value).toBe("");
    expect(field()).toHaveAccessibleDescription(
      "Type the total from your provider's bill, or 0 if they were free. It's shared out by their tokens."
    );
    fireEvent.change(field(), { target: { value: "10" } });
    save();
    expect(rows().map((x) => x.costUsd)).toEqual([2.5, 7.5, 12]);
    expect(rows()[2]).not.toHaveProperty("costUnknown");
    expect(screen.queryByText(/Cost unknown/)).toBeNull();
    // The rows keep their feature, so By feature has them where they were.
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Chat$12.00",
      "BYOK: LLM Eval Tracker$7.50",
      "BYOK: Retro$2.50",
    ]);
  });

  it("covers the days the projection covers, and leaves older runs alone", () => {
    const may = Array.from({ length: 6 }, (_, i) =>
      row(`may${i}`, { model: "my-old-model", date: "2026-05-04" })
    );
    // The first day of the 30, and the last one before them.
    const first = row("first", { model: "my-model", date: "2026-11-24" });
    const before = row("before", { model: "my-model", date: "2026-11-23" });
    show(may);
    expect(screen.queryByText(/Cost unknown/)).toBeNull();
    act(() => useWorkspaceStore.setState({ tokenSpend: [...may, before, first] }));
    expect(
      screen.getByText(/^Cost unknown for 1 run on my-model in the last 30 days\./)
    ).toBeInTheDocument();
    fireEvent.change(field(), { target: { value: "9" } });
    save("Set its cost");
    expect(rows().slice(0, 7)).toEqual([...may, before]);
    expect(rows()[7].costUsd).toBe(9);
    expect(tile("Last 30d")).toBe("$9.00");
  });

  it("puts a changed amount in place of the table's", () => {
    show([row("a"), row("b", { inputTokens: 16_000, outputTokens: 2_000 })]);
    expect(field().value).toBe("0.156"); // 0.052 + 0.104
    fireEvent.change(field(), { target: { value: "0.3" } });
    save();
    expect(rows().map((x) => x.costUsd)).toEqual([expect.closeTo(0.1, 9), expect.closeTo(0.2, 9)]);
  });

  it("asks for an amount, and changes nothing without one", () => {
    const old = [row("a", { model: "my-model" }), row("b", { model: "my-model" })];
    show(old);
    save();
    expect(screen.getByRole("alert")).toHaveTextContent("Type an amount in USD, 0 or more.");
    expect(field()).toBeInvalid();
    expect(field()).toHaveFocus();
    fireEvent.change(field(), { target: { value: "-3" } });
    save();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(rows()).toBe(useWorkspaceStore.getState().tokenSpend);
    expect(rows()).toEqual(old);
    expect(seen.undos).toEqual([]);
    fireEvent.change(field(), { target: { value: "3" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("settles free runs with a 0", () => {
    show([row("a", { model: "my-own-server" })]);
    expect(
      screen.getByText(/^Cost unknown for 1 run on my-own-server in .* leave it out\.$/)
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Cost in USD of this run")).toBe(field());
    expect(field()).toHaveAccessibleDescription(
      "Type it from your provider's bill, or 0 if it was free."
    );
    fireEvent.change(field(), { target: { value: "0" } });
    save("Set its cost");
    expect(rows()).toEqual([row("a", { model: "my-own-server", costUnknown: false })]);
    expect(screen.queryByText(/Cost unknown/)).toBeNull();
    expect(screen.getByText("The cost of 1 run is set: $0.")).toBeInTheDocument();
  });

  it("does the runs with a price first, then the rest, and keeps the focus there", () => {
    show([
      ...Array.from({ length: 3 }, (_, i) => row(`o${i}`)),
      row("m", { model: "my-model" }),
      row("n", { model: "my-model" }),
    ]);
    expect(field()).toHaveAccessibleName("Cost in USD of 3 runs on claude-opus-5-6");
    save();
    const note = screen.getByText("The cost of 3 runs is set: $0.156.");
    expect(note.parentElement).toHaveFocus();
    expect(note.parentElement).toHaveTextContent("Cost unknown for 2 runs on my-model in the");
    // Not the amount of the runs before.
    expect(field()).toHaveAccessibleName("Cost in USD of these 2 runs");
    expect(field().value).toBe("");
    fireEvent.change(field(), { target: { value: "4" } });
    save();
    expect(rows().map((x) => x.costUsd)).toEqual([0.052, 0.052, 0.052, 2, 2]);
    expect(screen.getByText("The cost of 2 runs is set: $4.00.").parentElement).toHaveFocus();
    expect(screen.queryByRole("spinbutton", { name: /^Cost in USD of/ })).toBeNull();
  });
});
