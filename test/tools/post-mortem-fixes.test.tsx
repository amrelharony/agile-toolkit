import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { insertByEventTime, sortByEventTime } from "@/app/(tools)/post-mortem/helpers";

/**
 * Post-mortem: timeline entries were stamped with the time they were typed
 * in, so a timeline rebuilt after the incident had every event at "now".
 * An optional Event time sets when it happened (blank = now), and the
 * timeline stays in event-time order.
 */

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

import { PostMortemClient } from "@/app/(tools)/post-mortem/post-mortem-client";

const NOW = new Date(2026, 9, 19, 12, 0);
const timeline = () =>
  (useWorkspaceStore.getState().postMortemLogs ?? [])[0]?.postmortems[0]?.timeline ?? [];

function addEntry(text: string, eventTime?: string) {
  if (eventTime !== undefined) {
    fireEvent.change(screen.getByLabelText("Event time"), { target: { value: eventTime } });
  }
  fireEvent.change(screen.getByLabelText("Timeline entry text"), { target: { value: text } });
  fireEvent.click(screen.getByRole("button", { name: /Entry/ }));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  useWorkspaceStore.setState({
    postMortemLogs: [
      {
        id: "postMortem:current",
        postmortems: [
          {
            id: "pm1",
            title: "Checkout outage",
            incidentDate: "2026-10-18",
            status: "draft",
            contributingFactors: [],
            timeline: [],
            actions: [],
          },
        ],
      },
    ] as never,
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Post-mortem timeline event time", () => {
  it("stamps an entry with the chosen event time and keeps the timeline in order", () => {
    render(<PostMortemClient />);
    const time = screen.getByLabelText("Event time");
    expect(time).toHaveAttribute("type", "datetime-local");
    expect(time).toHaveAccessibleDescription(/blank to use the current time/);

    addEntry("Alert fired", "2026-10-18T14:05");
    expect(timeline()[0].ts).toBe(new Date(2026, 9, 18, 14, 5).toISOString());
    // The field resets to "now" for the next entry.
    expect(screen.getByLabelText("Event time")).toHaveValue("");

    addEntry("Rolled back"); // blank = now
    addEntry("Deploy went out", "2026-10-18T13:50");
    expect(timeline().map((e) => e.text)).toEqual([
      "Deploy went out",
      "Alert fired",
      "Rolled back",
    ]);
    expect(timeline()[2].ts).toBe(NOW.toISOString());

    const items = screen.getAllByRole("button", { name: /^Remove timeline entry/ });
    expect(items.map((b) => b.getAttribute("aria-label"))).toEqual([
      "Remove timeline entry: Deploy went out",
      "Remove timeline entry: Alert fired",
      "Remove timeline entry: Rolled back",
    ]);
  });
});

describe("Timeline ordering helpers", () => {
  const e = (id: string, ts: string) => ({ id, ts });

  it("inserts by event time, after entries with the same time", () => {
    const tl = [e("a", "2026-10-18T10:00:00Z"), e("b", "2026-10-18T12:00:00Z")];
    expect(insertByEventTime(tl, e("c", "2026-10-18T11:00:00Z")).map((x) => x.id)).toEqual([
      "a",
      "c",
      "b",
    ]);
    expect(insertByEventTime(tl, e("d", "2026-10-18T12:00:00Z")).map((x) => x.id)).toEqual([
      "a",
      "b",
      "d",
    ]);
  });

  it("sorts an out-of-order timeline (e.g. agent-appended entries) for display", () => {
    const tl = [e("late", "2026-10-18T12:00:00Z"), e("early", "2026-10-18T09:00:00Z")];
    expect(sortByEventTime(tl).map((x) => x.id)).toEqual(["early", "late"]);
    expect(tl.map((x) => x.id)).toEqual(["late", "early"]);
  });
});

/** What a browser reports for a day or time with a part missing: "" and badInput. */
function halfType(el: HTMLElement) {
  Object.defineProperty(el, "validity", { value: { badInput: true }, configurable: true });
  fireEvent.change(el, { target: { value: "" } });
}

const postMortems = () => (useWorkspaceStore.getState().postMortemLogs ?? [])[0]?.postmortems ?? [];

function seed(over: Record<string, unknown>) {
  const [log] = useWorkspaceStore.getState().postMortemLogs ?? [];
  useWorkspaceStore.setState({
    postMortemLogs: [
      { ...log, postmortems: log.postmortems.map((p) => ({ ...p, ...over })) },
    ] as never,
  });
}

describe("Post-mortem forms", () => {
  it("says what is missing instead of doing nothing", () => {
    render(<PostMortemClient />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: /Create post-mortem/ }));
    expect(screen.getByLabelText("Title")).toHaveAccessibleDescription("Name the incident first.");
    expect(screen.getByLabelText("Title")).toHaveFocus();
    expect(postMortems()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: /^Factor$/ }));
    expect(screen.getByLabelText("New contributing factor")).toHaveAccessibleDescription(
      "Write the factor first."
    );
    fireEvent.click(screen.getByRole("button", { name: /^Entry$/ }));
    expect(screen.getByLabelText("Timeline entry text")).toHaveAccessibleDescription(
      "Say what happened."
    );
    fireEvent.click(screen.getByRole("button", { name: /^Action$/ }));
    expect(screen.getByLabelText("New action item")).toHaveAccessibleDescription(
      "Write the action first."
    );
  });

  it("never saves a half-typed day or time as today, as now, or as no day", () => {
    seed({ actions: [{ id: "a1", text: "Add an alert", status: "open", dueDate: "2026-11-01" }] });
    render(<PostMortemClient />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Login outage" } });
    halfType(screen.getByLabelText("Incident date"));
    fireEvent.click(screen.getByRole("button", { name: /Create post-mortem/ }));
    expect(screen.getByLabelText("Incident date")).toHaveAccessibleDescription(
      "Finish the date, or clear it."
    );
    expect(postMortems()).toHaveLength(1);

    halfType(screen.getByLabelText("Event time"));
    addEntry("Alert fired");
    expect(timeline()).toEqual([]);
    expect(screen.getByLabelText("Event time")).toHaveAccessibleDescription(
      /^Finish the date, or clear it\./
    );

    // With the words gone too, it's the words that are asked for, and focused.
    fireEvent.change(screen.getByLabelText("Timeline entry text"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /^Entry$/ }));
    expect(screen.getByLabelText("Timeline entry text")).toHaveAccessibleDescription(
      "Say what happened."
    );
    expect(screen.getByLabelText("Timeline entry text")).toHaveFocus();
    addEntry("Alert fired");
    expect(timeline()).toEqual([]);

    const due = screen.getByLabelText("Due date");
    halfType(due);
    fireEvent.blur(due);
    expect(due).toHaveAccessibleDescription("Finish the date, or clear it.");
    expect(postMortems()[0].actions[0].dueDate).toBe("2026-11-01");

    // Emptied again, each box takes its message away as it's left.
    for (const label of ["Incident date", "Event time", "Due date"]) {
      const box = screen.getByLabelText(label);
      Object.defineProperty(box, "validity", { value: { badInput: false }, configurable: true });
      fireEvent.blur(box);
      expect(box).not.toHaveAttribute("aria-invalid");
    }
  });

  it("moves focus on when the row or the post-mortem that was pressed goes", async () => {
    seed({
      actions: [
        { id: "a1", text: "Add an alert", status: "open" },
        { id: "a2", text: "Write a runbook", status: "open" },
      ],
      timeline: [{ id: "t1", ts: "2026-10-18T10:00:00.000Z", author: "Sam", text: "Alert fired" }],
    });
    render(<PostMortemClient />);
    expect(screen.getByText(/2 actions · 2 open/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Remove action" })[0]);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Remove action" })).toHaveFocus()
    );
    expect(screen.getByText(/1 action · 1 open/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove action" }));
    await waitFor(() => expect(screen.getByLabelText("New action item")).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Remove timeline entry: Alert fired" }));
    await waitFor(() => expect(screen.getByLabelText("Timeline entry text")).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Delete Checkout outage" }));
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveFocus());
  });

  it("counts a post-mortem in the quarter it was published, not the incident's", () => {
    seed({
      status: "published",
      incidentDate: "2026-09-28",
      publishedAt: new Date(2026, 9, 2, 10).toISOString(),
    });
    render(<PostMortemClient />);
    const card = () => screen.getByText("Published (qtr)").parentElement!.parentElement!;
    expect(card()).toHaveTextContent("1");
  });
});
