/**
 * The Release Planner's "count items" mode: the mode switch (points stay
 * the default), weekly throughput from the Sprint board or typed with a
 * check, the "not enough history" guard, the items left from the backlog
 * or typed, the answers and their histogram, the features in order with
 * the cut line (typed or counted from an epic, moved, removed with Undo),
 * the export, the example, and the stored config read back safely.
 */

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Story } from "@/lib/stores/workspace-types";

const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({
    markdown,
    clipboardText,
    csvData,
  }: {
    markdown?: string;
    clipboardText?: string;
    csvData?: { headers: string[]; rows: unknown[][] };
  }) => (
    <>
      <pre data-testid="export-clipboard">{clipboardText}</pre>
      <pre data-testid="export-markdown">{markdown}</pre>
      <pre data-testid="export-csv">{JSON.stringify(csvData)}</pre>
    </>
  ),
}));
const logs = vi.hoisted(() => [] as { action: string; payload: unknown }[]);
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload: unknown) => logs.push({ action, payload }),
  }),
}));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { ReleasePlannerClient } from "@/app/(tools)/release-planner/release-planner-client";
import {
  EMPTY_CONFIG,
  isEmptyConfig,
  normalizeConfig,
  useReleasePlannerStore,
} from "@/app/(tools)/release-planner/store";
import {
  buildExample,
  clearedExample,
  EXAMPLE_FEATURES,
} from "@/app/(tools)/release-planner/example";
import {
  chanceText,
  featureRows,
  itemsMarkdown,
  movedFeature,
  openStoriesByEpic,
  planItems,
  throughputSample,
  validateFeatureDraft,
} from "@/app/(tools)/release-planner/throughput";
import { createForecastCache } from "@/lib/sprints/throughput-forecast";
import { validateItemCount } from "@/app/(tools)/release-planner/validate";

const config = () => useReleasePlannerStore.getState().config;
const renderPlanner = () => render(<ReleasePlannerClient />);
const itemsMode = () => fireEvent.click(screen.getByRole("radio", { name: "Item count" }));

