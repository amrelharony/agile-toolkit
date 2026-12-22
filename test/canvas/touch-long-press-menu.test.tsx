import { useRef } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";

/**
 * The long-press menu (mobile audit #1): a held finger dispatched a
 * `contextmenu` nothing listened for. It's now marked as a long-press and
 * opens a menu at the touch point whose items call the board's shortcut
 * handlers: the object menu, the same list a mouse's right-click opens
 * (object-menu-desktop.test).
 */

// The pinch recognisers aren't under test here.
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import {
  dispatchCanvasLongPress,
  isCanvasLongPress,
} from "@/app/(tools)/canvas/hooks/use-canvas-touch-gestures";
import type { CanvasObjectActions } from "@/app/(tools)/canvas/hooks/use-canvas-shortcuts";
import {
  CanvasObjectMenu,
  TOUCH_MENU_HEIGHT,
  objectMenuSide,
} from "@/app/(tools)/canvas/components/canvas-object-menu";
import {
  BoardContextMenu,
  BOARD_MENU_COLLISION_PADDING,
  boardMenuItems,
  boardMenuPlacement,
  boardMenuSize,
  type BoardMenuActions,
  type BoardRole,
} from "@/app/(tools)/canvas/components/board-context-menu";
import { GestureHarness, touchPointer } from "./touch-harness";

beforeAll(() => {
  // Radix's popper measures its anchor with ResizeObserver (absent in jsdom).
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});

afterAll(() => {
  vi.unstubAllGlobals();
});

afterEach(() => {
  vi.useRealTimers();
});

/** Stand in for layout: what `document.elementFromPoint` reports. */
function withHit(hit: () => Element | null, run: () => void) {
  Object.defineProperty(document, "elementFromPoint", { configurable: true, value: hit });
  try {
    run();
  } finally {
    Reflect.deleteProperty(document, "elementFromPoint");
  }
}

