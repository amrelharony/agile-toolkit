import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { Incident } from "@/lib/stores/workspace-types";
import type { UndoableAction } from "@/lib/utils/undoable";

/**
 * Incident commander: Delete on an incident card removed the incident and
 * its whole timeline with no confirmation. It now offers Undo, which puts
 * the incident back where it was, once.
 */

const undo = vi.hoisted(() => ({
  last: null as null | UndoableAction,
}));
vi.mock("@/lib/utils/undoable", () => ({
  undoable: (a: UndoableAction) => {
    undo.last = a;
    a.apply();
  },
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({
  AiPromptGenerator: () => null,
}));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: () => null,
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

import { IncidentCommanderClient } from "@/app/(tools)/incident-commander/incident-commander-client";

const incident = (id: string, title: string) => ({
  id,
  title,
  severity: "sev2",
  status: "active",
  openedAt: "2026-10-18T10:00:00.000Z",
  timeline: [{ id: `${id}-t1`, ts: "2026-10-18T10:05:00.000Z", author: "ana", text: "Paged" }],
});

const ids = () =>
  ((useWorkspaceStore.getState().incidentCommanders ?? [])[0]?.incidents ?? []).map((i) => i.id);

beforeEach(() => {
  undo.last = null;
  useWorkspaceStore.setState({
    incidentCommanders: [
      {
        id: "incidentCommander:current",
        incidents: [incident("i1", "Checkout down"), incident("i2", "Search slow")],
      },
    ] as never,
  });
});

describe("Incident commander delete", () => {
  it("deletes with an Undo that restores the incident and its timeline in place", () => {
    render(<IncidentCommanderClient />);
    fireEvent.click(screen.getByRole("button", { name: "Delete Checkout down" }));

    expect(undo.last?.label).toBe("Deleted “Checkout down”");
    expect(ids()).toEqual(["i2"]);
    expect(screen.queryByRole("button", { name: "Delete Checkout down" })).toBeNull();

    act(() => undo.last!.revert());
    expect(ids()).toEqual(["i1", "i2"]);
    const restored = useWorkspaceStore.getState().incidentCommanders![0].incidents[0];
    expect(restored.timeline).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Delete Checkout down" })).toBeInTheDocument();

    // A second revert can't duplicate it.
    act(() => undo.last!.revert());
    expect(ids()).toEqual(["i1", "i2"]);
  });
});

const first = () =>
  (useWorkspaceStore.getState().incidentCommanders ?? [])[0]?.incidents[0] as Incident;

describe("Incident commander times", () => {
  it("stamps mitigated and resolved apart, and Undo takes a slip back", () => {
    render(<IncidentCommanderClient />);
    act(() => screen.getAllByRole("button", { name: "Mark mitigated" })[0].click());
    expect(first()).toMatchObject({ status: "mitigated", mitigatedAt: expect.any(String) });
    act(() => undo.last!.revert());
    expect(first()).toEqual(incident("i1", "Checkout down"));
  });

  it("reopens a resolved one from the list, with its clock running again", () => {
    render(<IncidentCommanderClient />);
    act(() => screen.getAllByRole("button", { name: "Mark resolved" })[0].click());
    act(() => screen.getByRole("button", { name: "Reopen Checkout down" }).click());
    expect(first().status).toBe("active");
    expect(first().resolvedAt).toBeUndefined();
  });

  it("takes a start before the declaration, and refuses one still to come", () => {
    render(<IncidentCommanderClient />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Payments slow" } });
    const start = screen.getByLabelText("Started (blank for now)");
    fireEvent.change(start, { target: { value: "2099-01-01T10:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Declare incident" }));
    expect(ids()).toHaveLength(2);
    expect(screen.getByText("That time hasn't come yet.")).toBeInTheDocument();
    fireEvent.change(start, { target: { value: "2026-10-18T09:15" } });
    fireEvent.click(screen.getByRole("button", { name: "Declare incident" }));
    expect(first()).toMatchObject({
      title: "Payments slow",
      openedAt: new Date("2026-10-18T09:15").toISOString(),
    });
  });

  it("moves the start on the card when the field is left", () => {
    render(<IncidentCommanderClient />);
    const start = screen.getAllByLabelText("Started")[0];
    fireEvent.change(start, { target: { value: "2026-10-18T08:00" } });
    expect(first().openedAt).toBe("2026-10-18T10:00:00.000Z");
    fireEvent.blur(start);
    expect(first().openedAt).toBe(new Date("2026-10-18T08:00").toISOString());
  });
});

describe("Incident commander: Undo takes back only its own change", () => {
  const logEntry = (text: string) => {
    const box = screen.getAllByLabelText("Timeline entry text")[0];
    fireEvent.change(box, { target: { value: text } });
    fireEvent.keyDown(box, { key: "Enter" });
  };
  const setCommander = (name: string) => {
    // The first one is in the form that declares an incident.
    const box = screen.getAllByLabelText("Commander")[1];
    fireEvent.change(box, { target: { value: name } });
    fireEvent.blur(box);
  };
  const lines = () => first().timeline.map((t) => t.text);

  it("a slip of the status keeps the note and the commander added after it", () => {
    render(<IncidentCommanderClient />);
    act(() => screen.getAllByRole("button", { name: "Mark mitigated" })[0].click());
    const undoMitigated = undo.last!;
    logEntry("Rolled back the 14:02 deploy");
    setCommander("Mona");
    expect(lines()).toEqual(["Paged", "Status set to mitigated.", "Rolled back the 14:02 deploy"]);

    act(() => undoMitigated.revert());
    expect(first()).toMatchObject({ status: "active", commander: "Mona" });
    expect(first().mitigatedAt).toBeUndefined();
    expect(lines()).toEqual(["Paged", "Rolled back the 14:02 deploy"]);
  });

  it("undoing an earlier status keeps the later one", () => {
    render(<IncidentCommanderClient />);
    act(() => screen.getAllByRole("button", { name: "Mark mitigated" })[0].click());
    const undoMitigated = undo.last!;
    act(() => screen.getAllByRole("button", { name: "Mark resolved" })[0].click());

    act(() => undoMitigated.revert());
    expect(first()).toMatchObject({ status: "resolved", resolvedAt: expect.any(String) });
    expect(first().mitigatedAt).toBeUndefined();
    expect(lines()).toEqual(["Paged", "Status set to resolved."]);
  });

  it("a second status takes over the first one's Undo, so no order loses the time", () => {
    render(<IncidentCommanderClient />);
    act(() => screen.getAllByRole("button", { name: "Mark mitigated" })[0].click());
    const { mitigatedAt } = first();
    expect(undo.last).toMatchObject({ id: "incident-status:i1", chain: false });
    act(() => screen.getAllByRole("button", { name: "Mark resolved" })[0].click());
    expect(undo.last).toMatchObject({ id: "incident-status:i1", chain: false });

    act(() => undo.last!.revert());
    expect(first()).toMatchObject({ status: "mitigated", mitigatedAt });
    expect(first().resolvedAt).toBeUndefined();
    expect(lines()).toEqual(["Paged", "Status set to mitigated."]);
  });

  it("undoing a moved start keeps the status and the notes since", () => {
    render(<IncidentCommanderClient />);
    const start = screen.getAllByLabelText("Started")[0];
    fireEvent.change(start, { target: { value: "2026-10-18T08:00" } });
    fireEvent.blur(start);
    const undoStart = undo.last!;
    expect(undoStart.label).toBe("Moved the start of “Checkout down”");
    logEntry("Paged the DB team");
    act(() => screen.getAllByRole("button", { name: "Mark mitigated" })[0].click());

    act(() => undoStart.revert());
    expect(first()).toMatchObject({
      openedAt: "2026-10-18T10:00:00.000Z",
      status: "mitigated",
      mitigatedAt: expect.any(String),
    });
    expect(lines()).toEqual(["Paged", "Paged the DB team", "Status set to mitigated."]);
  });
});
