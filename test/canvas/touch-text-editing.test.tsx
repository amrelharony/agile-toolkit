/**
 * Text editing on touch (PR 11 of the mobile-first Canvas plan).
 *
 * - The keyboard proxy: iOS raises its keyboard only for a field focused
 *   in the person's own gesture, so every way into editing on a touch
 *   screen focuses a hidden 16 px field there and then, in the same task
 *   as the tap, and the editor takes focus from it as it mounts. A mouse
 *   and a keyboard edit as they always did.
 * - Return: a new line in a sticky's, a text box's or a shape's text on a
 *   touch screen; done in a title, and everywhere with a mouse.
 * - The edit bar: a compact board's bar in the bottom row's place while
 *   text is edited, just above the keyboard, its buttons never taking the
 *   editor's focus.
 * - The edited object is panned (never zoomed) clear of the keyboard and
 *   the bar.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Editor } from "@tiptap/react";
import {
  cardFixture,
  frameFixture,
  mindMapNodeFixture,
  shapeFixture,
  stickyFixture,
  tableFixture,
} from "./object-fixtures";
import { pointerAt, stubBoardLayout, stubFrames } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
// The pinch recognisers aren't under test here.
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { BoardBottomRow } from "@/app/(tools)/canvas/components/thumb-dock";
import { BottomRowBar } from "@/app/(tools)/canvas/components/selection-action-bar";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { KeyboardProxy } from "@/app/(tools)/canvas/components/keyboard-proxy";
import { InlineEditor } from "@/app/(tools)/canvas/components/objects/object-render-primitives";
import { TiptapInlineEditor } from "@/app/(tools)/canvas/components/tiptap-inline-editor";
import {
  EDIT_BAR_KEYS,
  EDIT_BAR_NAMES_FROM,
  EDIT_BAR_WIDE_KEYS,
  amrUnderKeyboard,
  editBarLift,
  editBarWidthRem,
  type EditBarKeySet,
} from "@/app/(tools)/canvas/components/edit-accessory-bar";
import {
  KEYBOARD_PROXY_SELECTOR,
  PROXY_HOLD_MS,
  beginTouchEdit,
} from "@/app/(tools)/canvas/hooks/use-edit-on-touch";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { DOCK_ROW_HIDDEN_ATTR } from "@/app/(tools)/canvas/hooks/use-board-bottom-row";
import { useEditSessionStore } from "@/app/(tools)/canvas/hooks/use-edit-session";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { FORCE_COMPACT_ATTR, FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";
import { amrReservePx } from "@/app/(tools)/canvas/lib/amr-reserve";
import { LONG_PRESS_MS } from "@/app/(tools)/canvas/lib/gesture-constants";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";

const BOARD = "board-text";
// At the default camera a client point is the board point.
const s1 = stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 100, h: 100, z: 1 });
const r1 = shapeFixture("rect", { id: "r1", boardId: BOARD, x: 300, y: 100, w: 100, h: 100 });
const card = cardFixture({ id: "c1", boardId: BOARD, x: 500, y: 100, w: 200, h: 120 });
const frame = frameFixture({ id: "f1", boardId: BOARD, x: 100, y: 300, w: 200, h: 150 });
const table = tableFixture({ id: "t1", boardId: BOARD, x: 400, y: 300, w: 200, h: 80 });
// A mind map three deep along the bottom: the root, a first-level node and its child.
const node = { boardId: BOARD, y: 480, w: 120, h: 40, mindMapId: "mm" };
const root = mindMapNodeFixture({ ...node, id: "m1", x: 100 });
const m2 = mindMapNodeFixture({ ...node, id: "m2", x: 300, parentNodeId: "m1" });
const m3 = mindMapNodeFixture({ ...node, id: "m3", x: 500, parentNodeId: "m2" });
const ALL: WhiteboardObject[] = [s1, r1, card, frame, table, root, m2, m3];

let restoreLayout: () => void;

// Tiptap's focus scrolls the caret into view a frame later, and jsdom's
// ranges have no boxes to measure. An editor that opens as a test ends (a
// chain's next sticky) can take that frame before it's destroyed, and its
// throw lands in the file's run as an unhandled error. A browser's ranges
// have boxes; these are empty ones, for the whole file.
const rangeProto = Range.prototype as unknown as Record<string, unknown>;
const rangeHad = [rangeProto.getClientRects, rangeProto.getBoundingClientRect];
beforeAll(() => {
  const none = { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 };
  rangeProto.getClientRects = () => [];
  rangeProto.getBoundingClientRect = () => none;
});
afterAll(() => {
  [rangeProto.getClientRects, rangeProto.getBoundingClientRect] = rangeHad;
});

function reset(compact: boolean) {
  localStorage.clear();
  if (compact) localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
  useBoardChromeStore.setState({
    selectMore: false,
    keepToolLocked: false,
    keepProportions: null,
    boardPointer: null,
    sheet: null,
  });
  useWorkspaceStore.setState({ whiteboardObjects: ALL });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    editPoint: null,
    camera: { x: 0, y: 0, zoom: 1 },
    drag: null,
    resize: null,
    rotation: null,
    marquee: null,
    drawing: null,
    presentationFrameIndex: null,
  });
}

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  reset(true);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.removeAttribute(FORCE_COMPACT_ATTR);
  useBoardChromeStore.setState({ sheet: null });
  Reflect.deleteProperty(window, "visualViewport");
  Reflect.deleteProperty(document.documentElement, "clientHeight");
  restoreLayout();
});

/** The page's compact bottom row, as canvas-client lays it out. */
function Row() {
  const styleOpen = useBoardChromeStore((s) => s.sheet === "style");
  const editing = useCanvasStore((s) => s.editingObjectId !== null);
  return (
    <BoardBottomRow side="right" hidden={styleOpen || editing}>
      <BottomRowBar role="editor" />
    </BoardBottomRow>
  );
}

function renderBoard() {
  return render(
    <BoardPortalHost>
      <WhiteboardCanvas boardId={BOARD} />
      <Row />
    </BoardPortalHost>
  );
}

/** The page on a touch screen: (pointer: coarse) matches, nothing else does. */
const touchScreen = () =>
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) =>
      ({
        matches: query.includes("pointer: coarse"),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
      }) as unknown as MediaQueryList
  );

const state = () => useCanvasStore.getState();
const board = () => screen.getByRole("application");
const proxy = () => document.querySelector<HTMLTextAreaElement>(KEYBOARD_PROXY_SELECTOR)!;
const objectEl = (id: string) =>
  document.querySelector(`[data-canvas-object-id="${id}"]`) as HTMLElement;
const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id);
const select = (...ids: string[]) => act(() => state().setSelection(ids));
/** Ends the edit and lets focus go, as the next tap would find the page. */
const endEdit = () =>
  act(() => {
    state().setEditingObjectId(null);
    (document.activeElement as HTMLElement | null)?.blur();
  });
const selectionBar = () => screen.getByRole("toolbar", { name: "Selection" });
const editBar = () => screen.getByRole("toolbar", { name: "Editing" });
const queryEditBar = () => screen.queryByRole("toolbar", { name: "Editing" });