describe("useCanvasTouchGestures: long-press", () => {
  it("dispatches a marked contextmenu on what's under the finger after the hold", () => {
    vi.useFakeTimers();
    render(<GestureHarness />);
    const item = screen.getByTestId("item");
    withHit(
      () => item,
      () => {
        const seen: boolean[] = [];
        item.addEventListener("contextmenu", (e) => seen.push(isCanvasLongPress(e)));
        item.dispatchEvent(touchPointer("pointerdown"));
        vi.advanceTimersByTime(499);
        expect(seen).toEqual([]);
        vi.advanceTimersByTime(1);
        expect(seen).toEqual([true]);
      }
    );
  });

  it.each([
    ["finds nothing", () => null],
    ["lands outside the board", () => document.body],
  ])("falls back to the pressed element when hit-testing %s", (_label, hit) => {
    vi.useFakeTimers();
    render(<GestureHarness />);
    const item = screen.getByTestId("item");
    withHit(hit, () => {
      const seen: boolean[] = [];
      item.addEventListener("contextmenu", (e) => seen.push(isCanvasLongPress(e)));
      item.dispatchEvent(touchPointer("pointerdown"));
      vi.advanceTimersByTime(500);
      expect(seen).toEqual([true]);
    });
  });

  it("a finger that drifts isn't a long-press", () => {
    vi.useFakeTimers();
    render(<GestureHarness />);
    const item = screen.getByTestId("item");
    withHit(
      () => item,
      () => {
        const seen: Event[] = [];
        item.addEventListener("contextmenu", (e) => seen.push(e));
        item.dispatchEvent(touchPointer("pointerdown"));
        item.dispatchEvent(touchPointer("pointermove", { clientX: 70 }));
        vi.advanceTimersByTime(600);
        expect(seen).toEqual([]);
      }
    );
  });

  it("a mouse right-click isn't a long-press", () => {
    const e = new MouseEvent("contextmenu", { bubbles: true, button: 2 });
    expect(isCanvasLongPress(e)).toBe(false);
  });

  it("asks onLongPress first: a hold it takes sends no contextmenu", () => {
    vi.useFakeTimers();
    const onLongPress = vi.fn(() => true);
    render(<GestureHarness onLongPress={onLongPress} />);
    const item = screen.getByTestId("item");
    withHit(
      () => item,
      () => {
        const seen: Event[] = [];
        item.addEventListener("contextmenu", (e) => seen.push(e));
        item.dispatchEvent(touchPointer("pointerdown"));
        vi.advanceTimersByTime(500);
        expect(onLongPress).toHaveBeenCalledWith({ pointerId: 1, clientX: 50, clientY: 60 });
        expect(seen).toEqual([]);
      }
    );
  });

  it("sends the contextmenu (the object menu's) when onLongPress passes", () => {
    vi.useFakeTimers();
    const onLongPress = vi.fn(() => false);
    render(<GestureHarness onLongPress={onLongPress} />);
    const item = screen.getByTestId("item");
    withHit(
      () => item,
      () => {
        const seen: boolean[] = [];
        item.addEventListener("contextmenu", (e) => seen.push(isCanvasLongPress(e)));
        item.dispatchEvent(touchPointer("pointerdown"));
        vi.advanceTimersByTime(500);
        expect(onLongPress).toHaveBeenCalledTimes(1);
        expect(seen).toEqual([true]);
      }
    );
  });

  it("isn't started by a finger that lands beside another", () => {
    vi.useFakeTimers();
    const onLongPress = vi.fn(() => true);
    render(<GestureHarness onLongPress={onLongPress} />);
    const item = screen.getByTestId("item");
    // The first finger is on a control, so it holds no press of its own.
    const button = screen.getByRole("button", { name: "Duplicate selection" });
    button.dispatchEvent(touchPointer("pointerdown", { isPrimary: true }));
    item.dispatchEvent(touchPointer("pointerdown", { pointerId: 2 }));
    vi.advanceTimersByTime(600);
    expect(onLongPress).not.toHaveBeenCalled();
  });
});

function fakeActions() {
  return {
    deleteSelected: vi.fn(),
    duplicate: vi.fn(),
    copy: vi.fn(),
    bringToFront: vi.fn(),
    sendToBack: vi.fn(),
    toggleLock: vi.fn(),
    undo: vi.fn(),
    redo: vi.fn(),
  } satisfies CanvasObjectActions;
}

function MenuHarness(props: {
  actions: CanvasObjectActions;
  canOpen?: () => boolean;
  allLocked?: boolean;
  onOpen?: () => void;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={viewportRef} data-testid="viewport">
      <div data-testid="item" />
      <CanvasObjectMenu
        viewportRef={viewportRef}
        actions={props.actions}
        canOpen={props.canOpen ?? (() => true)}
        allLocked={props.allLocked ?? false}
        onOpen={props.onOpen}
      />
    </div>
  );
}

const longPress = () => act(() => dispatchCanvasLongPress(screen.getByTestId("item"), 50, 60));

/** A menu row's own words, without the key printed at its end. */
const rowLabel = (el: Element) =>
  Array.from(el.childNodes)
    .filter((n) => n.nodeType === Node.TEXT_NODE)
    .map((n) => n.textContent)
    .join("");

describe("objectMenuSide", () => {
  it("opens above the finger when the whole menu fits above or below it", () => {
    // Eleven 44 px rows (the object menu's list) and their separators.
    expect(TOUCH_MENU_HEIGHT).toBe(546);
    // A portrait tablet: room above (or below, where Radix flips it).
    expect(objectMenuSide(600, 1024)).toBe("top");
    expect(objectMenuSide(120, 915)).toBe("top");
    expect(objectMenuSide(570, 1024)).toBe("top");
  });

  it("opens beside the finger on a short screen, so Delete isn't scrolled away", () => {
    // A landscape tablet's middle: about 380 px above and below.
    expect(objectMenuSide(384, 768)).toBe("right");
    expect(objectMenuSide(187, 375)).toBe("right");
    // Near the top of the same screen it fits below, where Radix flips it.
    expect(objectMenuSide(40, 768)).toBe("top");
  });
});

