/**
 * Vulnerability Burn-Down: the day found can be set, an exploited one comes
 * first with a shorter deadline, the numbers count what is still open, a
 * reopened one is stamped anew, and edits and status changes can be undone.
 */

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Vulnerability } from "@/lib/stores/workspace-types";
import { addDays } from "@/lib/flow";
import { todayIso } from "@/lib/sprints/series";

const toastSpy = vi.hoisted(() => Object.assign(vi.fn(), { dismiss: vi.fn() }));
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
const out = vi.hoisted(() => ({
  prompt: "",
  csv: { headers: [] as string[], rows: [] as (string | number)[][] },
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: ({ config }: { config: { prompts: { prompt: string }[] } }) => {
    out.prompt = config.prompts[0]?.prompt ?? "";
    return null;
  },
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ csvData }: { csvData: typeof out.csv }) => {
    out.csv = csvData;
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

import { VulnBurndownClient } from "@/app/(tools)/vuln-burndown/vuln-burndown-client";
import { registry } from "@/lib/actions/registry";
import "@/lib/actions/tools/vuln-burndown";

const ID = "vulnBurndown:current";
const today = todayIso();
const ago = (n: number) => addDays(today, -n) as string;
const vuln = (id: string, patch: Partial<Vulnerability> = {}): Vulnerability => ({
  id,
  cve: id,
  severity: "high",
  status: "open",
  openedAt: ago(10),
  slaTargetDays: 30,
  ...patch,
});
const seed = (...vulns: Vulnerability[]) =>
  useWorkspaceStore.setState({ vulnBurndowns: [{ id: ID, vulns }] });
const stored = () => useWorkspaceStore.getState().vulnBurndowns?.[0]?.vulns ?? [];
/** Press Undo on the toast that says `label`, or on the newest one. */
const undo = (label?: string) => {
  const calls = toastSpy.mock.calls;
  const call = label ? calls.find((c) => c[0] === label) : calls.at(-1);
  (call?.[1] as { action: { onClick: () => void } }).action.onClick();
};

beforeEach(() => {
  toastSpy.mockClear();
  useWorkspaceStore.setState({ vulnBurndowns: [] });
});

describe("logging one", () => {
  it("keeps the day it was found, and an exploited one gets less time", () => {
    render(<VulnBurndownClient />);
    fireEvent.change(screen.getByLabelText("Found on"), { target: { value: ago(45) } });
    expect(screen.getByLabelText("SLA target (days)")).toHaveValue("30");
    fireEvent.click(screen.getByRole("switch", { name: "Known to be exploited" }));
    expect(screen.getByLabelText("SLA target (days)")).toHaveValue("14");
    fireEvent.click(screen.getByRole("switch", { name: "Internet-facing" }));
    expect(screen.getByLabelText("SLA target (days)")).toHaveValue("3");
    fireEvent.click(screen.getByRole("button", { name: "Add vuln" }));
    expect(stored()[0]).toMatchObject({
      openedAt: ago(45),
      slaTargetDays: 3,
      exploited: true,
      exposed: true,
    });
    expect(screen.getByTestId("vuln-verdict")).toHaveTextContent(
      "Start with the one being exploited: 1 vulnerability is waiting for a fix, 1 overdue."
    );
    // The form is ready for the next one.
    expect(screen.getByLabelText("Found on")).toHaveValue(today);
    expect(screen.getByLabelText("SLA target (days)")).toHaveValue("30");
  });

  it("refuses a day that hasn't happened", () => {
    render(<VulnBurndownClient />);
    fireEvent.change(screen.getByLabelText("Found on"), { target: { value: ago(-3) } });
    expect(screen.getByText("That day hasn't happened yet.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add vuln" }));
    expect(stored()).toEqual([]);
  });
});

describe("the numbers", () => {
  it("say nothing typical while over half are open, where the old average said 2 days", () => {
    seed(
      vuln("a", { status: "resolved", openedAt: ago(20), resolvedAt: ago(18) }),
      vuln("b", { status: "resolved", openedAt: ago(20), resolvedAt: ago(18) }),
      vuln("c", { openedAt: ago(200) }),
      vuln("d", { openedAt: ago(150) }),
      vuln("e", { openedAt: ago(120) })
    );
    render(<VulnBurndownClient />);
    expect(screen.getByText(/^Fewer than half are fixed so far/)).toBeInTheDocument();
    expect(screen.getByText("0 of 3")).toBeInTheDocument();
  });
});

describe("a row", () => {
  it("edits the dates and the deadline, checks them, and goes back with Undo", () => {
    const before = vuln("CVE-1", { status: "resolved", openedAt: ago(5), resolvedAt: ago(5) });
    seed(before);
    render(<VulnBurndownClient />);
    fireEvent.click(screen.getByRole("button", { name: "Edit CVE-1" }));
    const form = within(screen.getByRole("form", { name: "Edit CVE-1" }));
    fireEvent.change(form.getByLabelText("Found on"), { target: { value: ago(2) } });
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(form.getByText("The fix can't come before the day it was found.")).toBeInTheDocument();
    expect(stored()).toEqual([before]);
    fireEvent.change(form.getByLabelText("Found on"), { target: { value: ago(40) } });
    fireEvent.change(form.getByLabelText("SLA target (days)"), { target: { value: "14" } });
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(stored()[0]).toMatchObject({
      openedAt: ago(40),
      resolvedAt: ago(5),
      slaTargetDays: 14,
    });
    expect(screen.getByRole("button", { name: "Edit CVE-1" })).toHaveFocus();
    undo();
    expect(stored()).toEqual([before]);
  });

  const editOwner = (owner: string) => {
    fireEvent.click(screen.getByRole("button", { name: "Edit CVE-1" }));
    const form = within(screen.getByRole("form", { name: "Edit CVE-1" }));
    fireEvent.change(form.getByLabelText("Owner"), { target: { value: owner } });
    fireEvent.click(form.getByRole("button", { name: "Save" }));
  };
  const setStatus = (status: string) => {
    const trigger = screen.getByRole("combobox", { name: "Status for CVE-1" });
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("option", { name: status }));
  };

  it("undoing an edit keeps the fix marked after it", () => {
    seed(vuln("CVE-1", { owner: "Omar" }));
    render(<VulnBurndownClient />);
    editOwner("Sara");
    setStatus("Resolved");
    undo("Updated “CVE-1”");
    expect(stored()[0]).toMatchObject({ owner: "Omar", status: "resolved", resolvedAt: today });
  });

  it("undoing an edit of the day it was fixed keeps the day stamped since, and says so", () => {
    seed(vuln("CVE-1", { status: "resolved", resolvedAt: ago(3) }));
    render(<VulnBurndownClient />);
    fireEvent.click(screen.getByRole("button", { name: "Edit CVE-1" }));
    const form = within(screen.getByRole("form", { name: "Edit CVE-1" }));
    fireEvent.change(form.getByLabelText("Fixed on"), { target: { value: ago(5) } });
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(stored()[0].resolvedAt).toBe(ago(5));
    setStatus("Open");
    setStatus("Resolved");
    undo("Updated “CVE-1”");
    expect(stored()[0]).toMatchObject({ status: "resolved", resolvedAt: today });
    expect(toastSpy).toHaveBeenLastCalledWith("Kept what was changed on “CVE-1” since.", {
      kind: "warning",
    });
  });

  it("undoing a status keeps the edit saved after it", () => {
    seed(vuln("CVE-1", { owner: "Omar" }));
    render(<VulnBurndownClient />);
    setStatus("Resolved");
    editOwner("Sara");
    undo("“CVE-1” is now resolved");
    expect(stored()[0]).toMatchObject({ owner: "Sara", status: "open" });
    expect(stored()[0].resolvedAt).toBeUndefined();
  });

  it("an open edit shows the day the status stamps, and saves it", () => {
    seed(vuln("CVE-1", { status: "in_progress", resolvedAt: ago(8) }));
    render(<VulnBurndownClient />);
    fireEvent.click(screen.getByRole("button", { name: "Edit CVE-1" }));
    setStatus("Resolved");
    const form = within(screen.getByRole("form", { name: "Edit CVE-1" }));
    expect(form.getByLabelText("Fixed on")).toHaveValue(today);
    fireEvent.change(form.getByLabelText("Owner"), { target: { value: "Omar" } });
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(stored()[0]).toMatchObject({ owner: "Omar", resolvedAt: today });
    // Its Undo takes the owner back and leaves the fix.
    undo("Updated “CVE-1”");
    expect(stored()[0].owner).toBeUndefined();
    expect(stored()[0]).toMatchObject({ status: "resolved", resolvedAt: today });
  });

  it("a fix day typed in the open edit stays when the status changes", () => {
    seed(vuln("CVE-1", { status: "resolved", resolvedAt: ago(8) }));
    render(<VulnBurndownClient />);
    fireEvent.click(screen.getByRole("button", { name: "Edit CVE-1" }));
    const box = () =>
      within(screen.getByRole("form", { name: "Edit CVE-1" })).getByLabelText("Fixed on");
    fireEvent.change(box(), { target: { value: ago(2) } });
    setStatus("Open");
    setStatus("Resolved");
    expect(box()).toHaveValue(ago(2));
  });

  it("undoing takes back both edits of one row, not only the last", () => {
    seed(vuln("CVE-1", { owner: "Omar" }));
    render(<VulnBurndownClient />);
    editOwner("Sara");
    editOwner("Nour");
    expect(stored()[0].owner).toBe("Nour");
    undo();
    expect(stored()[0].owner).toBe("Omar");
  });
});

