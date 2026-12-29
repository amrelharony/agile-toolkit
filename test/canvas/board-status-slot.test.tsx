/**
 * The board's status slot on a compact board (mobile-first Canvas PR 7):
 * one line saying what the board is doing, with the one button that ends
 * it. pick-status.test covers which status shows; this covers the slot on
 * the board: what it says, and what its buttons do. And a board note
 * there (lib/board-note, canvas round 2), on a desktop board and a phone's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { stickyFixture, timerFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));
vi.mock("@/lib/celebrate/chime", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/celebrate/chime")>()),
  timesUp: vi.fn(),
}));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import {
  BoardStatusSlot,
  STATUS_SLOT_COMPACT,
} from "@/app/(tools)/canvas/components/board-status-slot";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import {
  SELECT_MORE_ANNOUNCEMENT,
  SESSION_TIMER_ADD_NAME,
  pickStatus,
  type DotVoteStatusInput,
  type PrivateWritingStatusInput,
} from "@/app/(tools)/canvas/lib/pick-status";
import { startBoardTimer } from "@/app/(tools)/canvas/hooks/use-session-timer";
import { closeBoardSession } from "@/lib/whiteboard/session-store";
import { newConnector } from "@/app/(tools)/canvas/lib/connector-pick";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";
import { describeSelection } from "@/lib/whiteboard/search";
import type { VoiceInput } from "@/app/(tools)/canvas/hooks/use-voice-input";
import {
  NOTE_ACTION_MS,
  NOTE_MS,
  dismissBoardNote,
  getBoardNote,
  NOTE_LINE_CHARS,
  noteLines,
  sayBoardNote,
  type BoardNoteAction,
} from "@/app/(tools)/canvas/lib/board-note";
import {
  LIVE_LOCK_NOTE,
  LIVE_MAP_CARD_NOTE,
  LIVE_NOT_PLANNED_NOTE,
  LIVE_OFF_BOARD_NOTE,
  closedSprintNote,
  keptLiveNote,
} from "@/app/(tools)/canvas/lib/live-boards";
import { CROP_UNREADABLE_NOTE } from "@/app/(tools)/canvas/components/image-cropper";
import { NO_FRAMES_NOTE } from "@/app/(tools)/canvas/hooks/use-board-export";
import { STORY_TITLE_KEPT_NOTE } from "@/app/(tools)/canvas/lib/live-card-writer";
import {
  LOCKED_HINT_NOTE,
  keptLockedNote,
  leftOutLockedNote,
} from "@/app/(tools)/canvas/lib/locked-background";
import { STYLE_COPIED_NOTE } from "@/app/(tools)/canvas/lib/style-clip";
import { TABLE_COLUMNS_FULL_NOTE, TABLE_ROWS_FULL_NOTE } from "@/app/(tools)/canvas/lib/table-edit";
import { NEW_ROUND_TOO_SOON_NOTE } from "@/app/(tools)/canvas/hooks/use-new-round-guard";
import {
  END_VOTE_FIRST_NOTE,
  HIDDEN_COPY_NOTE,
  HIDDEN_EDIT_NOTE,
  WROTE_FIRST_NOTE,
} from "@/app/(tools)/canvas/hooks/use-private-writing";
import { DOCK_EDGE_REM } from "@/app/(tools)/canvas/lib/thumb-dock-layout";
import { undoStepText } from "@/app/(tools)/canvas/hooks/use-undo-feedback";
import { TIMER_FINISHED, timerRemaining } from "@/app/(tools)/canvas/lib/timer-clock";
import type { WhiteboardTimer } from "@/lib/stores/workspace-types";

const BOARD = "board-1";
const a = stickyFixture({ id: "a", boardId: BOARD, x: 100, y: 100, w: 100, h: 100, z: 1 });
const b = stickyFixture({ id: "b", boardId: BOARD, x: 300, y: 100, w: 100, h: 100, z: 2 });

let restoreLayout: () => void;

/** The page's dictation, with the mic open. */
function openMic(): VoiceInput {
  const state = { connecting: false, listening: true, liveText: "", interim: "", error: null };
  return {
    supported: true,
    readOnly: false,
    start: vi.fn(),
    stop: vi.fn(),
    dismissError: vi.fn(),
    subscribe: () => () => {},
    getState: () => state,
  } as unknown as VoiceInput;
}

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  localStorage.clear();
  // A compact board (use-compact-board's development override).
  localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
  useBoardChromeStore.setState({ selectMore: false });
  useWorkspaceStore.setState({ whiteboardObjects: [a, b] });
  useCanvasStore.setState({
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    snapToGrid: false,
    snapToObjects: false,
    drag: null,
    marquee: null,
    tagFilter: [],
    presentationFrameIndex: null,
    reconnecting: null,
    pendingConnectorFromId: null,
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  restoreLayout();
});

const board = () => screen.getByRole("application");
const slot = () => screen.queryByTestId("board-status-slot");
const liveRegion = () => board().querySelector('[role="status"]') as HTMLElement;
const stickyEl = (i: number) =>
  document.querySelectorAll('[data-canvas-object-kind="sticky"]')[i] as HTMLElement;
