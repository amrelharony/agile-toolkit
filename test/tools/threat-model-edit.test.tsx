import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Threat } from "@/lib/stores/workspace-types";

/**
 * Threat model: a threat's service, category and severity were fixed the
 * moment it was added; only its mitigation, description and status could be
 * changed. The pencil on its row opens them.
 */

const h = vi.hoisted(() => ({
  csv: null as null | { rows: unknown[][] },
  log: vi.fn(),
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: (p: { csvData: { rows: unknown[][] } }) => {
    h.csv = p.csvData;
    return null;
  },
}));
vi.mock("@/lib/history/use-history-logger", () => ({ useHistoryLogger: () => ({ log: h.log }) }));
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);
// Radix Select scrolls the picked option into view.
Element.prototype.scrollIntoView = () => {};

import { ThreatModelClient } from "@/app/(tools)/threat-model/threat-model-client";

const threat = (id: string, service: string, severity: number): Threat => ({
  id,
  service,
  category: "spoofing",
  severity,
  status: "mitigating",
  mitigation: "Rotate the keys",
  raisedAt: "2026-12-01",
});
const stored = () => useWorkspaceStore.getState().threatModels![0].threats;
const edit = (service: string) => {
  fireEvent.click(screen.getByRole("button", { name: `Edit ${service} threat` }));
  return within(screen.getByRole("group", { name: `Edit ${service} threat` }));
};

beforeEach(() => {
  h.log.mockClear();
  useWorkspaceStore.setState({
    threatModels: [
      {
        id: "threatModel:current",
        threats: [threat("t1", "auth-api", 2), threat("t2", "billing", 4)],
      },
    ],
  });
});

describe("Threat model: editing a threat", () => {
  it("changes the service, category and severity, and the page and CSV follow", async () => {
    render(<ThreatModelClient />);
    const form = edit("auth-api");
    fireEvent.change(form.getByLabelText(/^Service/), { target: { value: " gateway " } });
    fireEvent.keyDown(form.getByLabelText("STRIDE category"), { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("option", { name: "Tampering" }));
    const severity = form.getByRole("slider", { name: "Severity" });
    for (let i = 0; i < 3; i++) fireEvent.keyDown(severity, { key: "ArrowRight" });
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(stored()[0]).toEqual({
      ...threat("t1", "gateway", 5),
      category: "tampering",
    });
    expect(h.log).toHaveBeenCalledWith("threat_updated", {
      threatId: "t1",
      fields: ["service", "category", "severity"],
    });
    expect(h.csv!.rows[0].slice(0, 3)).toEqual(["gateway", "tampering", 5]);
    // The worst first: the row moved to the top, and the keyboard went along.
    const edits = screen.getAllByRole("button", { name: /^Edit .* threat$/ });
    expect(edits.map((b) => b.getAttribute("aria-label"))).toEqual([
      "Edit gateway threat",
      "Edit billing threat",
    ]);
    await waitFor(() => expect(edits[0]).toHaveFocus());
    // The matrix has the new service in place of the old one.
    expect(screen.getByRole("rowheader", { name: "gateway" })).toBeInTheDocument();
    expect(screen.queryByRole("rowheader", { name: "auth-api" })).toBeNull();
  });

  it("keeps the old service when it's emptied, and Cancel changes nothing", () => {
    render(<ThreatModelClient />);
    const form = edit("billing");
    expect(form.getByLabelText(/^Service/)).toHaveFocus();
    fireEvent.change(form.getByLabelText(/^Service/), { target: { value: "  " } });
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(form.getByLabelText(/^Service/)).toHaveAccessibleDescription("Name the service.");
    fireEvent.click(form.getByRole("button", { name: "Cancel" }));
    expect(stored()[1]).toEqual(threat("t2", "billing", 4));
    expect(h.log).not.toHaveBeenCalled();
  });

  it("follows a change made elsewhere, and writes only what was changed here", () => {
    render(<ThreatModelClient />);
    const form = edit("auth-api");
    fireEvent.change(form.getByLabelText(/^Service/), { target: { value: "gateway" } });
    act(() =>
      useWorkspaceStore.setState({
        threatModels: [
          {
            id: "threatModel:current",
            threats: stored().map((t) =>
              t.id === "t1" ? { ...t, severity: 5, status: "accepted" } : t
            ),
          },
        ],
      })
    );
    expect(form.getByRole("slider", { name: "Severity" })).toHaveAttribute("aria-valuenow", "5");
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(stored()[0]).toEqual({ ...threat("t1", "gateway", 5), status: "accepted" });
    expect(h.log).toHaveBeenLastCalledWith("threat_updated", {
      threatId: "t1",
      fields: ["service"],
    });
  });
});

describe("Threat model: the tiles after accepting the worst threats (SE-15)", () => {
  const tile = (label: string) => screen.getByText(label).closest('[class*="border"]')!;

  it("don't turn green, and say what was accepted", () => {
    useWorkspaceStore.setState({
      threatModels: [
        {
          id: "threatModel:current",
          threats: [
            { ...threat("t1", "auth-api", 2), status: "mitigated" },
            { ...threat("t2", "billing", 5), status: "accepted" },
          ],
        },
      ],
    });
    render(<ThreatModelClient />);
    expect(tile("Critical (4-5)")).toHaveTextContent("01 accepted, named below");
    expect(tile("Mitigation rate")).toHaveTextContent("100%1 of 1 mitigated, 1 accepted left out");
    expect(tile("Mitigation rate").className).not.toContain("success");
    expect(
      screen.getByText(/^1 severe threat is accepted, not fixed: billing, Spoofing \(5\)\./)
    ).toBeInTheDocument();
  });

  it("turn green once nothing severe is left", () => {
    useWorkspaceStore.setState({
      threatModels: [
        {
          id: "threatModel:current",
          threats: [{ ...threat("t2", "billing", 5), status: "mitigated" }],
        },
      ],
    });
    render(<ThreatModelClient />);
    expect(tile("Mitigation rate").className).toContain("success");
  });
});
