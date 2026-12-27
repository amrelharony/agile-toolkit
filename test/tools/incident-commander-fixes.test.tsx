import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
// The menu is a Radix one, which scrolls its list; jsdom has no layout.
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

import { IncidentCommanderClient } from "@/app/(tools)/incident-commander/incident-commander-client";
import { SEVERITY_MATRIX } from "@/app/(tools)/incident-commander/constants";
import { GUIDES as QUALITY } from "@/lib/tools/guides/quality";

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

describe("Incident severity", () => {
  /** Open the menu named `menu` and take the level that starts with `level`. */
  const pick = (menu: HTMLElement, level: string) => {
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    const list = within(screen.getByRole("listbox"));
    fireEvent.click(list.getByRole("option", { name: new RegExp(`^${level}`) }));
  };
  const onCard = () => screen.getAllByRole("combobox", { name: "Severity" })[1];
  const set = (patch: Partial<Incident>) =>
    useWorkspaceStore.setState({
      incidentCommanders: [
        {
          id: "incidentCommander:current",
          incidents: [{ ...incident("i1", "Checkout slow"), ...patch } as Incident],
        },
      ],
    });

  it("goes up on the card once it turns out worse, and everything follows", () => {
    set({ severity: "sev3", commander: "Ana", openedAt: new Date().toISOString() });
    render(<IncidentCommanderClient />);
    expect(screen.getByText("0 sev1 · 0 sev2")).toBeInTheDocument();
    pick(onCard(), "SEV-1");

    expect(first().severity).toBe("sev1");
    expect(first().timeline.map((e) => `${e.author}: ${e.text}`)).toEqual([
      "ana: Paged",
      "Ana: Severity changed from SEV-3 to SEV-1.",
    ]);
    expect(screen.getByText("1 sev1 · 0 sev2")).toBeInTheDocument();
    expect(screen.getByText(/:rotating_light: SEV-1 INCIDENT/)).toBeInTheDocument();
    expect(screen.getByText(/Subject: \[SEV-1\] Checkout slow/)).toBeInTheDocument();
    expect(undo.last?.label).toBe("“Checkout slow” is now SEV-1");
  });

  it("takes back the level and its line on Undo, and keeps what was logged since", () => {
    render(<IncidentCommanderClient />);
    pick(onCard(), "SEV-4");
    fireEvent.change(screen.getAllByLabelText("Timeline entry text")[0], {
      target: { value: "Rolled back" },
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Entry" })[0]);
    expect(first().timeline).toHaveLength(3);
    act(() => undo.last!.revert());
    expect(first().severity).toBe("sev2");
    expect(first().timeline.map((e) => e.text)).toEqual(["Paged", "Rolled back"]);
  });

  it("keeps a level raised after another change when that change is undone", () => {
    // Undo of a status or a start used to put the whole incident back as it
    // was, a level raised since and its line included.
    const changes: [string, () => void][] = [
      ["is now mitigated", () => screen.getByRole("button", { name: "Mark mitigated" }).click()],
      [
        "Moved the start",
        () => {
          const start = screen.getByLabelText("Started");
          fireEvent.change(start, { target: { value: "2026-10-18T08:00" } });
          fireEvent.blur(start);
        },
      ],
    ];
    for (const [label, make] of changes) {
      set({ severity: "sev3" });
      const { unmount } = render(<IncidentCommanderClient />);
      act(make);
      expect(undo.last!.label).toContain(label);
      const earlier = undo.last!;
      pick(onCard(), "SEV-1");
      act(() => earlier.revert());
      expect(first()).toMatchObject({
        severity: "sev1",
        status: "active",
        openedAt: "2026-10-18T10:00:00.000Z",
      });
      expect(first().mitigatedAt).toBeUndefined();
      expect(first().timeline.map((e) => e.text)).toEqual([
        "Paged",
        "Severity changed from SEV-3 to SEV-1.",
      ]);
      expect(screen.getByText(/:rotating_light: SEV-1 INCIDENT/)).toBeInTheDocument();
      unmount();
    }
  });

  it("keeps a level settled in the list when Mark resolved is undone", () => {
    set({ severity: "sev3" });
    render(<IncidentCommanderClient />);
    act(() => screen.getByRole("button", { name: "Mark resolved" }).click());
    const resolved = undo.last!;
    pick(screen.getByRole("combobox", { name: "Severity of Checkout slow" }), "SEV-1");
    act(() => resolved.revert());
    expect(first()).toMatchObject({ severity: "sev1", status: "active" });
    expect(first().resolvedAt).toBeUndefined();
    expect(first().timeline.map((e) => e.text)).toEqual([
      "Paged",
      "Severity changed from SEV-3 to SEV-1.",
    ]);
  });

  it("writes nothing for the level it already has", () => {
    render(<IncidentCommanderClient />);
    pick(onCard(), "SEV-2");
    expect(first()).toEqual(incident("i1", "Checkout down"));
    expect(undo.last).toBeNull();
  });

  it("can be settled in the list once it's resolved, with its times kept", () => {
    const resolvedAt = "2026-10-18T10:40:00.000Z";
    set({ status: "resolved", resolvedAt });
    render(<IncidentCommanderClient />);
    pick(screen.getByRole("combobox", { name: "Severity of Checkout slow" }), "SEV-1");
    expect(first()).toMatchObject({
      severity: "sev1",
      status: "resolved",
      openedAt: "2026-10-18T10:00:00.000Z",
      resolvedAt,
    });
  });

  it("says who is affected at each level, in the menu, the matrix and the guide", () => {
    render(<IncidentCommanderClient />);
    fireEvent.keyDown(screen.getAllByRole("combobox", { name: "Severity" })[0], {
      key: "ArrowDown",
    });
    const options = screen.getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(
      SEVERITY_MATRIX.map((m) => `${m.sev.replace("sev", "SEV-")}: ${m.effect}`)
    );
    const guide = QUALITY.find((g) => g.toolId === "incident-commander")!.scales![0].values;
    SEVERITY_MATRIX.forEach((m, i) => {
      expect(guide[i].meaning.startsWith(`${m.effect}: `)).toBe(true);
      const words = m.effect[0].toUpperCase() + m.effect.slice(1);
      expect(screen.getByText(words)).toBeInTheDocument();
    });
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

describe("Incident commander: a button never does nothing without a word", () => {
  it("asks for a title, and for what happened, and goes to the box", () => {
    render(<IncidentCommanderClient />);
    fireEvent.click(screen.getByRole("button", { name: "Declare incident" }));
    expect(ids()).toHaveLength(2);
    expect(screen.getByText("Name the incident.")).toBeInTheDocument();
    expect(screen.getByLabelText("Title")).toHaveFocus();
    expect(screen.getByLabelText("Title")).toHaveAttribute("aria-invalid", "true");
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "x" } });
    expect(screen.queryByText("Name the incident.")).toBeNull();

    fireEvent.click(screen.getAllByRole("button", { name: "Entry" })[0]);
    expect(screen.getByText("Say what happened.")).toBeInTheDocument();
    expect(screen.getAllByLabelText("Timeline entry text")[0]).toHaveFocus();
    expect(first().timeline).toHaveLength(1);
  });

  it("doesn't declare it as started now when the start is half typed", () => {
    render(<IncidentCommanderClient />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Payments slow" } });
    const start = screen.getByLabelText("Started (blank for now)");
    // What the browser says of a date box with a part missing; its value is "".
    Object.defineProperty(start, "validity", { configurable: true, value: { badInput: true } });
    fireEvent.click(screen.getByRole("button", { name: "Declare incident" }));
    expect(ids()).toHaveLength(2);
    expect(screen.getByText("Finish the date, or clear it.")).toBeInTheDocument();
    expect(start).toHaveFocus();
    Object.defineProperty(start, "validity", { configurable: true, value: { badInput: false } });
    fireEvent.click(screen.getByRole("button", { name: "Declare incident" }));
    expect(ids()).toHaveLength(3);
  });
});

describe("Incident commander roles in two tabs", () => {
  /** What the other tab saves, while this one has the box focused. */
  const elsewhere = (commander: string) =>
    act(() =>
      useWorkspaceStore.setState({
        incidentCommanders: [
          {
            id: "incidentCommander:current",
            incidents: [{ ...incident("i1", "Checkout down"), commander }],
          },
        ] as never,
      })
    );

  it("leaving a box nothing was typed in keeps the name set elsewhere, and shows it", () => {
    elsewhere("Ann");
    render(<IncidentCommanderClient />);
    const box = screen.getByDisplayValue("Ann");
    act(() => box.focus());
    elsewhere("Bob");
    act(() => box.blur());
    expect(first().commander).toBe("Bob");
    expect(box).toHaveValue("Bob");
    // Typed, it is saved on leaving, as before.
    act(() => box.focus());
    fireEvent.change(box, { target: { value: "Cy " } });
    act(() => box.blur());
    expect(first().commander).toBe("Cy");
  });
});

describe("Incident commander: the focus follows the incident", () => {
  const press = (name: string, at = 0) => {
    const button = screen.getAllByRole("button", { name })[at];
    act(() => button.focus());
    fireEvent.keyDown(button, { key: "Enter" });
    fireEvent.click(button);
  };
  const focused = (name: string) =>
    waitFor(() => expect(document.activeElement).toBe(screen.getAllByRole("button", { name })[0]));

  it("through its statuses", async () => {
    render(<IncidentCommanderClient />);
    press("Mark mitigated");
    await focused("Back to active");
    press("Back to active");
    await focused("Mark mitigated");
    press("Mark resolved");
    await focused("Reopen Checkout down");
    press("Reopen Checkout down");
    await focused("Mark resolved");
  });

  it("to the next one, or the title box, when one is deleted", async () => {
    render(<IncidentCommanderClient />);
    press("Delete Checkout down");
    await focused("Delete Search slow");
    press("Remove Search slow");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveFocus());
  });
});
