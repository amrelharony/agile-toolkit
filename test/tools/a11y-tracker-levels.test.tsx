/**
 * Accessibility Audit Tracker: the criterion's level, the day found, edits
 * and status changes with Undo, and the agent's writes.
 */

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { A11yIssue } from "@/lib/stores/workspace-types";
import { addDays } from "@/lib/flow";
import { todayIso } from "@/lib/sprints/series";

const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
const out = vi.hoisted(() => ({ rows: [] as unknown[][] }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ csvData }: { csvData: { rows: unknown[][] } }) => {
    out.rows = csvData.rows;
    return null;
  },
}));
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: vi.fn() }),
}));
Element.prototype.scrollIntoView = vi.fn();
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

import { A11yTrackerClient } from "@/app/(tools)/a11y-tracker/a11y-tracker-client";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/a11y-tracker";

const ID = "a11yTracker:current";
const today = todayIso();
const ago = (n: number) => addDays(today, -n) as string;
const issue = (id: string, patch: Partial<A11yIssue> = {}): A11yIssue => ({
  id,
  component: id,
  wcagCriterion: "1.4.3",
  severity: "serious",
  status: "open",
  openedAt: ago(10),
  ...patch,
});
const seed = (...issues: A11yIssue[]) =>
  useWorkspaceStore.setState({ a11yTrackers: [{ id: ID, issues }] });
const stored = () => useWorkspaceStore.getState().a11yTrackers?.[0]?.issues ?? [];
/** Press Undo on the toast that says `label`, or on the newest one. */
const undo = (label?: string) => {
  const calls = toastSpy.mock.calls;
  const call = label ? calls.find((c) => c[0] === label) : calls.at(-1);
  (call?.[1] as { action: { onClick: () => void } }).action.onClick();
};

beforeEach(() => {
  toastSpy.mockClear();
  useWorkspaceStore.setState({ a11yTrackers: [] });
});

describe("the page", () => {
  it("names the criterion as it is typed, and saves its number and the day found", () => {
    render(<A11yTrackerClient />);
    fireEvent.change(screen.getByLabelText("Component"), { target: { value: "Header" } });
    const criterion = screen.getByLabelText("WCAG criterion");
    fireEvent.change(criterion, { target: { value: "wcag143" } });
    expect(criterion).toHaveAccessibleDescription("Contrast (Minimum), Level AA");
    fireEvent.change(screen.getByLabelText("Found on"), { target: { value: ago(20) } });
    fireEvent.click(screen.getByRole("button", { name: "Add issue" }));
    expect(stored()[0]).toMatchObject({ wcagCriterion: "1.4.3", openedAt: ago(20) });
    expect(screen.getByTestId("a11y-verdict")).toHaveTextContent(
      "Not at WCAG 2.2 Level AA: 1 criterion has an open issue (0 at A, 1 at AA)."
    );
    expect(screen.getByLabelText("Found on")).toHaveValue(today);
  });

  it("refuses a day that hasn't happened", () => {
    render(<A11yTrackerClient />);
    fireEvent.change(screen.getByLabelText("Component"), { target: { value: "Header" } });
    fireEvent.change(screen.getByLabelText("WCAG criterion"), { target: { value: "1.4.3" } });
    fireEvent.change(screen.getByLabelText("Found on"), { target: { value: ago(-2) } });
    fireEvent.click(screen.getByRole("button", { name: "Add issue" }));
    expect(stored()).toHaveLength(0);
    expect(screen.getByText("That day hasn't happened yet.")).toBeInTheDocument();
  });

  it("edits a row, gives focus back, and undoes it", () => {
    seed(issue("Modal", { wcagCriterion: "1.4.33" }));
    render(<A11yTrackerClient />);
    const edit = screen.getByRole("button", { name: "Edit Modal, WCAG 1.4.33" });
    fireEvent.click(edit);
    const form = within(screen.getByRole("form", { name: "Edit Modal, WCAG 1.4.33" }));
    fireEvent.change(form.getByLabelText("WCAG criterion"), { target: { value: "2.1.2" } });
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(stored()[0].wcagCriterion).toBe("2.1.2");
    expect(document.activeElement).toBe(edit);
    undo();
    expect(stored()[0].wcagCriterion).toBe("1.4.33");
  });

  const describeIt = (text: string) => {
    fireEvent.click(screen.getByRole("button", { name: /^Edit Header/ }));
    const form = within(screen.getByRole("form", { name: /^Edit Header/ }));
    fireEvent.change(form.getByLabelText(/^Description/), { target: { value: text } });
    fireEvent.click(form.getByRole("button", { name: "Save" }));
  };
  const setStatus = (status: string) => {
    const trigger = screen.getByRole("combobox", { name: /^Status for Header/ });
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("option", { name: status }));
  };

  it("undoing an edit keeps the fix marked after it", () => {
    seed(issue("Header"));
    render(<A11yTrackerClient />);
    describeIt("Grey text on white");
    setStatus("Resolved");
    undo("Updated “Header, WCAG 1.4.3”");
    expect(stored()[0]).toMatchObject({ status: "resolved", resolvedAt: today });
    expect(stored()[0].description).toBeUndefined();
  });

  it("undoing an edit of the day it was fixed keeps the day stamped since, and says so", () => {
    seed(issue("Header", { status: "resolved", resolvedAt: ago(3) }));
    render(<A11yTrackerClient />);
    fireEvent.click(screen.getByRole("button", { name: /^Edit Header/ }));
    const form = within(screen.getByRole("form", { name: /^Edit Header/ }));
    fireEvent.change(form.getByLabelText("Fixed on"), { target: { value: ago(5) } });
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(stored()[0].resolvedAt).toBe(ago(5));
    setStatus("Open");
    setStatus("Resolved");
    undo("Updated “Header, WCAG 1.4.3”");
    expect(stored()[0]).toMatchObject({ status: "resolved", resolvedAt: today });
    expect(toastSpy).toHaveBeenLastCalledWith(
      "Kept what was changed on “Header, WCAG 1.4.3” since.",
      {
        kind: "warning",
      }
    );
  });

  it("undoing a status keeps the edit saved after it", () => {
    seed(issue("Header", { description: "Grey text" }));
    render(<A11yTrackerClient />);
    setStatus("Resolved");
    describeIt("Grey text on white");
    undo("“Header, WCAG 1.4.3: Grey text” is now resolved");
    expect(stored()[0]).toMatchObject({ status: "open", description: "Grey text on white" });
    expect(stored()[0].resolvedAt).toBeUndefined();
  });

  it("an open edit shows the day the status stamps, and saves it", () => {
    seed(issue("Header", { status: "in_progress", resolvedAt: ago(8) }));
    render(<A11yTrackerClient />);
    fireEvent.click(screen.getByRole("button", { name: /^Edit Header/ }));
    setStatus("Resolved");
    const form = within(screen.getByRole("form", { name: /^Edit Header/ }));
    expect(form.getByLabelText("Fixed on")).toHaveValue(today);
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(stored()[0]).toMatchObject({ status: "resolved", resolvedAt: today });
  });

  it("undoing takes back both edits of one issue, not only the last", () => {
    seed(issue("Header", { description: "Grey text" }));
    render(<A11yTrackerClient />);
    describeIt("Grey text on white");
    describeIt("Grey text on a photo");
    expect(stored()[0].description).toBe("Grey text on a photo");
    undo();
    expect(stored()[0].description).toBe("Grey text");
  });
});

