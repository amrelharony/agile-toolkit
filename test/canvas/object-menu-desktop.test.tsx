/**
 * One object menu everywhere (canvas round 2 PR 7), on the whole board
 * with a mouse and a keyboard:
 *
 *  - A right-click on an object opens the object menu at the pointer, each
 *    row's key printed at its end; on bare board, the board menu. Shift+
 *    right-click, a field or an editor, an embed and the property bar keep
 *    the browser's own menu.
 *  - Shift+F10 (or the Menu key) opens it by the selection, and the
 *    browser's `contextmenu` that follows the key opens nothing more.
 *  - "?" opens the keyboard shortcuts; so does the board menu's row.
 *  - A viewer gets the rows that change nothing: Copy, Zoom to selection.
 *  - A link card's or an embed's web address: Open link, in a new tab that
 *    can't reach back, never a javascript: one.
 *  - Copy style and Paste style say what they did, or why they did
 *    nothing, in the board's status slot (lib/board-note), not a toast.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { cardFixture, lineFixture, stickyFixture } from "./object-fixtures";
import { makeConnector } from "@/app/(tools)/canvas/lib/create-object";
import { pointerAt, stubBoardLayout } from "./touch-harness";
import { FORCE_COMPACT_ATTR, FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));
// Opening Export ▸ starts fetching the image library (lib/whiteboard/export).
const h = vi.hoisted(() => ({ preload: vi.fn() }));
vi.mock("@/lib/whiteboard/export", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/whiteboard/export")>()),
  preloadImageExport: h.preload,
}));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { dismissBoardNote } from "@/app/(tools)/canvas/lib/board-note";
import { STYLE_COPIED_NOTE } from "@/app/(tools)/canvas/lib/style-clip";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { toast } from "@/lib/utils/toast";

const BOARD = "board-menu";
const s1 = stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 100, h: 100, z: 1 });
const s2 = stickyFixture({ id: "s2", boardId: BOARD, x: 400, y: 300, w: 100, h: 100, z: 2 });

let restoreLayout: () => void;

function setBoard(objects: WhiteboardObject[], selection: string[] = []) {
  useWorkspaceStore.setState({ whiteboardObjects: objects });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection,
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    drag: null,
    resize: null,
    rotation: null,
    marquee: null,
    drawing: null,
    presentationFrameIndex: null,
    styleClip: null,
  });
}

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  localStorage.clear();
  useBoardChromeStore.setState({ sheet: null, selectMore: false });
  setBoard([s1, s2]);
});

afterEach(() => {
  cleanup();
  restoreLayout();
  vi.restoreAllMocks();
});

const board = () => screen.getByRole("application");
const objectEl = (id: string) =>
  document.querySelector<HTMLElement>(`[data-canvas-object-id="${id}"]`)!;
const state = () => useCanvasStore.getState();

/** A mouse's right-click on `el` at (x, y): its press, then its menu event. */
function rightClick(el: Element, x: number, y: number, init: MouseEventInit = {}) {
  fireEvent(el, pointerAt("pointerdown", "mouse", x, y, { button: 2, buttons: 2, ...init }));
  const e = new MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    button: 2,
    clientX: x,
    clientY: y,
    ...init,
  });
  act(() => {
    el.dispatchEvent(e);
  });
  fireEvent(el, pointerAt("pointerup", "mouse", x, y, { button: 2, ...init }));
  return e;
}

/** A menu row's own words, without the key printed at its end. */
const rowLabel = (el: Element) =>
  Array.from(el.childNodes)
    .filter((n) => n.nodeType === Node.TEXT_NODE)
    .map((n) => n.textContent)
    .join("");