/** A finger's tap at client (x, y) on `el`. */
function tap(el: Element, x: number, y: number, pointerType = "touch") {
  fireEvent(el, pointerAt("pointerdown", pointerType, x, y));
  fireEvent(el, pointerAt("pointerup", pointerType, x, y));
}
/** A finger's tap on a button: its press, then its click. */
function tapButton(el: Element, pointerType = "touch") {
  fireEvent(el, pointerAt("pointerdown", pointerType, 0, 0));
  fireEvent.click(el);
}

/**
 * What took focus while `run` ran, in order. `run` is synchronous (the
 * events are dispatched in this task): what it records was focused in the
 * gesture, as iOS needs, with no await or animation frame in between.
 */
function focusedDuring(run: () => void): Element[] {
  const seen: Element[] = [];
  const on = (e: FocusEvent) => seen.push(e.target as Element);
  document.addEventListener("focusin", on, true);
  try {
    run();
  } finally {
    document.removeEventListener("focusin", on, true);
  }
  return seen;
}

/** The proxy took focus first, in the same task, and it or the editor of `id` has it now. */
function expectProxyFirst(seen: Element[], id: string) {
  expect(seen[0]).toBe(proxy());
  const active = document.activeElement;
  expect(active === proxy() || objectEl(id)?.contains(active)).toBe(true);
}

