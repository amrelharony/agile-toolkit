import { useRef } from "react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";

/**
 * The long-press menu (mobile audit #1): a held finger dispatched a
 * `contextmenu` nothing listened for. It's now marked as a long-press and
 * opens a menu at the touch point whose items call the board's shortcut
 * handlers. A mouse right-click still gets the browser's own menu.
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
  objectMenuSide,
} from "@/app/(tools)/canvas/components/canvas-object-menu";
import {
  BoardContextMenu,
  BOARD_MENU_COLLISION_PADDING,
  boardMenuItems,
  boardMenuSide,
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

describe("objectMenuSide", () => {
  it("opens above the finger when the whole menu fits above or below it", () => {
    // Portrait phones: room above (or below, where Radix flips it).
    expect(objectMenuSide(400, 640)).toBe("top");
    expect(objectMenuSide(120, 915)).toBe("top");
    expect(objectMenuSide(320, 640)).toBe("top");
  });

  it("opens beside the finger on a landscape phone, so Delete isn't scrolled away", () => {
    // 812x375: about 170 px above and below the middle; the menu is ~290.
    expect(objectMenuSide(187, 375)).toBe("right");
    expect(objectMenuSide(100, 375)).toBe("right");
    // Near the top of the same screen it fits below, where Radix flips it.
    expect(objectMenuSide(40, 375)).toBe("top");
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
    expect(items.map((i) => i.textContent)).toEqual([
      "Duplicate",
      "Copy",
      "Bring to front",
      "Send to back",
      "Lock",
      "Delete",
    ]);
    // Every row reaches 44 px on touch.
    for (const item of items) expect(item).toHaveClass("pointer-coarse:min-h-11");
  });

  it("runs the shared handler for each pick", () => {
    const actions = fakeActions();
    render(<MenuHarness actions={actions} />);
    const pick = (name: string) => {
      longPress();
      fireEvent.click(screen.getByRole("menuitem", { name }));
    };
    pick("Delete");
    expect(actions.deleteSelected).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    pick("Duplicate");
    pick("Copy");
    pick("Bring to front");
    pick("Send to back");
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

  it("leaves a mouse right-click to the browser (desktop unchanged)", () => {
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

  it("opens above the finger, or beside it where it fits neither way", () => {
    // An editor's menu is ~14 rows' worth of 44 px: beside on a landscape phone.
    expect(boardMenuSide("editor", 400, 915)).toBe("top");
    expect(boardMenuSide("editor", 187, 375)).toBe("right");
    // A viewer's one row fits anywhere.
    expect(boardMenuSide("viewer", 187, 375)).toBe("top");
  });
});