describe("a right-click on an object", () => {
  it("selects it and opens its menu at the pointer, with each row's key", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    const e = rightClick(objectEl("s2"), 450, 350);
    expect(e.defaultPrevented).toBe(true);
    expect(state().selection).toEqual(["s2"]);
    // The press ended as the menu opened: the object doesn't follow.
    expect(state().drag).toBeNull();
    const menu = screen.getByRole("menu", { name: "Object actions" });
    // Below and right of the pointer, as a desktop menu opens.
    expect(menu).toHaveAttribute("data-side", "bottom");
    expect(menu).toHaveAttribute("data-align", "start");
    const rows = within(menu).getAllByRole("menuitem");
    expect(rows.map(rowLabel)).toEqual([
      "Cut",
      "Copy",
      "Paste here",
      "Duplicate",
      "Comment",
      "Copy style",
      "Paste style",
      "Arrange",
      "Lock",
      "Zoom to selection",
      // Export ▸ comes with the page's exporter, which this board is given none of.
      // A sticky's or a card's, on its owner's board (send-to-canvas.test).
      "Send to…",
      "Delete",
    ]);
    expect(within(rows[3]).getByText("Ctrl+D")).toBeInTheDocument();
    expect(rows[3]).toHaveAttribute("aria-keyshortcuts", "Control+D");
    expect(within(rows[9]).getByText("Shift+2")).toBeInTheDocument();
  });

  it("runs the board's own handlers, Arrange's a level down", () => {
    // s1 under a sticky that overlaps it, and under s2 apart.
    const over = stickyFixture({
      id: "over",
      boardId: BOARD,
      x: 150,
      y: 150,
      w: 100,
      h: 100,
      z: 3,
    });
    setBoard([s1, s2, over]);
    render(<WhiteboardCanvas boardId={BOARD} />);
    rightClick(objectEl("s1"), 120, 120);
    const menu = screen.getByRole("menu", { name: "Object actions" });
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Arrange" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Bring forward" }));
    // One step: past the next object it overlaps.
    const z = (id: string) =>
      (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id)!.z;
    expect(z("s1")).toBeGreaterThan(z("over"));
    // One undo step: Cmd+Z puts it back under.
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(z("s1")).toBeLessThan(z("over"));
    rightClick(objectEl("s1"), 120, 120);
    fireEvent.click(screen.getByRole("menuitem", { name: "Duplicate" }));
    expect(useWorkspaceStore.getState().whiteboardObjects).toHaveLength(4);
  });

  it("starts fetching the image library as Export opens, not before", () => {
    h.preload.mockClear();
    const onExport = vi.fn();
    render(<WhiteboardCanvas boardId={BOARD} onExport={onExport} />);
    rightClick(objectEl("s2"), 450, 350);
    const menu = screen.getByRole("menu", { name: "Object actions" });
    expect(h.preload).not.toHaveBeenCalled();
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Export" }));
    expect(h.preload).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("menuitem", { name: "PDF document" }));
    expect(onExport).toHaveBeenCalledWith("pdf", { kind: "objects", ids: ["s2"] });
  });

  it("keeps the browser's menu with Shift, and on the property bar", () => {
    setBoard([s1, s2], ["s1"]);
    render(<WhiteboardCanvas boardId={BOARD} />);
    // (Its Shift press would take s1 out of the selection: the menu event alone.)
    const shifted = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      button: 2,
      shiftKey: true,
    });
    act(() => {
      objectEl("s1").dispatchEvent(shifted);
    });
    expect(shifted.defaultPrevented).toBe(false);
    expect(screen.queryByRole("menu")).toBeNull();
    const bar = screen.getByRole("toolbar", { name: "Object properties" });
    const control = within(bar).getAllByRole("button")[0];
    const e = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
    act(() => {
      control.dispatchEvent(e);
    });
    expect(e.defaultPrevented).toBe(false);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("isn't a touch screen's own long-press menu event: the board's hold opens its own", () => {
    setBoard([s1, s2], ["s1"]);
    render(<WhiteboardCanvas boardId={BOARD} />);
    // A touch's comes with the left button where the browser doesn't say
    // which pointer it was.
    for (const el of [objectEl("s1"), board()]) {
      act(() => {
        el.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
      });
      expect(screen.queryByRole("menu")).toBeNull();
    }
    // Where it does say, whatever the button.
    for (const el of [objectEl("s1"), board()]) {
      const touch = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
      Object.defineProperty(touch, "pointerType", { value: "touch" });
      act(() => {
        el.dispatchEvent(touch);
      });
      expect(screen.queryByRole("menu")).toBeNull();
    }
    // A pen's right-click (its barrel button) is one.
    const pen = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
    Object.defineProperty(pen, "pointerType", { value: "pen" });
    act(() => {
      objectEl("s1").dispatchEvent(pen);
    });
    expect(screen.getByRole("menu", { name: "Object actions" })).toBeInTheDocument();
  });

  it("keeps the browser's menu in a field or an editor on the board", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    const field = document.createElement("textarea");
    objectEl("s1").append(field);
    const e = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
    act(() => {
      field.dispatchEvent(e);
    });
    expect(e.defaultPrevented).toBe(false);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("gives a viewer what changes nothing", () => {
    setBoard([s1, s2], ["s1"]);
    render(<WhiteboardCanvas boardId={BOARD} readOnly />);
    rightClick(objectEl("s1"), 150, 150);
    const menu = screen.getByRole("menu", { name: "Object actions" });
    expect(within(menu).getAllByRole("menuitem").map(rowLabel)).toEqual([
      "Copy",
      "Zoom to selection",
    ]);
  });
});

