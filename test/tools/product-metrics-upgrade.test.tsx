/**
 * Product Metrics against the tool UX contract: an empty state that adds
 * the North Star or loads an example (cleared without touching the EBM
 * example's rows); a metric form that says what is missing and refuses a
 * second North Star; readings added and pasted with bad lines named;
 * Set as North Star, the funnel period, the funnel set-up and deletes with
 * Undo, the delete warning for a linked metric; HEART cards on a phone;
 * the funnel's leakiest stage; Ask Amr's answer without AI; the export;
 * and the history it logs (none for the example).
 */

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { WORKSPACE_LOADING_RESERVE } from "@/components/shared/workspace-loading";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ProductMetric } from "@/lib/stores/workspace-types";

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() })
);
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
const cheers = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/product-metrics",
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
    toolRunId: "t",
  }),
}));
vi.mock("@/lib/celebrate/cheer", () => ({
  cheer: (toolId: string, reason: string) => cheers.push(`${toolId}:${reason}`),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown }: { markdown?: string }) => (
    <pre data-testid="export-markdown">{markdown}</pre>
  ),
}));
vi.mock("@/components/presentation/wall-view", () => ({
  WallViewButton: ({ title }: { title: string }) => (
    <button type="button">Wall mode: {title}</button>
  ),
}));

import { ProductMetricsClient } from "@/app/(tools)/product-metrics/product-metrics-client";
import { PRODUCT_METRICS_ACTIONS } from "@/lib/history/event-actions";
import { todayIso } from "@/lib/sprints/series";
import { toolsWithNextSteps } from "@/lib/tools/next-steps";

const NOW = "2026-11-01T00:00:00.000Z";
const metric = (over: Partial<ProductMetric> = {}): ProductMetric => ({
  id: "metric_a",
  name: "Weekly teams",
  direction: "increase",
  readings: [],
  createdAt: NOW,
  updatedAt: NOW,
  ...over,
});
const metrics = () => useWorkspaceStore.getState().productMetrics ?? [];
const seed = (ms: ProductMetric[]) =>
  useWorkspaceStore.setState({
    productMetrics: ms,
    productGoals: [],
    hypothesisTrackers: [],
    abTests: [],
  });

const renderPage = () =>
  render(
    <LiveAnnouncerProvider>
      <TooltipProvider>
        <ProductMetricsClient />
      </TooltipProvider>
    </LiveAnnouncerProvider>
  );

const undoLast = () => {
  const opts = toastSpy.mock.calls.at(-1)?.[1] as { action?: { onClick: () => void } } | undefined;
  expect(opts?.action).toBeTruthy();
  act(() => opts?.action?.onClick());
};
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const view = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));

beforeEach(() => {
  toastSpy.mockReset();
  logs.length = 0;
  cheers.length = 0;
  localStorage.clear();
  seed([]);
});

describe("empty state and the example", () => {
  it("holds the page's room with the loading card until the workspace has loaded", () => {
    let finish = () => {};
    const hasHydrated = vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(false);
    const onFinish = vi
      .spyOn(useWorkspaceStore.persist, "onFinishHydration")
      .mockImplementation((fn) => {
        finish = () => fn(useWorkspaceStore.getState());
        return () => {};
      });
    try {
      renderPage();
      const loading = screen.getByText("Loading your metrics…").closest("[role=status]");
      expect(loading).toHaveClass(WORKSPACE_LOADING_RESERVE);
      act(() => finish());
      expect(screen.queryByText("Loading your metrics…")).toBeNull();
      expect(
        screen.getAllByText(/No metrics yet\. Start with the North Star/).length
      ).toBeGreaterThan(0);
    } finally {
      hasHydrated.mockRestore();
      onFinish.mockRestore();
    }
  });

  it("offers to add the North Star or look at an example", async () => {
    renderPage();
    expect(
      (await screen.findAllByText(/No metrics yet\. Start with the North Star/)).length
    ).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Add the North Star" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Load an example/ })).toBeInTheDocument();
  });

  it("loads the example's North Star, rising and 42% of the way, and logs nothing", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Load an example/ }));
    expect(screen.getByText("Example data.")).toBeInTheDocument();
    expect(screen.getByText("Teams that hold a retro each week")).toBeInTheDocument();
    // The North Star has no baseline, so progress runs from its first reading, and says so (T143).
    expect(
      screen.getAllByText("42% of the way to the target, from 42 teams (the first reading)").length
    ).toBeGreaterThan(0);
    expect(screen.getByText("Rising over 8 readings.")).toBeInTheDocument();
    expect(screen.getByText("Inputs (3 of 5)")).toBeInTheDocument();
    expect(logs).toEqual([]);
  });

  it("still offers its own example while only the EBM example's measures are there", async () => {
    seed([metric({ id: "example-ebm-nps", name: "NPS", kva: "current-value" })]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Load an example/ }));
    expect(screen.getByText("Example data.")).toBeInTheDocument();
    expect(metrics().some((m) => m.id.startsWith("example-pm-"))).toBe(true);
    expect(metrics().some((m) => m.id === "example-ebm-nps")).toBe(true);
  });

  it("clears only its own rows: an EBM example row stays, read as the EBM example's", async () => {
    seed([
      metric({ id: "example-ebm-nps", name: "NPS", kva: "current-value" }),
      metric({ id: "example-pm-x", name: "Example row" }),
    ]);
    renderPage();
    view("All metrics");
    expect(await screen.findByText("from the EBM example")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Clear example/ }));
    expect(metrics().map((m) => m.id)).toEqual(["example-ebm-nps"]);
    expect(screen.queryByText("Example data.")).toBeNull();
  });

  it("clears the example with Undo, and focus lands on Load an example", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Load an example/ }));
    const loaded = metrics().map((m) => m.id);
    fireEvent.click(screen.getByRole("button", { name: /Clear example/ }));
    expect(metrics()).toEqual([]);
    expect(toastSpy.mock.calls.at(-1)?.[0]).toBe("Cleared the example");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Load an example/ })).toHaveFocus()
    );
    undoLast();
    expect(
      metrics()
        .map((m) => m.id)
        .sort()
    ).toEqual([...loaded].sort());
    expect(logs).toEqual([]);
  });
});