describe("the agent agrees with the page", () => {
  const act = (verb: string, params: object) =>
    registry
      .get(`tool.vuln_burndown.${verb}`)!
      .handler(params, { userId: "u", source: "agent", squadProfileIds: [] });

  it("reads the same numbers, and an item due today isn't overdue", async () => {
    seed(vuln("due", { openedAt: ago(30) }), vuln("late", { openedAt: ago(31), exploited: true }));
    expect(await act("list_state", {})).toMatchObject({
      openCount: 2,
      overdueCount: 1,
      exploitedCount: 1,
      medianDaysToFix: null,
      deadlines: { due: 1, kept: 0 },
      last28Days: { found: 0, fixed: 0 },
    });
  });

  it("stamps a second fix with its own day, and leaves a fixed one alone", async () => {
    seed(vuln("again", { resolvedAt: ago(8) }));
    await act("set_status", { vulnId: "again", status: "resolved" });
    expect(stored()[0].resolvedAt).toBe(today);
    seed(vuln("fixed", { status: "resolved", resolvedAt: ago(8) }));
    await act("set_status", { vulnId: "fixed", status: "resolved" });
    expect(stored()[0].resolvedAt).toBe(ago(8));
  });

  it("refuses a day that isn't one, or hasn't happened", async () => {
    for (const openedAt of ["soon", ago(-1)]) {
      expect(await act("add_vuln", { severity: "low", slaTargetDays: 9, openedAt })).toEqual({
        added: false,
        reason: "invalid_date",
      });
    }
    expect(stored()).toEqual([]);
  });
});

