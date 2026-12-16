import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { A11yIssue } from "@/lib/stores/workspace-types";
import { A11Y_ACTIONS } from "@/lib/history/event-actions";
import { dismissUndoToasts } from "@/lib/utils/undoable";

/**
 * Accessibility Audit Tracker (audit T066): Remove deleted an issue at once,
 * with no confirm and no Undo. It now offers Undo, which puts the issue back
 * exactly as it was, at its old place in the list. And every Remove was
 * "Remove issue", while two issues on one component shared a Status name:
 * each row's controls now name its component and criterion.
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), error: vi.fn(), success: vi.fn(), warning: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
const logs = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({ log: (action: string) => logs.push(action) }),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({ ExportButton: () => null }));
// Recharts has nothing to measure in jsdom.
vi.mock("@/app/(tools)/a11y-tracker/charts", () => ({ A11yOpenIssuesChart: () => null }));

import { A11yTrackerClient } from "@/app/(tools)/a11y-tracker/a11y-tracker-client";

const AT_ID = "a11yTracker:current";

const A: A11yIssue = {
  id: "a",
  component: "Header",
  wcagCriterion: "1.4.3",
  severity: "serious",
  status: "open",
  openedAt: "2026-12-01",
  description: "Grey nav links on white",
};
const B: A11yIssue = {
  id: "b",
  component: "Header",
  wcagCriterion: "2.4.7",
  severity: "critical",
  status: "resolved",
  openedAt: "2026-11-02",
  resolvedAt: "2026-11-20",
  description: "No focus ring on the menu button",
};
const C: A11yIssue = {
  id: "c",
  component: "Checkout form",
  wcagCriterion: "3.3.1",
  severity: "minor",
  status: "in_progress",
  openedAt: "2026-10-01",
  description: "Errors shown in colour only",
};

const stored = () =>
  (useWorkspaceStore.getState().a11yTrackers ?? []).find((d) => d.id === AT_ID)?.issues;

const renderPage = () =>
  render(
    <TooltipProvider>
      <A11yTrackerClient />
    </TooltipProvider>
  );

/** The Remove button on the row that shows `text`. */
function removeButtonOf(text: string): HTMLElement {
  const remove = { name: /^Remove issue/ };
  let el: HTMLElement | null = screen.getByText(text);
  while (el && !within(el).queryByRole("button", remove)) el = el.parentElement;
  return within(el!).getByRole("button", remove);
}

beforeEach(() => {
  // The mocked toasts never close: forget the last test's open Undo toasts.
  dismissUndoToasts();
  toastSpy.mockReset();
  logs.length = 0;
  useWorkspaceStore.setState({ a11yTrackers: [{ id: AT_ID, issues: [A, B, C] }] });
});

describe("Accessibility Audit Tracker remove", () => {
  it("deletes an issue with Undo, which puts it back exactly where it was", () => {
    renderPage();
    fireEvent.click(removeButtonOf("No focus ring on the menu button"));
    expect(stored()).toEqual([A, C]);
    expect(screen.queryByText("No focus ring on the menu button")).toBeNull();
    expect(logs).toEqual([A11Y_ACTIONS.ISSUE_REMOVED]);

    // One Undo toast, naming the issue.
    expect(toastSpy).toHaveBeenCalledTimes(1);
    const [label, opts] = toastSpy.mock.calls[0];
    expect(label).toBe("Deleted “Header, WCAG 2.4.7”");
    expect(opts).toMatchObject({ kind: "undo", action: { label: "Undo" } });

    act(() => opts.action.onClick());
    expect(stored()).toEqual([A, B, C]);
    expect(stored()?.[1]).toBe(B);
    expect(screen.getByText("No focus ring on the menu button")).toBeInTheDocument();
  });

  it("names each row's Status and Remove by its component and criterion", () => {
    renderPage();
    const labels = (els: HTMLElement[]) => els.map((el) => el.getAttribute("aria-label")).sort();
    expect(labels(screen.getAllByRole("button", { name: /^Remove issue/ }))).toEqual([
      "Remove issue Checkout form, WCAG 3.3.1",
      "Remove issue Header, WCAG 1.4.3",
      "Remove issue Header, WCAG 2.4.7",
    ]);
    expect(labels(screen.getAllByRole("combobox", { name: /^Status for / }))).toEqual([
      "Status for Checkout form, WCAG 3.3.1",
      "Status for Header, WCAG 1.4.3",
      "Status for Header, WCAG 2.4.7",
    ]);
  });

  it("keeps an edit made to another issue before the Undo", () => {
    renderPage();
    fireEvent.click(removeButtonOf("Grey nav links on white"));
    const opts = toastSpy.mock.calls[0][1];
    // Another issue changes in the meantime (another tab, the agent).
    const edited: A11yIssue = { ...C, status: "resolved", resolvedAt: "2026-12-10" };
    act(() => useWorkspaceStore.setState({ a11yTrackers: [{ id: AT_ID, issues: [B, edited] }] }));

    act(() => opts.action.onClick());
    expect(stored()).toEqual([A, B, edited]);
  });
});