describe("the metric form", () => {
  it("says what is missing, then adds the North Star and opens its readings", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Add the North Star" }));
    fireEvent.click(screen.getByRole("button", { name: "Add the metric" }));
    expect(await screen.findByText("Name the metric.")).toBeInTheDocument();
    expect(metrics()).toEqual([]);
    type(/^Name/, "Teams with a weekly retro");
    type(/^Target/, "80");
    fireEvent.click(screen.getByRole("button", { name: "Add the metric" }));
    expect(metrics()).toHaveLength(1);
    expect(metrics()[0]).toMatchObject({
      name: "Teams with a weekly retro",
      role: "north-star",
      target: 80,
    });
    expect(logs.at(-1)).toMatchObject({
      action: PRODUCT_METRICS_ACTIONS.METRIC_ADDED,
      payload: { role: "north-star" },
    });
    expect(
      screen.getByRole("region", { name: /Readings for Teams with a weekly retro/ })
    ).toBeInTheDocument();
  });

  it("refuses a second North Star and a target on the wrong side of the baseline", async () => {
    seed([metric({ id: "metric_ns", name: "Weekly teams", role: "north-star" })]);
    renderPage();
    view("All metrics");
    fireEvent.click(await screen.findByRole("button", { name: "Add a metric" }));
    type(/^Name/, "Another");
    fireEvent.change(screen.getByLabelText("North Star"), { target: { value: "north-star" } });
    type(/^Baseline/, "10");
    type(/^Target/, "5");
    fireEvent.click(screen.getByRole("button", { name: "Add the metric" }));
    expect(await screen.findByText(/must be above the baseline/)).toBeInTheDocument();
    type(/^Target/, "20");
    fireEvent.click(screen.getByRole("button", { name: "Add the metric" }));
    expect(await screen.findByText(/“Weekly teams” is the North Star/)).toBeInTheDocument();
    expect(metrics()).toHaveLength(1);
  });

  it("edits a metric and logs the update", async () => {
    seed([metric({ role: "north-star" })]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Edit “Weekly teams”" }));
    type(/^Name/, "Weekly active teams");
    fireEvent.click(screen.getByRole("button", { name: "Save the metric" }));
    expect(metrics()[0].name).toBe("Weekly active teams");
    expect(logs.at(-1)?.action).toBe(PRODUCT_METRICS_ACTIONS.METRIC_UPDATED);
  });
});