describe("the keyboard proxy", () => {
  it("is a hidden 16 px field in the board's portal host, out of the tab order", () => {
    renderBoard();
    const el = proxy();
    expect(el.tagName).toBe("TEXTAREA");
    expect(el.closest("[data-board-portal-host]")).not.toBeNull();
    expect(el).toHaveAttribute("aria-hidden", "true");
    expect(el).toHaveAttribute("tabindex", "-1");
    expect(el).toHaveAttribute("data-own-font");
    expect(el.style.fontSize).toBe("16px");
    // Out of sight, but a real box that can take focus: never display:none.
    expect(el).toHaveClass("fixed", "opacity-0", "pointer-events-none", "h-px", "w-px");
    expect(el.className).not.toMatch(/(^|\s)hidden(\s|$)/);
  });

  describe("takes focus in the same task as every way into editing on touch", () => {
    it("a tap on the selected sticky (tap again)", () => {
      renderBoard();
      select("s1");
      const seen = focusedDuring(() => tap(objectEl("s1"), 150, 150));
      expect(state().editingObjectId).toBe("s1");
      expectProxyFirst(seen, "s1");
    });

    it("a double-tap: a sticky, a card's title, a frame's name, a table's cell", () => {
      renderBoard();
      let seen = focusedDuring(() => {
        tap(objectEl("s1"), 150, 150);
        tap(objectEl("s1"), 150, 150);
      });
      expect(state().editingObjectId).toBe("s1");
      expectProxyFirst(seen, "s1");

      endEdit();
      seen = focusedDuring(() => {
        tap(objectEl("c1"), 550, 150);
        tap(objectEl("c1"), 550, 150);
      });
      expect(state().editingObjectId).toBe("c1");
      expectProxyFirst(seen, "c1");
      // The card's title field mounts and takes over in the same task.
      expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Card title" }));

      act(() => (document.activeElement as HTMLElement).blur());
      const tab = document.querySelector('[data-canvas-title-tab="f1"]') as HTMLElement;
      seen = focusedDuring(() => {
        tap(tab, 150, 290);
        tap(tab, 150, 290);
      });
      expect(state().editingObjectId).toBe("f1");
      expect(seen[0]).toBe(proxy());
      expect(seen).toContain(screen.getByRole("textbox", { name: "Frame name" }));

      act(() => (document.activeElement as HTMLElement).blur());
      seen = focusedDuring(() => {
        tap(objectEl("t1"), 420, 310);
        tap(objectEl("t1"), 420, 310);
      });
      expect(state().editingObjectId).toBe("t1");
      expectProxyFirst(seen, "t1");
    });

    it("committing a new sticky, whose editor now stays open", () => {
      renderBoard();
      act(() => state().setTool("sticky"));
      const seen = focusedDuring(() => tap(board(), 600, 500));
      const added = (useWorkspaceStore.getState().whiteboardObjects ?? []).find(
        (o) => !ALL.some((a) => a.id === o.id)
      );
      expect(added?.type).toBe("sticky");
      // The tool goes back to Select with the same tap; the edit stays.
      expect(state().tool).toBe("select");
      expect(state().editingObjectId).toBe(added!.id);
      expectProxyFirst(seen, added!.id);
    });

    it("Add sticky here and Add text here, from the board's menu", () => {
      const frames = stubFrames();
      try {
        renderBoard();
        for (const [item, type] of [
          ["Add sticky here", "sticky"],
          ["Add text here", "text"],
        ] as const) {
          vi.useFakeTimers();
          fireEvent(board(), pointerAt("pointerdown", "touch", 700, 560));
          act(() => {
            vi.advanceTimersByTime(LONG_PRESS_MS);
          });
          fireEvent(board(), pointerAt("pointerup", "touch", 700, 560));
          vi.useRealTimers();
          const before = new Set(
            (useWorkspaceStore.getState().whiteboardObjects ?? []).map((o) => o.id)
          );
          const menu = screen.getByRole("menu", { name: "Board actions" });
          const seen = focusedDuring(() =>
            fireEvent.click(within(menu).getByRole("menuitem", { name: item }))
          );
          const added = (useWorkspaceStore.getState().whiteboardObjects ?? []).find(
            (o) => !before.has(o.id)
          );
          expect(added?.type).toBe(type);
          expect(state().editingObjectId).toBe(added!.id);
          expectProxyFirst(seen, added!.id);
          endEdit();
        }
      } finally {
        frames.restore();
      }
    });

    it("Say something, from the board's menu: the cursor chat's field", () => {
      const frames = stubFrames();
      try {
        renderBoard();
        vi.useFakeTimers();
        fireEvent(board(), pointerAt("pointerdown", "touch", 700, 560));
        act(() => {
          vi.advanceTimersByTime(LONG_PRESS_MS);
        });
        fireEvent(board(), pointerAt("pointerup", "touch", 700, 560));
        vi.useRealTimers();
        const menu = screen.getByRole("menu", { name: "Board actions" });
        const seen = focusedDuring(() =>
          fireEvent.click(within(menu).getByRole("menuitem", { name: "Say something" }))
        );
        expect(seen[0]).toBe(proxy());
        expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Cursor chat" }));
      } finally {
        frames.restore();
      }
    });

    it("the selection bar's Edit, and a mind map's Add child there", () => {
      renderBoard();
      select("r1");
      let seen = focusedDuring(() =>
        tapButton(within(selectionBar()).getByRole("button", { name: "Edit" }))
      );
      expect(state().editingObjectId).toBe("r1");
      expectProxyFirst(seen, "r1");

      act(() => (document.activeElement as HTMLElement).blur());
      select("m1");
      seen = focusedDuring(() =>
        tapButton(within(selectionBar()).getByRole("button", { name: "Add child" }))
      );
      const child = state().editingObjectId!;
      expect(find(child)).toMatchObject({ type: "mindMapNode", parentNodeId: "m1" });
      expectProxyFirst(seen, child);
    });

    it("Add child, Add sibling and Promote, from the More sheet", () => {
      renderBoard();
      const fromMore = (id: string, tile: string) => {
        endEdit();
        select(id);
        tapButton(within(selectionBar()).getByRole("button", { name: "More" }));
        const sheet = screen.getByTestId("more-sheet");
        return focusedDuring(() => tapButton(within(sheet).getByRole("button", { name: tile })));
      };

      let seen = fromMore("m2", "Add child");
      let editing = state().editingObjectId!;
      expect(find(editing)).toMatchObject({ parentNodeId: "m2" });
      expectProxyFirst(seen, editing);
      // The sheet's trap leaves the proxy be as the sheet closes.
      expect(useBoardChromeStore.getState().sheet).toBeNull();

      seen = fromMore("m2", "Add sibling");
      editing = state().editingObjectId!;
      expect(find(editing)).toMatchObject({ parentNodeId: "m1" });
      expectProxyFirst(seen, editing);

      // Promote: m3 goes up beside m2, and a finger edits on in it.
      seen = fromMore("m3", "Promote");
      expect(find("m3")).toMatchObject({ parentNodeId: "m1" });
      expect(state().editingObjectId).toBe("m3");
      expectProxyFirst(seen, "m3");
    });

    it("a mind-map node's Return (a sibling) and the edit bar's Child, Sibling and Promote", () => {
      renderBoard();
      tap(objectEl("m2"), 350, 500);
      tap(objectEl("m2"), 350, 500);
      expect(state().editingObjectId).toBe("m2");
      const field = screen.getByRole("textbox", { name: "Mind-map node text" });
      act(() => field.focus());
      let seen = focusedDuring(() => fireEvent.keyDown(field, { key: "Enter" }));
      let editing = state().editingObjectId!;
      expect(find(editing)).toMatchObject({ parentNodeId: "m1" });
      expectProxyFirst(seen, editing);

      // Each new topic says something: a blank one adds nothing.
      const write = (value: string) =>
        fireEvent.change(screen.getByRole("textbox", { name: "Mind-map node text" }), {
          target: { value },
        });
      write("Second");
      seen = focusedDuring(() =>
        tapButton(within(editBar()).getByRole("button", { name: "Child" }))
      );
      const child = state().editingObjectId!;
      expect(find(child)).toMatchObject({ parentNodeId: editing });
      expectProxyFirst(seen, child);
      const parent = editing;

      write("Under it");
      seen = focusedDuring(() =>
        tapButton(within(editBar()).getByRole("button", { name: "Sibling" }))
      );
      editing = state().editingObjectId!;
      expect(find(editing)).toMatchObject({ parentNodeId: parent });
      expectProxyFirst(seen, editing);

      // Promote keeps the editor it has: no proxy, its field keeps focus.
      const before = document.activeElement;
      seen = focusedDuring(() =>
        tapButton(within(editBar()).getByRole("button", { name: "Promote" }))
      );
      expect(find(editing)).toMatchObject({ parentNodeId: "m1" });
      expect(state().editingObjectId).toBe(editing);
      expect(seen).not.toContain(proxy());
      expect(document.activeElement).toBe(before);
    });

    it("the next and the previous table cell, from the edit bar and from Tab", () => {
      // Every write of the board's objects, to count the table's.
      const upsert = useWorkspaceStore.getState().upsertWhiteboardObjects;
      const writes = vi.fn(upsert);
      useWorkspaceStore.setState({ upsertWhiteboardObjects: writes });
      /** The table's writes since the last look. */
      const tableWrites = () => {
        const n = writes.mock.calls.filter(([objects]) => objects.some((o) => o.id === "t1"));
        writes.mockClear();
        return n.length;
      };
      const cell = (name: string) => screen.getByRole("textbox", { name });
      const typeIn = (value: string) =>
        fireEvent.change(document.activeElement!, { target: { value } });
      const prevCell = () =>
        focusedDuring(() =>
          tapButton(within(editBar()).getByRole("button", { name: "Prev cell" }))
        );
      try {
        renderBoard();
        tap(objectEl("t1"), 420, 310);
        tap(objectEl("t1"), 420, 310);
        expect(document.activeElement).toBe(cell("Header, column 1"));
        typeIn("Name");
        let seen = focusedDuring(() =>
          tapButton(within(editBar()).getByRole("button", { name: "Next cell" }))
        );
        // The cell's field goes as the next mounts: the proxy holds the keyboard over it.
        expect(seen[0]).toBe(proxy());
        expect(document.activeElement).toBe(cell("Header, column 2"));
        // Committed once, as it was left: the proxy taking its focus isn't a second.
        expect(tableWrites()).toBe(1);
        expect(find("t1")).toMatchObject({
          rows: [
            ["Name", "B"],
            ["1", "2"],
          ],
        });

        typeIn("Role");
        seen = focusedDuring(() => fireEvent.keyDown(document.activeElement!, { key: "Tab" }));
        expect(seen[0]).toBe(proxy());
        // Past a row's last cell: the next row's first.
        expect(document.activeElement).toBe(cell("Row 1, column 1"));
        expect(tableWrites()).toBe(1);
        expect(find("t1")).toMatchObject({
          rows: [
            ["Name", "Role"],
            ["1", "2"],
          ],
        });

        // Before a row's first cell: the end of the row above.
        seen = prevCell();
        expect(seen[0]).toBe(proxy());
        expect(document.activeElement).toBe(cell("Header, column 2"));
        prevCell();
        expect(document.activeElement).toBe(cell("Header, column 1"));
        // The table's first cell: it stays there, its field keeping focus.
        const first = cell("Header, column 1");
        seen = prevCell();
        expect(seen).not.toContain(proxy());
        expect(document.activeElement).toBe(first);
        expect(state().editingObjectId).toBe("t1");
        expect(find("t1")).toMatchObject({
          rows: [
            ["Name", "Role"],
            ["1", "2"],
          ],
        });
      } finally {
        useWorkspaceStore.setState({ upsertWhiteboardObjects: upsert });
      }
    });
  });

  it("is left alone by a mouse and a keyboard", () => {
    renderBoard();
    // A mouse's double-click.
    let seen = focusedDuring(() => {
      fireEvent(objectEl("r1"), pointerAt("pointerdown", "mouse", 350, 150));
      fireEvent(board(), pointerAt("pointerup", "mouse", 350, 150));
      fireEvent.doubleClick(objectEl("r1"));
    });
    expect(state().editingObjectId).toBe("r1");
    expect(seen).not.toContain(proxy());
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Shape text" }));
    // Enter on the board, after a mouse's click.
    act(() => (document.activeElement as HTMLElement).blur());
    select("s1");
    board().focus();
    seen = focusedDuring(() => fireEvent.keyDown(board(), { key: "Enter" }));
    expect(state().editingObjectId).toBe("s1");
    expect(seen).not.toContain(proxy());
  });

  it("opens a mouse's new sticky for its text at once, without the keyboard proxy", () => {
    // Canvas round 2: typed into straight away, so Tab chains the next.
    reset(false);
    renderBoard();
    act(() => state().setTool("sticky"));
    const seen = focusedDuring(() => {
      fireEvent(board(), pointerAt("pointerdown", "mouse", 600, 500));
      fireEvent(board(), pointerAt("pointerup", "mouse", 600, 500));
    });
    const added = (useWorkspaceStore.getState().whiteboardObjects ?? []).find(
      (o) => !ALL.some((a) => a.id === o.id)
    );
    expect(added?.type).toBe("sticky");
    expect(state().tool).toBe("select");
    expect(state().editingObjectId).toBe(added!.id);
    expect(state().selection).toEqual([added!.id]);
    expect(seen).not.toContain(proxy());
  });

  it("opens a mouse's new text box for its text at once too", () => {
    reset(false);
    renderBoard();
    act(() => state().setTool("text"));
    fireEvent(board(), pointerAt("pointerdown", "mouse", 600, 500));
    fireEvent(board(), pointerAt("pointerup", "mouse", 600, 500));
    const added = (useWorkspaceStore.getState().whiteboardObjects ?? []).find(
      (o) => !ALL.some((a) => a.id === o.id)
    );
    expect(added?.type).toBe("text");
    expect(state().tool).toBe("select");
    expect(state().editingObjectId).toBe(added!.id);
    expect(state().selection).toEqual([added!.id]);
  });

  it("holds focus until the editor takes it, then lets go", async () => {
    renderBoard();
    select("s1");
    tap(objectEl("s1"), 150, 150);
    // A sticky's rich editor mounts and focuses itself a moment later.
    expect(document.activeElement).toBe(proxy());
    await waitFor(
      () =>
        expect(document.activeElement).toBe(
          screen.getByRole("textbox", { name: "Sticky note text" })
        ),
      { timeout: 3000 }
    );
  });
});