describe("CanvasObjectMenu", () => {
  it("opens at the touch point with the board's actions", () => {
    const onOpen = vi.fn();
    render(<MenuHarness actions={fakeActions()} onOpen={onOpen} />);
    longPress();
    const menu = screen.getByRole("menu", { name: "Object actions" });
    expect(onOpen).toHaveBeenCalledTimes(1);
    // Above the board's selection handles and property bar (z 9997–9999).
    expect(menu.style.zIndex).toBe("10000");
    const items = within(menu).getAllByRole("menuitem");
    // The rows the board has handlers for; the moves under Arrange.
    expect(items.map(rowLabel)).toEqual(["Copy", "Duplicate", "Arrange", "Lock", "Delete"]);
    // Every row reaches 44 px on touch, where its key isn't printed.
    for (const item of items) expect(item).toHaveClass("pointer-coarse:min-h-11");
    const key = within(items[0]).getByText("Ctrl+C");
    expect(key).toHaveClass("pointer-coarse:hidden");
    expect(items[0]).toHaveAttribute("aria-keyshortcuts", "Control+C");
  });

  it("runs the shared handler for each pick", () => {
    const actions = fakeActions();
    render(<MenuHarness actions={actions} />);
    const pick = (name: string) => {
      longPress();
      fireEvent.click(screen.getByRole("menuitem", { name }));
    };
    // Arrange's rows are a level down: a tap on it opens them.
    const arrange = (name: string) => {
      longPress();
      fireEvent.click(screen.getByRole("menuitem", { name: "Arrange" }));
      fireEvent.click(screen.getByRole("menuitem", { name }));
    };
    pick("Delete");
    expect(actions.deleteSelected).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    pick("Duplicate");
    pick("Copy");
    arrange("Bring to front");
    arrange("Send to back");
    pick("Lock");
    expect(actions.duplicate).toHaveBeenCalledTimes(1);
    expect(actions.copy).toHaveBeenCalledTimes(1);
    expect(actions.bringToFront).toHaveBeenCalledTimes(1);
    expect(actions.sendToBack).toHaveBeenCalledTimes(1);
    expect(actions.toggleLock).toHaveBeenCalledTimes(1);
  });

  it("offers Unlock when everything selected is locked", () => {
    render(<MenuHarness actions={fakeActions()} allLocked />);
    longPress();
    expect(screen.getByRole("menuitem", { name: "Unlock" })).toBeInTheDocument();
  });

  it("stays shut when there's nothing to act on", () => {
    render(<MenuHarness actions={fakeActions()} canOpen={() => false} />);
    longPress();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("leaves a mouse's right-click on bare board to the browser, with no board menu", () => {
    render(<MenuHarness actions={fakeActions()} />);
    const e = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
    act(() => {
      screen.getByTestId("item").dispatchEvent(e);
    });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(e.defaultPrevented).toBe(false);
  });
});

function fakeBoardActions() {
  return {
    paste: vi.fn(),
    addSticky: vi.fn(),
    addText: vi.fn(),
    comment: vi.fn(),
    say: vi.fn(),
    react: vi.fn(),
    selectAll: vi.fn(),
    fit: vi.fn(),
  } satisfies BoardMenuActions;
}

function BoardMenuHarness(props: {
  role: BoardRole;
  actions: BoardMenuActions;
  selectMore?: boolean;
  onSelectMoreChange?: (on: boolean) => void;
  onClose?: () => void;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={viewportRef} data-testid="viewport" tabIndex={-1}>
      <BoardContextMenu
        at={{ x: 120, y: 200, side: "top" }}
        onClose={props.onClose ?? (() => {})}
        role={props.role}
        actions={props.actions}
        selectMore={props.selectMore ?? false}
        onSelectMoreChange={props.onSelectMoreChange ?? (() => {})}
        viewportRef={viewportRef}
      />
    </div>
  );
}

describe("BoardContextMenu", () => {
  /** Every row, plain and checkbox, in order. */
  const menuRows = (menu: HTMLElement) =>
    Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemcheckbox"]'));
  const rows = (menu: HTMLElement) =>
    menuRows(menu).map((el) => el.getAttribute("aria-label") ?? el.textContent);

  it("gives an editor everything, in groups", () => {
    render(<BoardMenuHarness role="editor" actions={fakeBoardActions()} />);
    const menu = screen.getByRole("menu", { name: "Board actions" });
    expect(rows(menu)).toEqual([
      "Paste",
      "Add sticky here",
      "Add text here",
      "Comment here",
      "Say something",
      "React thumbs up",
      "React heart",
      "React laughing",
      "React party",
      "React thinking",
      "React eyes",
      "Select all",
      "Select more",
      "Fit",
    ]);
    expect(within(menu).getAllByRole("separator")).toHaveLength(3);
    // The reactions are one row, named as a group.
    expect(within(menu).getByRole("group", { name: "React" })).toHaveClass("flex");
    // Every row reaches 44 px on touch.
    for (const row of menuRows(menu)) expect(row).toHaveClass("pointer-coarse:min-h-11");
  });

  it("keeps a commenter to viewing and commenting, a viewer to viewing", () => {
    expect(boardMenuItems("commenter")).toEqual([["comment"], ["fit"]]);
    expect(boardMenuItems("viewer")).toEqual([["fit"]]);
    render(<BoardMenuHarness role="viewer" actions={fakeBoardActions()} />);
    expect(rows(screen.getByRole("menu"))).toEqual(["Fit"]);
  });

  it("is dark like the board, over the board's layers, clear of its chrome", () => {
    render(<BoardMenuHarness role="editor" actions={fakeBoardActions()} />);
    const menu = screen.getByRole("menu", { name: "Board actions" });
    // Portalled to <body> (for now), so it carries the board's theme class.
    expect(menu).toHaveClass("board-stage", "bg-popover");
    expect(menu.closest('[data-testid="viewport"]')).toBeNull();
    expect(menu.style.zIndex).toBe("10000");
    expect(BOARD_MENU_COLLISION_PADDING).toEqual({ top: 64, right: 8, bottom: 72, left: 64 });
  });

  it("runs each row's handler", () => {
    const actions = fakeBoardActions();
    const { unmount } = render(<BoardMenuHarness role="editor" actions={actions} />);
    fireEvent.click(screen.getByRole("menuitem", { name: "React party" }));
    expect(actions.react).toHaveBeenCalledWith("🎉");
    unmount();
    for (const [name, key] of [
      ["Paste", "paste"],
      ["Add sticky here", "addSticky"],
      ["Add text here", "addText"],
      ["Comment here", "comment"],
      ["Say something", "say"],
      ["Select all", "selectAll"],
      ["Fit", "fit"],
    ] as const) {
      const { unmount: close } = render(<BoardMenuHarness role="editor" actions={actions} />);
      fireEvent.click(screen.getByRole("menuitem", { name }));
      expect(actions[key]).toHaveBeenCalledTimes(1);
      close();
    }
  });

  it("turns Select more on and off", () => {
    const onSelectMoreChange = vi.fn();
    const { rerender } = render(
      <BoardMenuHarness
        role="editor"
        actions={fakeBoardActions()}
        onSelectMoreChange={onSelectMoreChange}
      />
    );
    const item = screen.getByRole("menuitemcheckbox", { name: "Select more" });
    expect(item).toHaveAttribute("aria-checked", "false");
    fireEvent.click(item);
    expect(onSelectMoreChange).toHaveBeenCalledWith(true);
    rerender(
      <BoardMenuHarness
        role="editor"
        actions={fakeBoardActions()}
        selectMore
        onSelectMoreChange={onSelectMoreChange}
      />
    );
    expect(screen.getByRole("menuitemcheckbox", { name: "Select more" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
  });

  describe("placement", () => {
    const at = (clientX: number, clientY: number) => ({ clientX, clientY });
    const menu = boardMenuSize("editor");

    it("measures an editor's menu: nine 44 px rows, six reactions wide", () => {
      expect(menu).toEqual({ width: 274, height: 431 });
    });

    it("counts a facilitator's Session timer… row: beside the finger where only a shorter menu fits above", () => {
      // Its 44 px row and a separator.
      expect(boardMenuSize("editor", { sessionTimer: true })).toEqual({
        width: 274,
        height: 431 + 44 + 9,
      });
      expect(boardMenuSize("viewer", { sessionTimer: true }).height).toBe(
        boardMenuSize("viewer").height + 53
      );
      // 434 px above the finger: an editor's 431 px menu fits there, a
      // facilitator's 484 doesn't, and opens beside it instead.
      const board = { left: 200, top: 150, width: 1100, height: 700 };
      const screen = { width: 1440, height: 900 };
      expect(boardMenuPlacement("editor", at(700, 660), board, screen).side).toBe("top");
      expect(
        boardMenuPlacement("editor", at(700, 660), board, screen, undefined, { sessionTimer: true })
      ).toEqual({ side: "right", within: "board" });
    });

    it("opens above the finger inside the board, clear of its chrome, on a desktop", () => {
      const board = { left: 200, top: 150, width: 1100, height: 700 };
      const screen = { width: 1440, height: 900 };
      expect(boardMenuPlacement("editor", at(700, 300), board, screen)).toEqual({
        side: "top",
        within: "board",
      });
      // Mid-board it fits neither above nor below the finger: beside it.
      expect(boardMenuPlacement("editor", at(700, 500), board, screen)).toEqual({
        side: "right",
        within: "board",
      });
    });

    it.each([
      ["375 x 667", { width: 375, height: 667 }, { left: 0, top: 100, width: 375, height: 520 }],
      ["390 x 844", { width: 390, height: 844 }, { left: 0, top: 100, width: 390, height: 700 }],
    ])("never opens beside a finger it can't fit beside, on a %s phone", (_size, screen, board) => {
      // The reported case: mid-screen, where it used to run 92 px off it.
      expect(boardMenuPlacement("editor", at(180, 330), board, screen).side).toBe("top");
      for (let x = 0; x <= screen.width; x += 5) {
        for (let y = board.top; y <= board.top + board.height; y += 5) {
          const p = boardMenuPlacement("editor", at(x, y), board, screen);
          if (p.side !== "right") continue;
          const room = p.within === "screen" ? 8 : BOARD_MENU_COLLISION_PADDING.right;
          const rightOk = x + 12 + menu.width <= screen.width - room;
          const leftOk = x - 12 - menu.width >= 8;
          expect(rightOk || leftOk, `beside at (${x}, ${y})`).toBe(true);
        }
      }
    });

    it("takes the whole screen on a landscape phone, beside the finger", () => {
      // The board is about 300 px tall: less its chrome, it held ~4 rows.
      const board = { left: 0, top: 60, width: 812, height: 300 };
      const screen = { width: 812, height: 375 };
      expect(boardMenuPlacement("editor", at(400, 200), board, screen)).toEqual({
        side: "right",
        within: "screen",
      });
    });

    it("fits a viewer's one row above the finger anywhere", () => {
      const board = { left: 0, top: 60, width: 812, height: 300 };
      expect(
        boardMenuPlacement("viewer", at(187, 200), board, { width: 812, height: 375 })
      ).toEqual({ side: "top", within: "board" });
    });
  });
});