describe("readings", () => {
  it("adds a reading and replaces one on the same day", async () => {
    seed([metric({ role: "north-star" })]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Reading for “Weekly teams”" }));
    type(/^Value/, "12");
    fireEvent.click(screen.getByRole("button", { name: "Add the reading" }));
    expect(metrics()[0].readings.map((r) => r.value)).toEqual([12]);
    // T145: every new reading keeps its origin.
    expect(metrics()[0].readings[0].origin).toBe("typed");
    expect(logs.at(-1)).toMatchObject({ action: PRODUCT_METRICS_ACTIONS.READING_ADDED });
    type(/^Value/, "14");
    fireEvent.click(screen.getByRole("button", { name: "Add the reading" }));
    expect(metrics()[0].readings.map((r) => r.value)).toEqual([14]);
  });

  it("refuses a reading after today", async () => {
    seed([metric({ role: "north-star" })]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Reading for “Weekly teams”" }));
    type(/^Day/, "2999-01-01");
    type(/^Value/, "3");
    fireEvent.click(screen.getByRole("button", { name: "Add the reading" }));
    expect(
      await screen.findByText("A reading can't be for a day after today.")
    ).toBeInTheDocument();
    expect(metrics()[0].readings).toEqual([]);
  });

  it("says a reading older than all 52 kept isn't saved, rather than dropping it quietly", async () => {
    const full = Array.from({ length: 52 }, (_, i) => ({
      id: `r${i}`,
      date: `2025-${String(Math.floor(i / 28) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`,
      value: i,
    }));
    seed([metric({ role: "north-star", readings: full })]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /^Reading/ }));
    type(/^Day/, "2024-12-31");
    type(/^Value/, "3");
    fireEvent.click(screen.getByRole("button", { name: "Add the reading" }));
    expect(
      screen.getByText(
        "Only the newest 52 readings are kept, and this one is older than all of them. Nothing was saved."
      )
    ).toHaveAttribute("role", "alert");
    expect(metrics()[0].readings).toEqual(full);
    expect(logs).toEqual([]);
    // Refused, the reading stays in its boxes, and a paste in its own.
    expect(screen.getByRole("alert").closest("form")).toContainElement(
      screen.getByLabelText(/^Day/)
    );
    expect(screen.getByLabelText(/^Day/)).toHaveValue("2024-12-31");
    expect(screen.getByLabelText(/^Value/)).toHaveValue("3");
    fireEvent.click(screen.getByRole("button", { name: "Paste readings" }));
    type(/^Paste readings/, "2024-12-30, 4");
    fireEvent.click(screen.getByRole("button", { name: "Add these readings" }));
    expect(metrics()[0].readings).toEqual(full);
    expect(screen.getByLabelText(/^Paste readings/)).toHaveValue("2024-12-30, 4");
    expect(screen.getByLabelText(/^Paste readings/)).toHaveAccessibleDescription(
      /Nothing was saved\.$/
    );
    type(/^Day/, "2025-03-01");
    fireEvent.click(screen.getByRole("button", { name: "Add the reading" }));
    expect(metrics()[0].readings.at(-1)).toMatchObject({ date: "2025-03-01", value: 3 });
    expect(screen.getByLabelText(/^Value/)).toHaveValue("");
  });

  it("pastes readings, names the bad lines, and undoes them together", async () => {
    seed([metric({ role: "north-star" })]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Reading for “Weekly teams”" }));
    fireEvent.click(screen.getByRole("button", { name: "Paste readings" }));
    type(/^Paste readings/, "2026-10-01, 40\nnonsense\n2026-10-08, 42");
    fireEvent.click(screen.getByRole("button", { name: "Add these readings" }));
    expect(metrics()[0].readings.map((r) => r.value)).toEqual([40, 42]);
    expect(metrics()[0].readings.map((r) => r.origin)).toEqual(["typed", "typed"]);
    expect(
      screen.getByText(/Line 2 \(“nonsense”\): Write a day, then the number\./)
    ).toBeInTheDocument();
    expect(logs.at(-1)).toMatchObject({
      action: PRODUCT_METRICS_ACTIONS.READINGS_IMPORTED,
      payload: { readings: 2, metrics: 1 },
    });
    undoLast();
    expect(metrics()[0].readings).toEqual([]);
  });
});

describe("the North Star", () => {
  it("sets a new North Star, clearing the old one, with one Undo for both, and cheers", async () => {
    seed([
      metric({ id: "metric_old", name: "Old star", role: "north-star" }),
      metric({ id: "metric_new", name: "New star", role: "input" }),
    ]);
    renderPage();
    fireEvent.click(
      await screen.findByRole("button", { name: "Set “New star” as the North Star" })
    );
    expect(metrics().map((m) => [m.id, m.role])).toEqual([
      ["metric_old", undefined],
      ["metric_new", "north-star"],
    ]);
    expect(logs.at(-1)?.action).toBe(PRODUCT_METRICS_ACTIONS.NORTH_STAR_SET);
    expect(cheers).toEqual(["product-metrics:milestone"]);
    undoLast();
    expect(metrics().map((m) => [m.id, m.role])).toEqual([
      ["metric_old", "north-star"],
      ["metric_new", "input"],
    ]);
  });

  it("shows the Product Goal above it and a check list, and offers Wall mode", async () => {
    useWorkspaceStore.setState({
      productMetrics: [metric({ role: "north-star" })],
      productGoals: [
        {
          id: "goal_a",
          statement: "Teams improve every sprint",
          measures: [],
          status: "active",
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
    });
    renderPage();
    expect(await screen.findByText("Teams improve every sprint")).toBeInTheDocument();
    expect(screen.getByText("It moves before revenue does.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Wall mode: North Star" })).toBeInTheDocument();
  });
});

describe("HEART", () => {
  it("groups by feature, with a card per category for a phone and Add for the missing ones", async () => {
    seed([
      metric({
        id: "metric_h",
        name: "Rate follow-up well",
        heart: { category: "happiness", feature: "Action follow-up", goal: "Teams like it" },
      }),
    ]);
    renderPage();
    view("HEART");
    expect(await screen.findByText(/You don't need all five/)).toBeInTheDocument();
    const group = screen.getByRole("region", { name: "HEART for Action follow-up" });
    const cards = within(group).getAllByRole("listitem");
    expect(cards).toHaveLength(5);
    fireEvent.click(within(group).getByRole("button", { name: "Add Adoption" }));
    const form = screen
      .getByRole("button", { name: "Add the metric" })
      .closest("form") as HTMLElement;
    expect((within(form).getByLabelText(/^Feature/) as HTMLInputElement).value).toBe(
      "Action follow-up"
    );
    expect((within(form).getByLabelText("HEART category") as HTMLSelectElement).value).toBe(
      "adoption"
    );
  });
});

describe("the funnel", () => {
  it("names the leakiest stage with a Test a fix link", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Load an example/ }));
    view("AARRR funnel");
    const line = screen.getAllByText(/Leakiest stage:/).find((el) => el.tagName !== "PRE");
    // It names the steps it compares (T143).
    expect(line).toHaveTextContent(
      "Leakiest stage: Activation, at 35% of Acquisition (up 1 point since the period before); Retention is at 50% of Activation."
    );
    expect(
      screen.getByText(
        /Activation is the leakiest stage, at 35% of Acquisition; Retention is at 50% of Activation\./
      )
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Test a fix" })).toHaveAttribute(
      "href",
      "/hypothesis-tracker?metric=example-pm-activation"
    );
  });

  it("says in the chart's table that Referral and Revenue are shares of Retention", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Load an example/ }));
    view("AARRR funnel");
    fireEvent.click(screen.getByRole("button", { name: /View as table/ }));
    const table = screen.getByRole("table");
    for (const stage of ["Referral", "Revenue"]) {
      expect(within(table).getByRole("row", { name: new RegExp(`^${stage}`) })).toHaveTextContent(
        /\d+% of Retention/
      );
    }
    expect(within(table).getByRole("row", { name: /^Activation/ })).not.toHaveTextContent(
      /of Retention/
    );
  });

  it("never writes a period on the example's stages: the team sets up its own first", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Load an example/ }));
    view("AARRR funnel");
    expect(
      screen.getByText(
        "This is the example's funnel. Set up your own stages to add your team's counts."
      )
    ).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Add a period" })).toBeNull();
    const exampleBefore = metrics().filter((m) => m.aarrr);
    fireEvent.click(screen.getByRole("button", { name: "Set up the funnel" }));
    const own = metrics().filter((m) => m.aarrr && !m.id.startsWith("example-"));
    expect(own.map((m) => m.aarrr)).toEqual([
      "acquisition",
      "activation",
      "retention",
      "referral",
      "revenue",
    ]);
    const form = screen.getByRole("region", { name: "Add a period" });
    fireEvent.change(within(form).getByLabelText(/^Acquisition/), { target: { value: "100" } });
    fireEvent.change(within(form).getByLabelText(/^Activation/), { target: { value: "40" } });
    fireEvent.click(within(form).getByRole("button", { name: "Add the period" }));
    const today = todayIso();
    expect(
      metrics()
        .filter((m) =>
          m.readings.some((r) => r.date === today && (r.value === 100 || r.value === 40))
        )
        .map((m) => m.id.startsWith("example-"))
    ).toEqual([false, false]);
    expect(
      metrics()
        .flatMap((m) => m.readings)
        .filter((r) => r.date === today && (r.value === 100 || r.value === 40))
        .map((r) => r.origin)
    ).toEqual(["typed", "typed"]);
    expect(metrics().filter((m) => m.aarrr && m.id.startsWith("example-"))).toEqual(exampleBefore);
    expect(logs.at(-1)).toMatchObject({ action: PRODUCT_METRICS_ACTIONS.FUNNEL_PERIOD_ADDED });
  });

  it("sets up the missing stages, then adds a period, each with Undo", async () => {
    seed([metric({ id: "metric_acq", name: "Visitors", aarrr: "acquisition" })]);
    renderPage();
    view("AARRR funnel");
    fireEvent.click(await screen.findByRole("button", { name: "Set up the funnel" }));
    expect(metrics().map((m) => m.aarrr)).toEqual([
      "acquisition",
      "activation",
      "retention",
      "referral",
      "revenue",
    ]);
    const form = screen.getByRole("region", { name: "Add a period" });
    fireEvent.change(within(form).getByLabelText(/^Acquisition/), { target: { value: "100" } });
    fireEvent.change(within(form).getByLabelText(/^Activation/), { target: { value: "40" } });
    fireEvent.click(within(form).getByRole("button", { name: "Add the period" }));
    const today = todayIso();
    expect(
      metrics()
        .filter((m) => m.readings.some((r) => r.date === today))
        .map((m) => m.aarrr)
    ).toEqual(["acquisition", "activation"]);
    expect(logs.at(-1)).toMatchObject({
      action: PRODUCT_METRICS_ACTIONS.FUNNEL_PERIOD_ADDED,
      payload: { date: today, stages: 2 },
    });
    undoLast();
    expect(metrics().every((m) => m.readings.length === 0)).toBe(true);
  });

  it("says why when the 60-metric limit leaves no room for the funnel, or for all of it", async () => {
    const many = (n: number) =>
      Array.from({ length: n }, (_, i) => metric({ id: `metric_${i}`, name: `Metric ${i}` }));
    seed(many(60));
    renderPage();
    view("AARRR funnel");
    fireEvent.click(await screen.findByRole("button", { name: "Set up the funnel" }));
    expect(metrics()).toHaveLength(60);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Not set up: Acquisition, Activation, Retention, Referral, Revenue. There are already 60 metrics, the most the tool keeps. Remove one first."
    );
    expect(toastSpy).not.toHaveBeenCalled();
    act(() => useWorkspaceStore.setState({ productMetrics: many(58) }));
    fireEvent.click(screen.getByRole("button", { name: "Set up the funnel" }));
    expect(metrics()).toHaveLength(60);
    expect(toastSpy.mock.calls.at(-1)?.[0]).toBe("Set up 2 funnel stages");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Not set up: Retention, Referral, Revenue. There are already 60 metrics, the most the tool keeps. Remove one first."
    );
    // With room again, the rest goes in and the line goes.
    act(() =>
      useWorkspaceStore.setState({ productMetrics: metrics().filter((m) => Boolean(m.aarrr)) })
    );
    fireEvent.click(screen.getByRole("button", { name: "Set up the funnel" }));
    expect(metrics()).toHaveLength(5);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the counts of a period too old to save in their boxes", async () => {
    const full = Array.from({ length: 52 }, (_, i) => ({
      id: `r${i}`,
      date: `2025-${String(Math.floor(i / 28) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`,
      value: i,
    }));
    seed([
      metric({ id: "metric_acq", name: "Visitors", aarrr: "acquisition", readings: full }),
      metric({ id: "metric_act", name: "Sign-ups", aarrr: "activation", readings: full }),
    ]);
    renderPage();
    view("AARRR funnel");
    const form = await screen.findByRole("region", { name: "Add a period" });
    fireEvent.change(within(form).getByLabelText(/^Day/), { target: { value: "2024-12-31" } });
    fireEvent.change(within(form).getByLabelText(/^Acquisition/), { target: { value: "100" } });
    fireEvent.change(within(form).getByLabelText(/^Activation/), { target: { value: "40" } });
    fireEvent.click(within(form).getByRole("button", { name: "Add the period" }));
    expect(within(form).getByRole("alert")).toHaveTextContent(/Nothing was saved\.$/);
    expect(metrics()[0].readings).toEqual(full);
    expect(within(form).getByLabelText(/^Acquisition/)).toHaveValue("100");
    expect(within(form).getByLabelText(/^Activation/)).toHaveValue("40");
    fireEvent.change(within(form).getByLabelText(/^Day/), { target: { value: "2025-03-01" } });
    fireEvent.click(within(form).getByRole("button", { name: "Add the period" }));
    expect(metrics()[0].readings.at(-1)).toMatchObject({ date: "2025-03-01", value: 100 });
    expect(within(form).getByLabelText(/^Acquisition/)).toHaveValue("");
  });

  it("says when the counts don't nest", async () => {
    const day = todayIso();
    seed([
      metric({
        id: "a",
        name: "A",
        aarrr: "acquisition",
        readings: [{ id: "r1", date: day, value: 10 }],
      }),
      metric({
        id: "b",
        name: "B",
        aarrr: "activation",
        readings: [{ id: "r2", date: day, value: 20 }],
      }),
    ]);
    renderPage();
    view("AARRR funnel");
    expect((await screen.findAllByText(/These counts don't nest/)).length).toBeGreaterThan(0);
    expect(screen.queryAllByText(/Leakiest stage:/).filter((el) => el.tagName !== "PRE")).toEqual(
      []
    );
  });
});

describe("deleting", () => {
  it("deletes with Undo, and logs it", async () => {
    seed([metric({ role: "north-star" })]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Delete “Weekly teams”" }));
    expect(metrics()).toEqual([]);
    expect(logs.at(-1)?.action).toBe(PRODUCT_METRICS_ACTIONS.METRIC_REMOVED);
    undoLast();
    expect(metrics()).toHaveLength(1);
  });

  it("warns first when the metric is an EBM measure or measures a hypothesis", async () => {
    useWorkspaceStore.setState({
      productMetrics: [metric({ role: "north-star", kva: "current-value" })],
      hypothesisTrackers: [
        {
          id: "hypothesisTracker:current",
          hypotheses: [
            {
              id: "h1",
              believe: "b",
              willDo: "w",
              toLearn: "t",
              successMetric: "s",
              status: "running",
              raisedAt: "2026-10-01",
              measuredBy: { kind: "metric", metricId: "metric_a" },
            },
          ],
        },
      ],
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Delete “Weekly teams”" }));
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(/it is an EBM measure, and 1 hypothesis is measured by it/);
    expect(alert).toHaveTextContent(/read “metric removed”/);
    expect(metrics()).toHaveLength(1);
    fireEvent.click(within(alert).getByRole("button", { name: "Delete it" }));
    expect(metrics()).toEqual([]);
  });
});

describe("a metric that goes while its form is open", () => {
  const openForm = async () => {
    seed([
      metric({ role: "north-star" }),
      metric({ id: "metric_b", name: "Repeat teams", role: "input" }),
    ]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Edit “Weekly teams”" }));
    expect(screen.getByRole("button", { name: "Save the metric" })).toBeInTheDocument();
  };
  const noForm = () => {
    expect(screen.queryByRole("button", { name: "Save the metric" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add the metric" })).toBeNull();
  };

  it("closes the form with the delete, and Undo doesn't open it again", async () => {
    await openForm();
    fireEvent.click(screen.getByRole("button", { name: "Delete “Weekly teams”" }));
    noForm();
    undoLast();
    noForm();
    expect(
      metrics()
        .map((m) => m.name)
        .sort()
    ).toEqual(["Repeat teams", "Weekly teams"]);
  });

  it("closes it when another tab or the assistant deletes the metric", async () => {
    await openForm();
    act(() => useWorkspaceStore.getState().removeProductMetric("metric_a"));
    noForm();
    // The last one gone: the empty page, not a page of empty views.
    act(() => useWorkspaceStore.getState().removeProductMetric("metric_b"));
    expect(screen.getByRole("button", { name: "Add the North Star" })).toBeInTheDocument();
  });
});

describe("Undo with something done since", () => {
  const readings = [
    { id: "r1", date: "2026-10-01", value: 9 },
    { id: "r2", date: "2026-10-08", value: 99 },
  ];
  /** An earlier toast's Undo, by the start of its label. */
  const undoOf = (label: string) => {
    const call = toastSpy.mock.calls.find(([text]) => String(text).startsWith(label));
    const opts = call?.[1] as { action: { onClick: () => void } };
    act(() => opts.action.onClick());
  };
  const values = (i = 0) => metrics()[i].readings.map((r) => [r.date, r.value]);
  const patch = (over: Partial<ProductMetric>) =>
    act(() =>
      useWorkspaceStore.getState().upsertProductMetric({
        ...metrics()[0],
        ...over,
        updatedAt: "2026-11-02T00:00:00.000Z",
      })
    );

  it("brings a deleted reading back beside the one added since", async () => {
    seed([metric({ role: "north-star", readings })]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Reading for “Weekly teams”" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete the reading for 2026-10-08" }));
    patch({
      name: "Teams a week",
      readings: [readings[0], { id: "r3", date: "2026-10-15", value: 14 }],
    });
    undoOf("Deleted the reading");
    expect(values()).toEqual([
      ["2026-10-01", 9],
      ["2026-10-08", 99],
      ["2026-10-15", 14],
    ]);
    expect(metrics()[0].name).toBe("Teams a week");
    expect(toastSpy).not.toHaveBeenCalledWith(expect.stringMatching(/^(Kept|Not undone)/), {
      kind: "warning",
    });
  });

  it("keeps the reading given that day since when a delete is undone, and says so", async () => {
    seed([metric({ role: "north-star", readings })]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Reading for “Weekly teams”" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete the reading for 2026-10-08" }));
    patch({ readings: [readings[0], { id: "r9", date: "2026-10-08", value: 12 }] });
    undoOf("Deleted the reading");
    expect(values()).toEqual([
      ["2026-10-01", 9],
      ["2026-10-08", 12],
    ]);
    expect(toastSpy).toHaveBeenLastCalledWith("Kept what was changed on “Weekly teams” since.", {
      kind: "warning",
    });
  });

  it("leaves the day's new reading in place of the deleted one", async () => {
    seed([metric({ role: "north-star", readings })]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Reading for “Weekly teams”" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete the reading for 2026-10-08" }));
    patch({ readings: [readings[0], { id: "r3", date: "2026-10-08", value: 11 }] });
    undoOf("Deleted the reading");
    expect(values()).toEqual([
      ["2026-10-01", 9],
      ["2026-10-08", 11],
    ]);
  });

  it("never leaves two North Stars", async () => {
    seed([
      metric({ role: "north-star" }),
      metric({ id: "metric_b", name: "Repeat teams" }),
      metric({ id: "metric_c", name: "Paying teams" }),
    ]);
    renderPage();
    view("All metrics");
    const star = async (name: string) =>
      fireEvent.click(
        await screen.findByRole("button", { name: `Set “${name}” as the North Star` })
      );
    await star("Repeat teams");
    await star("Paying teams");
    undoOf("“Repeat teams” is the North Star");
    const stars = () =>
      metrics()
        .filter((m) => m.role === "north-star")
        .map((m) => m.name);
    expect(stars()).toEqual(["Paying teams"]);
    expect(toastSpy.mock.calls.at(-1)?.[0]).toMatch(/^Not undone\./);
    undoOf("“Paying teams” is the North Star");
    expect(stars()).toEqual(["Repeat teams"]);
  });

  it("brings a deleted metric back without a place another one was given since", async () => {
    const before = metric({ role: "north-star", aarrr: "activation" });
    seed([before, metric({ id: "metric_b", name: "Repeat teams" })]);
    renderPage();
    view("All metrics");
    const back = () => metrics().find((m) => m.id === "metric_a");
    const remove = async () =>
      fireEvent.click(await screen.findByRole("button", { name: "Delete “Weekly teams”" }));
    // Nothing took its place: all of it comes back.
    await remove();
    undoLast();
    expect(back()).toEqual(before);

    await remove();
    const undoDelete = toastSpy.mock.calls.at(-1)?.[1] as { action: { onClick: () => void } };
    fireEvent.click(screen.getByRole("button", { name: "Set “Repeat teams” as the North Star" }));
    act(() => undoDelete.action.onClick());
    expect(
      metrics()
        .filter((m) => m.role === "north-star")
        .map((m) => m.name)
    ).toEqual(["Repeat teams"]);
    expect(back()).not.toHaveProperty("role");
    expect(back()).toMatchObject({ aarrr: "activation", readings: before.readings });
    expect(toastSpy.mock.calls.at(-1)?.[0]).toBe(
      "“Weekly teams” is back, but not in its old place. “Repeat teams” is the North Star. There is one North Star."
    );
  });
});

describe("Ask Amr, without AI", () => {
  it("needs the product first, then suggests templates to add with Undo", async () => {
    seed([metric({ id: "metric_x", name: "Something" })]);
    renderPage();
    const ask = await screen.findByRole("button", { name: "Suggest metrics" });
    fireEvent.click(ask);
    expect(metrics()).toHaveLength(1);
    type("What does your product do?", "A retro tool for remote teams");
    fireEvent.click(screen.getByRole("button", { name: "Suggest metrics" }));
    const list = await screen.findByRole("region", { name: "Suggested metrics" });
    expect(within(list).getByText(/Suggested without AI/)).toBeInTheDocument();
    fireEvent.click(
      within(list).getByRole("button", { name: "Add: People who got real value this week" })
    );
    expect(metrics().find((m) => m.role === "north-star")?.name).toBe(
      "People who got real value this week"
    );
    undoLast();
    expect(metrics()).toHaveLength(1);
  });

  it("doesn't carry one view's suggestions into another", async () => {
    seed([metric({ id: "metric_x", name: "Something" })]);
    renderPage();
    await screen.findByLabelText("What does your product do?");
    type("What does your product do?", "A retro tool");
    fireEvent.click(screen.getByRole("button", { name: "Suggest metrics" }));
    expect(await screen.findByRole("region", { name: "Suggested metrics" })).toBeInTheDocument();
    view("HEART");
    expect(screen.queryByRole("region", { name: "Suggested metrics" })).toBeNull();
    view("North Star");
    expect(screen.getByRole("region", { name: "Suggested metrics" })).toBeInTheDocument();
  });

  it("files HEART suggestions under the feature they were asked for", async () => {
    seed([metric({ id: "metric_x", name: "Something" })]);
    renderPage();
    view("HEART");
    await screen.findByLabelText("What does your product do?");
    type("What does your product do?", "A retro tool");
    type(/^Feature/, "Action follow-up");
    fireEvent.click(screen.getByRole("button", { name: "Suggest metrics" }));
    const list = await screen.findByRole("region", { name: "Suggested metrics" });
    type(/^Feature/, "Something else");
    fireEvent.click(within(list).getAllByRole("button", { name: /^Add: / })[0]);
    const added = metrics().find((m) => m.id !== "metric_x");
    expect(added?.heart?.feature).toBe("Action follow-up");
  });

  it("lists a suggestion that would break a rule as already set, and doesn't offer it", async () => {
    seed([metric({ id: "metric_ns", name: "Our star", role: "north-star" })]);
    renderPage();
    await screen.findByLabelText("What does your product do?");
    type("What does your product do?", "A retro tool");
    fireEvent.click(screen.getByRole("button", { name: "Suggest metrics" }));
    await waitFor(() =>
      expect(screen.getByText(/Already set, so not offered/)).toBeInTheDocument()
    );
    expect(
      screen.getByText(/People who got real value this week \(already set\)/)
    ).toBeInTheDocument();
  });

  it("says there is no room, not that it is set, when the list is full", async () => {
    seed(Array.from({ length: 60 }, (_, i) => metric({ id: `metric_${i}`, name: `Metric ${i}` })));
    renderPage();
    await screen.findByLabelText("What does your product do?");
    type("What does your product do?", "A retro tool");
    fireEvent.click(screen.getByRole("button", { name: "Suggest metrics" }));
    expect(
      await screen.findByText(
        "There are already 60 metrics, the most the tool keeps. Remove one first. Not offered:"
      )
    ).toBeInTheDocument();
    expect(screen.getByText(/People who got real value this week \(no room\)/)).toBeInTheDocument();
    expect(screen.queryByText(/already set/)).toBeNull();
  });
});

describe("more of the contract", () => {
  it("removes a reading with Undo and logs it", async () => {
    seed([metric({ role: "north-star", readings: [{ id: "r1", date: "2026-10-01", value: 9 }] })]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Reading for “Weekly teams”" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete the reading for 2026-10-01" }));
    expect(metrics()[0].readings).toEqual([]);
    expect(toastSpy.mock.calls.at(-1)?.[0]).toBe("Deleted the reading for 2026-10-01");
    // None left: focus goes to Paste readings, not the page.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Paste readings" })).toHaveFocus()
    );
    expect(logs.at(-1)).toMatchObject({
      action: PRODUCT_METRICS_ACTIONS.READING_REMOVED,
      payload: { date: "2026-10-01" },
    });
    undoLast();
    expect(metrics()[0].readings).toHaveLength(1);
  });

  it("moves focus to the next reading's delete after a delete, then the one before", async () => {
    seed([
      metric({
        role: "north-star",
        readings: [
          { id: "r1", date: "2026-10-01", value: 9 },
          { id: "r2", date: "2026-10-08", value: 10 },
          { id: "r3", date: "2026-10-15", value: 11 },
        ],
      }),
    ]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Reading for “Weekly teams”" }));
    // Newest first: deleting the middle one lands on the older one below it.
    fireEvent.click(screen.getByRole("button", { name: "Delete the reading for 2026-10-08" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Delete the reading for 2026-10-01" })
      ).toHaveFocus()
    );
    // The last row: focus goes to the one above it.
    fireEvent.click(screen.getByRole("button", { name: "Delete the reading for 2026-10-01" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Delete the reading for 2026-10-15" })
      ).toHaveFocus()
    );
    expect(metrics()[0].readings.map((r) => r.id)).toEqual(["r3"]);
  });

  it("logs nothing for the example's own rows", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Load an example/ }));
    fireEvent.click(
      screen.getByRole("button", {
        name: "Set “New teams that run a first retro” as the North Star",
      })
    );
    expect(metrics().find((m) => m.id === "example-pm-first-retro")?.role).toBe("north-star");
    expect(logs).toEqual([]);
    expect(cheers).toEqual([]);
  });

  it("names each metric's Reading button after its metric", async () => {
    seed([
      metric({ id: "metric_ns", name: "Star", role: "north-star" }),
      metric({ id: "metric_in", name: "Input one", role: "input" }),
    ]);
    renderPage();
    expect(await screen.findByRole("button", { name: "Reading for “Star”" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reading for “Input one”" })).toBeInTheDocument();
  });

  it("takes at most five inputs", async () => {
    seed([
      metric({ id: "metric_ns", name: "Star", role: "north-star" }),
      ...[1, 2, 3, 4, 5].map((i) =>
        metric({ id: `metric_${i}`, name: `Input ${i}`, role: "input" })
      ),
    ]);
    renderPage();
    expect(await screen.findByText("Inputs (5 of 5)")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add an input" })).toBeNull();
  });

  it("declares a next step", () => {
    expect(toolsWithNextSteps()).toContain("product-metrics");
  });
});

describe("the export", () => {
  it("writes every view as Markdown", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Load an example/ }));
    const md = screen.getByTestId("export-markdown").textContent ?? "";
    expect(md).toContain("# Product Metrics");
    expect(md).toContain("**Teams that hold a retro each week**");
    expect(md).toContain("| Input | Owner | Latest | Change | Target |");
    expect(md).toContain("### Action follow-up");
    expect(md).toContain("Leakiest stage: Activation.");
    // Progress says where it starts, as on the page (T143).
    expect(md).toContain("- Target: 80 teams · progress 42%, from 42 teams (the first reading)");
    expect(md).toContain("## All metrics");
  });
});

