/**
 * A finger's late click (lib/late-click). The Comment tool's thread opens as
 * the finger lands on the board; as it lifts, the browser makes a mouse press
 * and a click from its touchend, for whatever is under it by then. On a phone
 * that was the sheet's scrim or its Close button, so a new comment closed at
 * once, and its field lost focus. They aren't made now, for any sheet a press
 * opens. The next tap is the sheet's as ever, and a mouse, which has no
 * touchend, is as it was.
 */
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { CanvasSheet } from "@/app/(tools)/canvas/components/canvas-sheet";
import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { LONG_PRESS_MS } from "@/app/(tools)/canvas/lib/gesture-constants";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { COMPACT_BOARD_MEDIA } from "@/lib/layout/breakpoints";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const BOARD = "board-late-click";
const note = stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 200, h: 100 });
const realMatchMedia = window.matchMedia;
let restore: () => void = () => {};

/** A phone held upright: the board is compact, and a sheet comes up over it. */
function phone() {
  window.matchMedia = ((query: string) => ({
    matches: query === COMPACT_BOARD_MEDIA,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

/** The mouse press and click a browser makes on `at`, focus going with the press. */
function mousePressOn(at: Element) {
  if (fireEvent.mouseDown(at, { detail: 1 })) {
    const to = at.closest<HTMLElement>("button, input, textarea, [tabindex]");
    act(() => (to ? to.focus() : (document.activeElement as HTMLElement | null)?.blur()));
  }
  fireEvent.mouseUp(at, { detail: 1 });
  fireEvent.click(at, { detail: 1 });
}

const fingerDown = (on: Element, x = 187, y = 200) => {
  fireEvent(on, pointerAt("pointerdown", "touch", x, y));
  fireEvent.touchStart(on);
};
/**
 * The finger that pressed `on` lifts, over `under` by then, as browsers tell
 * it: a mouse press and a click follow, unless its touchend is cancelled.
 */
const fingerUp = (on: Element, under: () => Element, x = 187, y = 200) => {
  fireEvent(on, pointerAt("pointerup", "touch", x, y));
  if (fireEvent.touchEnd(on)) mousePressOn(under());
};
const tap = (on: Element) => {
  fingerDown(on);
  fingerUp(on, () => on);
};

/** Lets a new thread's field take focus (it waits for a mouse's press to end). */
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 5))));

const scrim = () => screen.getByTestId("canvas-sheet-scrim");
const board = () => screen.getByRole("application");
const sticky = () => document.querySelector('[data-canvas-object-id="s1"]') as HTMLElement;
const thread = () => screen.queryByTestId("comment-drawer");
const threads = () => useWorkspaceStore.getState().whiteboardCommentThreads ?? [];
const field = () => screen.getByRole("textbox", { name: "Comment" });

/** The board, with the Comment tool picked (a phone's starts on Select). */
function commenting(props: { readOnly?: boolean; canComment?: boolean } = {}) {
  render(<WhiteboardCanvas boardId={BOARD} {...props} />);
  act(() => useCanvasStore.getState().setTool("comment"));
}