function tap(el: Element, x: number, y: number) {
  fireEvent(el, pointerAt("pointerdown", "touch", x, y));
  fireEvent(board(), pointerAt("pointerup", "touch", x, y));
}

/** Both stickies selected: one alone has no line of its own. */
const pickBoth = () => act(() => useCanvasStore.setState({ selection: ["a", "b"] }));

describe("the status slot on a compact board", () => {
  it("stays inside the board on touch, however long it gets", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("connector"));
    const el = slot()!;
    expect(el).toHaveTextContent("Tap the first object");
    const classes = el.className.split(/\s+/);
    // On touch it starts past the tool rail and ends 0.75rem (right-3) from
    // the board's right edge...
    const left = classes.find((c) => c.startsWith("pointer-coarse:left-["));
    expect(left).toBe("pointer-coarse:left-[4.5rem]");
    expect(classes).toContain("pointer-coarse:right-3");
    // ...but its width is its text's (w-max), which outranks `right`: its
    // cap takes the start off too, so the button can't run off the board.
    expect(classes).toContain("w-max");
    expect(classes).toContain("pointer-coarse:max-w-[calc(100%-5.25rem)]");
    // Its text truncates first; the 44 px button never shrinks.
    const [text, button] = Array.from(el.children) as HTMLElement[];
    expect(text).toHaveClass("min-w-0", "truncate");
    expect(button).toHaveClass("shrink-0", "min-h-11", "min-w-11");
  });

  it("stands over the dock, as wide as its row", () => {
    // Mobile-first Canvas PR 8: no tool rail to clear; the stage measures
    // the room the row takes (--board-dock-room) and publishes its box.
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("connector"));
    const el = slot()!;
    expect(el).toHaveClass(...STATUS_SLOT_COMPACT.split(" "));
    expect(STATUS_SLOT_COMPACT).toContain(
      "compact-board:!bottom-[calc(var(--board-dock-room,4.125rem)+0.5rem)]"
    );
    expect(STATUS_SLOT_COMPACT).toContain("compact-board:!left-[var(--board-row-left,0.5rem)]");
    // Every class there is compact-only and important (the touch and
    // width placements set the same properties).
    for (const c of STATUS_SLOT_COMPACT.split(" "))
      expect(c.startsWith("compact-board:!")).toBe(true);
    // Fits keep above it, and the toasts go over it.
    expect(el).toHaveAttribute("data-board-chrome", "bottom");
  });

  it("says Select more's instruction once, then lets the selection speak", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useBoardChromeStore.getState().setSelectMore(true));
    expect(liveRegion()).toHaveTextContent(SELECT_MORE_ANNOUNCEMENT);
    tap(stickyEl(0), 150, 150);
    expect(slot()).toHaveTextContent("Selecting more · 1");
    // The count changed, the instruction didn't: what was added is heard.
    expect(liveRegion()).toHaveTextContent(describeSelection([a]));
    tap(stickyEl(1), 350, 150);
    expect(slot()).toHaveTextContent("Selecting more · 2");
    expect(liveRegion()).toHaveTextContent(describeSelection([a, b]));
  });

  it("says a status again when it comes back after it went", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("rect"));
    expect(liveRegion()).toHaveTextContent("Rectangle on");
    fireEvent.click(within(slot()!).getByRole("button", { name: "Done, put Rectangle away" }));
    // Its words go with it (not back to the selection's, which hasn't
    // changed)...
    expect(liveRegion()).toHaveTextContent(/^$/);
    // ...so the same words coming back are a change the region speaks.
    act(() => useCanvasStore.getState().setTool("rect"));
    expect(liveRegion()).toHaveTextContent("Rectangle on");
  });

  it("says a status again when it gave way to the selection's count and comes back", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    tap(stickyEl(0), 150, 150);
    act(() => useBoardChromeStore.getState().setSelectMore(true));
    expect(liveRegion()).toHaveTextContent(SELECT_MORE_ANNOUNCEMENT);
    // Done: one object has nothing in the slot, so the instruction's words
    // stay in the region.
    act(() => useBoardChromeStore.getState().setSelectMore(false));
    const before = liveRegion().textContent;
    act(() => useBoardChromeStore.getState().setSelectMore(true));
    // The same words (a no-break space at their end, unheard), but the
    // region changed, so it's heard again.
    expect(liveRegion().textContent!.replace(/\u00a0$/, "")).toBe(SELECT_MORE_ANNOUNCEMENT);
    expect(liveRegion().textContent).not.toBe(before);
    // And a third time, back to the bare words: still a change.
    act(() => useBoardChromeStore.getState().setSelectMore(false));
    const second = liveRegion().textContent;
    act(() => useBoardChromeStore.getState().setSelectMore(true));
    expect(liveRegion().textContent).toBe(SELECT_MORE_ANNOUNCEMENT);
    expect(liveRegion().textContent).not.toBe(second);
  });

  it("says nothing new as the edit bar gives the slot back with its status still standing", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useBoardChromeStore.getState().setSelectMore(true));
    const said = liveRegion().textContent;
    expect(said).toBe(SELECT_MORE_ANNOUNCEMENT);
    // Editing a sticky's text: the edit bar takes the slot's place.
    act(() => useCanvasStore.setState({ editingObjectId: "a" }));
    expect(slot()).toBeNull();
    // Done: the slot is back, Select more still on, and the region as it
    // was, so a screen reader doesn't repeat the instruction.
    act(() => useCanvasStore.setState({ editingObjectId: null }));
    expect(slot()).toHaveTextContent("Selecting more");
    expect(liveRegion().textContent).toBe(said);
  });

  it("says a status that comes back while the edit bar has the slot", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.setState({ tagFilter: ["Ideas"] }));
    const first = liveRegion().textContent;
    expect(first).toBe("Filtered by Ideas");
    // Stickies selected, then one edited: the edit bar takes the slot's place.
    act(() => useCanvasStore.setState({ selection: ["a", "b"] }));
    expect(slot()).toHaveTextContent("2 selected");
    act(() => useCanvasStore.setState({ editingObjectId: "a" }));
    expect(slot()).toBeNull();
    // A tap on bare board ends the selection before the edit ends: the
    // filter is back, and heard, though the slot isn't.
    act(() => useCanvasStore.setState({ selection: [] }));
    const back = liveRegion().textContent;
    expect(back).not.toBe(first);
    expect(back).toContain("Filtered by Ideas");
    // The edit ends and the slot returns with it: nothing more is said.
    act(() => useCanvasStore.setState({ editingObjectId: null }));
    expect(slot()).toHaveTextContent("Filtered by Ideas");
    expect(liveRegion().textContent).toBe(back);
  });

  it("keeps off the slides while presenting, but for an open mic", () => {
    const { rerender } = render(<WhiteboardCanvas boardId={BOARD} />);
    pickBoth();
    expect(slot()).toHaveTextContent("2 selected");
    act(() => useCanvasStore.getState().setPresentationFrameIndex(0));
    expect(slot()).toBeNull();
    // An open mic still shows: nothing else does on a compact board.
    rerender(<WhiteboardCanvas boardId={BOARD} voice={openMic()} />);
    expect(slot()).toHaveTextContent("Listening");
    act(() => useCanvasStore.getState().setPresentationFrameIndex(null));
    rerender(<WhiteboardCanvas boardId={BOARD} />);
    expect(slot()).toHaveTextContent("2 selected");
  });
});