describe("Copy style and Paste style", () => {
  beforeEach(() => {
    vi.mocked(toast.info).mockClear();
    dismissBoardNote();
  });

  /** The board note a menu row said, once its task ends; never a toast. */
  async function noteSaid(): Promise<string | null> {
    await act(async () => {
      await Promise.resolve();
    });
    expect(toast.info).not.toHaveBeenCalled();
    const slot = screen.getByTestId("board-status-slot");
    expect(slot).toHaveAttribute("data-status", "note");
    // Its words, without its OK.
    return slot.firstElementChild?.textContent ?? null;
  }

  it("put one sticky's look on others, passing a locked one by, as one undo step", async () => {
    const pink = stickyFixture({
      id: "pink",
      boardId: BOARD,
      x: 100,
      y: 400,
      w: 100,
      h: 100,
      z: 3,
      color: "#fbcfe8",
      fontSize: 30,
    });
    const held = stickyFixture({ id: "held", boardId: BOARD, x: 250, y: 400, z: 4, locked: true });
    setBoard([s1, s2, pink, held]);
    render(<WhiteboardCanvas boardId={BOARD} />);
    rightClick(objectEl("pink"), 150, 450);
    fireEvent.click(screen.getByRole("menuitem", { name: "Copy style" }));
    // Its words as its toast had them, on the board now.
    expect(await noteSaid()).toBe("Style copied");
    act(() => state().setSelection(["s2", "held"]));
    rightClick(objectEl("s2"), 450, 350);
    fireEvent.click(screen.getByRole("menuitem", { name: "Paste style" }));
    const find = (id: string) =>
      (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id);
    expect(find("s2")).toMatchObject({ color: "#fbcfe8", fontSize: 30 });
    expect(find("held")).toMatchObject({ color: held.color });
    expect(await noteSaid()).toBe("Kept 1 locked");
    fireEvent.keyDown(board(), { key: "z", ctrlKey: true });
    expect(find("s2")).toMatchObject({ color: s2.color });
  });

  it("says what to do with nothing copied, and when nothing selected takes the style", async () => {
    const line = lineFixture("arrow", { id: "ln", boardId: BOARD, x: 600, y: 100, w: 100, h: 0 });
    setBoard([s1, s2, line], ["s2"]);
    render(<WhiteboardCanvas boardId={BOARD} />);
    rightClick(objectEl("s2"), 450, 350);
    fireEvent.click(screen.getByRole("menuitem", { name: "Paste style" }));
    expect(await noteSaid()).toBe("Copy a style first (Ctrl+Alt+C)");
    rightClick(objectEl("s2"), 450, 350);
    fireEvent.click(screen.getByRole("menuitem", { name: "Copy style" }));
    expect(await noteSaid()).toBe(STYLE_COPIED_NOTE);
    act(() => state().setSelection(["ln"]));
    rightClick(objectEl("ln"), 650, 100);
    fireEvent.click(screen.getByRole("menuitem", { name: "Paste style" }));
    expect(await noteSaid()).toBe("Nothing selected takes that style");
  });
});

describe("a Mac's Ctrl+click", () => {
  // Its press is the left button's, with Ctrl held.
  const CTRL_CLICK = { button: 0, buttons: 1, ctrlKey: true };

  beforeEach(() => {
    vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
  });

  it("is a right-click: the menu for what it's on, not one more in the selection", () => {
    setBoard([s1, s2], ["s1"]);
    render(<WhiteboardCanvas boardId={BOARD} />);
    const e = rightClick(objectEl("s2"), 450, 350, CTRL_CLICK);
    expect(e.defaultPrevented).toBe(true);
    expect(state().selection).toEqual(["s2"]);
    expect(screen.getByRole("menu", { name: "Object actions" })).toBeInTheDocument();
  });

  it("on what's selected keeps it selected, and opens its menu", () => {
    setBoard([s1, s2], ["s1"]);
    render(<WhiteboardCanvas boardId={BOARD} />);
    rightClick(objectEl("s1"), 150, 150, CTRL_CLICK);
    expect(state().selection).toEqual(["s1"]);
    expect(screen.getByRole("menu", { name: "Object actions" })).toBeInTheDocument();
  });

  it("on bare board does as a right-click there does: its press isn't a Ctrl-marquee", () => {
    setBoard([s1, s2], ["s1"]);
    render(<WhiteboardCanvas boardId={BOARD} />);
    rightClick(board(), 650, 80, CTRL_CLICK);
    expect(state().selection).toEqual([]);
    expect(screen.getByRole("menu", { name: "Board actions" })).toBeInTheDocument();
  });
});