/** A story finished on `day` (noon UTC), in no sprint. */
const doneStory = (id: string, day: string): Story => ({
  id,
  title: `Story ${id}`,
  status: "done",
  startedAt: `${day}T09:00:00.000Z`,
  doneAt: `${day}T12:00:00.000Z`,
});
const open = (id: string, extra: Partial<Story> = {}): Story => ({
  id,
  title: `Open ${id}`,
  status: "backlog",
  ...extra,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 12, 9, 0, 0)); // Thu 12 Nov 2026 (2026-W46)
  toastSpy.mockReset();
  logs.length = 0;
  useReleasePlannerStore.setState({ config: EMPTY_CONFIG });
  useWorkspaceStore.setState({
    sprints: [],
    stories: [],
    storyMaps: [],
    ceremonyCadences: [],
    kanbanBoards: [],
    epicRoadmaps: [],
  });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the mode", () => {
  it("keeps story points as the default and switches to items and back", () => {
    renderPlanner();
    // The switch carries a visible caption, the words the guide points to.
    expect(document.querySelector("[data-forecast-by]")).toHaveTextContent(
      /^Forecast byStory pointsItem count$/
    );
    expect(screen.getByRole("radiogroup", { name: "Forecast by" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Story points" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    itemsMode();
    expect(config().mode).toBe("items");
    expect(screen.getByRole("heading", { name: "Items left" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Throughput" })).toBeInTheDocument();
    // Weeks, not sprints: no sprint length here.
    expect(screen.queryByLabelText("Sprint length")).toBeNull();
    expect(
      screen.getByText(/Set the items left and the weekly throughput above/)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Story points" }));
    expect(config().mode).toBeUndefined();
    expect(screen.getByLabelText("Sprint length")).toBeInTheDocument();
  });
});

describe("the example", () => {
  it("forecasts 48 items from typed weeks and draws the cut line", () => {
    renderPlanner();
    itemsMode();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    expect(config()).toMatchObject({
      mode: "items",
      throughputSource: "typed",
      itemsSource: "typed",
      itemsCount: 48,
      features: EXAMPLE_FEATURES,
    });
    expect(screen.getByTestId("items-verdict").textContent).toMatch(
      /^55 items \(48 with a \+15% change\) are done by .+ in [\d,]+ of 10,000 runs \(\d+%\)\. That is the first date to reach the P85 threshold\. By the target of .+, [\d,]+ of 10,000 runs \(\d+%\) finish\.$/
    );
    expect(
      screen.getByRole("heading", { name: "When will 55 items (48 with a +15% change) be done?" })
    ).toBeInTheDocument();
    expect(document.querySelector("[data-weeks-histogram]")).toHaveAttribute(
      "aria-label",
      expect.stringMatching(
        /^Weeks needed across 10,000 runs: from \d+ weeks to \d+ weeks, P50 within/
      )
    );
    const list = screen.getByRole("list", { name: "Features in order" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(4);
    expect(document.querySelector("[data-cut-line]")).toHaveTextContent(/^Cut line: /);
    expect(useWorkspaceStore.getState().stories).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(config()).toMatchObject({ mode: "items", itemsCount: undefined, features: undefined });
  });

  it("clears every field it set, keeping what was there before", () => {
    const cleared = clearedExample({ ...EMPTY_CONFIG, ...buildExample("2026-11-12") });
    expect(cleared).toMatchObject({
      throughputSource: undefined,
      throughputInput: undefined,
      itemsSource: undefined,
      itemsCount: undefined,
      features: undefined,
    });
  });
});

describe("throughput", () => {
  it("reads the Sprint board's finished stories by complete week", () => {
    useWorkspaceStore.setState({
      stories: [
        doneStory("a", "2026-10-13"), // W42
        doneStory("b", "2026-10-14"), // W42
        doneStory("c", "2026-10-21"), // W43
        doneStory("d", "2026-10-28"), // W44
        doneStory("e", "2026-11-04"), // W45
        doneStory("f", "2026-11-11"), // this week: waits
        open("o1"),
        open("o2"),
      ],
    });
    renderPlanner();
    itemsMode();
    expect(screen.getByRole("radio", { name: "Sprint board" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    expect(
      screen.getByText(/^4 complete weeks of the Sprint board, oldest first:/)
    ).toHaveTextContent("2, 1, 1, 1");
    expect(screen.getByText("About 1.3 items a week.")).toBeInTheDocument();
    // The items left are the open backlog stories.
    expect(screen.getByRole("radio", { name: "Open backlog stories" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    expect(screen.getByText("2 open stories")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "When will 2 items be done?" })).toBeInTheDocument();
  });

  it("waits for four weeks of history", () => {
    useWorkspaceStore.setState({
      stories: [doneStory("a", "2026-10-28"), doneStory("b", "2026-11-04"), open("o")],
    });
    renderPlanner();
    itemsMode();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Finish work over 2 more weeks of throughput to see an item forecast."
    );
    expect(screen.queryByTestId("items-verdict")).toBeNull();
  });

  it("checks typed weekly counts and saves only a valid list", () => {
    renderPlanner();
    itemsMode();
    fireEvent.click(screen.getByRole("radio", { name: "Type them" }));
    const box = screen.getByLabelText("Items finished per week, oldest first");
    fireEvent.change(box, { target: { value: "3, 4, x" } });
    expect(
      screen.getByText("Each week is a whole number of items, 0 or more (not “x”).")
    ).toBeInTheDocument();
    expect(config().throughputInput).toBeUndefined();
    fireEvent.change(box, { target: { value: "3, 4, 0, 5" } });
    fireEvent.blur(box);
    expect(config().throughputInput).toBe("3, 4, 0, 5");
    expect(screen.getByText("4 weeks, about 3 items a week.")).toBeInTheDocument();
  });

  it("follows the history window picked", () => {
    useWorkspaceStore.setState({
      stories: [doneStory("a", "2026-01-06"), doneStory("b", "2026-11-03")],
    });
    renderPlanner();
    itemsMode();
    expect(
      screen.getByText(/^12 complete weeks of the Sprint board \(the last 12\)/)
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Weeks of history"), { target: { value: "26" } });
    expect(config().throughputWeeks).toBe(26);
    expect(
      screen.getByText(/^26 complete weeks of the Sprint board \(the last 26\)/)
    ).toBeInTheDocument();
  });
});

describe("items left", () => {
  it("checks a typed count", () => {
    expect(validateItemCount("40")).toEqual({ ok: true, values: 40 });
    expect(validateItemCount("")).toEqual({ ok: true, values: null });
    expect(validateItemCount("2.5").ok).toBe(false);
    expect(validateItemCount("0").ok).toBe(false);
    expect(validateItemCount("200000").ok).toBe(false);
  });

  it("answers how many items fit by the target date", () => {
    useReleasePlannerStore.setState({
      config: {
        ...EMPTY_CONFIG,
        mode: "items",
        throughputSource: "typed",
        throughputInput: "4, 4, 4, 4",
        startDate: "2026-11-16",
        targetDate: "2026-12-14",
      },
    });
    renderPlanner();
    expect(
      screen.getByRole("heading", { name: "How many items by Dec 14, 2026?" })
    ).toBeInTheDocument();
    expect(screen.getByText("4 whole weeks from the start.")).toBeInTheDocument();
    // Two across on a phone, as the When cards are: three across left a
    // three-digit count running over its card at 375 px.
    const cards = document.querySelector<HTMLElement>("[data-how-many]")!;
    expect(cards.className.split(" ")).toEqual(
      expect.arrayContaining(["grid-cols-2", "lg:grid-cols-4"])
    );
    expect(cards.className).not.toContain("grid-cols-3");
    expect(cards).toHaveTextContent("Coin flip (P50)16 items");
    expect(cards).toHaveTextContent("Commit (P85)16 items");
    expect(cards).toHaveTextContent("P95 threshold16 items");
    expect(screen.getByTestId("items-verdict")).toHaveTextContent(
      "By Dec 14, 2026 the team finishes at least 16 items in 10,000 of 10,000 runs (100%) (P85 threshold)."
    );
  });

  it("says when the target is past the weeks the forecast runs", () => {
    // Audit V3 CALC-07: the first 520 weeks' counts read as the target's.
    useReleasePlannerStore.setState({
      config: {
        ...EMPTY_CONFIG,
        mode: "items",
        throughputSource: "typed",
        throughputInput: "4, 4, 4, 4",
        startDate: "2026-11-16",
        targetDate: "2038-12-13",
      },
    });
    renderPlanner();
    expect(
      screen.getByText(
        "630 whole weeks from the start. The forecast stops at 520 weeks: these counts are for the first 520."
      )
    ).toBeInTheDocument();
    expect(screen.getByTestId("items-verdict")).toHaveTextContent(
      "The forecast stops at 520 weeks, before Dec 13, 2038: in those weeks the team finishes at least 2080 items in 10,000 of 10,000 runs (100%) (P85 threshold)."
    );
    const md = screen.getByTestId("export-markdown").textContent ?? "";
    expect(md).toContain("## How many items by Dec 13, 2038 (630 weeks)");
    expect(md).toContain("The forecast stops at 520 weeks: these counts are for the first 520.");
    expect(md).toContain("- Coin flip (P50): at least 2080 items in 10,000 of 10,000 runs (100%)");
  });

  it("names each percentile the same way in the cards, the feature rows and the export", () => {
    useReleasePlannerStore.setState({
      config: {
        ...EMPTY_CONFIG,
        mode: "items",
        throughputSource: "typed",
        throughputInput: "4, 4, 4, 4",
        itemsSource: "typed",
        itemsCount: 20,
        startDate: "2026-11-16",
        targetDate: "2026-12-28",
        features: [{ id: "f1", name: "Saved cards", items: 8 }],
      },
    });
    renderPlanner();
    // One date card for all three thresholds. Quantity cards are separate.
    expect(screen.getByTestId("finish-evidence")).toHaveTextContent("P50 · P85 · P95");
    expect(screen.getByRole("region", { name: "When will 20 items be done?" })).toHaveTextContent(
      "P50 · P85 · P95Dec 18, 2026"
    );
    for (const label of ["Coin flip (P50)", "Commit (P85)", "P95 threshold"]) {
      expect(screen.getAllByText(label)).toHaveLength(1);
    }
    const row = within(screen.getByRole("list", { name: "Features in order" })).getByRole(
      "listitem"
    );
    expect(row).toHaveTextContent(/coin flip .+, commit /);
    const md = screen.getByTestId("export-markdown").textContent ?? "";
    expect(md).toContain(
      "| # | Feature | Items | Coin flip (P50) | Commit (P85) | By the target |"
    );
    expect(md).toContain("- Commit (P85): at least 24 items in 10,000 of 10,000 runs (100%)");
    // "Likely" and "to promise" no longer stand for a percentile anywhere here.
    expect(document.body.textContent).not.toMatch(/likely|promise/i);
    expect(md).not.toMatch(/likely|promise/i);
  });
});

describe("the cut line", () => {
  const base = {
    ...EMPTY_CONFIG,
    mode: "items" as const,
    throughputSource: "typed" as const,
    throughputInput: "4, 4, 4, 4",
    startDate: "2026-11-16",
    targetDate: "2026-12-28", // 6 weeks: 24 items
  };

  it("adds features with a check, and dates each one counting those before it", () => {
    useReleasePlannerStore.setState({ config: base });
    renderPlanner();
    const form = screen.getByRole("form", { name: "Add a feature" });
    fireEvent.click(within(form).getByRole("button", { name: "Add" }));
    expect(within(form).getByText("Name the feature, or pick an epic.")).toBeInTheDocument();
    expect(
      within(form).getByText("Use a whole number of items from 1 to 1000.")
    ).toBeInTheDocument();
    expect(config().features).toBeUndefined();

    const add = (name: string, items: string) => {
      fireEvent.change(within(form).getByLabelText("Feature"), { target: { value: name } });
      fireEvent.change(within(form).getByLabelText("Items"), { target: { value: items } });
      fireEvent.click(within(form).getByRole("button", { name: "Add" }));
    };
    add("Saved cards", "8");
    add("Refunds", "12");
    add("Receipts", "6");
    expect(config().features?.map((f) => [f.name, f.items])).toEqual([
      ["Saved cards", 8],
      ["Refunds", 12],
      ["Receipts", 6],
    ]);
    const items = within(screen.getByRole("list", { name: "Features in order" })).getAllByRole(
      "listitem"
    );
    expect(items[0]).toHaveTextContent(
      "1. Saved cards8 items · coin flip Nov 27, 2026, commit Nov 27, 2026"
    );
    expect(items[2]).toHaveTextContent("below the line");
    // The line sits above the first feature past the date.
    expect(items[2].querySelector("[data-cut-line]")).toHaveTextContent("Cut line: Dec 28, 2026");
    expect(items[1].querySelector("[data-cut-line]")).toBeNull();
  });

  it("moves a feature and removes one with Undo", () => {
    useReleasePlannerStore.setState({
      config: {
        ...base,
        features: [
          { id: "f1", name: "Saved cards", items: 8 },
          { id: "f2", name: "Refunds", items: 12 },
        ],
      },
    });
    renderPlanner();
    expect(screen.getByRole("button", { name: "Move Saved cards up" })).toBeDisabled();
    const down = screen.getByRole("button", { name: "Move Saved cards down" });
    down.focus();
    fireEvent.click(down);
    expect(config().features?.map((f) => f.id)).toEqual(["f2", "f1"]);
    // Now last, its Move down is disabled: focus stays on the feature, on Move up.
    expect(screen.getByRole("button", { name: "Move Saved cards down" })).toBeDisabled();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Move Saved cards up" })
    );

    const remove = screen.getByRole("button", { name: "Remove Refunds" });
    remove.focus();
    fireEvent.click(remove);
    expect(config().features?.map((f) => f.id)).toEqual(["f1"]);
    // Focus goes to the next feature's Remove, not to the page.
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Remove Saved cards" }));
    const [label, opts] = toastSpy.mock.calls[0];
    expect(label).toBe("Removed “Refunds” from the features");
    act(() => opts.action.onClick());
    expect(config().features?.map((f) => f.id)).toEqual(["f2", "f1"]);
  });

  it("keeps focus on a feature moved up, and on the name box once the last one is removed", () => {
    useReleasePlannerStore.setState({
      config: {
        ...base,
        features: [
          { id: "f1", name: "Saved cards", items: 8 },
          { id: "f2", name: "Refunds", items: 12 },
          { id: "f3", name: "Receipts", items: 6 },
        ],
      },
    });
    renderPlanner();
    fireEvent.click(screen.getByRole("button", { name: "Move Receipts up" }));
    expect(config().features?.map((f) => f.id)).toEqual(["f1", "f3", "f2"]);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Move Receipts up" }));
    fireEvent.click(screen.getByRole("button", { name: "Move Receipts up" }));
    // First now: its Move up is disabled, so focus takes its Move down.
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Move Receipts down" }));

    fireEvent.click(screen.getByRole("button", { name: "Remove Refunds" }));
    // The last one: the one before it takes focus.
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Remove Saved cards" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove Saved cards" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove Receipts" }));
    expect(config().features).toEqual([]);
    expect(document.activeElement).toBe(
      within(screen.getByRole("form", { name: "Add a feature" })).getByLabelText("Feature")
    );
  });

  it("dates each feature by its own row when an epic before it has nothing left", () => {
    useWorkspaceStore.setState({
      epicRoadmaps: [
        {
          id: "epicRoadmap:current",
          epics: [
            { id: "e1", title: "Wallets", startQuarter: "Q1", endQuarter: "Q2", progress: 100 },
          ],
        },
      ],
      // Every story in the epic is done.
      stories: [{ ...open("w1", { epicId: "e1" }), status: "done" }],
    });
    useReleasePlannerStore.setState({
      config: {
        ...base,
        features: [
          { id: "fA", name: "", epicId: "e1" },
          { id: "fB", name: "Typed", items: 10 },
        ],
      },
    });
    renderPlanner();
    const items = within(screen.getByRole("list", { name: "Features in order" })).getAllByRole(
      "listitem"
    );
    expect(items[0]).toHaveTextContent(
      "1. Wallets0 items · open stories in the epic · nothing left to count"
    );
    expect(items[0]).not.toHaveTextContent("coin flip");
    expect(items[1]).toHaveTextContent(
      "2. Typed10 items · coin flip Dec 4, 2026, commit Dec 4, 2026"
    );
    // Both fit by Dec 28: no line between them, one after the list.
    expect(items[1].querySelector("[data-cut-line]")).toBeNull();
    expect(items[1]).not.toHaveTextContent("below the line");
    const lines = document.querySelectorAll("[data-cut-line]");
    expect(lines).toHaveLength(1);
    expect(items[1].contains(lines[0])).toBe(false);
    // The export lists both, each with its own dates.
    const md = screen.getByTestId("export-markdown").textContent ?? "";
    expect(md).toContain("| 1 | Wallets | 0 | Nothing left | — | Above the line |");
    expect(md).toContain("| 2 | Typed | 10 | Dec 4, 2026 | Dec 4, 2026 | Above the line |");
  });

  it("counts nothing for an epic taken off the roadmap, and says so", () => {
    const roadmap = (epics: { id: string; title: string }[]) => ({
      epicRoadmaps: [
        {
          id: "epicRoadmap:current",
          epics: epics.map((e) => ({ ...e, startQuarter: "Q1", endQuarter: "Q2", progress: 0 })),
        },
      ],
    });
    useWorkspaceStore.setState({
      ...roadmap([{ id: "e1", title: "Wallets" }]),
      stories: [open("w1", { epicId: "e1" }), open("w2", { epicId: "e1" })],
    });
    useReleasePlannerStore.setState({
      config: { ...base, features: [{ id: "fB", name: "Refunds", items: 23 }] },
    });
    renderPlanner();
    const form = screen.getByRole("form", { name: "Add a feature" });
    fireEvent.change(within(form).getByLabelText("Or an epic"), { target: { value: "e1" } });
    fireEvent.click(within(form).getByRole("button", { name: "Add" }));
    fireEvent.click(screen.getByRole("button", { name: "Move Wallets up" }));
    expect(config().features?.map((f) => f.name)).toEqual(["Wallets", "Refunds"]);
    let items = within(screen.getByRole("list", { name: "Features in order" })).getAllByRole(
      "listitem"
    );
    expect(items[0]).toHaveTextContent(
      "1. Wallets2 items · open stories in the epic · coin flip Nov 20, 2026"
    );
    // 25 items take 7 weeks: past the target.
    expect(items[1]).toHaveTextContent("2. Refunds23 items · coin flip Jan 1, 2027");
    expect(items[1]).toHaveTextContent("below the line");

    act(() => useWorkspaceStore.setState(roadmap([])));
    items = within(screen.getByRole("list", { name: "Features in order" })).getAllByRole(
      "listitem"
    );
    expect(items[0]).toHaveTextContent(
      "1. Wallets0 items · its epic is no longer on the roadmap, so nothing is counted · nothing left to count"
    );
    // Refunds' 23 items alone fit in the 6 weeks: its own dates, above the line.
    expect(items[1]).toHaveTextContent(
      "2. Refunds23 items · coin flip Dec 25, 2026, commit Dec 25, 2026"
    );
    expect(items[1]).not.toHaveTextContent("below the line");
    expect(items[1].querySelector("[data-cut-line]")).toBeNull();
  });

  it("counts an epic's open stories live", () => {
    useWorkspaceStore.setState({
      epicRoadmaps: [
        {
          id: "epicRoadmap:current",
          epics: [
            { id: "e1", title: "Wallets", startQuarter: "Q1", endQuarter: "Q2", progress: 0 },
          ],
        },
      ],
      stories: [
        open("w1", { epicId: "e1" }),
        open("w2", { epicId: "e1" }),
        { ...open("w3", { epicId: "e1" }), status: "done" },
      ],
    });
    useReleasePlannerStore.setState({ config: base });
    renderPlanner();
    const form = screen.getByRole("form", { name: "Add a feature" });
    fireEvent.change(within(form).getByLabelText("Or an epic"), { target: { value: "e1" } });
    expect(within(form).getByLabelText("Items")).toBeDisabled();
    fireEvent.click(within(form).getByRole("button", { name: "Add" }));
    expect(config().features).toEqual([expect.objectContaining({ name: "Wallets", epicId: "e1" })]);
    expect(
      within(screen.getByRole("list", { name: "Features in order" })).getByText(
        /2 items · open stories in the epic/
      )
    ).toBeInTheDocument();
  });

  it("puts the forecast and the features in the export", () => {
    useReleasePlannerStore.setState({
      config: {
        ...base,
        itemsSource: "typed",
        itemsCount: 20,
        features: [
          { id: "f1", name: "Saved cards", items: 8 },
          { id: "f2", name: "Refunds", items: 20 },
        ],
      },
    });
    renderPlanner();
    const md = screen.getByTestId("export-markdown").textContent ?? "";
    expect(md).toMatch(/^# Release forecast by items — /);
    expect(md).toContain("| Items left | 20 (type a number) |");
    expect(md).toContain("| Weekly counts | 4, 4, 4, 4 |");
    expect(md).toContain("## When 20 items are done (10,000 simulated runs)");
    expect(md).toContain("| P50 · P85 · P95 | 5 | Dec 18, 2026 | 10,000 of 10,000 runs (100%) |");
    expect(md).toContain(
      "The cut line at Dec 28, 2026: 1 feature done by then in at least 85% of runs."
    );
    expect(md).toContain("| 2 | Refunds | 20 | Jan 1, 2027 | Jan 1, 2027 | Below the line |");
    expect(JSON.parse(screen.getByTestId("export-csv").textContent ?? "{}")).toEqual({
      headers: [
        "Threshold",
        "Weeks",
        "Done by",
        "Runs finished",
        "Total runs",
        "Share (rounded down)",
      ],
      rows: [
        ["P50 · P85 · P95", 5, "2026-12-18", 10000, 10000, "100%"],
        ["Target", 6, "2026-12-28", 10000, 10000, "100%"],
      ],
    });
  });
});

describe("the pure parts", () => {
  it("checks a feature to add", () => {
    const epics = [{ id: "e1", title: "Wallets" }];
    expect(validateFeatureDraft({ name: " Cards ", items: "5", epicId: "" }, epics, 0)).toEqual({
      ok: true,
      values: { name: "Cards", items: 5 },
    });
    expect(validateFeatureDraft({ name: "", items: "", epicId: "e1" }, epics, 0)).toEqual({
      ok: true,
      values: { name: "Wallets", epicId: "e1" },
    });
    // An epic's title longer than a feature's name is cut, not refused.
    const long = [{ id: "e1", title: "y".repeat(150) }];
    expect(validateFeatureDraft({ name: "", items: "", epicId: "e1" }, long, 0)).toEqual({
      ok: true,
      values: { name: "y".repeat(120), epicId: "e1" },
    });
    const full = validateFeatureDraft({ name: "X", items: "1", epicId: "" }, epics, 30);
    expect(full).toEqual({ ok: false, errors: { name: "The cut line holds up to 30 features." } });
  });

  it("reads features: an epic gone from the roadmap counts nothing", () => {
    expect(
      featureRows(
        [
          { id: "a", name: "", epicId: "gone" },
          { id: "b", name: "Typed", items: 4 },
        ],
        [open("s", { epicId: "gone" })],
        []
      )
    ).toEqual([
      { id: "a", name: "Epic", items: 0, epicId: "gone", count: "gone" },
      { id: "b", name: "Typed", items: 4, count: "typed" },
    ]);
    expect(movedFeature([{ id: "a", name: "A", items: 1 }], "a", -1)).toEqual([
      { id: "a", name: "A", items: 1 },
    ]);
  });

  it("counts an epic's open stories as Items left counts the backlog", () => {
    const stories: Story[] = [
      open("a", { epicId: "e" }),
      open("b", { epicId: "e", sprintId: "closed" }), // a completed sprint's leftover
      open("c", { epicId: "e", sprintId: "running" }), // the sprint the forecast starts after
      open("d", { epicId: "e", sprintId: "next" }),
      open("example-e", { epicId: "e" }),
      { ...open("f", { epicId: "e" }), status: "done" },
    ];
    const sprints = [
      { id: "closed", status: "completed" as const },
      { id: "running", status: "active" as const },
      { id: "next", status: "planned" as const },
    ];
    expect(openStoriesByEpic(stories).get("e")).toBe(4);
    expect(openStoriesByEpic(stories, { sprints }).get("e")).toBe(3);
    expect(openStoriesByEpic(stories, { sprints, skipSprintId: "running" }).get("e")).toBe(2);
    expect(
      featureRows([{ id: "x", name: "", epicId: "e" }], stories, [{ id: "e", title: "E" }], {
        sprints,
        skipSprintId: "running",
      })[0].items
    ).toBe(2);
  });

  it("never promises items by the target in the export while the cut line leaves them below it (CALC-02)", () => {
    // 16 items in the 20 weeks to May 25: an 85.35% chance, on the commit line.
    const plan = planItems(
      {
        sample: throughputSample("typed", {
          finished: { stories: [], cards: [] },
          typed: "0, 1, 1, 1, 1, 1, 1",
          today: "2026-01-05",
        }),
        itemsSource: "typed",
        items: 16,
        features: [{ id: "f1", name: "Release", items: 16, count: "typed" }],
        start: { date: "2026-01-05", from: "user" },
        target: "2026-05-25",
      },
      createForecastCache()
    );
    const md = itemsMarkdown(plan, new Date(2026, 0, 5));
    const promised = md.includes("16 items are done by May 25, 2026 in ");
    const committed = Number(/Commit \(P85\): at least (\d+) items/.exec(md)?.[1]) >= 16;
    const above = /\| 1 \| Release \| 16 \|.*\| Above the line \|/.test(md);
    expect(md).toMatch(/\| 1 \| Release \| 16 \|.*the line \|/);
    expect(committed).toBe(promised);
    expect(above).toBe(promised);
  });

  it("never shows 85% by the target next to a P85 date after it (CALC-02)", () => {
    // 8,496 of the 10,000 runs make May 25: 84.96%, which rounded to "85%"
    // while the P85 date was later that week. The chance is rounded down now.
    vi.setSystemTime(new Date(2026, 0, 5, 9)); // the start: one that has passed gives way to today
    useReleasePlannerStore.setState({
      config: {
        ...EMPTY_CONFIG,
        mode: "items",
        throughputSource: "typed",
        throughputInput: "0, 1, 1, 1, 1, 1, 1",
        itemsSource: "typed",
        itemsCount: 16,
        startDate: "2026-01-05",
        targetDate: "2026-05-25",
      },
    });
    renderPlanner();
    expect(screen.getByTestId("items-verdict")).toHaveTextContent(
      /16 items are done by May 29, 2026 in [\d,]+ of 10,000 runs \(\d+%\)\. That is the first date to reach the P85 threshold\. By the target of May 25, 2026, 8,4\d\d of 10,000 runs \(84%\) finish\./
    );
    expect(screen.getByRole("region", { name: "When will 16 items be done?" })).toHaveTextContent(
      "By the target84%May 25, 2026"
    );
    expect(screen.getByTestId("export-markdown")).toHaveTextContent(
      /\| Target \| \d+ \| May 25, 2026 \| 8,4\d\d of 10,000 runs \(84%\) \|/
    );
  });

  it("shows the chance as a whole percent, rounded down", () => {
    expect([0, 0.005, 0.29, 0.5, 0.57, 0.849, 0.85, 0.999, 1].map(chanceText)).toEqual([
      "0%",
      "0%",
      "29%",
      "50%",
      "57%",
      "84%",
      "85%",
      "99%",
      "100%",
    ]);
  });

  it("reads the stored item fields back safely", () => {
    expect(normalizeConfig({ mode: "points", throughputWeeks: 9, itemsCount: 2.5 })).toEqual(
      EMPTY_CONFIG
    );
    const stored = normalizeConfig({
      mode: "items",
      throughputSource: "cards",
      throughputInput: "1, 2",
      throughputWeeks: 26,
      itemsSource: "typed",
      itemsCount: 30,
      features: [
        { id: "f1", name: "A", items: 3 },
        { id: "f1", name: "Duplicate", items: 3 },
        { id: "f2", name: "B" },
        { id: "f3", name: "C", epicId: "e" },
        "junk",
      ],
    });
    expect(stored).toMatchObject({
      mode: "items",
      throughputSource: "cards",
      throughputInput: "1, 2",
      throughputWeeks: 26,
      itemsSource: "typed",
      itemsCount: 30,
      features: [
        { id: "f1", name: "A", items: 3 },
        { id: "f3", name: "C", epicId: "e" },
      ],
    });
    expect(isEmptyConfig(stored)).toBe(false);
    expect(isEmptyConfig({ ...EMPTY_CONFIG, features: [] })).toBe(true);
  });
});

describe("how past forecasts held up", () => {
  const typeWeeks = (text: string) => {
    renderPlanner();
    itemsMode();
    fireEvent.click(screen.getByRole("radio", { name: "Type them" }));
    fireEvent.change(screen.getByLabelText("Items finished per week, oldest first"), {
      target: { value: text },
    });
    fireEvent.blur(screen.getByLabelText("Items finished per week, oldest first"));
  };

  it("checks the forecast against the team's own weeks, and exports the check", async () => {
    typeWeeks("9 8 10 7 9 8 6 7 5 6 4 5 4 3 4 3");
    expect(await screen.findByTestId("record-verdict")).toHaveTextContent(
      /at least the Commit \(P85\) count in 1 of 6 past forecasts.*too hopeful for this team/
    );
    const table = screen.getByRole("table", { name: "Items forecast and finished, oldest first" });
    expect(within(table).getAllByRole("row")).toHaveLength(7);
    expect(within(table).getByRole("rowheader", { name: "Week 15 to 16" })).toBeInTheDocument();
    expect(screen.getByTestId("export-markdown").textContent).toMatch(
      /## How past forecasts held up \(2 weeks ahead\)/
    );
    // Further ahead there are too few checks: it says how many weeks are missing.
    fireEvent.click(
      within(screen.getByRole("radiogroup", { name: "Weeks ahead" })).getByRole("radio", {
        name: "4",
      })
    );
    expect(
      screen.getByText(
        "Add 8 more weeks of throughput to see whether forecasts 4 weeks ahead hold up."
      )
    ).toBeInTheDocument();
  });

  it("stays away until there is a forecast to check", () => {
    typeWeeks("5 4 6");
    expect(screen.queryByText("How past forecasts held up")).not.toBeInTheDocument();
  });
});

describe("thresholds and actual completion share", () => {
  it.each([
    {
      sample: "1,2,2,1",
      items: 1,
      target: "2027-01-04",
      p85: "Jan 4, 2027",
      n: 10000,
      achieved: "10,000 of 10,000 runs (100%)",
    },
    {
      sample: "0,1,2,3",
      items: 1,
      target: "2027-01-11",
      p85: "Jan 11, 2027",
      n: 9367,
      achieved: "9,367 of 10,000 runs (93%)",
    },
    {
      sample: "2,3,3,8,0,0,3,4,0,1,2,0",
      items: 10,
      target: "2027-02-22",
      p85: "Feb 22, 2027",
      n: 9074,
      achieved: "9,074 of 10,000 runs (90%)",
    },
  ])(
    "counts every run on $p85 once even when a target matches a threshold",
    ({ sample, items, target, p85, n, achieved }) => {
      useReleasePlannerStore.setState({
        config: {
          ...EMPTY_CONFIG,
          mode: "items",
          itemsSource: "typed",
          itemsCount: items,
          throughputSource: "typed",
          throughputInput: sample,
          startDate: "2026-12-29",
          targetDate: target,
        },
      });
      renderPlanner();
      const verdict = screen.getByTestId("items-verdict");
      expect(verdict).toHaveTextContent(
        `done by ${p85} in ${achieved}. That is the first date to reach the P85 threshold and matches the target.`
      );
      expect(verdict.textContent!.split(p85)).toHaveLength(2);
      const table = screen.getByTestId("finish-evidence");
      expect(table).toHaveTextContent(achieved);
      expect(table).toHaveTextContent("P85 is the first period");
      const csv = JSON.parse(screen.getByTestId("export-csv").textContent!) as {
        rows: (string | number)[][];
      };
      expect(csv.rows.filter((r) => r[2] === target)).toEqual([
        [
          expect.stringMatching(/P85.*Target/),
          expect.any(Number),
          target,
          n,
          10000,
          `${Math.floor(n / 100)}%`,
        ],
      ]);
      for (const kind of ["markdown", "clipboard"]) {
        const exported = screen.getByTestId(`export-${kind}`).textContent!;
        expect(exported).toContain(`| ${p85} | ${achieved} |`);
        expect(exported).toContain(`**${verdict.textContent}**`);
        if (items === 1) expect(exported).toContain("4 weeks of history");
        expect(exported).not.toMatch(/done by .* in 85% of runs/);
      }
    }
  );
});

describe("choosing units and comparing frozen releases", () => {
  const base = {
    ...EMPTY_CONFIG,
    scopeSource: "typed" as const,
    backlogSize: 35,
    velocitySource: "manual" as const,
    velocityInput: "5, 8",
    itemsSource: "typed" as const,
    itemsCount: 10,
    throughputSource: "typed" as const,
    throughputInput: "2,3,3,8,0,0,3,4,0,1,2,0",
    startDate: "2026-12-29",
    targetDate: "2027-02-15",
  };
  const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
  it("offers a way out without changing the mode, count or velocity until chosen", () => {
    useReleasePlannerStore.setState({ config: base });
    renderPlanner();
    expect(screen.getByRole("complementary", { name: "Alternative forecast" })).toHaveTextContent(
      "12 typed weeks available. Scope in this mode — 10 items."
    );
    expect(config()).toEqual(base);
    click("Start with item count");
    expect(screen.getByTestId("items-verdict")).toHaveTextContent("8,341 of 10,000 runs");
    fireEvent.click(screen.getByRole("radio", { name: "Story points" }));
    expect(config()).toMatchObject({ velocityInput: "5, 8", itemsCount: 10, backlogSize: 35 });
  });
  it("saves two independent snapshots, restores both and keeps local labels out of the brief", () => {
    useReleasePlannerStore.setState({ config: { ...base, mode: "items" } });
    renderPlanner();
    click(/Compare release scenarios/);
    fireEvent.change(screen.getByLabelText("Private scenario name"), {
      target: { value: "Hidden acquisition" },
    });
    fireEvent.change(screen.getByLabelText(/Private assumption/), {
      target: { value: "Confidential initiative" },
    });
    fireEvent.change(screen.getByLabelText(/Decision date/), { target: { value: "2027-01-15" } });
    click("Save scenario A");
    act(() => useReleasePlannerStore.getState().updateConfig({ itemsCount: 9 }));
    // Hold the assumption fixed to isolate the scope change.
    fireEvent.change(screen.getByLabelText(/Private assumption/), {
      target: { value: "Confidential initiative" },
    });
    click("Save scenario B");
    const restored = normalizeConfig(JSON.parse(JSON.stringify(config())));
    const [first, second] = restored.scenarios!;
    expect(first).toMatchObject({
      before: 10,
      targetDone: 8341,
      p85: "2027-02-22",
      decision: "2027-01-15",
    });
    expect(second).toMatchObject({ before: 9, targetDone: 8798, p85: "2027-02-15" });
    expect(screen.getByText(/Target completion goes from 83% to 87%/)).toBeInTheDocument();
    click("Preview decision note");
    const text = (screen.getByLabelText(/Edit the decision note/) as HTMLTextAreaElement).value;
    expect(text).toContain("Which scope and date");
    expect(text).not.toMatch(/Hidden acquisition|Confidential initiative/);
    expect(screen.getByTestId("export-markdown")).not.toHaveTextContent(
      /Hidden acquisition|Confidential initiative/
    );
    click("Remove A");
    expect(config().scenarios).toHaveLength(2);
    click("Confirm removal of A");
    expect(config().scenarios).toEqual([second]);
    expect(
      normalizeConfig({ ...restored, scenarios: [{ ...first, total: 0 }, second] }).scenarios
    ).toEqual([second]);
  });
});
