import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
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
const toasts = vi.hoisted(() => [] as { label: string; undo?: () => void }[]);
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(
    (label: string, opts?: { action?: { onClick: () => void } }) =>
      toasts.push({ label, undo: opts?.action?.onClick }),
    { dismiss: vi.fn() }
  ),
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
  toasts.length = 0;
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

  it("refuses an incident day or an event time that hasn't come yet", () => {
    render(<PostMortemClient />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Login outage" } });
    const day = screen.getByLabelText("Incident date");
    fireEvent.change(day, { target: { value: "2030-01-01" } });
    fireEvent.click(screen.getByRole("button", { name: /Create post-mortem/ }));
    expect(day).toHaveAccessibleDescription("That day hasn't happened yet.");
    expect(day).toHaveFocus();
    expect(postMortems()).toHaveLength(1);
    // Still so on leaving it: only a new day, or none, takes the message away.
    fireEvent.blur(day);
    expect(day).toHaveAccessibleDescription("That day hasn't happened yet.");
    fireEvent.change(day, { target: { value: "0202-10-18" } });
    fireEvent.click(screen.getByRole("button", { name: /Create post-mortem/ }));
    expect(day).toHaveAccessibleDescription("Check the year.");
    expect(postMortems()).toHaveLength(1);

    addEntry("Alert fired", "2031-01-01T10:00");
    expect(timeline()).toEqual([]);
    const time = screen.getByLabelText("Event time");
    expect(time).toHaveAccessibleDescription(/^That time hasn't come yet\./);
    expect(time).toHaveFocus();
    // The minute that is running is now.
    addEntry("Alert fired", "2026-10-19T12:00");
    expect(timeline()).toHaveLength(1);
  });

  // The page's HTML is built once, and its day stayed in the box as the last one to pick.
  it("lets today be picked in a page built on an earlier day", () => {
    // React says the date box differs from the built page's: that is the point here.
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    useWorkspaceStore.setState({ postMortemLogs: [] });
    const host = document.createElement("div");
    document.body.appendChild(host);
    host.innerHTML = renderToString(<PostMortemClient />);
    vi.setSystemTime(new Date(2026, 9, 28, 12));
    render(<PostMortemClient />, { container: host, hydrate: true });
    const day = screen.getByLabelText<HTMLInputElement>("Incident date");
    expect([day.max, day.value]).toEqual(["2026-10-28", "2026-10-28"]);
    host.remove();
    quiet.mockRestore();
  });

  it("corrects the title and the incident date after it was created", () => {
    render(<PostMortemClient />);
    fireEvent.click(screen.getByRole("button", { name: "Checkout outage" }));
    const title = screen.getByLabelText("Post-mortem title");
    fireEvent.change(title, { target: { value: "  Checkout 500s " } });
    fireEvent.keyDown(title, { key: "Enter" });
    expect(postMortems()[0].title).toBe("Checkout 500s");
    expect(screen.getByRole("button", { name: "Checkout 500s" })).toHaveFocus();

    const day = screen.getByLabelText("Incident date of Checkout 500s");
    expect(day).toHaveValue("2026-10-18");
    fireEvent.change(day, { target: { value: "2026-10-12" } });
    fireEvent.blur(day);
    expect(postMortems()[0].incidentDate).toBe("2026-10-12");
    fireEvent.change(day, { target: { value: "2026-12-12" } });
    fireEvent.blur(day);
    expect(day).toHaveAccessibleDescription("That day hasn't happened yet.");
    halfType(day);
    fireEvent.blur(day);
    expect(day).toHaveAccessibleDescription("Pick the day of the incident.");
    expect(postMortems()[0].incidentDate).toBe("2026-10-12");
  });

  // Its severity and impact go in here, and it only ever showed as text.
  it("corrects the description after it was created, or adds the one left out", () => {
    seed({ description: "SEV 3, one region" });
    render(<PostMortemClient />);
    const box = screen.getByLabelText("Description");
    expect(box).toHaveValue("SEV 3, one region");
    fireEvent.change(box, { target: { value: " SEV 1, all regions " } });
    fireEvent.blur(box);
    expect(postMortems()[0].description).toBe("SEV 1, all regions");
    expect(box).toHaveValue("SEV 1, all regions");
    fireEvent.change(box, { target: { value: "" } });
    fireEvent.blur(box);
    expect(postMortems()[0].description).toBeUndefined();
    act(() => seed({ description: "From another tab" }));
    expect(box).toHaveValue("From another tab");
  });

  it("keeps a title being typed when another tab saves one, and writes back none left as it was", () => {
    render(<PostMortemClient />);
    fireEvent.click(screen.getByRole("button", { name: "Checkout outage" }));
    fireEvent.change(screen.getByLabelText("Post-mortem title"), { target: { value: "Typed " } });
    act(() => seed({ title: "From another tab" }));
    expect(screen.getByLabelText("Post-mortem title")).toHaveValue("Typed ");
    fireEvent.blur(screen.getByLabelText("Post-mortem title"));
    expect(postMortems()[0].title).toBe("Typed");

    fireEvent.click(screen.getByRole("button", { name: "Typed" }));
    expect(screen.getByLabelText("Post-mortem title")).toHaveValue("Typed");
    act(() => seed({ title: "Another tab again" }));
    fireEvent.blur(screen.getByLabelText("Post-mortem title"));
    expect(postMortems()[0].title).toBe("Another tab again");
  });

  it("puts back a removed factor, timeline entry or action, and nothing else", () => {
    const entry = (id: string, hour: string, text: string) => ({
      id,
      ts: `2026-10-18T${hour}:00:00.000Z`,
      author: "Sam",
      text,
    });
    seed({
      contributingFactors: ["No canary", "Slow alert", "No canary"],
      timeline: [entry("t1", "10", "Alert fired"), entry("t2", "11", "Rolled back")],
      actions: [
        { id: "a1", text: "Add a canary", status: "open", owner: "Ana" },
        { id: "a2", text: "Write a runbook", status: "open" },
      ],
    });
    render(<PostMortemClient />);
    const undo = () => act(() => toasts[toasts.length - 1].undo?.());

    fireEvent.click(screen.getByRole("button", { name: "Remove factor 1" }));
    expect(postMortems()[0].contributingFactors).toEqual(["Slow alert", "No canary"]);
    expect(toasts[0].label).toBe("Removed “No canary”");
    // Added while the notice is open: it stays.
    const factor = screen.getByLabelText("New contributing factor");
    fireEvent.change(factor, { target: { value: "Friday deploy" } });
    fireEvent.keyDown(factor, { key: "Enter" });
    undo();
    expect(postMortems()[0].contributingFactors).toEqual([
      "No canary",
      "Slow alert",
      "No canary",
      "Friday deploy",
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Remove timeline entry: Alert fired" }));
    expect(timeline().map((e) => e.text)).toEqual(["Rolled back"]);
    expect(toasts[1].label).toBe("Removed “Alert fired”");
    undo();
    expect(timeline().map((e) => e.text)).toEqual(["Alert fired", "Rolled back"]);

    fireEvent.click(screen.getAllByRole("button", { name: "Remove action" })[0]);
    expect(postMortems()[0].actions.map((a) => a.id)).toEqual(["a2"]);
    expect(toasts[2].label).toBe("Removed “Add a canary”");
    fireEvent.click(screen.getByRole("checkbox", { name: "Toggle done for Write a runbook" }));
    undo();
    expect(postMortems()[0].actions).toEqual([
      { id: "a1", text: "Add a canary", status: "open", owner: "Ana" },
      { id: "a2", text: "Write a runbook", status: "done" },
    ]);
  });

  it("keeps a summary or an action being typed when another tab saves one", () => {
    const saved = (text: string) => ({
      summary: text,
      actions: [{ id: "a1", text, status: "open", owner: text }],
    });
    seed(saved("First"));
    render(<PostMortemClient />);
    for (const label of ["Summary", "Action text", "Owner"]) {
      const box = screen.getByLabelText(label);
      act(() => seed(saved("From another tab")));
      expect(box).toHaveValue("From another tab");
      fireEvent.change(box, { target: { value: "Typed for ten minutes " } });
      act(() => seed(saved("Another tab again")));
      expect(box).toHaveValue("Typed for ten minutes ");
      // Saved, it follows the other tab again.
      fireEvent.blur(box);
      expect(box).toHaveValue("Typed for ten minutes");
      act(() => seed(saved("First")));
      expect(box).toHaveValue("First");
    }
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
