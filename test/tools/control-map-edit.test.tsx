import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { ComplianceControl } from "@/lib/stores/workspace-types";

/**
 * Control map: a control's ID, framework and title were fixed the moment it
 * was added, so a mistyped number meant deleting the control with its
 * evidence. The pencil on its row opens them; the row keeps its own id, which
 * is what the agent's actions go by, and its evidence.
 */

const h = vi.hoisted(() => ({ rows: [] as unknown[][], log: vi.fn() }));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ csvData }: { csvData: { rows: unknown[][] } }) => {
    h.rows = csvData.rows;
    return null;
  },
}));
vi.mock("@/lib/history/use-history-logger", () => ({ useHistoryLogger: () => ({ log: h.log }) }));
// Radix Select scrolls the picked option into view.
Element.prototype.scrollIntoView = () => {};

import { ControlMapClient } from "@/app/(tools)/control-map/control-map-client";

const control = (id: string, controlId: string): ComplianceControl => ({
  id,
  controlId,
  framework: "soc2",
  title: `Control ${controlId}`,
  status: "verified",
  evidenceLinks: ["https://wiki.example/audit"],
});
const stored = () => useWorkspaceStore.getState().controlMaps![0].controls;
const store = (controls: ComplianceControl[]) =>
  useWorkspaceStore.setState({ controlMaps: [{ id: "controlMap:current", controls }] });
const edit = (controlId: string) => {
  fireEvent.click(screen.getByRole("button", { name: `Edit ${controlId}` }));
  return within(screen.getByRole("group", { name: `Edit ${controlId}` }));
};

beforeEach(() => {
  h.log.mockClear();
  store([control("c1", "CC1.1"), control("c2", "CC2.1")]);
});

describe("Control map: editing a control", () => {
  it("changes the ID, framework and title, and keeps the row's id and evidence", async () => {
    render(<ControlMapClient />);
    const form = edit("CC1.1");
    expect(form.getByLabelText(/^Control ID/)).toHaveFocus();
    fireEvent.change(form.getByLabelText(/^Control ID/), { target: { value: " A.9.4.2 " } });
    fireEvent.keyDown(form.getByLabelText("Framework"), { key: "ArrowDown" });
    fireEvent.click(screen.getByRole("option", { name: "ISO 27001" }));
    fireEvent.change(form.getByLabelText(/^Title/), { target: { value: "Secure log-on" } });
    fireEvent.click(form.getByRole("button", { name: "Save" }));

    expect(stored()[0]).toEqual({
      ...control("c1", "A.9.4.2"),
      framework: "iso27001",
      title: "Secure log-on",
    });
    expect(h.log).toHaveBeenCalledWith("control_updated", {
      controlDbId: "c1",
      fields: ["controlId", "framework", "title"],
    });
    // The list and the CSV are sorted by framework, then ID: it moved, and the keyboard with it.
    expect(h.rows[0].slice(0, 3)).toEqual(["A.9.4.2", "ISO 27001", "Secure log-on"]);
    await waitFor(() => expect(screen.getByRole("button", { name: "Edit A.9.4.2" })).toHaveFocus());
    expect(screen.getByLabelText("Status for A.9.4.2")).toBeInTheDocument();
  });

  it("says which box is empty and saves nothing, and Cancel changes nothing", () => {
    render(<ControlMapClient />);
    const form = edit("CC2.1");
    fireEvent.change(form.getByLabelText(/^Control ID/), { target: { value: " " } });
    fireEvent.change(form.getByLabelText(/^Title/), { target: { value: "" } });
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(form.getByLabelText(/^Control ID/)).toHaveAccessibleDescription("Enter the control ID.");
    expect(form.getByLabelText(/^Title/)).toHaveAccessibleDescription("Enter a title.");
    fireEvent.click(form.getByRole("button", { name: "Cancel" }));
    expect(stored()[1]).toEqual(control("c2", "CC2.1"));
    expect(h.log).not.toHaveBeenCalled();
  });

  it("follows a change made elsewhere, and writes only what was changed here", () => {
    render(<ControlMapClient />);
    const form = edit("CC1.1");
    fireEvent.change(form.getByLabelText(/^Control ID/), { target: { value: "CC1.2" } });
    act(() =>
      store([{ ...stored()[0], title: "Board oversight", status: "implemented" }, stored()[1]])
    );
    expect(form.getByLabelText(/^Title/)).toHaveValue("Board oversight");
    fireEvent.click(form.getByRole("button", { name: "Save" }));
    expect(stored()[0]).toEqual({
      ...control("c1", "CC1.2"),
      title: "Board oversight",
      status: "implemented",
    });
    expect(h.log).toHaveBeenLastCalledWith("control_updated", {
      controlDbId: "c1",
      fields: ["controlId"],
    });
  });
});
