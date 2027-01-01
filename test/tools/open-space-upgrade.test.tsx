import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LiveAnnouncerProvider } from "@/components/a11y/live-announcer";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { OpenSpaceEvent, OpenSpaceSession } from "@/lib/stores/workspace-types";

/**
 * Open Space (P3.8b): the empty state and the example (Clear example with
 * Undo), setting up an event and its caps, the events list (Delete with
 * Undo, focus), the marketplace (add, edit, delete, merge, each with Undo),
 * the agenda (Move to…, a full cell, what to look at, Suggest a layout with
 * one Undo), On the day, the proceedings (notes, actions, Send to with a
 * live link, the example's reason, the AI's fallback kept with Undo), Close
 * and Reopen, `?event=`, the export, and the live board's place on the
 * page: the event it is for stays shown, Amr's new event waits, and every
 * switch asks first and ends the board. The board itself is a stand-in
 * here (test/tools/open-space-board.test.tsx runs the real one).
 */

const toastSpy = vi.hoisted(() =>
  Object.assign(vi.fn(), { dismiss: vi.fn(), success: vi.fn(), info: vi.fn(), error: vi.fn() })
);
vi.mock("@/lib/utils/toast", () => ({ toast: toastSpy }));
const logs = vi.hoisted(() => [] as { action: string; payload?: Record<string, unknown> }[]);
vi.mock("@/lib/history/use-history-logger", () => ({
  useHistoryLogger: () => ({
    log: (action: string, payload?: Record<string, unknown>) => logs.push({ action, payload }),
    toolRunId: "t",
  }),
}));
const cheers = vi.hoisted(() => [] as unknown[][]);
vi.mock("@/lib/celebrate/cheer", () => ({ cheer: (...args: unknown[]) => cheers.push(args) }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/open-space",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => null,
}));
vi.mock("@/components/layout/tool-page-wrapper", () => ({
  ToolPageWrapper: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/shared/ai-prompt-generator", () => ({ AiPromptGenerator: () => null }));
const exported = vi.hoisted(() => ({ markdown: "", filename: "" }));
vi.mock("@/components/shared/export-button", () => ({
  ExportButton: ({ markdown, filename }: { markdown: string; filename: string }) => {
    exported.markdown = markdown;
    exported.filename = filename;
    return null;
  },
}));
vi.mock("@/lib/auth/auth-provider", () => ({ useAuthOptional: () => null }));

/* The live board: a stand-in that tells the page what the real one does. */
type BoardChange = (
  s: { live: boolean; unsaved: boolean; end: () => Promise<void> } | null
) => void;
const board = vi.hoisted(() => ({ mounts: [] as string[], ended: [] as string[] }));

function FakeBoard({
  handle,
  onBoardChange,
}: {
  handle: { event: { id: string } };
  onBoardChange: BoardChange;
}) {
  const [live, setLive] = useState(false);
  const [posts, setPosts] = useState(0);
  const report = useRef(onBoardChange);
  report.current = onBoardChange;
  const id = handle.event.id;
  useEffect(() => {
    board.mounts.push(id);
  }, [id]);
  useEffect(() => {
    if (!live) return;
    report.current({
      live: true,
      unsaved: posts > 0,
      end: () => {
        board.ended.push(id);
        setLive(false);
        return Promise.resolve();
      },
    });
  }, [live, posts, id]);
  useEffect(() => () => report.current(null), []);
  return (
    <div data-testid="board" data-event={id}>
      {live ? (
        <>
          <span>{`${posts} posts on the board`}</span>
          <button type="button" onClick={() => setPosts((n) => n + 1)}>
            Post
          </button>
        </>
      ) : (
        <button type="button" onClick={() => setLive(true)}>
          Go live
        </button>
      )}
    </div>
  );
}
vi.mock("@/app/(tools)/open-space/live-board", () => ({ LiveBoard: FakeBoard }));

import { OpenSpaceClient, slugOf } from "@/app/(tools)/open-space/open-space-client";
import { buildExample } from "@/app/(tools)/open-space/example";
import { validateSession } from "@/app/(tools)/open-space/marketplace";
import { loadSendToMenuItems } from "@/components/handoff/send-to-menu";
import { OPEN_SPACE_ACTIONS } from "@/lib/history/event-actions";
import { readOpenSpaceEvent } from "@/lib/open-space/model";
import { OPEN_SPACE_AI_SENDS } from "@/lib/site/workshop-disclosure";

/** jsdom has no ResizeObserver; the menus' popper measures with one. */
if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

beforeAll(async () => {
  await loadSendToMenuItems();
  await import("@/app/(tools)/open-space/agenda");
  await import("@/app/(tools)/open-space/proceedings");
});

const ws = () => useWorkspaceStore.getState();
const stored = (id = "ospace_1") =>
  readOpenSpaceEvent((ws().openSpaceEvents ?? []).find((e) => e.id === id));
const AT = "2026-11-20T09:00:00.000Z";

const session = (
  id: string,
  text: string,
  over: Partial<OpenSpaceSession> = {}
): OpenSpaceSession => ({ id, text, col: null, row: null, order: 0, ...over });

const event = (over: Partial<OpenSpaceEvent> = {}): OpenSpaceEvent => ({
  id: "ospace_1",
  title: "Guild day",
  theme: "What slows our releases down?",
  date: "2026-12-04",
  spaces: [
    { id: "big", name: "Big room", seats: 30 },
    { id: "small", name: "Small room", seats: 4 },
  ],
  slots: [
    { id: "s1", label: "10:00", start: "10:00", minutes: 45 },
    { id: "s2", label: "11:00", start: "11:00", minutes: 45 },
  ],
  sessions: [],
  status: "open",
  createdAt: AT,
  updatedAt: AT,
  ...over,
});

const seed = (...events: OpenSpaceEvent[]) =>
  useWorkspaceStore.setState({ openSpaceEvents: events, teamMembers: [], retroBoards: [] });

const renderPage = () =>
  render(
    <TooltipProvider>
      <LiveAnnouncerProvider>
        <OpenSpaceClient />
      </LiveAnnouncerProvider>
    </TooltipProvider>
  );

/** The Undo of the newest toast with this label. */
function undo(label: string | RegExp) {
  const call = [...toastSpy.mock.calls]
    .reverse()
    .find((c) => (typeof label === "string" ? c[0] === label : label.test(String(c[0]))));
  const opts = call?.[1] as { action?: { onClick: () => void }; id?: string } | undefined;
  if (!opts?.action) throw new Error(`no Undo toast "${String(label)}"`);
  act(() => opts.action!.onClick());
  return opts;
}
const toastId = (label: string | RegExp) =>
  (
    [...toastSpy.mock.calls]
      .reverse()
      .find((c) => (typeof label === "string" ? c[0] === label : label.test(String(c[0]))))?.[1] as
      | { id?: string }
      | undefined
  )?.id;

const tab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
const shown = () => document.querySelector('h2[id$="-heading"] span')?.textContent;
const logged = (action: string) => logs.filter((l) => l.action === action);
const openMenu = (name: string) =>
  fireEvent.keyDown(screen.getByRole("button", { name }), { key: "Enter" });

beforeEach(() => {
  logs.length = 0;
  cheers.length = 0;
  board.mounts.length = 0;
  board.ended.length = 0;
  toastSpy.mockClear();
  exported.markdown = "";
  window.history.replaceState(null, "", "/open-space");
  vi.spyOn(useWorkspaceStore.persist, "hasHydrated").mockReturnValue(true);
  seed();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("empty state, example and set up", () => {
  it("starts empty, with the new form and Load an example", () => {
    renderPage();
    expect(
      screen.getByText("No open space yet. Start one below, or load an example.")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start the open space" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Load an example" })).toBeInTheDocument();
  });

  it("loads the example, and Clear example takes it away with Undo", async () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Load an example" }));
    // The example loads on click.
    await waitFor(() => expect(shown()).toBe("Platform guild unconference"));
    expect(screen.getByText(/Example data\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear example" }));
    expect(ws().openSpaceEvents).toEqual([]);
    expect(toastId("Cleared the example")).toBe("os-clear-example");
    undo("Cleared the example");
    expect(ws().openSpaceEvents).toHaveLength(1);
    // The example's changes are never logged.
    expect(logs).toEqual([]);
  });

  it("refuses an incomplete set up, then starts the event with four spaces and three slots", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Start the open space" }));
    expect(screen.getByText("Give the event a title.")).toBeInTheDocument();
    expect(screen.getByText("Write the theme as a question.")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Title/)).toHaveFocus();
    expect(ws().openSpaceEvents).toEqual([]);
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "Guild day" } });
    fireEvent.change(screen.getByLabelText(/^Theme, as a question/), {
      target: { value: "What slows us down?" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Start the open space" }));
    const [e] = ws().openSpaceEvents!;
    expect(e.spaces.map((s) => s.name)).toEqual(["Space A", "Space B", "Space C", "Space D"]);
    expect(e.slots.map((s) => s.label)).toEqual(["10:00", "11:00", "13:30"]);
    expect(shown()).toBe("Guild day");
    expect(logged(OPEN_SPACE_ACTIONS.EVENT_CREATED)).toEqual([
      { action: "event_created", payload: { eventId: e.id, spaces: 4, slots: 3 } },
    ]);
  });

  it("edits the set up: a removed slot sends its sessions back, and the caps hold", () => {
    seed(event({ sessions: [session("a", "Tests", { col: "big", row: "s2" })] }));
    renderPage();
    tab("Set up");
    fireEvent.click(screen.getByRole("button", { name: "Remove slot 2, 11:00" }));
    fireEvent.change(screen.getByLabelText("Space 1 name"), { target: { value: "Garden" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    const e = stored()!;
    expect(e.spaces[0]).toEqual({ id: "big", name: "Garden", seats: 30 });
    expect(e.slots.map((s) => s.id)).toEqual(["s1"]);
    expect(e.sessions[0]).toMatchObject({ col: null, row: null });
    expect(logged(OPEN_SPACE_ACTIONS.EVENT_UPDATED)).toEqual([
      { action: "event_updated", payload: { eventId: "ospace_1" } },
    ]);
    cleanup();
    seed(
      event({
        spaces: Array.from({ length: 12 }, (_, i) => ({ id: `sp-${i}`, name: `Space ${i}` })),
        slots: Array.from({ length: 8 }, (_, i) => ({ id: `sl-${i}`, label: `Slot ${i}` })),
      })
    );
    renderPage();
    tab("Set up");
    expect(screen.getByRole("button", { name: "Add a space" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add a time slot" })).toBeDisabled();
  });

  it("sends a removed space's sessions back even when a new space is added in the same save", () => {
    seed(
      event({
        spaces: ["A", "B", "C", "D"].map((n, i) => ({ id: `space-${i + 1}`, name: `Space ${n}` })),
        sessions: [session("a", "Tests", { col: "space-4", row: "s1" })],
      })
    );
    renderPage();
    tab("Set up");
    fireEvent.click(screen.getByRole("button", { name: "Remove space 4, Space D" }));
    fireEvent.click(screen.getByRole("button", { name: "Add a space" }));
    fireEvent.change(screen.getByLabelText("Space 4 name"), { target: { value: "Hall" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    const e = stored()!;
    expect(e.spaces.map((s) => [s.id, s.name])).toEqual([
      ["space-1", "Space A"],
      ["space-2", "Space B"],
      ["space-3", "Space C"],
      ["space-5", "Hall"],
    ]);
    expect(e.sessions[0]).toMatchObject({ col: null, row: null });
  });
});

describe("what another tab saved meanwhile, and where focus goes", () => {
  it("saves only what was changed in the set up, then puts focus on Save changes again", async () => {
    seed(event());
    renderPage();
    tab("Set up");
    fireEvent.change(screen.getByLabelText(/^Theme, as a question/), {
      target: { value: "What do we do well?" },
    });
    act(() => ws().upsertOpenSpaceEvent({ ...stored()!, title: "Autumn day", date: "2026-12-05" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(stored()).toMatchObject({
      title: "Autumn day",
      date: "2026-12-05",
      theme: "What do we do well?",
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toHaveFocus());
  });

  it("saves only what was changed on a session", () => {
    seed(event({ sessions: [session("a", "Docs", { interest: 2, owner: "Ana" })] }));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit Docs" }));
    fireEvent.change(screen.getAllByLabelText(/^Going/)[1], { target: { value: "9" } });
    act(() =>
      ws().upsertOpenSpaceEvent({
        ...stored()!,
        sessions: [{ ...stored()!.sessions[0], note: "From the other tab" }],
      })
    );
    fireEvent.click(screen.getByRole("button", { name: "Save session" }));
    expect(stored()!.sessions[0]).toMatchObject({
      interest: 9,
      owner: "Ana",
      note: "From the other tab",
    });
  });

  it("keeps focus in the list when a space or a slot is removed", async () => {
    renderPage();
    const remove = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
    remove("Remove space 4, Space D");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Remove space 3, Space C" })).toHaveFocus()
    );
    remove("Remove slot 3, 13:30");
    remove("Remove slot 1, 10:00");
    // The last slot can't be removed: its name takes the focus.
    await waitFor(() => expect(screen.getByLabelText("Slot 1 name")).toHaveFocus());
  });

  it("takes back only the last move, and says so on an event with no sessions", async () => {
    seed(event({ sessions: [session("a", "Tests"), session("b", "Docs", { order: 1 })] }));
    renderPage();
    tab("Agenda");
    await screen.findByRole("button", { name: "Move to…: Tests" });
    openMenu("Move to…: Tests");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Big room, 10:00" }));
    openMenu("Move to…: Docs");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Big room, 11:00" }));
    undo("Moved “Docs”");
    expect(stored()!.sessions.map((s) => [s.id, s.col, s.row])).toEqual([
      ["a", "big", "s1"],
      ["b", null, null],
    ]);
    cleanup();
    seed(event());
    renderPage();
    tab("Agenda");
    expect(
      await screen.findByText("No sessions yet: add them in the Marketplace.")
    ).toBeInTheDocument();
    expect(screen.queryByText(/Every session has a place/)).toBeNull();
  });

  it("keeps a session's proceedings open when its last note goes", async () => {
    seed(event({ sessions: [session("one-note", "Docs", { notes: ["One"] })] }));
    renderPage();
    tab("Proceedings");
    const del = await screen.findByRole("button", { name: "Delete note 1 of Docs" });
    const box = del.closest("details")!;
    expect(box.open).toBe(true);
    fireEvent.click(del);
    expect(stored()!.sessions[0].notes).toBeUndefined();
    expect(box.open).toBe(true);
    expect(within(box).getByRole("textbox", { name: "Note: Docs" })).toHaveFocus();
  });
});

describe("the events list", () => {
  it("shows the newest first, deletes with Undo and moves focus to the next", async () => {
    seed(
      event({ id: "old", title: "Spring day", createdAt: "2026-03-01T09:00:00.000Z" }),
      event({ id: "new", title: "Autumn day", createdAt: "2026-10-01T09:00:00.000Z" })
    );
    renderPage();
    const nav = screen.getByRole("navigation", { name: "Events" });
    expect(
      within(nav)
        .getAllByRole("listitem")
        .map((li) => li.textContent)
    ).toEqual([expect.stringMatching(/^Autumn day/), expect.stringMatching(/^Spring day/)]);
    expect(shown()).toBe("Autumn day");
    fireEvent.click(screen.getByRole("button", { name: "Delete “Autumn day”" }));
    expect(ws().openSpaceEvents!.map((e) => e.id)).toEqual(["old"]);
    expect(shown()).toBe("Spring day");
    expect(toastId("Deleted “Autumn day”")).toBe("os-event-remove-new");
    expect(logged(OPEN_SPACE_ACTIONS.EVENT_REMOVED)).toEqual([
      { action: "event_removed", payload: { eventId: "new" } },
    ]);
    await waitFor(() =>
      expect(document.activeElement?.getAttribute("data-open-event")).toBe("old")
    );
    undo("Deleted “Autumn day”");
    expect(ws().openSpaceEvents).toHaveLength(2);
  });

  it("moves focus to the new event's form when the last event is deleted", () => {
    seed(event());
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Delete “Guild day”" }));
    expect(ws().openSpaceEvents).toEqual([]);
    expect(
      screen.getByText("No open space yet. Start one below, or load an example.")
    ).toBeInTheDocument();
    expect(document.activeElement).toBe(screen.getByLabelText(/^Title/));
  });

  it("opens the event ?event= names, and drops the parameter", () => {
    seed(
      event({ id: "old", title: "Spring day", createdAt: "2026-03-01T09:00:00.000Z" }),
      event({ id: "new", title: "Autumn day", createdAt: "2026-10-01T09:00:00.000Z" })
    );
    window.history.replaceState(null, "", "/open-space?event=old");
    renderPage();
    expect(shown()).toBe("Spring day");
    expect(window.location.search).toBe("");
  });
});

describe("the marketplace", () => {
  it("checks a session before adding it", () => {
    const e = event({ sessions: [session("a", "Flaky tests")] });
    expect(validateSession({ title: "", convener: "", detail: "", going: "" }, e)).toEqual({
      ok: false,
      errors: { title: "Give the session a title." },
    });
    expect(
      validateSession({ title: "flaky TESTS", convener: "", detail: "", going: "2.5" }, e)
    ).toEqual({
      ok: false,
      errors: {
        title: "A session with this title is already in the marketplace.",
        going: "Going is a whole number from 0 to 999, or empty.",
      },
    });
    // Its own title is fine when editing it.
    expect(
      validateSession({ title: "Flaky tests", convener: "", detail: "", going: "" }, e, "a").ok
    ).toBe(true);
  });

  it("adds a session most wanted first, and logs how many there are", () => {
    seed(event({ sessions: [session("a", "Docs", { interest: 2 })] }));
    renderPage();
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: "Flaky tests" } });
    fireEvent.change(screen.getByLabelText(/^Convener/), { target: { value: "Ana" } });
    fireEvent.change(screen.getByLabelText(/^Going/), { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Add session" }));
    expect(stored()!.sessions.at(-1)).toMatchObject({
      text: "Flaky tests",
      owner: "Ana",
      interest: 9,
      col: null,
    });
    const items = within(screen.getByRole("heading", { name: /^Marketplace/ }).closest("section")!)
      .getAllByRole("listitem")
      .map((li) => li.querySelector("p")?.textContent);
    expect(items).toEqual(["Flaky tests", "Docs"]);
    expect(logged(OPEN_SPACE_ACTIONS.SESSION_ADDED)).toEqual([
      { action: "session_added", payload: { eventId: "ospace_1", sessions: 2 } },
    ]);
  });

  it("edits a session, and deletes one with Undo", async () => {
    seed(event({ sessions: [session("a", "Docs", { interest: 2 }), session("b", "Ops")] }));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit Docs" }));
    fireEvent.change(screen.getAllByLabelText(/^Title/)[1], { target: { value: "Docs search" } });
    fireEvent.click(screen.getByRole("button", { name: "Save session" }));
    expect(stored()!.sessions[0].text).toBe("Docs search");
    fireEvent.click(screen.getByRole("button", { name: "Delete Docs search" }));
    expect(stored()!.sessions.map((s) => s.id)).toEqual(["b"]);
    expect(toastId("Deleted “Docs search”")).toBe("os-session-remove-a");
    await waitFor(() => expect(screen.getByRole("button", { name: "Edit Ops" })).toHaveFocus());
    undo("Deleted “Docs search”");
    expect(stored()!.sessions.map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("puts a deleted session back in its place in the tray", () => {
    // Moved to the end of the tray, though it was proposed before the next one.
    const sessions = [
      session("a", "Flaky tests"),
      session("c", "Docs", { order: 2 }),
      session("b", "Pairing", { order: 1 }),
    ];
    seed(event({ sessions }));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Delete Pairing" }));
    expect(stored()!.sessions.map((s) => s.id)).toEqual(["a", "c"]);
    undo(/^Deleted/);
    expect(stored()!.sessions).toEqual(sessions);
  });

  it("merges two sessions: the higher Going stays, the title joins the detail, with Undo", () => {
    seed(
      event({
        sessions: [
          session("a", "Flaky tests", { interest: 3 }),
          session("b", "Tests that fail at random", { interest: 8, order: 1 }),
        ],
      })
    );
    renderPage();
    fireEvent.click(
      screen.getByRole("button", { name: "Merge Tests that fail at random into another session" })
    );
    const select = screen.getByLabelText("Merge “Tests that fail at random” into");
    expect(select).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Merge" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Pick the session to merge it into.");
    fireEvent.change(select, { target: { value: "a" } });
    fireEvent.click(screen.getByRole("button", { name: "Merge" }));
    expect(stored()!.sessions).toEqual([
      expect.objectContaining({ id: "a", interest: 8, note: "(also: Tests that fail at random)" }),
    ]);
    expect(toastId(/^Merged/)).toBe("os-merge-b");
    undo(/^Merged/);
    expect(stored()!.sessions.map((s) => [s.id, s.interest, s.note])).toEqual([
      ["a", 3, undefined],
      ["b", 8, undefined],
    ]);
  });

  it("keeps what was changed on the kept session since when a merge is undone", () => {
    seed(
      event({
        sessions: [
          session("a", "Flaky tests", { interest: 3 }),
          session("b", "Tests that fail at random", { interest: 8, order: 1 }),
        ],
      })
    );
    renderPage();
    fireEvent.click(
      screen.getByRole("button", { name: "Merge Tests that fail at random into another session" })
    );
    fireEvent.change(screen.getByLabelText("Merge “Tests that fail at random” into"), {
      target: { value: "a" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Merge" }));
    act(() =>
      useWorkspaceStore.getState().upsertOpenSpaceEvent({
        ...stored()!,
        sessions: stored()!.sessions.map((s) => ({ ...s, text: "Tests we can trust" })),
      })
    );
    undo(/^Merged/);
    expect(stored()!.sessions.map((s) => [s.id, s.text, s.interest])).toEqual([
      ["a", "Tests we can trust", 3],
      ["b", "Tests that fail at random", 8],
    ]);
    expect(toastSpy).not.toHaveBeenCalledWith(expect.stringMatching(/^(Kept|Not undone)/), {
      kind: "warning",
    });
  });

  it("says so when the merged session's detail was written over before the merge is undone", () => {
    seed(
      event({
        sessions: [
          session("a", "Flaky tests", { interest: 3 }),
          session("b", "Tests that fail at random", { interest: 8, order: 1 }),
        ],
      })
    );
    renderPage();
    fireEvent.click(
      screen.getByRole("button", { name: "Merge Tests that fail at random into another session" })
    );
    fireEvent.change(screen.getByLabelText("Merge “Tests that fail at random” into"), {
      target: { value: "a" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Merge" }));
    act(() =>
      useWorkspaceStore.getState().upsertOpenSpaceEvent({
        ...stored()!,
        sessions: stored()!.sessions.map((s) => ({ ...s, note: "Both, one after the other" })),
      })
    );
    undo(/^Merged/);
    expect(stored()!.sessions.map((s) => [s.id, s.note, s.interest])).toEqual([
      ["a", "Both, one after the other", 3],
      ["b", undefined, 8],
    ]);
    expect(toastSpy).toHaveBeenLastCalledWith("Kept what was changed on “Flaky tests” since.", {
      kind: "warning",
    });
  });

  describe("undoing a merge of sessions with notes and actions", () => {
    const action = (id: string, text: string) => ({ id, text });
    const sessions = [
      session("a", "Flaky tests", {
        interest: 3,
        notes: ["Mobile"],
        actions: [action("x", "Fix")],
      }),
      // Last in the tray, though it was proposed before the next one.
      session("c", "Docs", { order: 2 }),
      session("b", "Tests that fail at random", {
        interest: 8,
        order: 1,
        notes: ["Mondays"],
        actions: [action("y", "Log them")],
      }),
    ];
    const merged = (list = sessions) => {
      seed(event({ sessions: list }));
      renderPage();
      fireEvent.click(
        screen.getByRole("button", { name: "Merge Tests that fail at random into another session" })
      );
      fireEvent.change(screen.getByLabelText("Merge “Tests that fail at random” into"), {
        target: { value: "a" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Merge" }));
      expect(stored()!.sessions[0].notes).toEqual([...(list[0].notes ?? []), "Mondays"]);
    };

    it("keeps both sessions and explains the six-action limit conflict", () => {
      const list = sessions.map((s) => ({
        ...s,
        actions: [1, 2, 3].map((n) => action(s.id + n, "Task " + n)),
      }));
      seed(event({ sessions: list }));
      renderPage();
      fireEvent.click(
        screen.getByRole("button", { name: "Merge Tests that fail at random into another session" })
      );
      fireEvent.change(screen.getByLabelText("Merge “Tests that fail at random” into"), {
        target: { value: "a" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Merge" }));
      expect(screen.getByRole("alert")).toHaveTextContent("6 actions. One session can hold 5");
      expect(stored()?.sessions).toEqual(list);
    });

    it("puts them back as they were, in their order", () => {
      merged();
      undo(/^Merged/);
      expect(stored()!.sessions).toEqual(sessions);
    });

    it("keeps a note added since, and gives each session only its own", () => {
      merged();
      act(() =>
        useWorkspaceStore.getState().upsertOpenSpaceEvent({
          ...stored()!,
          sessions: stored()!.sessions.map((s) =>
            s.id === "a"
              ? {
                  ...s,
                  notes: [...(s.notes ?? []), "Only on CI"],
                  actions: [...(s.actions ?? []), action("z", "Ask Ops")],
                }
              : s
          ),
        })
      );
      undo(/^Merged/);
      const lists = stored()!.sessions.map((s) => [s.id, s.notes, s.actions?.map((x) => x.id)]);
      expect(lists).toEqual([
        ["a", ["Mobile", "Only on CI"], ["x", "z"]],
        ["c", undefined, undefined],
        ["b", ["Mondays"], ["y"]],
      ]);
    });

    it("does so too when the session it went into had none", () => {
      const bare = [session("a", "Flaky tests", { interest: 3 }), ...sessions.slice(1)];
      merged(bare);
      act(() =>
        useWorkspaceStore.getState().upsertOpenSpaceEvent({
          ...stored()!,
          sessions: stored()!.sessions.map((s) =>
            s.id === "a" ? { ...s, notes: [...(s.notes ?? []), "Only on CI"] } : s
          ),
        })
      );
      undo(/^Merged/);
      expect(stored()!.sessions).toEqual([{ ...bare[0], notes: ["Only on CI"] }, ...bare.slice(1)]);
    });
  });

  it("keeps the merged session's convener and detail, and Undo takes them back off", () => {
    seed(
      event({
        sessions: [
          session("a", "Flaky tests", { interest: 3 }),
          session("b", "Tests that fail at random", {
            interest: 8,
            order: 1,
            owner: "Bo",
            note: "Mobile suite only",
          }),
        ],
      })
    );
    renderPage();
    fireEvent.click(
      screen.getByRole("button", { name: "Merge Tests that fail at random into another session" })
    );
    expect(
      screen.getByText(
        "The higher Going stays. This title and its detail join the other's detail, and its convener is kept."
      )
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Merge “Tests that fail at random” into"), {
      target: { value: "a" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Merge" }));
    expect(stored()!.sessions).toEqual([
      expect.objectContaining({
        id: "a",
        owner: "Bo",
        note: "(also: Tests that fail at random: Mobile suite only)",
      }),
    ]);
    undo(/^Merged/);
    expect(stored()!.sessions.map((s) => [s.id, s.owner, s.note])).toEqual([
      ["a", undefined, undefined],
      ["b", "Bo", "Mobile suite only"],
    ]);
  });
});

describe("the agenda", () => {
  it("places a session with Move to…, refuses a full cell, and Undo puts it back", async () => {
    seed(
      event({
        sessions: [session("a", "Tests", { col: "big", row: "s1" }), session("b", "Docs")],
      })
    );
    renderPage();
    tab("Agenda");
    await screen.findByRole("button", { name: "Move to…: Docs" });
    openMenu("Move to…: Docs");
    fireEvent.click(screen.getByRole("menuitem", { name: "Big room, 10:00 (full)" }));
    expect(await screen.findByText("This cell is full.")).toBeInTheDocument();
    expect(stored()!.sessions[1].col).toBeNull();
    openMenu("Move to…: Docs");
    fireEvent.click(screen.getByRole("menuitem", { name: "Small room, 11:00" }));
    expect(stored()!.sessions[1]).toMatchObject({ col: "small", row: "s2" });
    expect(logged(OPEN_SPACE_ACTIONS.SESSION_MOVED)).toEqual([
      { action: "session_moved", payload: { eventId: "ospace_1", placed: true } },
    ]);
    expect(toastId("Moved “Docs”")).toBe("os-move-ospace_1");
    undo("Moved “Docs”");
    expect(stored()!.sessions[1]).toMatchObject({ col: null, row: null });
  });

  it("says what to look at, and shows each card's convener, Going and seats", async () => {
    seed(buildExample(new Date("2026-11-27T08:00:00.000Z")));
    renderPage();
    tab("Agenda");
    const look = await screen.findByRole("heading", { name: "To look at" });
    const list = look.parentElement!;
    expect(list).toHaveTextContent(
      "Priya convenes 2 sessions at 10:00: “Self-service test environments” and “Shared build caches”."
    );
    expect(list).toHaveTextContent("1 session isn't placed yet.");
    const card = screen
      .getByRole("button", { name: "Move to…: On call without burning out" })
      .closest("li")!;
    expect(card).toHaveTextContent("Omar");
    expect(card).toHaveTextContent("8 going");
    expect(card).toHaveTextContent("8 seats");
  });

  it("says 1 seat, not 1 seats, on a card in a one-seat space", async () => {
    seed(
      event({
        spaces: [{ id: "booth", name: "Booth", seats: 1 }],
        sessions: [session("a", "Deep work", { col: "booth", row: "s1", interest: 3 })],
      })
    );
    renderPage();
    tab("Agenda");
    const card = (await screen.findByRole("button", { name: "Move to…: Deep work" })).closest(
      "li"
    )!;
    expect(card).toHaveTextContent("1 seat, too few");
    expect(card).not.toHaveTextContent("1 seats");
  });

  it("suggests a layout, applies it with one Undo, and logs it", async () => {
    seed(
      event({
        sessions: [session("a", "Tests", { interest: 9 }), session("b", "Docs", { interest: 2 })],
      })
    );
    renderPage();
    tab("Agenda");
    fireEvent.click(await screen.findByRole("button", { name: "Suggest a layout" }));
    const preview = screen.getByRole("region", { name: "Suggested layout" });
    expect(
      within(preview)
        .getAllByRole("listitem")
        .map((li) => li.textContent)
    ).toEqual(["“Tests”: Big room, 10:00", "“Docs”: Small room, 11:00"]);
    expect(stored()!.sessions.every((s) => s.col === null)).toBe(true);
    fireEvent.click(within(preview).getByRole("button", { name: "Use this layout" }));
    expect(stored()!.sessions.map((s) => [s.col, s.row])).toEqual([
      ["big", "s1"],
      ["small", "s2"],
    ]);
    expect(logged(OPEN_SPACE_ACTIONS.LAYOUT_APPLIED)).toEqual([
      { action: "layout_applied", payload: { eventId: "ospace_1", placed: 2 } },
    ]);
    expect(toastId("Placed 2 sessions on the agenda")).toBe("os-layout-ospace_1");
    undo("Placed 2 sessions on the agenda");
    expect(stored()!.sessions.every((s) => s.col === null)).toBe(true);
  });

  it("asks for a space and a slot before there's an agenda", async () => {
    seed(event({ slots: [] }));
    renderPage();
    tab("Agenda");
    expect(
      await screen.findByText(
        "Add a space and a time slot in Set up first: the agenda is a grid of them."
      )
    ).toBeInTheDocument();
  });
});

describe("on the day", () => {
  it("shows the principles in our words with the credit, and when Now and next shows", () => {
    seed(event({ date: "2030-01-01" }));
    renderPage();
    tab("On the day");
    expect(screen.getByText(/people call this the law of two feet/)).toBeInTheDocument();
    expect(
      screen.getByText("Open Space Technology was developed by Harrison Owen.")
    ).toBeInTheDocument();
    expect(screen.getByText("Now and next shows on the day: 1 Jan 2030.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Facilitator Timers" })).toHaveAttribute(
      "href",
      "/facilitator-timers"
    );
  });

  it("follows the clock on the day", () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 4, 10, 20), toFake: ["Date"] });
    try {
      seed(
        event({
          sessions: [
            session("a", "Tests", { col: "big", row: "s1", owner: "Ana", interest: 5 }),
            session("b", "Docs", { col: "small", row: "s2" }),
          ],
        })
      );
      renderPage();
      tab("On the day");
      const now = screen.getByRole("region", { name: "Now" });
      expect(now).toHaveTextContent("Now: 10:00 (10:00–10:45)");
      expect(now).toHaveTextContent("Big room: Tests · Ana · 5 going");
      expect(screen.getByRole("region", { name: "Next" })).toHaveTextContent("Small room: Docs");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("the proceedings", () => {
  const withNotes = () =>
    event({
      sessions: [
        session("a", "Tests", {
          col: "big",
          row: "s1",
          interest: 5,
          notes: ["They block merges."],
          actions: [{ id: "act1", text: "Quarantine the flakiest", owner: "Ana" }],
        }),
      ],
    });

  it("adds a note and an action, deletes one with Undo, and logs the notes", async () => {
    seed(event({ sessions: [session("a", "Tests", { col: "big", row: "s1" })] }));
    renderPage();
    tab("Proceedings");
    fireEvent.change(await screen.findByRole("textbox", { name: "Note: Tests" }), {
      target: { value: "They block merges." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add note: Tests" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Action: Tests" }), {
      target: { value: "Quarantine them" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add action: Tests" }));
    expect(stored()!.sessions[0]).toMatchObject({
      notes: ["They block merges."],
      actions: [{ text: "Quarantine them" }],
    });
    expect(logged(OPEN_SPACE_ACTIONS.NOTES_ADDED)).toEqual([
      { action: "notes_added", payload: { eventId: "ospace_1", count: 1 } },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Delete note 1 of Tests" }));
    expect(stored()!.sessions[0].notes).toBeUndefined();
    undo("Deleted a note from “Tests”");
    expect(stored()!.sessions[0].notes).toEqual(["They block merges."]);
  });

  it("sends an action to Retro Actions with a live link back, and logs the route", async () => {
    seed(withNotes());
    renderPage();
    tab("Proceedings");
    openMenu("Send to… Quarantine the flakiest");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Retro action" }));
    const action = stored()!.sessions[0].actions![0];
    expect(action.sentTo).toEqual([
      { route: "retro-action", targetId: expect.any(String), at: expect.any(String) },
    ]);
    const card = (ws().retroBoards ?? [])
      .flatMap((b) => b.cards)
      .find((c) => c.id === action.sentTo![0].targetId);
    expect(card?.sourceRef).toEqual({ tool: "open-space", id: "act1", doc: "ospace_1" });
    expect(logged(OPEN_SPACE_ACTIONS.ACTION_SENT)).toEqual([
      { action: "action_sent", payload: { eventId: "ospace_1", route: "retro-action" } },
    ]);
    openMenu("Send to… Quarantine the flakiest (sent)");
    expect(
      await screen.findByRole("menuitem", { name: /Retro action\s*Sent · Open/ })
    ).toBeInTheDocument();
  });

  it("never sends the example's actions, and says why once", async () => {
    seed(buildExample(new Date("2026-11-27T08:00:00.000Z")));
    renderPage();
    tab("Proceedings");
    const sends = await screen.findAllByRole("button", { name: /^Send to…/ });
    expect(sends.length).toBe(2);
    for (const b of sends) expect(b).toBeDisabled();
    expect(screen.getAllByText("Example actions can't be sent.")).toHaveLength(1);
  });

  it("drafts without AI, keeps the summary with Undo, and logs where it came from", async () => {
    seed(withNotes());
    renderPage();
    tab("Proceedings");
    // AI is off for this visitor: the line about what it sends doesn't show.
    expect(screen.queryByText(OPEN_SPACE_AI_SENDS)).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "Draft without AI" }));
    const keep = await screen.findByRole("button", { name: "Keep: Summary" });
    fireEvent.click(keep);
    expect(stored()!.proceedings).toBe("1 session ran. The most wanted was “Tests”.");
    expect(logged(OPEN_SPACE_ACTIONS.PROCEEDINGS_ACCEPTED)).toEqual([
      { action: "proceedings_accepted", payload: { eventId: "ospace_1", source: "fallback" } },
    ]);
    expect(toastId("Kept the summary")).toBe("os-summary-ospace_1");
    undo("Kept the summary");
    expect(stored()!.proceedings).toBeUndefined();
  });

  it("leaves a summary written over since alone when Keep is undone", async () => {
    seed(withNotes());
    renderPage();
    tab("Proceedings");
    fireEvent.click(await screen.findByRole("button", { name: "Draft without AI" }));
    fireEvent.click(await screen.findByRole("button", { name: "Keep: Summary" }));
    act(() =>
      useWorkspaceStore
        .getState()
        .upsertOpenSpaceEvent({ ...stored()!, proceedings: "One session, well worth it." })
    );
    undo("Kept the summary");
    expect(stored()!.proceedings).toBe("One session, well worth it.");
    expect(toastSpy).toHaveBeenLastCalledWith("Not undone: the summary changed again since.", {
      kind: "warning",
    });
  });

  it("says nothing on Undo of Keep when the summary was emptied again by hand", async () => {
    seed(withNotes());
    renderPage();
    tab("Proceedings");
    fireEvent.click(await screen.findByRole("button", { name: "Draft without AI" }));
    fireEvent.click(await screen.findByRole("button", { name: "Keep: Summary" }));
    act(() => {
      const { proceedings: _text, ...rest } = stored()!;
      void _text;
      useWorkspaceStore.getState().upsertOpenSpaceEvent(rest);
    });
    undo("Kept the summary");
    expect(stored()!.proceedings).toBeUndefined();
    expect(toastSpy).not.toHaveBeenCalledWith(expect.stringMatching(/^Not undone/), {
      kind: "warning",
    });
  });

  it("asks for notes before drafting", async () => {
    seed(event({ sessions: [session("a", "Tests", { col: "big", row: "s1" })] }));
    renderPage();
    tab("Proceedings");
    const ask = await screen.findByRole("button", { name: "Draft without AI" });
    expect(ask).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("Add notes to a session first.")).toBeInTheDocument();
  });
});

describe("closing, the export and the live board's place", () => {
  it("closes the event with a cheer in the same tick, and reopens it", () => {
    // Placed, so Close the event has nothing to ask about (T161).
    seed(event({ sessions: [session("a", "Tests", { col: "big", row: "s1" })] }));
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Close the event" }));
    expect(stored()!.status).toBe("closed");
    expect(logged(OPEN_SPACE_ACTIONS.EVENT_CLOSED)).toEqual([
      { action: "event_closed", payload: { eventId: "ospace_1", sessions: 1 } },
    ]);
    expect(cheers).toEqual([["open-space", "milestone"]]);
    fireEvent.click(screen.getByRole("button", { name: "Reopen" }));
    expect(stored()!.status).toBe("open");
    expect(stored()!.closedAt).toBeUndefined();
  });

  // T161: Close the event went through in one click with a session still off the agenda.
  it("asks before closing while sessions aren't on the agenda, naming them", async () => {
    seed(
      event({
        sessions: [session("a", "Tests"), session("b", "Flaky builds", { col: "big", row: "s1" })],
      })
    );
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Close the event" }));
    const dialog = await screen.findByRole("alertdialog", { name: "Close the event?" });
    expect(dialog).toHaveTextContent(
      "1 session isn't on the agenda yet: “Tests”. Closing leaves it unplaced; Reopen to place it later."
    );
    expect(stored()!.status).toBe("open");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(stored()!.status).toBe("open");
    expect(logged(OPEN_SPACE_ACTIONS.EVENT_CLOSED)).toEqual([]);
    // Focus goes back to Close the event, not to the page (review).
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Close the event" })).toHaveFocus()
    );

    fireEvent.click(screen.getByRole("button", { name: "Close the event" }));
    const again = await screen.findByRole("alertdialog", { name: "Close the event?" });
    fireEvent.click(within(again).getByRole("button", { name: "Close the event" }));
    expect(stored()!.status).toBe("closed");
    expect(logged(OPEN_SPACE_ACTIONS.EVENT_CLOSED)).toHaveLength(1);
    // Close the event is gone once closed: focus lands on the event's title.
    await waitFor(() =>
      expect(screen.getByText("Guild day", { selector: "span[tabindex='-1']" })).toHaveFocus()
    );
  });

  it("exports the event shown as Markdown under its own name", () => {
    seed(event());
    renderPage();
    expect(exported.filename).toBe("open-space-guild-day");
    expect(exported.markdown).toContain("# Guild day");
    expect(slugOf("!!")).toBe("event");
  });

  it("keeps the board's event shown when another arrives, and says it waits", async () => {
    seed(event());
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Open a live board" }));
    fireEvent.click(await screen.findByRole("button", { name: "Go live" }));
    act(() => {
      ws().upsertOpenSpaceEvent(
        event({ id: "other", title: "Another day", createdAt: "2026-12-01T09:00:00.000Z" })
      );
    });
    expect(shown()).toBe("Guild day");
    expect(
      screen.getByText("A new event was added. Open it when the board is closed.")
    ).toBeInTheDocument();
    // Switching tabs keeps the board: it stays mounted.
    tab("Agenda");
    tab("Marketplace");
    expect(board.mounts).toEqual(["ospace_1"]);
    expect(screen.getByTestId("board")).toHaveTextContent("0 posts on the board");
  });

  it("asks before showing another event while live, and ends the board first", async () => {
    seed(
      event({ id: "old", title: "Spring day", createdAt: "2026-03-01T09:00:00.000Z" }),
      event({ id: "new", title: "Autumn day", createdAt: "2026-10-01T09:00:00.000Z" })
    );
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Open a live board" }));
    fireEvent.click(await screen.findByRole("button", { name: "Go live" }));
    fireEvent.click(screen.getByRole("button", { name: "Post" }));
    fireEvent.click(screen.getByRole("button", { name: /^Spring day/ }));
    const dialog = screen.getByRole("dialog", { name: "End the live board?" });
    expect(dialog).toHaveTextContent(
      "Showing another open space ends the live board for everyone on it. Phones will see that the host ended it. Posts not added to the marketplace yet will be lost."
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep the board" }));
    expect(shown()).toBe("Autumn day");
    fireEvent.click(screen.getByRole("button", { name: /^Spring day/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "End it and switch" }));
    });
    await waitFor(() => expect(shown()).toBe("Spring day"));
    expect(board.ended).toEqual(["new"]);
  });

  it("asks before deleting the board's event, never before another", async () => {
    seed(
      event({ id: "old", title: "Spring day", createdAt: "2026-03-01T09:00:00.000Z" }),
      event({ id: "new", title: "Autumn day", createdAt: "2026-10-01T09:00:00.000Z" })
    );
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Open a live board" }));
    fireEvent.click(await screen.findByRole("button", { name: "Go live" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete “Spring day”" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(ws().openSpaceEvents!.map((e) => e.id)).toEqual(["new"]);
    fireEvent.click(screen.getByRole("button", { name: "Delete “Autumn day”" }));
    expect(screen.getByRole("dialog", { name: "End the live board?" })).toHaveTextContent(
      "Deleting this open space ends the live board"
    );
  });

  it("ends the board, then deletes its event without keeping its copy shown", async () => {
    seed(
      event({ id: "old", title: "Spring day", createdAt: "2026-03-01T09:00:00.000Z" }),
      event({ id: "new", title: "Autumn day", createdAt: "2026-10-01T09:00:00.000Z" })
    );
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Open a live board" }));
    fireEvent.click(await screen.findByRole("button", { name: "Go live" }));
    fireEvent.click(screen.getByRole("button", { name: "Post" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete “Autumn day”" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "End it and delete" }));
    });
    await waitFor(() => expect(shown()).toBe("Spring day"));
    expect(board.ended).toEqual(["new"]);
    expect(ws().openSpaceEvents!.map((e) => e.id)).toEqual(["old"]);
    expect(screen.queryByText(/This open space was deleted/)).toBeNull();
  });

  it("keeps the board mounted when its event goes from the store, and Put it back restores it", async () => {
    seed(event());
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Open a live board" }));
    fireEvent.click(await screen.findByRole("button", { name: "Go live" }));
    fireEvent.click(screen.getByRole("button", { name: "Post" }));
    // Amr's delete, or a sync from another device, takes the only event away.
    act(() => {
      ws().removeOpenSpaceEvent("ospace_1");
    });
    expect(shown()).toBe("Guild day");
    expect(screen.getByTestId("board")).toHaveTextContent("1 posts on the board");
    expect(board.mounts).toEqual(["ospace_1"]);
    expect(board.ended).toEqual([]);
    expect(
      screen.queryByText("No open space yet. Start one below, or load an example.")
    ).toBeNull();
    expect(
      screen.getByText(
        "This open space was deleted, so the board's posts can't be added to it. Press Put it back to keep it, or end the board to move on."
      )
    ).toHaveAttribute("role", "status");
    fireEvent.click(screen.getByRole("button", { name: "Put it back" }));
    expect(stored()?.title).toBe("Guild day");
    expect(screen.queryByText(/This open space was deleted/)).toBeNull();
    expect(board.mounts).toEqual(["ospace_1"]);
    expect(screen.getByTestId("board")).toHaveTextContent("1 posts on the board");
  });

  it("offers no live board on the example", () => {
    seed(buildExample(new Date("2026-11-27T08:00:00.000Z")));
    renderPage();
    expect(
      screen.getByText("Start your own open space to open a live board: the example keeps nothing.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open a live board" })).toBeNull();
  });
});

describe("phone layout", () => {
  const dir = path.resolve(__dirname, "../../src/app/(tools)/open-space");
  const files = readdirSync(dir).filter((f) => f.endsWith(".tsx"));

  it("gives no row a fixed width wider than a phone", () => {
    for (const f of files) {
      const src = readFileSync(path.join(dir, f), "utf8");
      expect(src, f).not.toMatch(/\b(?:min-)?w-\[(?:3[8-9]\d|[4-9]\d\d)px\]/);
      expect(src, f).not.toMatch(/\bw-(?:96|\[2[4-9]rem\])/);
      expect(src, f).not.toMatch(/\bmin-h-screen\b(?!-dvh)/);
    }
  });

  it("lets every grid hold its text: grid columns are minmax(0,…)", () => {
    for (const f of files) {
      const src = readFileSync(path.join(dir, f), "utf8");
      for (const m of Array.from(src.matchAll(/grid-cols-\[([^\]]+)\]/g))) {
        expect(m[1], f).toMatch(/^minmax\(0,/);
      }
    }
  });
});