describe("a fix that came after its deadline", () => {
  it("is still a missed deadline in the CSV and the prompt, and no longer overdue", () => {
    seed(
      vuln("late", { status: "resolved", openedAt: ago(45), resolvedAt: today }),
      vuln("intime", { status: "resolved", openedAt: ago(45), resolvedAt: ago(20) }),
      vuln("waiting", { openedAt: ago(45) }),
      vuln("accepted", { status: "accepted", openedAt: ago(45) })
    );
    render(<VulnBurndownClient />);
    const breached = out.csv.headers.indexOf("SLA Breached");
    expect(Object.fromEntries(out.csv.rows.map((r) => [r[0], r[breached]]))).toEqual({
      late: "YES",
      intime: "no",
      waiting: "YES",
      accepted: "no",
    });
    const row = out.prompt.split("\n").find((l) => l.includes("| late |"));
    expect(row).toMatch(/\| resolved \| 45 \| 30 \| YES \|/);
    expect(screen.getByText("Overdue now").closest("div")!.parentElement).toHaveTextContent(
      "Overdue now1"
    );
  });
});

describe("two tabs, and the focus", () => {
  const save = (id: string, patch: Partial<Vulnerability>) =>
    act(() => seed(...stored().map((v) => (v.id === id ? { ...v, ...patch } : v))));

  it("an edit keeps what another tab changed while the form was open", () => {
    seed(vuln("CVE-1", { owner: "Omar" }));
    render(<VulnBurndownClient />);
    fireEvent.click(screen.getByRole("button", { name: "Edit CVE-1" }));
    const form = within(screen.getByRole("form", { name: "Edit CVE-1" }));
    fireEvent.change(form.getByLabelText("Owner"), { target: { value: "Sara" } });
    save(stored()[0].id, { slaTargetDays: 99, owner: "Ben", exploited: true });
    expect(form.getByLabelText("SLA target (days)")).toHaveValue("99");
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(stored()[0]).toMatchObject({ slaTargetDays: 99, owner: "Sara", exploited: true });
  });

  it("removing one hands the focus to the next, then to the add form", async () => {
    seed(vuln("CVE-1"), vuln("CVE-2"));
    render(<VulnBurndownClient />);
    const press = (button: HTMLElement) => {
      button.focus();
      fireEvent.click(button);
    };
    press(screen.getAllByRole("button", { name: /^Remove CVE/ })[0]);
    await waitFor(() => expect(screen.getByRole("button", { name: /^Remove CVE/ })).toHaveFocus());
    press(screen.getByRole("button", { name: /^Remove CVE/ }));
    await waitFor(() => expect(screen.getByLabelText("CVE (optional)")).toHaveFocus());
  });

  it("the CSV gives no resolved day for one opened again", () => {
    seed(
      vuln("again", { status: "in_progress", resolvedAt: ago(3) }),
      vuln("fixed", { status: "resolved", resolvedAt: ago(2) })
    );
    render(<VulnBurndownClient />);
    const at = out.csv.headers.indexOf("Resolved");
    expect(Object.fromEntries(out.csv.rows.map((r) => [r[0], r[at]]))).toEqual({
      again: "",
      fixed: ago(2),
    });
  });
});