describe("the status slot's button", () => {
  const press = (name: string) => fireEvent.click(within(slot()!).getByRole("button", { name }));

  it("Done clears the selection", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    pickBoth();
    expect(slot()).toHaveTextContent("2 selected");
    press("Done, clear the selection");
    expect(useCanvasStore.getState().selection).toEqual([]);
    expect(slot()).toBeNull();
  });

  it("Done puts an armed tool away", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("rect"));
    expect(slot()).toHaveTextContent("Rectangle on");
    press("Done, put Rectangle away");
    expect(useCanvasStore.getState().tool).toBe("select");
    expect(slot()).toBeNull();
  });

  it("leaves a tool with its colours over the dock to them", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    for (const tool of ["freehand", "sticky", "eraser"] as const) {
      act(() => useCanvasStore.getState().setTool(tool));
      expect(slot()).toBeNull();
    }
  });

  it("isn't there for one object, which its selection bar already says", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    tap(stickyEl(0), 150, 150);
    expect(useCanvasStore.getState().selection).toEqual(["a"]);
    expect(slot()).toBeNull();
  });

  it("says when Pan is on, and Done puts it away", () => {
    // Picked from a compact board's Tools sheet, Pan makes a tap pan, not
    // select: the slot says why, and how out.
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("hand"));
    expect(slot()).toHaveTextContent("Pan on");
    press("Done, put Pan away");
    expect(useCanvasStore.getState().tool).toBe("select");
    expect(slot()).toBeNull();
  });

  it("Cancel ends the connector", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("connector"));
    press("Cancel the connector");
    expect(useCanvasStore.getState().tool).toBe("select");
    expect(slot()).toBeNull();
  });

  it("with a source picked, Cancel drops it and the tool stays on", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("connector"));
    act(() => useCanvasStore.getState().setPendingConnectorFromId("a"));
    expect(slot()).toHaveTextContent("Tap a second object");
    press("Cancel the connector");
    expect(useCanvasStore.getState().pendingConnectorFromId).toBeNull();
    expect(useCanvasStore.getState().tool).toBe("connector");
    expect(slot()).toHaveTextContent("Tap the first object");
  });

  it("Cancel ends a Reconnect", () => {
    // A Reconnect waits on a connector that's on the board.
    useWorkspaceStore.setState({
      whiteboardObjects: [
        a,
        b,
        newConnector({ id: "c1", boardId: BOARD, fromId: "a", toId: "b", z: 3 }),
      ],
    });
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setReconnecting({ connectorId: "c1", end: "to" }));
    expect(slot()).toHaveTextContent("Tap the new end object");
    press("Cancel the reconnect");
    expect(useCanvasStore.getState().reconnecting).toBeNull();
    expect(slot()).toBeNull();
  });

  it("Clear takes the tag filter off", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTagFilter(["risk"]));
    expect(slot()).toHaveTextContent("Filtered by risk");
    press("Clear the tag filter");
    expect(useCanvasStore.getState().tagFilter).toEqual([]);
    expect(slot()).toBeNull();
  });

  it("+1m gives a timer whose time is up a minute more, for ten seconds after", () => {
    // Running, with time left; then saved finished, as a peer's board does.
    const t = timerFixture({
      id: "t1",
      boardId: BOARD,
      x: 500,
      y: 300,
      w: 140,
      h: 100,
      z: 3,
      label: "Retro",
      running: true,
      startedAt: Date.now() - 100_000,
    });
    useWorkspaceStore.setState({ whiteboardObjects: [a, b, t] });
    render(<WhiteboardCanvas boardId={BOARD} />);
    expect(slot()).toBeNull();
    const live = () =>
      useWorkspaceStore.getState().whiteboardObjects!.find((o) => o.id === "t1") as WhiteboardTimer;
    act(() =>
      useWorkspaceStore
        .getState()
        .upsertWhiteboardObject({ ...live(), ...TIMER_FINISHED, version: live().version + 1 })
    );
    // On a compact board it stands where every status does: over the
    // dock's row.
    expect(slot()).toHaveTextContent("Time's up · Retro");
    expect(slot()).toHaveAttribute("data-status", "timesUp");
    expect(slot()).toHaveClass(...STATUS_SLOT_COMPACT.split(" "));
    expect(liveRegion()).toHaveTextContent("Time's up: Retro");
    press("+1m, add a minute");
    expect(live().running).toBe(true);
    expect(Math.round(timerRemaining(live(), Date.now()))).toBe(60);
    expect(slot()).toBeNull();
  });

  it("+1m gives the session timer a minute in its last, counting down in the slot (PR 14)", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      render(<WhiteboardCanvas boardId={BOARD} />);
      act(() => void startBoardTimer(61_000, "Retro"));
      expect(slot()).toBeNull();
      act(() => void vi.advanceTimersByTime(2_000));
      expect(slot()).toHaveAttribute("data-status", "sessionTimer");
      expect(slot()).toHaveClass(...STATUS_SLOT_COMPACT.split(" "));
      expect(slot()).toHaveTextContent("0:59");
      expect(liveRegion()).toHaveTextContent("Under a minute left on the session timer");
      // The slot ticks the seconds; the board doesn't re-render for them.
      act(() => void vi.advanceTimersByTime(9_001));
      expect(slot()).toHaveTextContent("0:50");
      // A selection waits under it, then has the slot back.
      pickBoth();
      expect(slot()).toHaveAttribute("data-status", "sessionTimer");
      press(SESSION_TIMER_ADD_NAME);
      expect(slot()).toHaveTextContent("2 selected");
    } finally {
      vi.useRealTimers();
      closeBoardSession(BOARD);
    }
  });

  it("Stop closes the mic", () => {
    const voice = openMic();
    render(<WhiteboardCanvas boardId={BOARD} voice={voice} />);
    expect(slot()).toHaveTextContent("Listening");
    press("Stop voice input");
    expect(voice.stop).toHaveBeenCalledTimes(1);
  });
});

