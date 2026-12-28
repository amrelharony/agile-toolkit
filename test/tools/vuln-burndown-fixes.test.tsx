/**
 * Vulnerability Burn-Down: the day found can be set, an exploited one comes
 * first with a shorter deadline, the numbers count what is still open, a
 * reopened one is stamped anew, and edits and status changes can be undone.
 */

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
// The severity menu is a Radix one, which scrolls its list; jsdom has no layout.
Element.prototype.scrollIntoView = () => {};
Element.prototype.hasPointerCapture = () => false;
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

afterEach(() => vi.restoreAllMocks());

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

  it("doesn't offer the suggested days to a box that has them in Arabic digits", () => {
    render(<VulnBurndownClient />);
    const sla = screen.getByLabelText("SLA target (days)");
    fireEvent.change(sla, { target: { value: "٣٠" } });
    expect(screen.queryByRole("button", { name: "Use 30 days" })).toBeNull();
    fireEvent.change(sla, { target: { value: "٢٠" } });
    expect(screen.getByRole("button", { name: "Use 30 days" })).toBeInTheDocument();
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

  it("takes back only the change its Undo belongs to", () => {
    const before = vuln("CVE-1", { openedAt: ago(20) });
    seed(before);
    render(<VulnBurndownClient />);
    fireEvent.click(screen.getByRole("button", { name: "Edit CVE-1" }));
    const form = within(screen.getByRole("form", { name: "Edit CVE-1" }));
    fireEvent.change(form.getByLabelText("SLA target (days)"), { target: { value: "14" } });
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    const edited = toastSpy.mock.calls.at(-1)?.[1] as { action: { onClick: () => void } };
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Status for CVE-1" }), {
      key: "ArrowDown",
    });
    fireEvent.click(screen.getByRole("option", { name: "Resolved" }));
    expect(stored()[0]).toMatchObject({ status: "resolved", resolvedAt: today });
    act(() => edited.action.onClick());
    // The deadline goes back. It used to open the fixed one again, too.
    expect(stored()[0]).toMatchObject({
      slaTargetDays: 30,
      status: "resolved",
      resolvedAt: today,
    });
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

/** Whether buttons are reached by keyboard, which jsdom can't tell: it draws no focus ring. */
function ring(shown: boolean) {
  const matches = Element.prototype.matches;
  vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, s: string) {
    return s === ":focus-visible" ? shown : matches.call(this, s);
  });
}