describe("the agent", () => {
  const run = (id: string, params: Record<string, unknown> = {}) =>
    registry
      .get(`tool.a11y_tracker.${id}`)!
      .handler(params as never, { userId: "u", source: "agent", squadProfileIds: [] });

  it("reads the page's numbers", async () => {
    seed(issue("a"), issue("b", { wcagCriterion: "2.1.1" }));
    expect(await run("list_state")).toMatchObject({
      openCount: 2,
      failingCriteria: { A: ["2.1.1"], AA: ["1.4.3"], AAA: [] },
      medianDaysToFix: null,
      last28Days: { found: 2, fixed: 0 },
    });
  });

  it("refuses a day it can't read, and reads a scanner's tag", async () => {
    const base = { component: "Nav", severity: "minor", wcagCriterion: "wcag211" };
    expect(await run("add_issue", { ...base, openedAt: "last week" })).toEqual({
      added: false,
      reason: "invalid_date",
    });
    await run("add_issue", base);
    expect(stored()).toMatchObject([{ wcagCriterion: "2.1.1", openedAt: today }]);
  });

  it("stamps a second fix with its own day", async () => {
    seed(issue("a", { resolvedAt: ago(5) }));
    await run("set_status", { issueId: "a", status: "resolved" });
    expect(stored()[0].resolvedAt).toBe(today);
  });
});

describe("two tabs, the focus and the add form", () => {
  it("an edit keeps what another tab changed while the form was open", () => {
    seed(issue("Header", { description: "old" }));
    render(<A11yTrackerClient />);
    fireEvent.click(screen.getByRole("button", { name: /^Edit Header/ }));
    const form = within(screen.getByRole("form", { name: /^Edit Header/ }));
    fireEvent.change(form.getByLabelText(/^Description/), { target: { value: "new" } });
    act(() => seed({ ...stored()[0], component: "Top bar", severity: "minor" }));
    expect(form.getByLabelText("Component")).toHaveValue("Top bar");
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(stored()[0]).toMatchObject({
      component: "Top bar",
      severity: "minor",
      description: "new",
    });
  });

  it("says what is missing, and keeps the focus on the button that added one", () => {
    render(<A11yTrackerClient />);
    const add = screen.getByRole("button", { name: "Add issue" });
    fireEvent.click(add);
    expect(stored()).toHaveLength(0);
    expect(screen.getByText("Name the component.")).toBeInTheDocument();
    expect(screen.getByText("Enter a criterion.")).toBeInTheDocument();
    expect(screen.getByLabelText("Component")).toHaveFocus();
    fireEvent.change(screen.getByLabelText("Component"), { target: { value: "Header" } });
    fireEvent.change(screen.getByLabelText("WCAG criterion"), { target: { value: "1.4.3" } });
    act(() => add.focus());
    fireEvent.click(add);
    expect(stored()).toHaveLength(1);
    // Greyed out once the boxes emptied, it dropped the focus on the page.
    expect(add).toBeEnabled();
    expect(add).toHaveFocus();
    expect(screen.queryByText("Name the component.")).toBeNull();
  });

  it("the CSV gives no resolved day for one opened again", () => {
    seed(issue("Header", { status: "open", resolvedAt: ago(3) }));
    render(<A11yTrackerClient />);
    expect(out.rows[0]).not.toContain(ago(3));
    act(() => seed(issue("Header", { status: "resolved", resolvedAt: ago(3) })));
    expect(out.rows[0]).toContain(ago(3));
  });

  it("removing one hands the focus to the next, then to the add form", async () => {
    seed(issue("Header"), issue("Footer"));
    render(<A11yTrackerClient />);
    const press = (button: HTMLElement) => {
      button.focus();
      fireEvent.click(button);
    };
    press(screen.getAllByRole("button", { name: /^Remove issue/ })[0]);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /^Remove issue/ })).toHaveFocus()
    );
    press(screen.getByRole("button", { name: /^Remove issue/ }));
    await waitFor(() => expect(screen.getByLabelText("Component")).toHaveFocus());
  });
});