describe("on a tablet (a touch screen, not compact)", () => {
  // (pointer: coarse) matches, and nothing else: the compact board's
  // media (which ask for a coarse pointer *and* a low height) don't.
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          matches: query === "(pointer: coarse)",
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
          addListener: () => {},
          removeListener: () => {},
        }) as unknown as MediaQueryList
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("the connector's prompt says tap, with a 44 px Cancel; the banner keeps off touch", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("connector"));
    expect(slot()).toHaveTextContent("Tap the first object");
    // The banner (click, Esc, no button) is for a mouse only, and gives
    // way to the slot in its place.
    expect(screen.queryByTestId("connector-banner")).toBeNull();
    tap(stickyEl(0), 150, 150);
    expect(slot()).toHaveTextContent("Tap a second object");
    const cancel = within(slot()!).getByRole("button", { name: "Cancel the connector" });
    expect(cancel).toHaveClass("min-h-11", "min-w-11");
    fireEvent.click(cancel);
    expect(useCanvasStore.getState().pendingConnectorFromId).toBeNull();
    expect(useCanvasStore.getState().tool).toBe("connector");
  });
});

describe("a board note in the status slot (canvas round 2)", () => {
  const realW = window.innerWidth;
  const realH = window.innerHeight;
  afterEach(() => {
    window.innerWidth = realW;
    window.innerHeight = realH;
  });
  function viewport(w: number, h: number) {
    window.innerWidth = w;
    window.innerHeight = h;
  }
  /** Says `text` and lets the task end, as a press on the board does. */
  async function say(text: string, action?: BoardNoteAction) {
    await act(async () => {
      sayBoardNote(text, action);
      await Promise.resolve();
    });
  }
  const tidyInstead = (onClick: () => void): BoardNoteAction => ({
    label: "Tidy up instead",
    name: "Tidy up instead",
    onClick,
  });

  it("shows on a 1440x900 desktop board, its words wrapping to two lines, not cut", async () => {
    localStorage.clear();
    viewport(1440, 900);
    render(<WhiteboardCanvas boardId={BOARD} />);
    expect(slot()).toBeNull();
    await say("Nothing to tidy: locked objects stay put");
    const el = slot()!;
    expect(el).toHaveAttribute("data-status", "note");
    expect(el).toHaveTextContent("Nothing to tidy: locked objects stay put");
    // Bottom-centre with a mouse, where Select more's pill was.
    expect(el).toHaveClass("left-1/2", "-translate-x-1/2", "flex-wrap");
    const [text, button] = Array.from(el.children) as HTMLElement[];
    expect(text).toHaveClass("line-clamp-2", "break-words", "min-w-0");
    expect(text).not.toHaveClass("truncate");
    // Its room above and below is margin (my-1.5 keeps the 44 px row): the
    // clamp clips at the padding box, where a third line would peek out.
    expect(text).toHaveClass("my-1.5");
    expect(text.className).not.toMatch(/\bp[ybt]-/);
    // The 44 px button never shrinks.
    expect(button).toHaveClass("min-h-11", "min-w-11", "shrink-0");
    expect(liveRegion()).toHaveTextContent("Nothing to tidy: locked objects stay put");
    fireEvent.click(within(el).getByRole("button", { name: "OK, dismiss the note" }));
    expect(slot()).toBeNull();
    expect(getBoardNote()).toBeNull();
  });

  it("shows on a 375x812 compact board over its dock; its action runs", async () => {
    viewport(375, 812);
    render(<WhiteboardCanvas boardId={BOARD} />);
    const tidy = vi.fn();
    await say("No room to space these out: they overlap", tidyInstead(tidy));
    const el = slot()!;
    expect(el).toHaveTextContent("No room to space these out: they overlap");
    // The row's box, the board's width.
    expect(el).toHaveClass(...STATUS_SLOT_COMPACT.split(" "));
    expect(el.children[0]).toHaveClass("line-clamp-2");
    expect(el.children[0]).not.toHaveClass("truncate");
    // The button goes under the words where they can't share a line.
    expect(el.children[1]).toHaveClass("ml-auto", "min-h-11");
    fireEvent.click(within(el).getByRole("button", { name: "Tidy up instead" }));
    expect(tidy).toHaveBeenCalledTimes(1);
    expect(slot()).toBeNull();
  });

  it("keeps the note its action says in its place", async () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    await say(
      "No room to space these across",
      tidyInstead(() => sayBoardNote("Already tidy"))
    );
    await act(async () => {
      fireEvent.click(within(slot()!).getByRole("button", { name: "Tidy up instead" }));
      await Promise.resolve();
    });
    expect(slot()).toHaveTextContent("Already tidy");
  });

  it("takes the selection's place for a moment, then gives it back", async () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    pickBoth();
    expect(slot()).toHaveTextContent("2 selected");
    await say("Already tidy");
    expect(slot()).toHaveTextContent("Already tidy");
    fireEvent.click(within(slot()!).getByRole("button", { name: "OK, dismiss the note" }));
    expect(slot()).toHaveTextContent("2 selected");
  });

  it("says the same words again as a new note: Tidy pressed twice is heard twice", async () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    await say("Already tidy");
    const first = liveRegion().textContent;
    expect(first).toBe("Already tidy");
    await say("Already tidy");
    expect(slot()).toHaveTextContent("Already tidy");
    // The same words (a no-break space comes or goes at their end,
    // unheard), but the region changed, so a screen reader says them.
    expect(liveRegion().textContent!.replace(/\u00a0$/, "")).toBe("Already tidy");
    expect(liveRegion().textContent).not.toBe(first);
  });

  it("says a note that a more pressing status keeps out of the slot", async () => {
    // On a phone the connector stays armed after a connection: its prompt
    // has the slot, and an undo's note waits behind it, but is heard.
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setTool("connector"));
    expect(slot()).toHaveTextContent("Tap the first object");
    await say("Undone: added a connector");
    expect(slot()).toHaveAttribute("data-status", "connector");
    expect(liveRegion()).toHaveTextContent("Undone: added a connector");
  });

  it("stays while the pointer is on it, and runs out once it leaves", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      render(<WhiteboardCanvas boardId={BOARD} />);
      await say(
        "No room to space these down",
        tidyInstead(() => {})
      );
      // Reaching for Tidy up instead: it never goes from under the pointer.
      fireEvent.pointerEnter(slot()!);
      act(() => vi.advanceTimersByTime(NOTE_ACTION_MS * 2));
      expect(slot()).toHaveTextContent("No room to space these down");
      fireEvent.pointerLeave(slot()!);
      act(() => vi.advanceTimersByTime(NOTE_ACTION_MS));
      expect(slot()).toBeNull();
      expect(getBoardNote()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("stays while its button has focus; a status taking its place hands focus to the board", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      render(<WhiteboardCanvas boardId={BOARD} />);
      await say("Already tidy");
      // Tabbed to: it stays until focus leaves it.
      act(() => within(slot()!).getByRole("button", { name: "OK, dismiss the note" }).focus());
      act(() => vi.advanceTimersByTime(NOTE_MS * 2));
      expect(slot()).toHaveTextContent("Already tidy");
      // The connector's prompt takes the slot: its Cancel is a button of
      // its own (never the focused OK, renamed), and focus goes to the
      // board, whose keys work, not to <body>.
      act(() => useCanvasStore.getState().setTool("connector"));
      expect(slot()).toHaveAttribute("data-status", "connector");
      expect(document.activeElement).toBe(board());
      // The note's clock runs again, hidden: it's gone when the tool is.
      act(() => vi.advanceTimersByTime(NOTE_MS));
      act(() => useCanvasStore.getState().setTool("select"));
      expect(slot()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows on a viewer's board", async () => {
    render(<WhiteboardCanvas boardId={BOARD} readOnly />);
    await say("Edit this card in Story Mapper");
    expect(slot()).toHaveTextContent("Edit this card in Story Mapper");
  });

  it("goes with its board: another board, or none", async () => {
    const { rerender, unmount } = render(<WhiteboardCanvas boardId={BOARD} />);
    await say("Already tidy");
    rerender(<WhiteboardCanvas boardId="board-2" />);
    expect(slot()).toBeNull();
    expect(getBoardNote()).toBeNull();
    await say("Already tidy");
    unmount();
    expect(getBoardNote()).toBeNull();
  });
});