describe("keyboardProxy on its own", () => {
  function Harness({ onChange }: { onChange: (v: string) => void }) {
    return (
      <BoardPortalHost>
        <KeyboardProxy />
        <div data-canvas-object-id="x1">
          <textarea aria-label="Editor" onChange={(e) => onChange(e.target.value)} />
        </div>
      </BoardPortalHost>
    );
  }
  const touchDown = () => fireEvent(document.body, pointerAt("pointerdown", "touch", 1, 1));

  it("does nothing until a finger or a pen has pressed", () => {
    render(<Harness onChange={() => {}} />);
    expect(beginTouchEdit("x1")).toBe(false);
    fireEvent(document.body, pointerAt("pointerdown", "mouse", 1, 1));
    expect(beginTouchEdit("x1")).toBe(false);
    fireEvent(document.body, pointerAt("pointerdown", "pen", 1, 1));
    expect(beginTouchEdit("x1")).toBe(true);
    expect(document.activeElement).toBe(proxy());
  });

  it("types what went into it on into the editor that takes focus from it", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    touchDown();
    act(() => {
      beginTouchEdit("x1");
    });
    proxy().value = "Hi";
    const editor = screen.getByRole("textbox", { name: "Editor" }) as HTMLTextAreaElement;
    act(() => editor.focus());
    expect(proxy().value).toBe("");
    await waitFor(() => expect(editor.value).toBe("Hi"));
    expect(onChange).toHaveBeenCalledWith("Hi");
  });

  it("focuses the editor itself if it hasn't taken focus in time", () => {
    vi.useFakeTimers();
    render(<Harness onChange={() => {}} />);
    act(() => state().setEditingObjectId("x1"));
    touchDown();
    act(() => {
      beginTouchEdit("x1");
    });
    expect(document.activeElement).toBe(proxy());
    act(() => {
      vi.advanceTimersByTime(PROXY_HOLD_MS);
    });
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Editor" }));
  });

  it("lets the keyboard go when the edit ends before an editor takes focus", async () => {
    render(<Harness onChange={() => {}} />);
    act(() => state().setEditingObjectId("x1"));
    touchDown();
    act(() => {
      beginTouchEdit("x1");
    });
    expect(document.activeElement).toBe(proxy());
    // Handed straight on to another object: it keeps holding.
    act(() => {
      state().setEditingObjectId(null);
      state().setEditingObjectId("x2");
    });
    await Promise.resolve();
    expect(document.activeElement).toBe(proxy());
    act(() => state().setEditingObjectId(null));
    await Promise.resolve();
    expect(document.activeElement).not.toBe(proxy());
  });
});