beforeEach(() => {
  restore = stubBoardLayout();
  useWorkspaceStore.setState({ whiteboardObjects: [note], whiteboardCommentThreads: [] });
  useBoardChromeStore.setState({ sheet: null, commentThreadId: null, cardDetailId: null });
  useCanvasStore.setState({
    tool: "select",
    selection: [],
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    drag: null,
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.matchMedia = realMatchMedia;
  restore();
});

describe("a finger's tap with the Comment tool on a phone", () => {
  it.each([
    ["the scrim", scrim],
    ["the sheet's Close button", () => screen.getByRole("button", { name: "Close thread" })],
  ])("leaves the thread open, its field ready, lifting over %s", async (_, under) => {
    phone();
    commenting();
    fingerDown(board(), 500, 400);
    await settle();
    expect(thread()).toHaveAttribute("data-sheet-placement", "bottom");
    fingerUp(board(), under, 500, 400);
    await settle();
    expect(thread()).toBeInTheDocument();
    expect(threads()).toHaveLength(1);
    expect(field()).toHaveFocus();
  });

  it("does on an object too, where the thread opens as the finger lifts", async () => {
    phone();
    commenting();
    fingerDown(sticky(), 200, 150);
    expect(thread()).toBeNull();
    fingerUp(sticky(), scrim, 200, 150);
    await settle();
    expect(threads()).toMatchObject([{ objectId: "s1" }]);
    expect(thread()).toBeInTheDocument();
    expect(field()).toHaveFocus();
  });

  it("does for a commenter, who can only comment", async () => {
    phone();
    commenting({ readOnly: true, canComment: true });
    fingerDown(board(), 500, 400);
    fingerUp(board(), scrim, 500, 400);
    await settle();
    expect(thread()).toBeInTheDocument();
    expect(field()).toHaveFocus();
  });

  it("and the next tap, on the scrim, closes it", async () => {
    phone();
    commenting();
    fingerDown(board(), 500, 400);
    fingerUp(board(), scrim, 500, 400);
    await settle();
    tap(scrim());
    expect(thread()).toBeNull();
  });
});

describe("a finger's tap with the Comment tool on a tablet", () => {
  it("leaves focus in the field, not on the board under the finger", async () => {
    commenting();
    fingerDown(board(), 500, 400);
    await settle();
    expect(thread()).toHaveAttribute("data-sheet-placement", "panel");
    fingerUp(board(), board, 500, 400);
    await settle();
    expect(field()).toHaveFocus();
  });
});

describe("an object held on a phone", () => {
  const more = () => screen.queryByTestId("more-sheet");

  it.each([
    ["on the lift, for one not selected", [], false],
    ["under the finger, for one selected", ["s1"], true],
  ])("opens its More sheet %s, and it stays", (_, selection, underFinger) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    phone();
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setSelection(selection));
    fingerDown(sticky(), 200, 150);
    act(() => void vi.advanceTimersByTime(LONG_PRESS_MS + 50));
    expect(more() !== null).toBe(underFinger);
    fingerUp(sticky(), scrim, 200, 150);
    expect(more()).toBeInTheDocument();
  });
});

/** A board whose press opens a sheet, on the way down or on the lift. */
function OpensOnPress({ on, autoFocus }: { on: "down" | "up"; autoFocus?: boolean }) {
  const [open, setOpen] = useState(false);
  const press = () => setOpen(true);
  return (
    <>
      <div
        data-testid="board"
        onPointerDown={on === "down" ? press : undefined}
        onPointerUp={on === "up" ? press : undefined}
      />
      <CanvasSheet
        open={open}
        onOpenChange={setOpen}
        title="Any sheet"
        closeLabel="Close"
        size="half"
        autoFocus={autoFocus}
      >
        <button type="button" onClick={() => setOpen(false)}>
          Done
        </button>
      </CanvasSheet>
    </>
  );
}

describe("any sheet a press opens", () => {
  const sheet = () => screen.queryByRole("dialog", { name: "Any sheet" });
  const under = () => screen.getByTestId("board");

  it.each(["down", "up"] as const)("stays as the finger lifts, opened on its way %s", (on) => {
    phone();
    render(<OpensOnPress on={on} />);
    fingerDown(under());
    fingerUp(under(), scrim);
    expect(sheet()).toBeInTheDocument();
  });

  it.each([
    ["its scrim", scrim],
    ["a button in it", () => screen.getByRole("button", { name: "Done" })],
  ])("takes the next tap, on %s", (_, next) => {
    phone();
    render(<OpensOnPress on="down" />);
    fingerDown(under());
    fingerUp(under(), scrim);
    expect(sheet()).toBeInTheDocument();
    tap(next());
    expect(sheet()).toBeNull();
  });

  it("takes the first tap when a mouse opened it", () => {
    phone();
    render(<OpensOnPress on="down" />);
    fireEvent(under(), pointerAt("pointerdown", "mouse", 187, 200));
    fireEvent(under(), pointerAt("pointerup", "mouse", 187, 200));
    expect(sheet()).toBeInTheDocument();
    tap(scrim());
    expect(sheet()).toBeNull();
  });

  it("leaves a tap on something else alone when it opens by itself", () => {
    // autoFocus off: nobody asked for it (the AI insights coming back on
    // load), so it takes neither focus nor the tap it came up in.
    render(<OpensOnPress on="down" autoFocus={false} />);
    const clicked = vi.fn();
    under().addEventListener("click", clicked);
    fingerDown(under());
    expect(sheet()).toBeInTheDocument();
    fingerUp(under(), under);
    expect(clicked).toHaveBeenCalledTimes(1);
  });
});