/** An undo's note for a step a teammate's change kept some or all of. */
function undoNote(way: "undo" | "redo", kept: { id: string; by?: string }[], changed: boolean) {
  const names: Record<string, string> = {
    sam: "Sam",
    ana: "Ana",
    alex: "Alexandra Montgomery-Smith",
    kit: "Christopher",
  };
  return undoStepText(
    { label: "moved 3 stickies", restored: changed ? ["a"] : [], kept, changed },
    way,
    (id) => names[id] ?? null
  )!;
}

/** No status at all: each line below adds the one it is about. */
const NO_STATUS = {
  readOnly: false,
  connector: null,
  voice: null,
  following: null,
  spotlight: false,
  selectMore: false,
  selectionCount: 0,
  armedTool: null,
  tagFilter: [],
};

/** The board notes the canvas says, with their buttons' labels. */
const NOTES: [string, string][] = [
  ["Nothing to tidy", "OK"],
  ["Nothing to tidy: a group moves as one", "OK"],
  ["Nothing to tidy: locked objects stay put", "OK"],
  ["Already tidy", "OK"],
  ["Already evenly spaced", "OK"],
  ["No room to space these out: they overlap", "Tidy up instead"],
  ["No room to space these across", "Tidy up instead"],
  ["No room to space these down", "Tidy up instead"],
  [LIVE_LOCK_NOTE, "OK"],
  [LIVE_OFF_BOARD_NOTE, "OK"],
  [LIVE_NOT_PLANNED_NOTE, "OK"],
  [LIVE_MAP_CARD_NOTE, "OK"],
  [closedSprintNote({ status: "completed" }), "OK"],
  [closedSprintNote({ status: "cancelled" }), "OK"],
  [keptLiveNote("sprint"), "OK"],
  [keptLiveNote("story-map"), "OK"],
  [STORY_TITLE_KEPT_NOTE, "OK"],
  ["Column full: unlock the kanban to make room", "OK"],
  [keptLockedNote(12), "OK"],
  [leftOutLockedNote(12), "OK"],
  [LOCKED_HINT_NOTE, "OK"],
  ["Nothing selected has a style to copy", "OK"],
  [STYLE_COPIED_NOTE, "OK"],
  [TABLE_ROWS_FULL_NOTE, "OK"],
  [TABLE_COLUMNS_FULL_NOTE, "OK"],
  ["Copy a style first (Ctrl+Alt+C)", "OK"],
  ["Nothing selected takes that style", "OK"],
  ["Nothing to align: one frame holds it all", "OK"],
  ["Nothing to space out: one frame holds it all", "OK"],
  ["Nothing in this frame", "OK"],
  ["Nothing in these frames", "OK"],
  ["No room to tidy this frame", "OK"],
  ["No room to tidy 12 of them", "OK"],
  // A vote widget's New round pressed as its Reveal turned into it (PR 17).
  [NEW_ROUND_TOO_SOON_NOTE, "OK"],
  // A dot vote's (PR 15): its start refused, a dot that can't go, and
  // its results' Sort by votes and Select top 3.
  ["Reveal the private notes first", "OK"],
  ["No dots left: take one off to move it", "OK"],
  ["One dot per sticky in this vote", "OK"],
  ["No votes yet: nothing to sort", "OK"],
  ["Nothing to sort: too few stickies", "OK"],
  ["Already in vote order", "OK"],
  ["No votes yet: nothing to pick", "OK"],
  ["12 picked: a tie for third", "OK"],
  ["Only 1 sticky has votes", "OK"],
  ["Only 2 stickies have votes", "OK"],
  // Private writing's (PR 16): its start refused over a vote, and a
  // teammate's hidden note that doesn't open or copy. Its own lines in the
  // slot wrap as a note's do (board-status-slot): they are here too, at
  // their longest (privateWritingLines).
  [END_VOTE_FIRST_NOTE, "OK"],
  [HIDDEN_EDIT_NOTE, "OK"],
  [WROTE_FIRST_NOTE, "OK"],
  [HIDDEN_COPY_NOTE, "OK"],
  // Frames as a PDF with none on the board, and a picture that has nothing
  // to crop.
  [NO_FRAMES_NOTE, "OK"],
  [CROP_UNREADABLE_NOTE, "OK"],
  ...privateWritingLines(1_000),
  // A dot vote's lines wrap as a note's do too (PR 17), at two-digit
  // counts and the largest budget (dotVoteLines).
  ...dotVoteLines(12, 15, 10),
  // An undo's note names its step, or whose change kept what (two
  // teammates named, or more as "teammates").
  ["Undone: deleted a sticky", "OK"],
  ["Redone: moved 3 stickies", "OK"],
  [undoNote("undo", [{ id: "x" }], false), "OK"],
  [undoNote("redo", [{ id: "x" }, { id: "y", by: "sam" }], false), "OK"],
  [
    undoNote(
      "undo",
      [
        { id: "x", by: "sam" },
        { id: "y", by: "ana" },
      ],
      false
    ),
    "OK",
  ],
  [undoNote("undo", [{ id: "x", by: "sam" }], true), "OK"],
  [
    undoNote(
      "undo",
      [
        { id: "x", by: "sam" },
        { id: "y", by: "ana" },
      ],
      true
    ),
    "OK",
  ],
  [undoNote("redo", [{ id: "x" }, { id: "y" }, { id: "z", by: "sam" }], true), "OK"],
  // A teammate's long name is cut short; two that still don't fit are
  // "teammates" (PR 17).
  [undoNote("undo", [{ id: "x", by: "alex" }], true), "OK"],
  [undoNote("redo", [{ id: "x", by: "alex" }], false), "OK"],
  [undoNote("undo", [{ id: "x", by: "kit" }], true), "OK"],
  [
    undoNote(
      "undo",
      [
        { id: "x", by: "alex" },
        { id: "y", by: "sam" },
      ],
      false
    ),
    "OK",
  ],
  [
    undoNote(
      "redo",
      [
        { id: "x", by: "alex" },
        { id: "y", by: "kit" },
      ],
      true
    ),
    "OK",
  ],
];