describe("Return on a touch screen", () => {
  afterEach(cleanup);

  it("adds a line in a shape's text, and finishes it with a mouse", () => {
    touchScreen();
    const onCommit = vi.fn();
    const { unmount } = render(
      <InlineEditor initialText="Hi" onCommit={onCommit} label="Shape text" multiline />
    );
    let field = screen.getByRole("textbox", { name: "Shape text" });
    expect(field).toHaveAttribute("enterkeyhint", "enter");
    // Not prevented: the textarea's own new line.
    expect(fireEvent.keyDown(field, { key: "Enter" })).toBe(true);
    expect(onCommit).not.toHaveBeenCalled();
    unmount();
    vi.restoreAllMocks();
    render(<InlineEditor initialText="Hi" onCommit={onCommit} label="Shape text" multiline />);
    field = screen.getByRole("textbox", { name: "Shape text" });
    expect(fireEvent.keyDown(field, { key: "Enter" })).toBe(false);
    expect(onCommit).toHaveBeenCalledWith("Hi");
  });

  it("finishes a title on a touch screen too", () => {
    touchScreen();
    const onCommit = vi.fn();
    render(<InlineEditor initialText="Q3" onCommit={onCommit} label="Frame name" fontSize={14} />);
    const field = screen.getByRole("textbox", { name: "Frame name" });
    expect(field).toHaveAttribute("enterkeyhint", "done");
    expect(fireEvent.keyDown(field, { key: "Enter" })).toBe(false);
    expect(onCommit).toHaveBeenCalledWith("Q3");
  });

  it("adds a line in a sticky's rich text, and finishes it with a mouse", async () => {
    touchScreen();
    const onCommit = vi.fn();
    const { unmount } = render(<TiptapInlineEditor initialText="Note" onCommit={onCommit} />);
    let field = await waitFor(() => screen.getByRole("textbox", { name: "Edit text" }));
    expect(field).toHaveAttribute("enterkeyhint", "enter");
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onCommit).not.toHaveBeenCalled();
    unmount();
    vi.restoreAllMocks();
    onCommit.mockClear();
    render(<TiptapInlineEditor initialText="Note" onCommit={onCommit} />);
    field = await waitFor(() => screen.getByRole("textbox", { name: "Edit text" }));
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it("finishes a card's title on a touch screen", () => {
    touchScreen();
    renderBoard();
    tap(objectEl("c1"), 550, 150);
    tap(objectEl("c1"), 550, 150);
    const title = screen.getByRole("textbox", { name: "Card title" }) as HTMLTextAreaElement;
    fireEvent.change(title, { target: { value: "Ship it" } });
    fireEvent.keyDown(title, { key: "Enter" });
    expect(state().editingObjectId).toBeNull();
    expect(find("c1")).toMatchObject({ title: "Ship it" });
  });
});

describe("the edit bar", () => {
  it("takes the bottom row's place on a compact board only while text is edited", () => {
    renderBoard();
    select("r1");
    expect(selectionBar()).toBeInTheDocument();
    expect(queryEditBar()).toBeNull();
    expect(screen.getByTestId("board-status-slot")).toBeInTheDocument();
    tap(objectEl("r1"), 350, 150);
    expect(state().editingObjectId).toBe("r1");
    expect(editBar()).toHaveAttribute("data-board-chrome", "bottom");
    expect(editBar()).toHaveAttribute("data-roving-toolbar");
    // The row (the selection bar and the dock) and the status slot step aside.
    const row = document.querySelector(`[${DOCK_ROW_HIDDEN_ATTR}]`);
    expect(row).not.toBeNull();
    expect(row).toHaveClass("hidden");
    expect(screen.queryByTestId("board-status-slot")).toBeNull();
    // Done: the edit ends, and the row comes back.
    const field = screen.getByRole("textbox", { name: "Shape text" });
    fireEvent.change(field, { target: { value: "Plan" } });
    tapButton(within(editBar()).getByRole("button", { name: "Done" }));
    expect(state().editingObjectId).toBeNull();
    expect(find("r1")).toMatchObject({ content: "Plan" });
    expect(queryEditBar()).toBeNull();
    expect(document.querySelector(`[${DOCK_ROW_HIDDEN_ATTR}]`)).toBeNull();
  });

  it("isn't on a wider board", () => {
    reset(false);
    renderBoard();
    select("r1");
    tap(objectEl("r1"), 350, 150);
    expect(state().editingObjectId).toBe("r1");
    expect(queryEditBar()).toBeNull();
  });

  it("has 44 px named keys: Done, what the text needs (B and I for rich text only), Style", async () => {
    renderBoard();
    select("r1");
    tap(objectEl("r1"), 350, 150);
    const names = () =>
      within(editBar())
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label"));
    // A shape's text is plain: no B or I that could never be used.
    expect(names()).toEqual(EDIT_BAR_KEYS.plain);
    expect(names()).toEqual(["Done", "Style"]);
    for (const b of within(editBar()).getAllByRole("button")) {
      expect(b).toHaveClass("h-12", "w-11");
    }

    act(() => (document.activeElement as HTMLElement).blur());
    select("s1");
    tap(objectEl("s1"), 150, 150);
    // A sticky's: Next, B, I and List from the start, on once its rich editor is up.
    expect(names()).toEqual(EDIT_BAR_KEYS.sticky);
    expect(names()).toEqual(["Done", "Next", "Bold", "Italic", "List", "Style"]);
    await waitFor(() =>
      expect(within(editBar()).getByRole("button", { name: "Bold" })).toBeEnabled()
    );
    expect(within(editBar()).getByRole("button", { name: "Next" })).toBeEnabled();
    expect(within(editBar()).getByRole("button", { name: "Bold" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );

    // A mind map's and a table's own keys come straight after Done, where
    // a narrow bar never pushes them out.
    endEdit();
    select("m2");
    tap(objectEl("m2"), 350, 500);
    expect(names()).toEqual(["Done", "Child", "Sibling", "Promote", "Style"]);
    expect(names()).toEqual(EDIT_BAR_KEYS.mindMap);

    endEdit();
    // Into its first cell (Enter's way in, with no point to start from).
    select("t1");
    act(() => state().setEditingObjectId("t1"));
    expect(names()).toEqual(["Done", "Prev cell", "Next cell", "Add row", "Style"]);
    expect(names()).toEqual(EDIT_BAR_KEYS.table);
    // Add row: the cell's text and a new row in one change, editing on below.
    const cell = screen.getByRole("textbox", { name: "Header, column 1" });
    fireEvent.change(cell, { target: { value: "Name" } });
    tapButton(within(editBar()).getByRole("button", { name: "Add row" }));
    expect(find("t1")).toMatchObject({
      rows: [
        ["Name", "B"],
        ["1", "2"],
        ["", ""],
      ],
    });
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Row 2, column 1" }));
  });

  it("has Next for a sticky only: a text box's rich text has B and I, no Next", async () => {
    const text = {
      ...s1,
      id: "x1",
      type: "text" as const,
      x: 620,
      y: 100,
      color: "#e2e8f0",
    } as WhiteboardObject;
    useWorkspaceStore.setState({ whiteboardObjects: [...ALL, text] });
    renderBoard();
    act(() => state().setEditingObjectId("x1"));
    const names = () =>
      within(editBar())
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label"));
    expect(names()).toEqual(EDIT_BAR_KEYS.rich);
    await waitFor(() =>
      expect(within(editBar()).getByRole("button", { name: "Bold" })).toBeEnabled()
    );
    expect(within(editBar()).queryByRole("button", { name: "Next" })).toBeNull();
  });

  it("Next keeps the sticky's text and opens a new one below, the keyboard kept up", async () => {
    renderBoard();
    select("s1");
    tap(objectEl("s1"), 150, 150);
    const next = await waitFor(() => {
      const key = within(editBar()).getByRole("button", { name: "Next" });
      expect(key).toBeEnabled();
      return key;
    });
    // Typing in it: its editor has the keyboard from the proxy by now.
    const field = objectEl("s1").querySelector<HTMLElement>('[role="textbox"]')!;
    act(() => field.focus());
    const seen = focusedDuring(() => tapButton(next));
    const added = (useWorkspaceStore.getState().whiteboardObjects ?? []).find(
      (o) => !ALL.some((a) => a.id === o.id)
    );
    expect(added).toMatchObject({
      type: "sticky",
      x: s1.x,
      y: s1.y + s1.h + 16,
      w: s1.w,
      h: s1.h,
      color: s1.color,
    });
    expect(find("s1")).toMatchObject({ content: s1.content });
    expect(state().editingObjectId).toBe(added!.id);
    // The new editor's keyboard comes up in the same tap.
    expectProxyFirst(seen, added!.id);
    // Left blank, Done takes it away again.
    tapButton(within(editBar()).getByRole("button", { name: "Done" }));
    expect(state().editingObjectId).toBeNull();
    expect(find(added!.id)).toBeUndefined();
  });

  it("has Next off on a new sticky until something is typed: a blank one has no next", async () => {
    touchScreen();
    renderBoard();
    act(() => state().setTool("sticky"));
    tap(board(), 600, 500);
    const placed = state().editingObjectId!;
    const field = await waitFor(() => {
      const f = objectEl(placed)?.querySelector<HTMLElement>('[role="textbox"]');
      expect(f).toBeTruthy();
      return f!;
    });
    await waitFor(() =>
      expect(within(editBar()).getByRole("button", { name: "Bold" })).toBeEnabled()
    );
    const next = () => within(editBar()).getByRole("button", { name: "Next" });
    expect(next()).toBeDisabled();
    expect(next()).toHaveAttribute("title", "Type something first");
    // On a touch screen the placeholder has no Tab hint (there's no Tab).
    expect(field).toHaveAttribute("aria-placeholder", "Type an idea");
    const editor = (field as HTMLElement & { editor?: Editor }).editor!;
    act(() => {
      editor.commands.insertContent("Idea");
    });
    expect(next()).toBeEnabled();
    expect(next()).toHaveAttribute("title", "Next sticky, below this one");
  });

  it("keeps Next off, and the placeholder up, through spaces alone: they're still blank", async () => {
    touchScreen();
    renderBoard();
    act(() => state().setTool("sticky"));
    tap(board(), 600, 500);
    const placed = state().editingObjectId!;
    const field = await waitFor(() => {
      const f = objectEl(placed)?.querySelector<HTMLElement>('[role="textbox"]');
      expect(f).toBeTruthy();
      return f!;
    });
    await waitFor(() =>
      expect(within(editBar()).getByRole("button", { name: "Bold" })).toBeEnabled()
    );
    const next = () => within(editBar()).getByRole("button", { name: "Next" });
    const hint = () => objectEl(placed).querySelector("[data-editor-placeholder]");
    const editor = (field as HTMLElement & { editor?: Editor }).editor!;
    // A space, as a thumb can tap by accident: a blank sticky still has no
    // next, so Next must not turn on only to do nothing.
    act(() => {
      editor.commands.insertContent(" ");
    });
    expect(editor.getText()).toBe(" ");
    expect(next()).toBeDisabled();
    expect(next()).toHaveAttribute("title", "Type something first");
    expect(hint()).toHaveTextContent("Type an idea");
    act(() => {
      editor.commands.insertContent("Idea");
    });
    expect(next()).toBeEnabled();
    expect(hint()).toBeNull();
  });

  it("Style keeps a new sticky, empty as it is, for the Style peek", () => {
    renderBoard();
    act(() => state().setTool("sticky"));
    tap(board(), 600, 500);
    const placed = state().editingObjectId!;
    expect(find(placed)).toMatchObject({ type: "sticky" });
    tapButton(within(editBar()).getByRole("button", { name: "Style" }));
    expect(state().editingObjectId).toBeNull();
    expect(find(placed)).toBeDefined();
    expect(useBoardChromeStore.getState().sheet).toBe("style");
  });

  describe("with Sticky kept selected (Keep tool selected)", () => {
    /** A tap on the board with Sticky kept: the new sticky, opened for its text. */
    function placeKept(x = 600, y = 500) {
      tap(board(), x, y);
      const placed = state().editingObjectId!;
      expect(find(placed)).toMatchObject({ type: "sticky" });
      expect(state().tool).toBe("sticky");
      return placed;
    }
    function renderKept() {
      useBoardChromeStore.setState({ keepToolLocked: true });
      renderBoard();
      act(() => state().setTool("sticky"));
    }
    /** `id`'s editor, once up, with the keyboard (as the proxy hands it on). */
    async function fieldOf(id: string) {
      const field = await waitFor(() => {
        const f = objectEl(id)?.querySelector<HTMLElement>('[role="textbox"]');
        expect(f).toBeTruthy();
        return f!;
      });
      act(() => field.focus());
      return field;
    }
    function typeInto(field: HTMLElement, text: string) {
      const editor = (field as HTMLElement & { editor?: Editor }).editor!;
      act(() => {
        editor.commands.insertContent(text);
      });
    }
    const key = (name: string) => within(editBar()).getByRole("button", { name });

    it("Next still chains below: a press on the edit bar isn't the board's", async () => {
      renderKept();
      const a = placeKept();
      typeInto(await fieldOf(a), "One");
      await waitFor(() => expect(key("Next")).toBeEnabled());
      tapButton(key("Next"));
      expect(find(a)).toMatchObject({ content: "<p>One</p>" });
      const b = state().editingObjectId!;
      expect(b).not.toBe(a);
      expect(find(b)).toMatchObject({ type: "sticky", y: find(a)!.y + find(a)!.h + 16 });
      expect(state().tool).toBe("sticky");
    });

    it("B and I keep the edit open", async () => {
      // (B and I focus the editor, which scrolls its caret into view: the
      // file's empty range boxes stand in for a browser's.)
      renderKept();
      const a = placeKept();
      typeInto(await fieldOf(a), "Two");
      await waitFor(() => expect(key("Bold")).toBeEnabled());
      tapButton(key("Bold"));
      tapButton(key("Italic"));
      expect(state().editingObjectId).toBe(a);
      expect(key("Bold")).toHaveAttribute("aria-pressed", "true");
      expect(key("Italic")).toHaveAttribute("aria-pressed", "true");
    });

    it("Style keeps a blank new sticky", async () => {
      renderKept();
      const a = placeKept();
      await fieldOf(a);
      tapButton(key("Style"));
      // (The peek itself is the selection's, with Select on: a kept tool
      // closes it, as it did before.)
      expect(state().editingObjectId).toBeNull();
      expect(find(a)).toBeDefined();
    });

    it("a pinch's fingers make nothing and leave the edit open, a blank new sticky with it", async () => {
      renderKept();
      const a = placeKept();
      await fieldOf(a);
      const count = (useWorkspaceStore.getState().whiteboardObjects ?? []).length;
      fireEvent(board(), pointerAt("pointerdown", "touch", 300, 400));
      fireEvent(
        board(),
        pointerAt("pointerdown", "touch", 500, 400, { pointerId: 2, isPrimary: false })
      );
      fireEvent(
        board(),
        pointerAt("pointerup", "touch", 500, 400, { pointerId: 2, isPrimary: false })
      );
      fireEvent(board(), pointerAt("pointerup", "touch", 300, 400));
      expect(state().editingObjectId).toBe(a);
      expect(find(a)).toBeDefined();
      expect((useWorkspaceStore.getState().whiteboardObjects ?? []).length).toBe(count);
    });

    it("a tap on the board ends the edit and opens the next, the keyboard kept up", async () => {
      renderKept();
      const a = placeKept();
      const field = await fieldOf(a);
      typeInto(field, "Three");
      // Focus never goes to nothing on the way: the next editor's proxy takes it.
      const dropped: EventTarget[] = [];
      const onOut = (e: FocusEvent) => {
        if (e.relatedTarget === null) dropped.push(e.target!);
      };
      document.addEventListener("focusout", onOut, true);
      let seen: Element[];
      try {
        seen = focusedDuring(() => tap(board(), 300, 300));
      } finally {
        document.removeEventListener("focusout", onOut, true);
      }
      expect(dropped).toEqual([]);
      expect(find(a)).toMatchObject({ content: "<p>Three</p>" });
      const b = state().editingObjectId!;
      expect(b).not.toBe(a);
      expectProxyFirst(seen, b);
    });
  });

  it("has a mind map's Sibling and Promote off where its tree can't take them, as More does", () => {
    renderBoard();
    const key = (name: string) => within(editBar()).getByRole("button", { name });
    // The root (m1) has no siblings and goes no higher; a first-level
    // node (m2) has siblings but goes no higher; m3 can do both.
    for (const [id, x, sibling, promote] of [
      ["m1", 150, false, false],
      ["m2", 350, true, false],
      ["m3", 550, true, true],
    ] as const) {
      endEdit();
      select(id);
      tap(objectEl(id), x, 500);
      expect(state().editingObjectId).toBe(id);
      expect(key("Child")).toBeEnabled();
      expect(key("Sibling")).toHaveProperty("disabled", !sibling);
      expect(key("Promote")).toHaveProperty("disabled", !promote);
    }
    // Promote on m2 would only commit and end the edit: it's off, and a
    // press on it leaves the edit (and the keyboard) be.
    endEdit();
    select("m2");
    tap(objectEl("m2"), 350, 500);
    expect(key("Promote")).toHaveAttribute("title", "Already at the top level");
    tapButton(key("Promote"));
    expect(state().editingObjectId).toBe("m2");
  });

  it("keeps the editor's focus through its buttons", () => {
    renderBoard();
    select("m2");
    tap(objectEl("m2"), 350, 500);
    const field = screen.getByRole("textbox", { name: "Mind-map node text" });
    act(() => field.focus());
    // Both presses' defaults are prevented, on its buttons and between
    // them (a disabled one's press reaches the bar): neither moves focus.
    const bar = editBar();
    for (const b of [
      bar,
      ...within(bar)
        .getAllByRole("button")
        .filter((b) => !b.hasAttribute("disabled")),
    ]) {
      expect(fireEvent(b, pointerAt("pointerdown", "touch", 0, 0))).toBe(false);
      expect(fireEvent.mouseDown(b)).toBe(false);
      expect(document.activeElement).toBe(field);
    }
    expect(state().editingObjectId).toBe("m2");
  });

  it("is never under a sheet left open beside the board: the sheet gives way as the edit opens", () => {
    renderBoard();
    select("r1");
    tapButton(within(selectionBar()).getByRole("button", { name: "Style" }));
    expect(useBoardChromeStore.getState().sheet).toBe("style");
    expect(screen.getByTestId("style-sheet")).toBeInTheDocument();
    // The peek leaves the board in use: a tap again on the object edits it.
    tap(objectEl("r1"), 350, 150);
    expect(state().editingObjectId).toBe("r1");
    expect(useBoardChromeStore.getState().sheet).toBeNull();
    expect(screen.queryByTestId("style-sheet")).toBeNull();
    expect(editBar()).toBeInTheDocument();
    // The Pen's peek, the Sticky's and the AI insights, the others, the same.
    for (const sheet of ["pen", "sticky", "ai"] as const) {
      endEdit();
      act(() => useBoardChromeStore.getState().openSheet(sheet, { focus: false }));
      act(() => state().setEditingObjectId("r1"));
      expect(useBoardChromeStore.getState().sheet).toBeNull();
    }
  });

  it("is never under the Sticky's peek, which gives way to each sticky it places", () => {
    // Sticky kept on, a colour picked in its peek, then a tap on the board:
    // the sticky placed opens for its text, and the peek goes.
    useBoardChromeStore.setState({ keepToolLocked: true });
    renderBoard();
    act(() => state().setTool("sticky"));
    act(() => useBoardChromeStore.getState().openSheet("sticky", { focus: false }));
    expect(useBoardChromeStore.getState().sheet).toBe("sticky");
    tap(board(), 720, 420);
    const placed = state().editingObjectId;
    expect(placed).not.toBeNull();
    expect(find(placed!)).toMatchObject({ type: "sticky" });
    expect(useBoardChromeStore.getState().sheet).toBeNull();
    expect(state().tool).toBe("sticky");
  });

  it("Style finishes the edit, keeping the text, and opens the Style peek", () => {
    renderBoard();
    select("r1");
    tap(objectEl("r1"), 350, 150);
    fireEvent.change(screen.getByRole("textbox", { name: "Shape text" }), {
      target: { value: "Styled" },
    });
    tapButton(within(editBar()).getByRole("button", { name: "Style" }));
    expect(state().editingObjectId).toBeNull();
    expect(find("r1")).toMatchObject({ content: "Styled" });
    expect(useBoardChromeStore.getState().sheet).toBe("style");
    expect(state().selection).toEqual(["r1"]);
  });

  describe("stands just above the keyboard", () => {
    const listeners = new Map<string, Set<() => void>>();
    const fire = (type: string) => listeners.get(type)?.forEach((fn) => fn());
    function keyboard(height: number) {
      // The page is 600 px tall; the visible part is `height` of it.
      Object.defineProperty(document.documentElement, "clientHeight", {
        configurable: true,
        value: 600,
      });
      Object.defineProperty(window, "visualViewport", {
        configurable: true,
        value: {
          height,
          offsetTop: 0,
          scale: 1,
          addEventListener: (type: string, fn: () => void) =>
            listeners.set(type, (listeners.get(type) ?? new Set()).add(fn)),
          removeEventListener: (type: string, fn: () => void) => listeners.get(type)?.delete(fn),
        },
      });
    }
    const barBox = () => editBar().parentElement!;

    it("from the visual viewport, and again as the keyboard moves", () => {
      const frames = stubFrames();
      try {
        keyboard(300);
        renderBoard();
        select("r1");
        tap(objectEl("r1"), 350, 150);
        // 300 px of keyboard: 8 px above it, from the board's bottom (600).
        expect(barBox().style.bottom).toBe("max(var(--board-row-bottom, 0.5rem), 308px)");
        // Clear of Amr as the row is.
        expect(barBox().style.left).toBe("var(--board-row-left, 0.5rem)");
        expect(barBox().style.right).toBe("var(--board-row-right, 0.5rem)");
        expect(barBox()).toHaveClass("absolute", "z-[15]");
        keyboard(400);
        act(() => {
          fire("resize");
          frames.run(1);
        });
        expect(barBox().style.bottom).toBe("max(var(--board-row-bottom, 0.5rem), 208px)");
      } finally {
        frames.restore();
      }
    });

    it("works out its lift from where the board ends on the page", () => {
      // The board ends 40 px above the page's bottom; a 300 px keyboard.
      expect(editBarLift(560, 600, 308)).toBe(268);
      // No keyboard: just above the home indicator.
      expect(editBarLift(600, 600, 42)).toBe(42);
      expect(editBarLift(200, 600, 308)).toBe(0);
    });

    it("takes the full width while Amr is under the keyboard, and keeps his room while he shows", () => {
      const frames = stubFrames();
      // Amr's figure, fixed at the page's bottom right: under a 300 px
      // keyboard (from 300 down), or in view over a short one.
      const amr = document.createElement("div");
      amr.setAttribute("data-mascot-hit", "");
      let amrTop = 470;
      Object.defineProperty(amr, "getBoundingClientRect", {
        value: () =>
          ({
            top: amrTop,
            bottom: amrTop + 120,
            left: 690,
            right: 790,
            height: 120,
            width: 100,
          }) as DOMRect,
      });
      document.body.appendChild(amr);
      try {
        keyboard(300);
        renderBoard();
        select("r1");
        tap(objectEl("r1"), 350, 150);
        expect(barBox().style.left).toBe("0.5rem");
        expect(barBox().style.right).toBe("0.5rem");
        // A keyboard that leaves him in view: his room again.
        amrTop = 250;
        act(() => {
          fire("resize");
          frames.run(1);
        });
        expect(barBox().style.right).toBe("var(--board-row-right, 0.5rem)");
        expect(barBox().style.left).toBe("var(--board-row-left, 0.5rem)");
      } finally {
        amr.remove();
        frames.restore();
      }
      expect(amrUnderKeyboard({ top: 470, height: 120 }, 300, true)).toBe(true);
      expect(amrUnderKeyboard({ top: 300, height: 120 }, 300, true)).toBe(true);
      expect(amrUnderKeyboard({ top: 250, height: 120 }, 300, true)).toBe(false);
      // No keyboard (a toolbar's difference), or no Amr on the page.
      expect(amrUnderKeyboard({ top: 470, height: 120 }, 540, false)).toBe(false);
      expect(amrUnderKeyboard(null, 300, true)).toBe(false);
    });
  });

  describe("fits a phone", () => {
    const SETS = Object.keys(EDIT_BAR_KEYS) as EditBarKeySet[];
    const remOf = (rem: number) => `${Number(rem.toFixed(3))}rem`;

    it("shows its keys' names from the widths they need, as the classes say", () => {
      for (const set of SETS) {
        const named = editBarWidthRem(EDIT_BAR_KEYS[set], true);
        expect(EDIT_BAR_NAMES_FROM[set].name).toBe(`hidden @[${remOf(named)}]:block`);
        const wide = EDIT_BAR_KEYS[set].some((k) => EDIT_BAR_WIDE_KEYS.has(k));
        expect(EDIT_BAR_NAMES_FROM[set].wide).toBe(wide ? `@[${remOf(named)}]:w-[3.75rem]` : "");
      }
      // Five 44 px keys, as the dock's five slots.
      expect(editBarWidthRem(EDIT_BAR_KEYS.table, false)).toBe(14.875);
    });

    it("at 360, 375 and 390 px: named above the keyboard, Amr under it; icons beside him", () => {
      for (const width of [360, 375, 390]) {
        // The keyboard up, Amr under it: the board's width less 0.5rem a side.
        const open = (width - 16) / 16;
        // No keyboard (a hardware one): beside Amr's reserve, bottom right.
        const reserve = amrReservePx(
          { width, height: 780, compact: true, corner: "bottomRight", mounted: true },
          16
        );
        const beside = (width - 8 - reserve) / 16;
        for (const set of SETS) {
          expect(editBarWidthRem(EDIT_BAR_KEYS[set], true)).toBeLessThanOrEqual(open);
          // Icons only beside him, on one row from 375; at 360 five keys,
          // and a sticky's six anywhere, wrap onto a second row
          // (flex-wrap), never out of sight.
          const keys = EDIT_BAR_KEYS[set].length;
          if (keys < 5 || (keys === 5 && width >= 375)) {
            expect(editBarWidthRem(EDIT_BAR_KEYS[set], false)).toBeLessThanOrEqual(beside);
          }
        }
      }
    });

    it("drops its names when narrow and wraps rather than hide a key", () => {
      renderBoard();
      act(() => state().setEditingObjectId("t1"));
      expect(editBar().parentElement).toHaveClass("@container");
      expect(editBar()).toHaveClass("flex-wrap");
      expect(editBar()).not.toHaveClass("overflow-x-auto");
      const fit = EDIT_BAR_NAMES_FROM.table;
      for (const b of within(editBar()).getAllByRole("button")) {
        const label = b.getAttribute("aria-label")!;
        const name = b.querySelector("span")!;
        expect(name.className).toContain(fit.name);
        // Never on a short board, as the dock's.
        expect(name).toHaveClass("board-short:!hidden");
        if (EDIT_BAR_WIDE_KEYS.has(label)) expect(b.className).toContain(fit.wide);
        else expect(b.className).not.toContain("w-[3.75rem]");
      }
    });
  });
});

describe("the edited object kept above the keyboard", () => {
  /**
   * The edit bar's box on screen, 48 px tall, where its style puts it now:
   * its bottom its lift above the board's (600), as laid out.
   */
  function barBoxNow(bar: HTMLElement): [number, number, number, number] {
    const lift = /(\d+)px\)$/.exec(bar.parentElement?.style.bottom ?? "");
    const bottom = 600 - (lift ? Number(lift[1]) : 8);
    return [0, bottom - 48, 800, bottom];
  }
  function stubChrome() {
    return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement
    ) {
      const chrome = this.hasAttribute("data-board-chrome");
      const bar = chrome && this.getAttribute("data-testid") === "edit-accessory-bar";
      const [left, top, right, bottom] = bar
        ? barBoxNow(this)
        : chrome
          ? [0, 0, 0, 0]
          : [0, 0, 800, 600];
      return {
        x: left,
        y: top,
        left,
        top,
        right,
        bottom,
        width: right - left,
        height: bottom - top,
        toJSON: () => ({}),
      } as DOMRect;
    });
  }
  const listeners = new Map<string, Set<() => void>>();
  const fire = (type: string) => listeners.get(type)?.forEach((fn) => fn());
  function keyboard(height: number) {
    Object.defineProperty(document.documentElement, "clientHeight", {
      configurable: true,
      value: 600,
    });
    Object.defineProperty(window, "visualViewport", {
      configurable: true,
      value: {
        height,
        offsetTop: 0,
        scale: 1,
        addEventListener: (type: string, fn: () => void) =>
          listeners.set(type, (listeners.get(type) ?? new Set()).add(fn)),
        removeEventListener: (type: string, fn: () => void) => listeners.get(type)?.delete(fn),
      },
    });
  }
  let frames: ReturnType<typeof stubFrames>;
  beforeEach(() => {
    frames = stubFrames();
  });
  afterEach(() => frames.restore());

  const low = { ...s1, y: 300 };

  it("pans it clear of the keyboard and the edit bar as the edit opens, never zooming", () => {
    stubChrome();
    keyboard(300);
    useWorkspaceStore.setState({ whiteboardObjects: [low] });
    renderBoard();
    select("s1");
    tap(objectEl("s1"), 150, 350);
    expect(state().editingObjectId).toBe("s1");
    act(() => frames.run(2));
    const cam = state().camera;
    expect(cam.zoom).toBe(1);
    expect(cam.x).toBe(0);
    // Its bottom (400) 8 px over the bar's top (244), the bar 8 px over
    // the keyboard (from 300).
    expect(editBar().parentElement!.style.bottom).toContain("308px");
    expect(400 - cam.y).toBe(236);
  });

  it("and again as the keyboard grows", () => {
    stubChrome();
    keyboard(300);
    useWorkspaceStore.setState({ whiteboardObjects: [low] });
    renderBoard();
    select("s1");
    tap(objectEl("s1"), 150, 350);
    act(() => frames.run(2));
    // A taller keyboard (400 px): its top, 200, is over the bar's old
    // place. The bar rises to 8 px over it (144 to 192), and the sticky
    // is revealed again from there, not from where the bar was a frame
    // ago (which counted for less than the keyboard: 8 px over 200).
    keyboard(200);
    act(() => {
      fire("resize");
      frames.run(2);
    });
    expect(editBar().parentElement!.style.bottom).toContain("408px");
    const cam = state().camera;
    expect(cam.zoom).toBe(1);
    expect(400 - cam.y).toBe(136);
  });

  it("on a wider touch screen too, from the keyboard alone; not for a mouse's edit", () => {
    reset(false);
    keyboard(300);
    useWorkspaceStore.setState({ whiteboardObjects: [low] });
    renderBoard();
    select("s1");
    tap(objectEl("s1"), 150, 350);
    expect(state().editingObjectId).toBe("s1");
    act(() => frames.run(2));
    // Its bottom 8 px over the keyboard's top (300).
    expect(400 - state().camera.y).toBe(292);

    act(() => {
      state().setEditingObjectId(null);
      state().setCamera({ x: 0, y: 0, zoom: 1 });
    });
    act(() => frames.run(2));
    fireEvent(objectEl("s1"), pointerAt("pointerdown", "mouse", 150, 350));
    fireEvent(board(), pointerAt("pointerup", "mouse", 150, 350));
    fireEvent.doubleClick(objectEl("s1"));
    expect(state().editingObjectId).toBe("s1");
    act(() => frames.run(2));
    expect(state().camera).toEqual({ x: 0, y: 0, zoom: 1 });
  });
});

describe("the edit session", () => {
  it("goes when the editor does", () => {
    renderBoard();
    tap(objectEl("t1"), 420, 310);
    tap(objectEl("t1"), 420, 310);
    expect(useEditSessionStore.getState().session?.table).toBeDefined();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(useEditSessionStore.getState().session).toBeNull();
  });
});
