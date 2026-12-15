import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { cardFixture, shapeFixture, stickyFixture } from "./object-fixtures";

/**
 * Phone object actions (mobile audit #1): Delete, Duplicate, Undo and Redo
 * had keyboard shortcuts only. Touch screens now get 44 px buttons — on
 * the selection bar and above the zoom bar — that call the very handlers
 * the keys run, with the same read-only and mid-gesture guards.
 */

// The pinch recognisers aren't under test here.
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import {
  useCanvasShortcuts,
  type CanvasObjectActions,
} from "@/app/(tools)/canvas/hooks/use-canvas-shortcuts";
import { PropertyPanel } from "@/app/(tools)/canvas/components/property-panel";
import { HANDLE_REACH_COARSE } from "@/app/(tools)/canvas/lib/handle-subset";
import { ZoomControls } from "@/app/(tools)/canvas/components/zoom-controls";
import { CanvasObjectMenu } from "@/app/(tools)/canvas/components/canvas-object-menu";
import { NO_SELECTION_ACTIONS } from "@/app/(tools)/canvas/hooks/use-selection-actions";
import { dispatchCanvasLongPress } from "@/app/(tools)/canvas/hooks/use-canvas-touch-gestures";
import { FORCE_COMPACT_ATTR } from "@/lib/layout/breakpoints";
import { GestureHarness, touchPointer } from "./touch-harness";

afterEach(() => {
  vi.useRealTimers();
});

const BOARD = "board-1";

function shortcutParams(
  overrides: Partial<Parameters<typeof useCanvasShortcuts>[0]> = {}
): Parameters<typeof useCanvasShortcuts>[0] {
  const objects: WhiteboardObject[] = [stickyFixture({ id: "s1", boardId: BOARD })];
  const noop = () => {};
  return {
    objectsRef: { current: objects },
    objectsByIdRef: { current: new Map(objects.map((o) => [o.id, o])) },
    topZRef: { current: 10 },
    lassoRafRef: { current: null },
    lassoPointsRef: { current: null },
    lastLassoWorldRef: { current: null },
    wetInkApiRef: { current: null },
    drag: null,
    resize: null,
    rotation: null,
    marquee: null,
    drawing: null,
    pendingConnectorFromId: null,
    selection: ["s1"],
    setSelection: vi.fn(),
    clearSelection: vi.fn(),
    setDrag: noop,
    setResize: noop,
    setRotation: noop,
    setMarquee: noop,
    setDrawing: noop,
    setPendingConnectorFromId: noop,
    setTool: noop,
    boardId: BOARD,
    removeMany: vi.fn(),
    upsertMany: vi.fn(),
    pushSnapshot: vi.fn(),
    undo: vi.fn(),
    redo: vi.fn(),
    log: vi.fn(),
    logActivity: noop,
    readOnly: false,
    viewportRef: { current: document.body },
    zoomActions: { zoomIn: noop, zoomOut: noop, resetZoom: noop, fitToContent: noop },
    ...overrides,
  };
}

describe("useCanvasShortcuts object actions", () => {
  it("are the keymap's own handlers", () => {
    const params = shortcutParams();
    const { result } = renderHook(() => useCanvasShortcuts(params));
    act(() => result.current.deleteSelected());
    expect(params.removeMany).toHaveBeenCalledWith(["s1"]);
    // The Delete key runs the very same path.
    fireEvent.keyDown(document.body, { key: "Delete" });
    expect(params.removeMany).toHaveBeenCalledTimes(2);
    expect(params.removeMany).toHaveBeenLastCalledWith(["s1"]);

    act(() => result.current.duplicate());
    const dup = vi.mocked(params.upsertMany).mock.calls.at(-1)?.[0] ?? [];
    expect(dup).toHaveLength(1);
    expect(dup[0].id).not.toBe("s1");
    expect(params.setSelection).toHaveBeenLastCalledWith([dup[0].id]);

    act(() => result.current.undo());
    act(() => result.current.redo());
    expect(params.undo).toHaveBeenCalledTimes(1);
    expect(params.redo).toHaveBeenCalledTimes(1);
  });

  it("keep one identity while the handlers behind them change", () => {
    let params = shortcutParams();
    const { result, rerender } = renderHook(() => useCanvasShortcuts(params));
    const first = result.current;
    params = shortcutParams({ selection: [] });
    rerender();
    expect(result.current).toBe(first);
    // ...and call the CURRENT handlers: nothing selected, nothing deleted.
    act(() => result.current.deleteSelected());
    expect(params.removeMany).not.toHaveBeenCalled();
  });

  it("keep the keys' guards: no edits when read-only, no undo mid-drag", () => {
    const readOnly = shortcutParams({ readOnly: true });
    const ro = renderHook(() => useCanvasShortcuts(readOnly));
    act(() => ro.result.current.deleteSelected());
    expect(readOnly.removeMany).not.toHaveBeenCalled();
    ro.unmount();

    const dragging = shortcutParams({ drag: { startWorld: { x: 0, y: 0 } } });
    const dr = renderHook(() => useCanvasShortcuts(dragging));
    act(() => dr.result.current.undo());
    expect(dragging.undo).not.toHaveBeenCalled();
    dr.unmount();
  });
});