/**
 * Notes the canvas says together in one press, as lib/board-note shows
 * them: Delete (or a frame's Delete with its contents) with locked and
 * live cards among what's selected, Cut leaving a teammate's hidden note
 * out too, and Paste style over locked objects.
 */
const SAID_TOGETHER: string[][] = [
  [HIDDEN_COPY_NOTE, keptLockedNote(12), keptLiveNote("sprint")],
  [HIDDEN_COPY_NOTE, keptLockedNote(12), keptLiveNote("story-map")],
];

/**
 * Private writing's lines in the slot (lib/pick-status), as a facilitator,
 * a writer and a viewer see them, with `n` notes: its count while on,
 * "Notes revealed", and what it left hidden.
 */
function privateWritingLines(n: number): [string, string][] {
  const base: PrivateWritingStatusInput = {
    on: true,
    facilitator: true,
    canWrite: true,
    hidden: n,
    gone: 0,
  };
  const inputs: PrivateWritingStatusInput[] = [
    base,
    { ...base, facilitator: false },
    { ...base, facilitator: false, canWrite: false },
    { ...base, on: false, revealed: true },
    { ...base, on: false },
    { ...base, on: false, hidden: 0, gone: n },
    { ...base, on: false, hidden: 0, gone: 1 },
  ];
  return inputs.map((privateWriting) => {
    const status = pickStatus({ ...NO_STATUS, privateWriting }, { compact: true })!;
    return [status.text, status.action.label];
  });
}