describe("a viewer's bar", () => {
  it("has the rows that change nothing in its ⋯, a finger's way to them", () => {
    const card = cardFixture({
      id: "c1",
      boardId: BOARD,
      x: 400,
      y: 100,
      w: 200,
      h: 120,
      description: "https://example.test/story",
    });
    setBoard([s1, card], ["c1"]);
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    render(<WhiteboardCanvas boardId={BOARD} readOnly />);
    const bar = screen.getByRole("toolbar", { name: "Object properties" });
    // A phone's too: a viewer's bar stays on a compact board.
    expect(bar).not.toHaveClass("compact-board:!hidden");
    fireEvent.pointerDown(within(bar).getByRole("button", { name: "More options" }), {
      button: 0,
      ctrlKey: false,
      pointerType: "mouse",
    });
    const rows = within(screen.getByRole("menu")).getAllByRole("menuitem");
    expect(rows.map(rowLabel)).toEqual(["Open link", "Copy", "Zoom to selection"]);
    fireEvent.click(rows[0]);
    expect(open).toHaveBeenCalledWith(
      "https://example.test/story",
      "_blank",
      "noopener,noreferrer"
    );
  });
});

describe("Open link", () => {
  it("opens a link card's address in a new tab that can't reach back", () => {
    const card = cardFixture({
      id: "c1",
      boardId: BOARD,
      x: 400,
      y: 100,
      w: 200,
      h: 120,
      description: "https://example.test/story",
    });
    setBoard([s1, card], ["c1"]);
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    render(<WhiteboardCanvas boardId={BOARD} />);
    rightClick(objectEl("c1"), 450, 150);
    const menu = screen.getByRole("menu", { name: "Object actions" });
    const rows = within(menu).getAllByRole("menuitem");
    expect(rowLabel(rows[0])).toBe("Open link");
    fireEvent.click(rows[0]);
    expect(open).toHaveBeenCalledWith(
      "https://example.test/story",
      "_blank",
      "noopener,noreferrer"
    );
  });

  it("never for a javascript: or data: address", () => {
    for (const description of ["javascript:alert(1)", "data:text/html,hi"]) {
      const card = cardFixture({ id: "c1", boardId: BOARD, x: 400, y: 100, description });
      setBoard([card], ["c1"]);
      render(<WhiteboardCanvas boardId={BOARD} />);
      rightClick(objectEl("c1"), 450, 150);
      const menu = screen.getByRole("menu", { name: "Object actions" });
      expect(within(menu).queryByRole("menuitem", { name: "Open link" })).toBeNull();
      cleanup();
    }
  });
});

describe("a menu on its way out", () => {
  // Radix plays a closing menu's fade-out where its anchor is: an anchor
  // that went back to 0,0 as it closed sent it to the board's corner.
  const anchor = (name: string) =>
    document.querySelector<HTMLElement>(`button[aria-label="${name}"]`)!;

  it("stays where it opened once a row is picked", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    rightClick(objectEl("s2"), 450, 350);
    const at = {
      left: anchor("Object actions").style.left,
      top: anchor("Object actions").style.top,
    };
    expect(at.left).not.toBe("0px");
    const menu = screen.getByRole("menu", { name: "Object actions" });
    fireEvent.click(
      within(menu)
        .getAllByRole("menuitem")
        .find((r) => rowLabel(r) === "Copy style")!
    );
    expect(screen.queryByRole("menu", { name: "Object actions" })).toBeNull();
    expect(anchor("Object actions").style.left).toBe(at.left);
    expect(anchor("Object actions").style.top).toBe(at.top);
  });

  it("on bare board too, closed with Escape", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    rightClick(board(), 650, 80);
    const at = { left: anchor("Board actions").style.left, top: anchor("Board actions").style.top };
    expect(at.left).not.toBe("0px");
    fireEvent.keyDown(screen.getByRole("menu", { name: "Board actions" }), { key: "Escape" });
    expect(screen.queryByRole("menu", { name: "Board actions" })).toBeNull();
    expect(anchor("Board actions").style.left).toBe(at.left);
    expect(anchor("Board actions").style.top).toBe(at.top);
  });
});