describe("a deadline when the risk changes", () => {
  const edit = (cve: string) => {
    render(<VulnBurndownClient />);
    fireEvent.click(screen.getByRole("button", { name: `Edit ${cve}` }));
    return within(screen.getByRole("form", { name: `Edit ${cve}` }));
  };
  type Form = Pick<typeof screen, "getByRole" | "getByLabelText" | "queryByText">;
  const flip = (form: Form, name: string) => fireEvent.click(form.getByRole("switch", { name }));
  const press = (form: Form, name: string) => fireEvent.click(form.getByRole("button", { name }));
  const sla = (form: Form) => form.getByLabelText("SLA target (days)");
  const reScore = (form: Form, to: string) => {
    fireEvent.keyDown(form.getByRole("combobox", { name: "Severity" }), { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("option", { name: to }));
  };

  it("follows it when it was the suggested one, and says it has passed before you save", () => {
    const before = vuln("CVE-A", { openedAt: ago(20) });
    seed(before);
    const form = edit("CVE-A");
    expect(form.getByText("Suggested: 30 days from the day it was found.")).toBeInTheDocument();
    flip(form, "Known to be exploited");
    flip(form, "Internet-facing");
    expect(sla(form)).toHaveValue("3");
    expect(sla(form)).toHaveAccessibleDescription(
      "Suggested: 3 days from the day it was found, already past."
    );
    press(form, "Save");
    expect(stored()[0]).toMatchObject({ slaTargetDays: 3, exploited: true, exposed: true });
    // It used to keep its 30 days, and say 0 overdue in the same breath.
    expect(screen.getByTestId("vuln-verdict")).toHaveTextContent(
      "Start with the one being exploited: 1 vulnerability is waiting for a fix, 1 overdue."
    );
    undo();
    expect(stored()).toEqual([before]);
  });

  it("goes back to 30 days when the switch was a slip", () => {
    seed(vuln("CVE-A"));
    const form = edit("CVE-A");
    flip(form, "Known to be exploited");
    expect(sla(form)).toHaveValue("14");
    flip(form, "Known to be exploited");
    expect(sla(form)).toHaveValue("30");
  });

  it("follows a new severity, which the form couldn't change before", () => {
    seed(vuln("CVE-B", { severity: "critical", slaTargetDays: 7 }));
    const form = edit("CVE-B");
    reScore(form, "Medium");
    expect(sla(form)).toHaveValue("60");
    press(form, "Save");
    expect(stored()[0]).toMatchObject({ severity: "medium", slaTargetDays: 60 });
  });

  it("stays as typed, with the suggestion and a button beside it", () => {
    ring(true);
    seed(vuln("CVE-C", { slaTargetDays: 10 }));
    const form = edit("CVE-C");
    flip(form, "Known to be exploited");
    expect(sla(form)).toHaveValue("10");
    press(form, "Use 14 days");
    expect(sla(form)).toHaveValue("14");
    expect(sla(form)).toHaveFocus();
    expect(form.queryByText("Use 14 days")).toBeNull();
    fireEvent.change(sla(form), { target: { value: "5" } });
    flip(form, "Internet-facing");
    press(form, "Save");
    expect(stored()[0]).toMatchObject({ slaTargetDays: 5, exploited: true, exposed: true });
  });

  it("says so on the row when an exploited one still has its old deadline", () => {
    // Marked as exploited before the deadline followed the risk, or while it was an accepted risk.
    seed(
      vuln("CVE-OLD", { openedAt: ago(20), exploited: true, exposed: true }),
      vuln("CVE-OWN", { openedAt: ago(20), slaTargetDays: 45 })
    );
    const form = edit("CVE-OLD");
    expect(screen.getByTestId("vuln-verdict")).toHaveTextContent(
      "Start with the one being exploited: 2 vulnerabilities are waiting for a fix, 0 overdue. Its deadline is longer than the risk suggests: use Edit to shorten it."
    );
    // The team's own 45 days for the other High is its own rule.
    expect(screen.getAllByText(/^Suggested: \d+ days$/).map((e) => e.textContent)).toEqual([
      "Suggested: 3 days",
    ]);
    press(form, "Use 3 days");
    press(form, "Save");
    expect(screen.queryByText("Suggested: 3 days")).toBeNull();
    expect(screen.getByTestId("vuln-verdict")).toHaveTextContent(
      "2 vulnerabilities are waiting for a fix, 1 overdue."
    );
    expect(screen.getByTestId("vuln-verdict")).not.toHaveTextContent("longer than");
  });

  it("is kept once the item is fixed or accepted", () => {
    for (const status of ["resolved", "accepted"] as const) {
      seed(vuln("CVE-D", { status, openedAt: ago(20), resolvedAt: ago(2) }));
      const form = edit("CVE-D");
      flip(form, "Known to be exploited");
      expect(sla(form)).toHaveValue("30");
      expect(form.queryByText(/^Suggested/)).toBeNull();
      cleanup();
    }
  });

  it("a tap on the button leaves the box alone: a phone would open its keyboard", () => {
    ring(false);
    render(<VulnBurndownClient />);
    fireEvent.change(sla(screen), { target: { value: "20" } });
    press(screen, "Use 30 days");
    expect(sla(screen)).toHaveValue("30");
    expect(sla(screen)).not.toHaveFocus();
  });

  it.each(["high", "critical"])("Tab from an emptied box reaches the button (%s)", (severity) => {
    ring(true);
    render(<VulnBurndownClient />);
    if (severity === "critical") reScore(screen, "Critical");
    const box = sla(screen);
    const days = (box as HTMLInputElement).value;
    act(() => box.focus());
    fireEvent.change(box, { target: { value: "" } });
    // Setting the box right as it was left took the button away in mid-Tab,
    // and Safari then started again from the top of the page.
    const use = screen.getByRole("button", { name: `Use ${days} days` });
    act(() => use.focus());
    expect(use).toBeInTheDocument();
    expect(use).toHaveFocus();
    expect(sla(screen)).toHaveValue("");
    act(() => screen.getByLabelText("Owner (optional)").focus());
    expect(sla(screen)).toHaveValue(days);
  });

  it("shows the suggestion beside one typed in the add form too", () => {
    ring(true);
    render(<VulnBurndownClient />);
    fireEvent.change(sla(screen), { target: { value: "20" } });
    press(screen, "Add vuln");
    // The next one keeps the typed 20 on purpose, but says what this risk asks for.
    flip(screen, "Known to be exploited");
    flip(screen, "Internet-facing");
    expect(sla(screen)).toHaveValue("20");
    expect(sla(screen)).toHaveAccessibleDescription("Suggested: 3 days from the day it was found.");
    press(screen, "Use 3 days");
    expect(sla(screen)).toHaveValue("3");
    expect(sla(screen)).toHaveFocus();
    press(screen, "Add vuln");
    expect(stored().map((v) => v.slaTargetDays)).toEqual([3, 20]);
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
      longDeadlineCount: 1,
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