describe("where the page goes, and what it keeps", () => {
  const three = () => [
    metric({ id: "metric_a", name: "Weekly teams" }),
    metric({ id: "metric_b", name: "Retros a team" }),
    metric({ id: "metric_c", name: "Lead time", kva: "time-to-market" }),
  ];

  it("writes only what the form changed when another tab saved meanwhile", async () => {
    seed(three());
    renderPage();
    view("All metrics");
    fireEvent.click(await screen.findByRole("button", { name: "Edit “Retros a team”" }));
    act(() =>
      useWorkspaceStore.getState().upsertProductMetric(
        metric({
          id: "metric_b",
          name: "Retros a team",
          unit: "retros",
          readings: [{ id: "r1", date: "2026-10-01", value: 3 }],
        })
      )
    );
    type(/^Name/, "Retros each team holds");
    fireEvent.click(screen.getByRole("button", { name: "Save the metric" }));
    expect(metrics().find((m) => m.id === "metric_b")).toMatchObject({
      name: "Retros each team holds",
      unit: "retros",
      readings: [{ id: "r1", value: 3 }],
    });
  });

  it("keeps the HEART boxes another tab changed too", async () => {
    const heart = { category: "happiness", feature: "Setup", goal: "Easy", signal: "Low" } as const;
    seed([metric({ heart })]);
    renderPage();
    view("All metrics");
    fireEvent.click(await screen.findByRole("button", { name: "Edit “Weekly teams”" }));
    act(() =>
      useWorkspaceStore
        .getState()
        .upsertProductMetric(metric({ heart: { ...heart, goal: "Setup feels easy" } }))
    );
    type(/^Signal/, "They rate it high");
    fireEvent.click(screen.getByRole("button", { name: "Save the metric" }));
    expect(metrics()[0].heart).toEqual({
      ...heart,
      goal: "Setup feels easy",
      signal: "They rate it high",
    });
  });

  it("goes to the form or the readings it opens, and back to the button that opened them", async () => {
    seed(three());
    renderPage();
    view("All metrics");
    const press = (name: string) => {
      const button = screen.getByRole("button", { name });
      button.focus();
      fireEvent.click(button);
    };
    await screen.findByRole("button", { name: "Edit “Retros a team”" });
    press("Edit “Retros a team”");
    await waitFor(() => expect(screen.getByLabelText(/^Name/)).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Edit “Retros a team”" })).toHaveFocus()
    );
    press("Reading for “Weekly teams”");
    await waitFor(() => expect(screen.getByLabelText(/^Day/)).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Reading for “Weekly teams”" })).toHaveFocus()
    );
    // A linked one asks first, above the list too.
    press("Delete “Lead time”");
    await waitFor(() => expect(screen.getByRole("button", { name: "Keep it" })).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Delete “Lead time”" })).toHaveFocus()
    );
  });

  it("goes to the first reading of a metric just added", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Add the North Star" }));
    type(/^Name/, "Teams with a weekly retro");
    fireEvent.click(screen.getByRole("button", { name: "Add the metric" }));
    await waitFor(() => expect(screen.getByLabelText(/^Day/)).toHaveFocus());
  });

  it("moves the new metric being written to the place another Add names, words kept", async () => {
    seed(three());
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Add the North Star" }));
    type(/^Name/, "Rate setup well");
    expect(screen.getByLabelText("North Star")).toHaveValue("north-star");
    view("HEART");
    fireEvent.click(screen.getByRole("button", { name: "Add a HEART goal" }));
    expect(screen.getByLabelText("HEART category")).toHaveValue("happiness");
    expect(screen.getByLabelText("North Star")).toHaveValue("");
    expect(screen.getByLabelText(/^Name/)).toHaveValue("Rate setup well");
  });

  it("goes to the period's form once the funnel is set up", async () => {
    seed(three());
    renderPage();
    view("AARRR funnel");
    fireEvent.click(await screen.findByRole("button", { name: "Set up the funnel" }));
    await waitFor(() => expect(screen.getByLabelText(/^Day/)).toHaveFocus());
  });

  it("names no leakiest stage when nobody is lost", async () => {
    const at = (stage: ProductMetric["aarrr"]) =>
      metric({
        id: `metric_${stage}`,
        name: `People at ${stage}`,
        aarrr: stage,
        readings: [{ id: "r", date: "2026-10-01", value: 10 }],
      });
    seed([at("acquisition"), at("activation"), at("retention")]);
    renderPage();
    view("AARRR funnel");
    const words = "No leak: Activation and Retention are at 100% of the stage before.";
    expect(await screen.findByText(new RegExp(`Period of 2026-10-01\\. ${words}`))).toBeVisible();
    expect(screen.queryByRole("link", { name: "Test a fix" })).toBeNull();
    expect(screen.getByTestId("export-markdown")).toHaveTextContent(words);
  });

  it("breaks a long link in a HEART table's cell rather than widen the page", async () => {
    seed([
      metric({
        id: "metric_h",
        heart: { category: "happiness", feature: "Setup", goal: "https://example.com/a-long-link" },
      }),
    ]);
    renderPage();
    view("HEART");
    const table = await screen.findByRole("table");
    expect(within(table).getByText("https://example.com/a-long-link").className).toContain(
      "[overflow-wrap:anywhere]"
    );
  });
});