describe("PropertyPanel object actions", () => {
  const panel = (
    objectActions?: CanvasObjectActions,
    selection: WhiteboardObject[] = [shapeFixture()]
  ) =>
    render(
      <PropertyPanel
        selection={selection}
        selectionBbox={{ x: 100, y: 200, w: 200, h: 160 }}
        camera={{ x: 0, y: 0, zoom: 1 }}
        viewportHeight={600}
        onPatch={vi.fn()}
        objectActions={objectActions}
      />
    );

  it("ends the selection bar with ⋯ (Duplicate in it), and Delete for touch", () => {
    const actions = { ...NO_SELECTION_ACTIONS, duplicate: vi.fn(), deleteSelected: vi.fn() };
    panel(actions);
    const group = screen.getByRole("group", { name: "Object actions" });
    // On every pointer, and out of the scrolling strip, so in view when
    // the bar scrolls sideways.
    expect(group).toHaveClass("flex");
    expect(group).not.toHaveClass("hidden");
    expect(group.closest("[data-bar-strip]")).toBeNull();
    const remove = within(group).getByRole("button", { name: "Delete selection" });
    // Delete a touch screen's only: a keyboard has its key.
    expect(remove).toHaveClass("hidden", "pointer-coarse:flex", "w-11", "h-11");
    fireEvent.click(remove);
    expect(actions.deleteSelected).toHaveBeenCalledTimes(1);
    expect(within(group).queryByRole("button", { name: "Duplicate selection" })).toBeNull();
    fireEvent.pointerDown(within(group).getByRole("button", { name: "More options" }), {
      button: 0,
      ctrlKey: false,
      pointerType: "mouse",
    });
    fireEvent.click(screen.getByRole("menuitem", { name: "Duplicate" }));
    expect(actions.duplicate).toHaveBeenCalledTimes(1);
    // Last in the bar.
    const bar = screen.getByRole("toolbar", { name: "Object properties" });
    expect(bar.lastElementChild).toBe(group);
  });

  it("keeps a locked selection's ⋯ and Delete off: its Unlock stands in, and Delete would pass it by", () => {
    panel(NO_SELECTION_ACTIONS, [shapeFixture("rect", { locked: true })]);
    expect(screen.queryByRole("group", { name: "Object actions" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete selection" })).toBeNull();
    expect(screen.queryByRole("button", { name: "More options" })).toBeNull();
  });

  it("keeps Delete on touch for a live board's cards: it says where to change them", () => {
    const card = cardFixture({ id: "k1__a", locked: true });
    render(
      <PropertyPanel
        selection={[card]}
        selectionBbox={{ x: 100, y: 200, w: 200, h: 160 }}
        camera={{ x: 0, y: 0, zoom: 1 }}
        viewportHeight={600}
        onPatch={vi.fn()}
        objectActions={NO_SELECTION_ACTIONS}
        lockedIds={new Set(["k1__a"])}
        liveIds={new Set(["k1__a"])}
      />
    );
    const group = screen.getByRole("group", { name: "Object actions" });
    expect(group).toHaveClass("hidden", "pointer-coarse:flex");
    expect(within(group).getByRole("button", { name: "Delete selection" })).toBeInTheDocument();
    expect(within(group).queryByRole("button", { name: "More options" })).toBeNull();
  });

  it("leaves a sticky's Duplicate and Delete to its ⋯ menu", () => {
    panel({ ...NO_SELECTION_ACTIONS, duplicate: vi.fn(), deleteSelected: vi.fn() }, [
      stickyFixture(),
    ]);
    expect(screen.queryByRole("group", { name: "Object actions" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "More options" })).toBeInTheDocument();
  });

  it("sits higher on touch, clear of the rotation handle", () => {
    // The bbox top is at y 200. With a mouse the bar takes 70 px: its
    // 34 px, the rotation knob 24 px out (half its 12 px dot past that)
    // and 6 px of air. On touch its 44 px buttons make it ~50 px tall, and it ends
    // 4 px over the rotation knob's 44 px target (36 px above the object,
    // over the bar in z), which would otherwise take its taps.
    const props = {
      selection: [stickyFixture()],
      selectionBbox: { x: 100, y: 200, w: 200, h: 160 },
      camera: { x: 0, y: 0, zoom: 1 },
      viewportHeight: 600,
      onPatch: vi.fn(),
    };
    const { rerender } = render(<PropertyPanel {...props} />);
    const bar = screen.getByRole("toolbar", { name: "Object properties" });
    expect(bar.style.top).toBe("130px");
    rerender(<PropertyPanel {...props} isCoarse />);
    expect(bar.style.top).toBe(`${200 - HANDLE_REACH_COARSE.above - 4 - 50}px`);
    // No room above on touch: below the selection instead, past the
    // bottom handles' 22 px reach.
    rerender(
      <PropertyPanel {...props} isCoarse selectionBbox={{ x: 100, y: 60, w: 200, h: 160 }} />
    );
    expect(bar.style.top).toBe(`${60 + 160 + HANDLE_REACH_COARSE.below + 4}px`);
  });

  it("has no object actions without handlers (read-only views)", () => {
    panel(undefined);
    expect(screen.queryByRole("group", { name: "Object actions" })).not.toBeInTheDocument();
  });
});

function ShortcutsHarness({ params }: { params: Parameters<typeof useCanvasShortcuts>[0] }) {
  useCanvasShortcuts(params);
  return null;
}

describe("ZoomControls Undo / Redo", () => {
  it("adds touch Undo / Redo beside the zoom bar while an editable board is open", () => {
    const params = shortcutParams();
    const { unmount } = render(
      <>
        <ZoomControls />
        <ShortcutsHarness params={params} />
      </>
    );
    const bar = screen.getByRole("toolbar", { name: "Undo and redo" });
    expect(bar).toHaveClass("hidden", "pointer-coarse:flex");
    const undo = within(bar).getByRole("button", { name: "Undo" });
    const redo = within(bar).getByRole("button", { name: "Redo" });
    for (const b of [undo, redo]) expect(b).toHaveClass("w-11", "h-11");
    fireEvent.click(undo);
    fireEvent.click(redo);
    expect(params.undo).toHaveBeenCalledTimes(1);
    expect(params.redo).toHaveBeenCalledTimes(1);
    // The zoom bar itself is untouched.
    const zoomBar = screen.getByRole("toolbar", { name: "Zoom controls" });
    // In the touch row (with Focus board, where the page has one), beside
    // the zoom bar. Nothing below sm: a board that narrow is compact, and
    // a compact board has none of this.
    const wrapper = zoomBar.parentElement!;
    const touchRow = bar.parentElement!;
    expect(touchRow).toHaveClass("hidden", "pointer-coarse:flex");
    expect(touchRow.parentElement).toBe(wrapper);
    expect(wrapper).toHaveClass("flex", "items-end");
    expect(wrapper.className).not.toMatch(/flex-col|(^|\s)sm:/);
    expect(wrapper.firstElementChild).toBe(touchRow);
    expect(touchRow.firstElementChild).toBe(bar);
    unmount();

    // Board closed: no stale buttons.
    render(<ZoomControls />);
    expect(screen.queryByRole("toolbar", { name: "Undo and redo" })).not.toBeInTheDocument();
  });

  it("sits on the guest board, not above it", () => {
    // ZoomControls is `absolute right-3 bottom-3`: inside a 0x0 box at
    // the board's top-right it ended above the board, and the Undo / Redo
    // bar stacked over it was off-screen for guest editors.
    const src = readFileSync(
      join(process.cwd(), "src/app/(guest)/guest/canvas/[boardId]/guest-canvas-client.tsx"),
      "utf8"
    );
    expect(src).toMatch(
      /<div className=\{`pointer-events-none absolute inset-0 \$\{BOARD_Z\.guestChrome\}`\}>\s*<ZoomControls\b/
    );
  });

  it("has no Undo / Redo on a read-only board", () => {
    render(
      <>
        <ZoomControls />
        <ShortcutsHarness params={shortcutParams({ readOnly: true })} />
      </>
    );
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });
});

describe("Delete and Cut offer an Undo", () => {
  it("hands the step they recorded to onUndoable, with what they did", () => {
    const onUndoable = vi.fn();
    const params = shortcutParams({ pushSnapshot: vi.fn(() => 7), onUndoable });
    const { result } = renderHook(() => useCanvasShortcuts(params));
    act(() => result.current.deleteSelected());
    expect(onUndoable).toHaveBeenLastCalledWith("Deleted 1 object", 7);
    act(() => result.current.cut());
    expect(onUndoable).toHaveBeenLastCalledWith("Cut 1 object", 7);
    // Nothing selected: nothing done, nothing offered.
    const none = shortcutParams({ selection: [], onUndoable: vi.fn() });
    const empty = renderHook(() => useCanvasShortcuts(none));
    act(() => empty.result.current.deleteSelected());
    expect(none.onUndoable).not.toHaveBeenCalled();
  });
});

describe("the object menu on a compact board", () => {
  // A mouse's right-click: its menu event comes with the right button.
  const RIGHT = { button: 2 };

  afterEach(() => {
    document.documentElement.removeAttribute(FORCE_COMPACT_ATTR);
  });

  function MenuHarness(props: {
    onCompactMenu?: () => void;
    onOpen?: () => void;
    canOpen?: () => boolean;
  }) {
    const viewportRef = useRef<HTMLDivElement>(null);
    const noop = () => {};
    return (
      <div ref={viewportRef} data-testid="viewport">
        <div data-testid="object" data-canvas-object-id="s1" />
        <div data-testid="bare" />
        <CanvasObjectMenu
          viewportRef={viewportRef}
          actions={{
            deleteSelected: noop,
            duplicate: noop,
            copy: noop,
            bringToFront: noop,
            sendToBack: noop,
            toggleLock: noop,
            undo: noop,
            redo: noop,
          }}
          canOpen={props.canOpen ?? (() => true)}
          allLocked={false}
          onOpen={props.onOpen}
          onCompactMenu={props.onCompactMenu}
        />
      </div>
    );
  }

  it("opens More, not the menu, on a long-press", () => {
    document.documentElement.setAttribute(FORCE_COMPACT_ATTR, "");
    const onCompactMenu = vi.fn();
    const onOpen = vi.fn();
    render(<MenuHarness onCompactMenu={onCompactMenu} onOpen={onOpen} />);
    act(() => dispatchCanvasLongPress(screen.getByTestId("object"), 50, 60));
    expect(onCompactMenu).toHaveBeenCalledTimes(1);
    // The drag the press began still ends.
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("opens More on a mouse's right-click on an object, and leaves bare board's to the browser", () => {
    document.documentElement.setAttribute(FORCE_COMPACT_ATTR, "");
    const onCompactMenu = vi.fn();
    render(<MenuHarness onCompactMenu={onCompactMenu} />);
    // fireEvent returns false when a handler called preventDefault().
    expect(fireEvent.contextMenu(screen.getByTestId("object"), RIGHT)).toBe(false);
    expect(onCompactMenu).toHaveBeenCalledTimes(1);
    expect(fireEvent.contextMenu(screen.getByTestId("bare"), RIGHT)).toBe(true);
    expect(onCompactMenu).toHaveBeenCalledTimes(1);
  });

  it("opens nothing when nothing can (another tool, an editor open)", () => {
    document.documentElement.setAttribute(FORCE_COMPACT_ATTR, "");
    const onCompactMenu = vi.fn();
    render(<MenuHarness onCompactMenu={onCompactMenu} canOpen={() => false} />);
    act(() => dispatchCanvasLongPress(screen.getByTestId("object"), 50, 60));
    expect(fireEvent.contextMenu(screen.getByTestId("object"), RIGHT)).toBe(true);
    expect(onCompactMenu).not.toHaveBeenCalled();
  });

  it("keeps the menu on a wider board, for a long-press and a mouse's right-click", () => {
    const onCompactMenu = vi.fn();
    render(<MenuHarness onCompactMenu={onCompactMenu} />);
    act(() => dispatchCanvasLongPress(screen.getByTestId("object"), 50, 60));
    expect(onCompactMenu).not.toHaveBeenCalled();
    const menu = screen.getByRole("menu");
    // Out of sight on a compact board, should one open there.
    expect(menu).toHaveClass("compact-board:!hidden");
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(fireEvent.contextMenu(screen.getByTestId("object"), RIGHT)).toBe(false);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(onCompactMenu).not.toHaveBeenCalled();
  });
});

describe("board controls aren't board gestures", () => {
  it("two quick taps on Duplicate don't also fit the board, nor does holding it", () => {
    vi.useFakeTimers();
    const setCamera = vi.fn();
    render(<GestureHarness setCamera={setCamera} />);
    const button = screen.getByRole("button", { name: "Duplicate selection" });
    const menus: Event[] = [];
    screen.getByTestId("viewport").addEventListener("contextmenu", (e) => menus.push(e));
    button.dispatchEvent(touchPointer("pointerdown"));
    vi.advanceTimersByTime(600);
    button.dispatchEvent(touchPointer("pointerup"));
    for (let i = 0; i < 2; i++) {
      button.dispatchEvent(touchPointer("pointerdown"));
      button.dispatchEvent(touchPointer("pointerup"));
    }
    expect(menus).toEqual([]);
    expect(setCamera).not.toHaveBeenCalled();
  });

  it("a double-tap on the board itself still fits it", () => {
    const setCamera = vi.fn();
    render(<GestureHarness setCamera={setCamera} />);
    const item = screen.getByTestId("item");
    for (let i = 0; i < 2; i++) {
      item.dispatchEvent(touchPointer("pointerdown"));
      item.dispatchEvent(touchPointer("pointerup"));
    }
    expect(setCamera).toHaveBeenCalledWith({ x: 0, y: 0, zoom: 1 });
  });
});
