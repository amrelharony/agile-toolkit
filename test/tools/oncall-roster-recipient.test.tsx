import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";

/**
 * On-call: when more than one shift is on call, Log a page asks who took the
 * page (audit E19/T060). It used to credit every page to one of them, the
 * newest start or, on equal starts, the one added first, with no way to
 * credit the other responder short of deleting a shift (which deletes its
 * pages). The picker preselects that same shift, the one the agent's
 * log_page credits without a shiftId; one shift on call needs no picker.
 */

const seen = vi.hoisted(() => ({ csv: null as null | { rows: unknown[][] } }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ csvData }: { csvData: { rows: unknown[][] } }) => {
    seen.csv = csvData;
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

import { OncallRosterClient } from "@/app/(tools)/oncall-roster/oncall-roster-client";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

type Shift = {
  id: string;
  person: string;
  startDate: string;
  endDate: string;
  description?: string;
};
const ALPHA: Shift = {
  id: "alpha",
  person: "Alpha",
  startDate: "2026-12-15",
  endDate: "2026-12-15",
};
const BRAVO: Shift = {
  id: "bravo",
  person: "Bravo",
  startDate: "2026-12-15",
  endDate: "2026-12-15",
};

const seed = (shifts: Shift[]) =>
  useWorkspaceStore.setState({
    oncallRosters: [{ id: "oncallRoster:current", shifts, pages: [] }],
  });
const pages = () => (useWorkspaceStore.getState().oncallRosters ?? [])[0]?.pages ?? [];
const picker = () =>
  screen.getByRole("combobox", { name: /^Assign the page to/ }) as HTMLSelectElement;
const options = () =>
  within(picker())
    .getAllByRole("option")
    .map((o) => o.textContent);
const logPage = () => fireEvent.click(screen.getByRole("button", { name: /Log page/ }));

beforeEach(() => {
  seen.csv = null;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 15, 16, 18)); // local afternoon, 2026-12-15
});

afterEach(() => {
  vi.useRealTimers();
});