describe("a right-click on bare board", () => {
  it("opens the board menu there, with the keyboard shortcuts last", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    const e = rightClick(board(), 650, 80);
    expect(e.defaultPrevented).toBe(true);
    const menu = screen.getByRole("menu", { name: "Board actions" });
    expect(menu).toHaveAttribute("data-side", "bottom");
    expect(screen.queryByRole("menu", { name: "Object actions" })).toBeNull();
    // No marquee left running from the right button's press.
    expect(state().marquee).toBeNull();
    const rows = within(menu).getAllByRole("menuitem");
    expect(rowLabel(rows[rows.length - 1])).toBe("Keyboard shortcuts");
    fireEvent.click(rows[rows.length - 1]);
    expect(useBoardChromeStore.getState().sheet).toBe("shortcuts");
    expect(screen.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeInTheDocument();
  });

  it("keeps the browser's menu while another tool is armed", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => state().setTool("rect"));
    const e = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
    act(() => {
      board().dispatchEvent(e);
    });
    expect(e.defaultPrevented).toBe(false);
    expect(screen.queryByRole("menu")).toBeNull();
  });
});

describe("the keyboard", () => {
  it("Shift+F10 opens the selection's menu, and the browser's menu event after it opens nothing", () => {
    setBoard([s1, s2], ["s2"]);
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent.keyDown(board(), { key: "F10", shiftKey: true });
    const menu = screen.getByRole("menu", { name: "Object actions" });
    expect(menu).toBeInTheDocument();
    const follow = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 0 });
    act(() => {
      board().dispatchEvent(follow);
    });
    expect(follow.defaultPrevented).toBe(true);
    expect(screen.queryByRole("menu", { name: "Board actions" })).toBeNull();
  });

  it("the browser's menu event after the key opens nothing where focus went, in the menu", () => {
    setBoard([s1, s2], ["s2"]);
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent.keyDown(board(), { key: "ContextMenu" });
    const menu = screen.getByRole("menu", { name: "Object actions" });
    // The menu sits in the board's portal host, outside the board.
    const row = within(menu).getAllByRole("menuitem")[0];
    expect(board().contains(row)).toBe(false);
    const follow = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 0 });
    act(() => {
      row.dispatchEvent(follow);
    });
    expect(follow.defaultPrevented).toBe(true);
  });

  it("the Menu key with nothing selected opens the board menu, its key's menu event let go by", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent.keyDown(board(), { key: "ContextMenu" });
    const menu = screen.getByRole("menu", { name: "Board actions" });
    const follow = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 0 });
    act(() => {
      within(menu).getAllByRole("menuitem")[0].dispatchEvent(follow);
    });
    expect(follow.defaultPrevented).toBe(true);
  });

  it("a right-click soon after the key is a right-click of its own", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent.keyDown(board(), { key: "ContextMenu" });
    fireEvent.keyDown(screen.getByRole("menu", { name: "Board actions" }), { key: "Escape" });
    // Its press ends the wait for the key's own menu event.
    rightClick(objectEl("s1"), 150, 150);
    expect(screen.getByRole("menu", { name: "Object actions" })).toBeInTheDocument();
  });

  it("Shift+F10 on a compact board opens the selection's More sheet, not a hidden menu", () => {
    localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
    try {
      setBoard([s1, s2], ["s2"]);
      render(<WhiteboardCanvas boardId={BOARD} />);
      fireEvent.keyDown(board(), { key: "F10", shiftKey: true });
      expect(useBoardChromeStore.getState().sheet).toBe("more");
      expect(screen.queryByRole("menu", { name: "Object actions" })).toBeNull();
    } finally {
      document.documentElement.removeAttribute(FORCE_COMPACT_ATTR);
    }
  });

  it("? opens the keyboard shortcuts, for a viewer too", () => {
    render(<WhiteboardCanvas boardId={BOARD} readOnly />);
    fireEvent.keyDown(board(), { key: "?", shiftKey: true });
    expect(screen.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeInTheDocument();
  });

  it("Shift+2 zooms to the selection", () => {
    setBoard([s1, s2], ["s2"]);
    render(<WhiteboardCanvas boardId={BOARD} />);
    const before = state().camera;
    fireEvent.keyDown(board(), { key: "@", shiftKey: true, code: "Digit2" });
    expect(state().camera).not.toEqual(before);
    // No closer than twice the size.
    expect(state().camera.zoom).toBeLessThanOrEqual(2);
  });

  it("Shift+2 on a connector zooms to what it joins", () => {
    const link = makeConnector({ boardId: BOARD, z: 3, id: "link" }, { fromId: "s1", toId: "s2" });
    setBoard([s1, s2, link], ["link"]);
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent.keyDown(board(), { key: "@", shiftKey: true, code: "Digit2" });
    const { x, y, zoom } = state().camera;
    expect(zoom).not.toBe(1);
    // The middle of s1 and s2 (300, 250) is in the middle of the view.
    const size = board().getBoundingClientRect();
    expect(x + size.width / 2 / zoom).toBeCloseTo(300, 0);
    expect(y + size.height / 2 / zoom).toBeCloseTo(250, 0);
  });
});
