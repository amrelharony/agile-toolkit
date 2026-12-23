import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Vulnerability } from "@/lib/stores/workspace-types";
import { VULN_ACTIONS } from "@/lib/history/event-actions";
import { dismissUndoToasts } from "@/lib/utils/undoable";

/**
 * Vulnerability Burn-Down (audit T064): Remove deleted a vuln at once, with
 * no confirm and no Undo. It now offers Undo, which puts the vuln back
 * exactly as it was, at its old place in the list. And every row without a
 * CVE had the same "Remove vuln" and "Status for vuln" names: each row's
 * controls now name its vuln.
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
vi.mock("@/app/(tools)/vuln-burndown/charts", () => ({ OpenVulnsChart: () => null }));

import { VulnBurndownClient } from "@/app/(tools)/vuln-burndown/vuln-burndown-client";

const VB_ID = "vulnBurndown:current";

const A: Vulnerability = {
  id: "a",
  cve: "CVE-2024-0001",
  severity: "critical",
  status: "open",
  openedAt: "2026-12-01",
  slaTargetDays: 7,
  owner: "AppSec",
  description: "RCE in the parser",
};
const B: Vulnerability = {
  id: "b",
  cve: "CVE-2024-0002",
  severity: "high",
  status: "resolved",
  openedAt: "2026-11-02",
  resolvedAt: "2026-11-20",
  slaTargetDays: 30,
  owner: "Platform",
  description: "Outdated TLS library",
};
const C: Vulnerability = {
  id: "c",
  cve: "CVE-2024-0003",
  severity: "low",
  status: "accepted",
  openedAt: "2026-10-01",
  slaTargetDays: 90,
};

const stored = () =>
  (useWorkspaceStore.getState().vulnBurndowns ?? []).find((d) => d.id === VB_ID)?.vulns;

const renderPage = () =>
  render(
    <TooltipProvider>
      <VulnBurndownClient />
    </TooltipProvider>
  );

beforeEach(() => {
  // The mocked toasts never close: forget the last test's open Undo toasts.
  dismissUndoToasts();
  toastSpy.mockReset();
  logs.length = 0;
  useWorkspaceStore.setState({ vulnBurndowns: [{ id: VB_ID, vulns: [A, B, C] }] });
});

describe("Vulnerability Burn-Down remove", () => {
  it("deletes a vuln with Undo, which puts it back exactly where it was", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /^Remove.*CVE-2024-0002$/ }));
    expect(stored()).toEqual([A, C]);
    expect(screen.queryByText("Outdated TLS library")).toBeNull();
    expect(logs).toEqual([VULN_ACTIONS.VULN_REMOVED]);

    // One Undo toast, naming the vuln.
    expect(toastSpy).toHaveBeenCalledTimes(1);
    const [label, opts] = toastSpy.mock.calls[0];
    expect(label).toBe("Deleted “CVE-2024-0002”");
    expect(opts).toMatchObject({ kind: "undo", action: { label: "Undo" } });

    act(() => opts.action.onClick());
    expect(stored()).toEqual([A, B, C]);
    expect(stored()?.[1]).toBe(B);
    expect(screen.getByText("Outdated TLS library")).toBeInTheDocument();
  });

  it("names each row's Status, Edit and Remove by its vuln, CVE or not", () => {
    const noCve = (id: string, over: Partial<Vulnerability>): Vulnerability => ({
      id,
      severity: "high",
      status: "open",
      openedAt: "2026-12-05",
      slaTargetDays: 30,
      ...over,
    });
    useWorkspaceStore.setState({
      vulnBurndowns: [
        {
          id: VB_ID,
          vulns: [
            A,
            noCve("d", { description: "SQL injection in the\n  login form" }),
            noCve("e", {
              description: "Stored XSS in the profile bio field, reachable by any signed-in user",
            }),
            noCve("f", {}),
          ],
        },
      ],
    });
    renderPage();
    const labels = (els: HTMLElement[]) => els.map((el) => el.getAttribute("aria-label")).sort();
    expect(labels(screen.getAllByRole("button", { name: /^Remove / }))).toEqual([
      "Remove CVE-2024-0001",
      "Remove SQL injection in the login form",
      "Remove Stored XSS in the profile bio field, re…",
      "Remove high vulnerability found 2026-12-05",
    ]);
    expect(labels(screen.getAllByRole("combobox", { name: /^Status for / }))).toEqual([
      "Status for CVE-2024-0001",
      "Status for SQL injection in the login form",
      "Status for Stored XSS in the profile bio field, re…",
      "Status for high vulnerability found 2026-12-05",
    ]);
    expect(labels(screen.getAllByRole("button", { name: /^Edit / }))).toEqual([
      "Edit CVE-2024-0001",
      "Edit SQL injection in the login form",
      "Edit Stored XSS in the profile bio field, re…",
      "Edit high vulnerability found 2026-12-05",
    ]);
  });

  it("keeps an edit made to another vuln before the Undo", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /^Remove.*CVE-2024-0001$/ }));
    const opts = toastSpy.mock.calls[0][1];
    // Another vuln changes in the meantime (another tab, the agent).
    const edited = { ...C, owner: "Security" };
    act(() => useWorkspaceStore.setState({ vulnBurndowns: [{ id: VB_ID, vulns: [B, edited] }] }));

    act(() => opts.action.onClick());
    expect(stored()).toEqual([A, B, edited]);
  });
});