describe("On-call: Log a page with more than one shift on call", () => {
  it("distinguishes same-person rotations and credits the one selected", () => {
    seed([
      { ...ALPHA, person: "Kim", description: "Primary" },
      { ...BRAVO, person: "Kim", description: "Secondary" },
    ]);
    render(<OncallRosterClient />);
    expect(options()).toEqual([
      "Kim (2026-12-15 → 2026-12-15) — Primary",
      "Kim (2026-12-15 → 2026-12-15) — Secondary",
    ]);
    fireEvent.change(picker(), { target: { value: "bravo" } });
    logPage();
    expect(pages()[0].shiftId).toBe("bravo");
  });

  it("uses the exact click for the timestamp and automatic assignment across a missed midnight tick", () => {
    vi.setSystemTime(new Date(2026, 11, 15, 23, 59, 39));
    seed([ALPHA, { ...BRAVO, startDate: "2026-12-16", endDate: "2026-12-16" }]);
    render(<OncallRosterClient />);
    const midnight = new Date(2026, 11, 16).getTime();
    const clicks = [-11000, -2000, 3195, 7222, 43000].map((n) => midnight + n);
    for (const at of clicks) {
      vi.setSystemTime(at);
      logPage();
    }
    expect(pages().map((p) => p.shiftId)).toEqual(["alpha", "alpha", "bravo", "bravo", "bravo"]);
    expect(pages().map((p) => Date.parse(p.ts))).toEqual(clicks);
  });

  it("does not log against yesterday when no shift covers the new day", () => {
    seed([ALPHA]);
    render(<OncallRosterClient />);
    vi.setSystemTime(new Date(2026, 11, 16, 0, 0, 1));
    logPage();
    expect(pages()).toHaveLength(0);
    expect(screen.getByText(/No active shift covers/)).toBeInTheDocument();
  });

  it("asks who took the page when shifts started the same day, and credits the one picked", () => {
    seed([ALPHA, BRAVO]);
    render(<OncallRosterClient />);
    expect(options()).toEqual([
      "Alpha (2026-12-15 → 2026-12-15)",
      "Bravo (2026-12-15 → 2026-12-15)",
    ]);
    expect(picker()).toHaveValue("alpha");
    expect(picker()).toHaveAttribute("aria-required", "true");
    expect(picker()).toHaveAccessibleDescription(
      "These shifts started the same day; the one added first is preselected. Pick who took this page."
    );

    fireEvent.change(picker(), { target: { value: "bravo" } });
    logPage();
    expect(pages().map((p) => p.shiftId)).toEqual(["bravo"]);
    expect(seen.csv!.rows.map((r) => [r[0], r[3]])).toEqual([
      ["Alpha", 0],
      ["Bravo", 1],
    ]);
    // The next page starts from the preselected shift again.
    expect(picker()).toHaveValue("alpha");
    logPage();
    expect(pages().map((p) => p.shiftId)).toEqual(["bravo", "alpha"]);
  });

  it("on a hand-over day, preselects the incoming shift and lets the outgoing one be picked", () => {
    vi.setSystemTime(new Date(2026, 4, 7, 12));
    seed([
      { id: "ana", person: "Ana", startDate: "2026-05-01", endDate: "2026-05-07" },
      { id: "ben", person: "Ben", startDate: "2026-05-07", endDate: "2026-05-14" },
    ]);
    render(<OncallRosterClient />);
    expect(options()).toEqual(["Ben (2026-05-07 → 2026-05-14)", "Ana (2026-05-01 → 2026-05-07)"]);
    expect(picker()).toHaveValue("ben");
    expect(picker()).toHaveAccessibleDescription(
      "The newest shift is preselected, as a hand-over goes to the incoming shift. Pick who took this page."
    );
    fireEvent.change(picker(), { target: { value: "ana" } });
    logPage();
    expect(pages().map((p) => p.shiftId)).toEqual(["ana"]);
  });

  // The hint used to say "These shifts started the same day" whenever the
  // top two tied, also with an older shift on call beside them.
  it("with an older shift on call too, says only the newest ones started the same day", () => {
    seed([
      { id: "old", person: "Old", startDate: "2026-12-10", endDate: "2026-12-20" },
      ALPHA,
      BRAVO,
    ]);
    render(<OncallRosterClient />);
    expect(options()).toEqual([
      "Alpha (2026-12-15 → 2026-12-15)",
      "Bravo (2026-12-15 → 2026-12-15)",
      "Old (2026-12-10 → 2026-12-20)",
    ]);
    expect(picker()).toHaveValue("alpha");
    expect(picker()).toHaveAccessibleDescription(
      "The 2 newest shifts started the same day; the one of them added first is preselected. Pick who took this page."
    );
    fireEvent.change(picker(), { target: { value: "old" } });
    logPage();
    expect(pages().map((p) => p.shiftId)).toEqual(["old"]);
  });

  it("says these shifts started the same day only when all of them did", () => {
    seed([ALPHA, BRAVO, { ...BRAVO, id: "charlie", person: "Charlie" }]);
    render(<OncallRosterClient />);
    expect(picker()).toHaveAccessibleDescription(
      "These shifts started the same day; the one added first is preselected. Pick who took this page."
    );
  });

  it("asks nothing when one shift is on call: the page goes to it", () => {
    seed([ALPHA, { ...BRAVO, startDate: "2026-12-16", endDate: "2026-12-16" }]);
    render(<OncallRosterClient />);
    expect(screen.queryByRole("combobox", { name: /^Assign the page to/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Page will be assigned to/)).toHaveTextContent(
      "Page will be assigned to Alpha (2026-12-15 → 2026-12-15)."
    );
    logPage();
    expect(pages().map((p) => p.shiftId)).toEqual(["alpha"]);
  });

  it("falls back to the shift left on call when the picked one goes", () => {
    seed([ALPHA, BRAVO]);
    render(<OncallRosterClient />);
    fireEvent.change(picker(), { target: { value: "bravo" } });
    act(() => seed([ALPHA]));
    expect(screen.queryByRole("combobox", { name: /^Assign the page to/ })).not.toBeInTheDocument();
    logPage();
    expect(pages().map((p) => p.shiftId)).toEqual(["alpha"]);
  });
});