/**
 * A dot vote's lines in the slot (lib/pick-status), as a facilitator and a
 * voter see them before and after the reveal, `voted` of `voters` in and
 * `left` dots of this person's own to place: a facilitator who votes too,
 * one who doesn't (or said Done), a voter, a voter who said Done, and the
 * reveal's line for each.
 */
function dotVoteLines(voted: number, voters: number, left: number): [string, string][] {
  const base: DotVoteStatusInput = {
    facilitator: true,
    canVote: true,
    voting: true,
    left,
    voted,
    voters,
    revealed: false,
  };
  const inputs: DotVoteStatusInput[] = [
    base,
    { ...base, voting: false },
    { ...base, facilitator: false },
    { ...base, facilitator: false, voting: false },
    { ...base, revealed: true },
    { ...base, facilitator: false, revealed: true },
  ];
  return inputs.map((dotVote) => {
    const status = pickStatus({ ...NO_STATUS, dotVote }, { compact: true })!;
    return [status.text, status.action.label];
  });
}

describe("every board note on a 320 px phone", () => {
  // The slot's font-mono is JetBrains Mono: every character advances
  // 0.6em, 7.2 px at text-xs. Its width there is the bottom row's, less
  // its 1.5 px pen line on either side, pl-3 and pr-2.
  const CHAR_PX = 0.6 * 12;
  const ROOM_PX = 320 - 2 * DOCK_EDGE_REM * 16 - 3 - 12 - 8;

  /** The lines `text` wraps to in `width` px, breaking at spaces. */
  function wrap(text: string, width: number): string[] {
    const lines: string[] = [];
    let line = "";
    for (const word of text.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (line && next.length * CHAR_PX > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    return [...lines, line];
  }

  it("measures the slot it fits", async () => {
    expect(Math.floor(ROOM_PX / CHAR_PX)).toBe(NOTE_LINE_CHARS);
    // The classes the room above takes off.
    render(<WhiteboardCanvas boardId={BOARD} />);
    await act(async () => {
      sayBoardNote("Already tidy");
      await Promise.resolve();
    });
    expect(slot()).toHaveClass("border-[1.5px]", "pl-3", "pr-2", "text-xs", "font-mono");
  });

  it.each(NOTES)("“%s” fits two lines, its %s button beside or under it", (text, label) => {
    expect(wrap(text, ROOM_PX).length, wrap(text, ROOM_PX).join(" / ")).toBeLessThanOrEqual(2);
    // Under the words, the button has the slot's width and its pr-2.
    expect(24 + label.length * CHAR_PX).toBeLessThanOrEqual(ROOM_PX + 8);
    // The notes' own measure, which decides what is said together, agrees.
    expect(noteLines(text)).toBe(wrap(text, ROOM_PX).length);
  });

  it.each(SAID_TOGETHER)(
    "“%s” and what's said with it show as notes of two lines each, nothing cut",
    async (...said) => {
      said.forEach((text) => sayBoardNote(text));
      await Promise.resolve();
      const shown: string[] = [];
      // Each put away with its OK, the next said with it in its place.
      for (let note = getBoardNote(); note; note = getBoardNote()) {
        shown.push(note.text);
        expect(wrap(note.text, ROOM_PX).length, note.text).toBeLessThanOrEqual(2);
        dismissBoardNote(note);
      }
      // Every word said, in order.
      expect(shown.join(" · ")).toBe(said.join(" · "));
      expect(shown.length).toBeGreaterThan(1);
    }
  );
});

describe("private writing's lines on a 375 px phone", () => {
  // They last minutes, so each shares one row with its button
  // there, at a count of up to 99 (more wraps, as a note does). The row
  // is the slot's width less its 1.5 px pen line and pl-3; the button
  // reaches into its pr-2 (-mr-2), past a gap-1.
  const CHAR_PX = 0.6 * 12;
  const ROW_PX = 375 - 2 * DOCK_EDGE_REM * 16 - 3 - 12;

  it.each(privateWritingLines(99))("“%s” shares one row with its %s button", (text, label) => {
    const button = Math.max(44, 24 + label.length * CHAR_PX);
    expect(text.length * CHAR_PX + 4 + button).toBeLessThanOrEqual(ROW_PX);
  });
});

describe("a dot vote's lines on a 375 px phone", () => {
  // As private writing's: they last the vote, so each shares one row with
  // its button there, at two-digit counts and the largest budget (more
  // wraps, as a note does). The slot's width, less its 1.5 px pen line and
  // pl-3, the button reaching into its pr-2 past a gap-1.
  const CHAR_PX = 0.6 * 12;
  const ROW_PX = 375 - 2 * DOCK_EDGE_REM * 16 - 3 - 12;

  it.each(dotVoteLines(12, 15, 10))("“%s” shares one row with its %s button", (text, label) => {
    const button = Math.max(44, 24 + label.length * CHAR_PX);
    expect(text.length * CHAR_PX + 4 + button).toBeLessThanOrEqual(ROW_PX);
  });

  it("a facilitator who votes too sees the count and their dots left", () => {
    expect(dotVoteLines(12, 15, 10)[0]).toEqual(["12/15 voted · 10 left", "Reveal"]);
    expect(dotVoteLines(12, 15, 3)[1]).toEqual(["12/15 voted", "Reveal"]);
  });

  it.each(dotVoteLines(12, 15, 3))(
    "“%s” wraps rather than cut, its %s button beside or under it",
    (text, label) => {
      render(
        <BoardStatusSlot
          status={{ id: "dotVote", text, action: { label, name: label }, announce: null }}
          onAction={() => {}}
        />
      );
      const el = slot()!;
      expect(el).toHaveClass("flex-wrap", "pr-2");
      expect(el).not.toHaveClass("pr-0");
      const [words, button] = Array.from(el.children) as HTMLElement[];
      // Its counts are its point: never cut to "12/15 voted · 3 l…".
      expect(words).toHaveClass("line-clamp-2", "break-words", "min-w-0");
      expect(words).not.toHaveClass("truncate");
      expect(words).toHaveTextContent(text);
      expect(button).toHaveClass("-mr-2", "ml-auto", "min-h-11", "shrink-0");
    }
  );
});
