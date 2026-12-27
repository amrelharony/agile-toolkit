import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { OncallPage, OncallRoster } from "@/lib/stores/workspace-types";

/**
 * On-call roster: one tap on a shift's bin took the shift and every page
 * logged on it, for good (a page's time can't be typed back in), and the
 * team's "Expected pages per week" with them. Each delete now says what
 * went and has Undo, and leaves the rest alone.
 */

const h = vi.hoisted(() => ({ toasts: [] as { label: string; undo?: () => void }[] }));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(
    (label: string, opts?: { action?: { onClick: () => void } }) =>
      h.toasts.push({ label, undo: opts?.action?.onClick }),
    { dismiss: vi.fn(), success: vi.fn(), error: vi.fn(), info: vi.fn() }
  ),
}));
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

import { OncallRosterClient } from "@/app/(tools)/oncall-roster/oncall-roster-client";

const page = (id: string, shiftId: string, severity: OncallPage["severity"]): OncallPage => ({
  id,
  shiftId,
  severity,
  ts: "2026-10-05T10:00:00",
});
const ROSTER: OncallRoster = {
  id: "oncallRoster:current",
  shifts: [
    { id: "ana", person: "Ana", startDate: "2026-10-01", endDate: "2026-10-07" },
    { id: "ben", person: "Ben", startDate: "2026-10-08", endDate: "2026-10-14" },
    { id: "omar", person: "Omar", startDate: "2026-10-15", endDate: "2026-10-21" },
  ],
  pages: [page("p1", "ana", "sev1"), page("p2", "ben", "sev2"), page("p3", "ben", "sev3")],
  expectedPagesPerWeek: 7,
};
const doc = () => useWorkspaceStore.getState().oncallRosters![0];
const bin = (person: string) =>
  fireEvent.click(screen.getByRole("button", { name: `Remove shift for ${person}` }));
const undoLast = () => act(() => h.toasts[h.toasts.length - 1].undo!());

beforeEach(() => {
  h.toasts.length = 0;
  useWorkspaceStore.setState({ oncallRosters: [structuredClone(ROSTER)] });
});

describe("On-call roster: a delete can be undone", () => {
  it("says how many pages go with a shift, and Undo brings back both", () => {
    render(<OncallRosterClient />);
    bin("Ben");
    expect(h.toasts.map((t) => t.label)).toEqual(["Removed Ben's shift and its 2 pages"]);
    expect(doc().shifts.map((s) => s.id)).toEqual(["ana", "omar"]);
    expect(doc().pages.map((p) => p.id)).toEqual(["p1"]);
    // The team's own number isn't the shift's.
    expect(doc().expectedPagesPerWeek).toBe(7);

    // What is done meanwhile stays.
    bin("Omar");
    expect(h.toasts[1].label).toBe("Removed Omar's shift");
    act(() => h.toasts[0].undo!());
    expect(doc().shifts).toEqual([ROSTER.shifts[0], ROSTER.shifts[1]]);
    expect(doc().pages).toEqual(ROSTER.pages);
    expect(doc().expectedPagesPerWeek).toBe(7);
  });

  it("brings back a page removed by mistake", () => {
    render(<OncallRosterClient />);
    fireEvent.click(screen.getAllByRole("button", { name: "Remove page" })[0]);
    expect(h.toasts.map((t) => t.label)).toEqual(["Removed the SEV-1 page"]);
    expect(doc().pages.map((p) => p.id)).toEqual(["p2", "p3"]);
    undoLast();
    expect(
      doc()
        .pages.map((p) => p.id)
        .sort()
    ).toEqual(["p1", "p2", "p3"]);
  });
});

describe("On-call roster: a delete hands the focus on", () => {
  const press = (button: HTMLElement) => {
    button.focus();
    fireEvent.click(button);
  };
  it("to the next shift, and to the person box after the last", async () => {
    render(<OncallRosterClient />);
    const shift = (person: string) =>
      screen.getByRole("button", { name: `Remove shift for ${person}` });
    press(shift("Ana"));
    await waitFor(() => expect(shift("Ben")).toHaveFocus());
    press(shift("Omar"));
    await waitFor(() => expect(shift("Ben")).toHaveFocus());
    press(shift("Ben"));
    await waitFor(() => expect(screen.getByLabelText(/^Person/)).toHaveFocus());
  });

  it("to the next page in the list", async () => {
    render(<OncallRosterClient />);
    press(screen.getAllByRole("button", { name: "Remove page" })[0]);
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "Remove page" })[0]).toHaveFocus()
    );
    expect(doc().pages).toHaveLength(2);
  });
});

describe("On-call roster: the expected pages a week", () => {
  const box = () => screen.getByLabelText<HTMLInputElement>("Expected pages per week");
  /** Leaves the box holding `value`, unreadable when `bad` ("5-" gives ""). */
  const leave = (value: string, bad: boolean) => {
    Object.defineProperty(box(), "validity", { configurable: true, value: { badInput: bad } });
    fireEvent.change(box(), { target: { value } });
    fireEvent.blur(box());
  };

  it("keeps the saved number over one it can't read, or one below 0", () => {
    render(<OncallRosterClient />);
    leave("", true);
    expect(doc().expectedPagesPerWeek).toBe(7);
    expect(box().value).toBe("7");
    leave("-3", false);
    expect(doc().expectedPagesPerWeek).toBe(7);
    expect(box().value).toBe("7");
    // Emptied on purpose, it is cleared.
    leave("", false);
    expect(doc().expectedPagesPerWeek).toBeUndefined();
  });
});
