import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { boardActions } from "./board-bars-harness";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CANVAS_BOARD_ATTR,
  CANVAS_ZOOM_CHORDS,
  ROVING_TOOLBAR_ATTR,
  claimPanelEscape,
  controlOwnsKey,
  defaultCanvasShortcuts,
  escapeTakenAbove,
  makeShortcutHandler,
  rovingToolbarKeyDown,
} from "@/lib/whiteboard/keyboard";
import { describeSelection } from "@/lib/whiteboard/search";
import { TableObject } from "@/app/(tools)/canvas/components/objects/table-object";
import {
  ZOOM_STEP,
  useKeyboardZoomActions,
  zoomStep,
} from "@/app/(tools)/canvas/hooks/use-pan-zoom-controls";
import { useFocusBoardOnMount } from "@/app/(tools)/canvas/hooks/use-contextual-shortcuts";
import { ToolbarLeft } from "@/app/(tools)/canvas/components/toolbar-left";
import { ActivityStream } from "@/app/(tools)/canvas/components/activity-stream";
import { BoardBar } from "@/app/(tools)/canvas/components/board-bar";
import { FindBar } from "@/app/(tools)/canvas/components/find-bar";
import { PropertyPanel } from "@/app/(tools)/canvas/components/property-panel";
import { useCanvasStore, type CanvasTool } from "@/app/(tools)/canvas/use-canvas-store";
import { shapeFixture, stickyFixture, tableFixture } from "./object-fixtures";

/**
 * WCAG 2.1.4 / 2.1.1 regressions for the whiteboard keyboard model:
 * single-key shortcuts only fire while focus is on the board, shortcuts
 * stand down for keys a focused control uses itself, the advertised zoom
 * chords and H (Pan) actually work, Tab-selection is announced, tables
 * have a keyboard route into cell editing, and the board keeps focus for
 * mouse users (on load and after a toolbar click) so those keys work.
 */

function dom() {
  const viewport = document.createElement("div");
  viewport.tabIndex = 0;
  const inner = document.createElement("button");
  viewport.append(inner);
  const outside = document.createElement("button");
  document.body.append(viewport, outside);
  return { viewport, inner, outside };
}

function press(target: Element, key: string, init: KeyboardEventInit = {}) {
  const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(e);
  return e;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("makeShortcutHandler scope", () => {
  function setup() {
    const { viewport, inner, outside } = dom();
    const setTool = vi.fn();
    const deleteSelected = vi.fn();
    const cancel = vi.fn();
    const undo = vi.fn();
    const handler = makeShortcutHandler(
      defaultCanvasShortcuts({ setTool, deleteSelected, cancel, undo }),
      { scope: () => viewport }
    );
    window.addEventListener("keydown", handler);
    const cleanup = () => window.removeEventListener("keydown", handler);
    return { viewport, inner, outside, setTool, deleteSelected, cancel, undo, cleanup };
  }

  it("fires tool letters and Delete only while focus is inside the board", () => {
    const { viewport, outside, setTool, deleteSelected, cleanup } = setup();
    press(viewport, "n");
    expect(setTool).toHaveBeenCalledWith("sticky");
    press(outside, "n");
    press(document.body, "r");
    press(outside, "Delete");
    expect(setTool).toHaveBeenCalledTimes(1);
    expect(deleteSelected).not.toHaveBeenCalled();
    press(viewport, "Delete");
    expect(deleteSelected).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it("keeps Escape and modifier chords window-wide", () => {
    const { outside, cancel, undo, cleanup } = setup();
    press(outside, "Escape");
    press(outside, "z", { ctrlKey: true });
    press(outside, "z", { metaKey: true });
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(undo).toHaveBeenCalled();
    cleanup();
  });

  it("lets a panel's Escape close the panel without clearing the selection", () => {
    // The board's handler is on window and was there first; a panel that
    // closes on Escape listens on document, which runs before window, and
    // marks the key handled.
    const { inner, cancel, cleanup } = setup();
    const closePanel = vi.fn();
    const onPanelKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      closePanel();
    };
    document.addEventListener("keydown", onPanelKey);
    press(inner, "Escape");
    expect(closePanel).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
    document.removeEventListener("keydown", onPanelKey);
    // With the panel gone, Escape is the board's again.
    press(inner, "Escape");
    expect(cancel).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it("binds H to the Pan tool the toolbar advertises", () => {
    const { viewport, setTool, cleanup } = setup();
    press(viewport, "h");
    expect(setTool).toHaveBeenCalledWith("hand");
    cleanup();
  });
});

describe("zoom chords", () => {
  // jsdom reports a non-Mac platform, so Mod = Ctrl.
  function setup(actions: Parameters<typeof defaultCanvasShortcuts>[0]) {
    const { viewport, outside } = dom();
    const handler = makeShortcutHandler(defaultCanvasShortcuts(actions), {
      scope: () => viewport,
      scopedChords: CANVAS_ZOOM_CHORDS,
    });
    window.addEventListener("keydown", handler);
    const cleanup = () => window.removeEventListener("keydown", handler);
    return { viewport, outside, cleanup };
  }

  it("zooms the board on Ctrl + = / - / 0 / 1 while it has focus", () => {
    const zoomIn = vi.fn();
    const zoomOut = vi.fn();
    const resetZoom = vi.fn();
    const fitToContent = vi.fn();
    const { viewport, cleanup } = setup({ zoomIn, zoomOut, resetZoom, fitToContent });
    expect(press(viewport, "=", { ctrlKey: true }).defaultPrevented).toBe(true);
    press(viewport, "-", { ctrlKey: true });
    press(viewport, "0", { ctrlKey: true });
    press(viewport, "1", { ctrlKey: true });
    expect(zoomIn).toHaveBeenCalledTimes(1);
    expect(zoomOut).toHaveBeenCalledTimes(1);
    expect(resetZoom).toHaveBeenCalledTimes(1);
    expect(fitToContent).toHaveBeenCalledTimes(1);
    cleanup();
  });

  it("leaves them to the browser's page zoom outside the board", () => {
    const zoomIn = vi.fn();
    const { outside, cleanup } = setup({ zoomIn });
    const e = press(outside, "=", { ctrlKey: true });
    expect(zoomIn).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(false);
    cleanup();
  });

  it("doesn't swallow a chord whose action isn't wired", () => {
    const zoomIn = vi.fn();
    const { viewport, cleanup } = setup({ zoomIn });
    // zoomOut / resetZoom were bound to no-ops and still preventDefault()ed.
    expect(press(viewport, "-", { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(press(viewport, "0", { ctrlKey: true }).defaultPrevented).toBe(false);
    cleanup();
  });
});

describe("zoomStep", () => {
  it("zooms about the viewport centre by one step each way", () => {
    const size = { w: 800, h: 600 };
    const cam = { x: 0, y: 0, zoom: 1 };
    const zin = zoomStep(cam, size, 1);
    expect(zin.zoom).toBeCloseTo(ZOOM_STEP);
    // The world point under the centre stays put.
    expect(zin.x + 400 / zin.zoom).toBeCloseTo(400);
    expect(zin.y + 300 / zin.zoom).toBeCloseTo(300);
    expect(zoomStep(zin, size, -1).zoom).toBeCloseTo(1);
  });
});

describe("useKeyboardZoomActions", () => {
  it("drives the camera with the live camera, size and objects", () => {
    const setCamera = vi.fn();
    const objectsRef = { current: [{ x: 0, y: 0, w: 100, h: 100 }] };
    const { result, rerender } = renderHook(
      ({ zoom }) =>
        useKeyboardZoomActions({
          camera: { x: 0, y: 0, zoom },
          setCamera,
          size: { w: 800, h: 600 },
          objectsRef,
        }),
      { initialProps: { zoom: 1 } }
    );
    const first = result.current;
    rerender({ zoom: 2 });
    // Stable identity, so the shortcut listener doesn't rebind per camera tick…
    expect(result.current).toBe(first);
    // …but it reads the current camera.
    result.current.zoomIn();
    expect(setCamera.mock.calls[0][0].zoom).toBeCloseTo(2 * ZOOM_STEP);
    result.current.resetZoom();
    expect(setCamera.mock.calls[1][0]).toEqual({ x: 0, y: 0, zoom: 1 });
    result.current.fitToContent();
    expect(setCamera).toHaveBeenCalledTimes(3);
    expect(setCamera.mock.calls[2][0].zoom).toBeGreaterThan(1);
  });
});

describe("controlOwnsKey", () => {
  it("leaves Space / Enter to buttons and arrows to arrow-key widgets", () => {
    const { viewport, inner } = dom();
    const slider = document.createElement("div");
    slider.setAttribute("role", "slider");
    const select = document.createElement("select");
    document.body.append(slider, select);

    expect(controlOwnsKey(inner, " ")).toBe(true);
    expect(controlOwnsKey(inner, "Enter")).toBe(true);
    expect(controlOwnsKey(inner, "ArrowLeft")).toBe(false);
    expect(controlOwnsKey(slider, "ArrowLeft")).toBe(true);
    expect(controlOwnsKey(select, "ArrowDown")).toBe(true);
    // The board surface itself owns none of them.
    expect(controlOwnsKey(viewport, " ")).toBe(false);
    expect(controlOwnsKey(viewport, "ArrowUp")).toBe(false);
  });

  it("treats every key in a text field as the field's", () => {
    const input = document.createElement("input");
    document.body.append(input);
    expect(controlOwnsKey(input, "ArrowLeft")).toBe(true);
    expect(controlOwnsKey(input, " ")).toBe(true);
  });
});

describe("Escape in the canvas's own panels", () => {
  // Each one closes on an Escape from document (ahead of the board's
  // window listener) and marks it handled, so closing it keeps the
  // selection. A window listener could run after the board's and lose.
  // Each also leaves alone an Escape a menu or popover above already took.
  it.each([
    "share-modal.tsx",
    "import-modal.tsx",
    "template-gallery.tsx",
    "find-bar.tsx",
    "card-detail-modal.tsx",
    "diagram-shape-picker.tsx",
    // The dictation's own Escape (it moved there from the mic button: a
    // layout shows one trigger or another, and the key works with any).
    "../hooks/use-voice-input.ts",
    // The board's sheets (the comment thread, Activity, the AI insights).
    "canvas-sheet.tsx",
  ])("%s", (file) => {
    const src = readFileSync(
      join(process.cwd(), "src/app/(tools)/canvas/components", file),
      "utf8"
    );
    expect(src).toContain('document.addEventListener("keydown", onKey)');
    expect(src).not.toContain('window.addEventListener("keydown", onKey)');
    expect(src).toContain("claimPanelEscape(e);");
    expect(src).toContain("escapeTakenAbove(e)");
  });

  // The drawers are board sheets now: CanvasSheet's closer (above) is
  // theirs, so they keep no keydown listener of their own.
  it.each(["comment-drawer.tsx", "activity-stream.tsx", "ai-insights-panel.tsx"])("%s", (file) => {
    const src = readFileSync(
      join(process.cwd(), "src/app/(tools)/canvas/components", file),
      "utf8"
    );
    expect(src).toContain("<CanvasSheet");
    expect(src).not.toContain('addEventListener("keydown"');
  });
});

describe("one Escape, one layer", () => {
  beforeAll(() => {
    // Radix menus lean on layout APIs jsdom doesn't have.
    Element.prototype.hasPointerCapture ??= () => false;
    Element.prototype.scrollIntoView ??= () => {};
  });

  /** The board's Escape (cancel, else clear the selection), on window. */
  function boardEscape() {
    const cancel = vi.fn();
    const handler = makeShortcutHandler(defaultCanvasShortcuts({ cancel }));
    window.addEventListener("keydown", handler);
    return { cancel, cleanup: () => window.removeEventListener("keydown", handler) };
  }

  /** A panel's closer, as the canvas's panels write it. */
  function panelCloser(close: () => void) {
    return (e: KeyboardEvent) => {
      if (e.key !== "Escape" || escapeTakenAbove(e)) return;
      claimPanelEscape(e);
      close();
    };
  }

  it("leaves an Escape a layer above took to that layer", () => {
    // In the app React's root is document, so a React onKeyDown runs from a
    // document listener added before any panel's, and its stopPropagation
    // can't stop the panels' listeners there. Radix menus close from a
    // document capture listener. Either way preventDefault is the signal.
    const reactRoot = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };
    document.addEventListener("keydown", reactRoot);
    const closePanel = vi.fn();
    const panel = panelCloser(closePanel);
    document.addEventListener("keydown", panel);
    const { cancel, cleanup } = boardEscape();
    const button = document.createElement("button");
    document.body.append(button);

    press(button, "Escape");
    expect(closePanel).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();

    document.removeEventListener("keydown", reactRoot);
    const radixMenu = (e: KeyboardEvent) => e.preventDefault();
    document.addEventListener("keydown", radixMenu, true);
    press(button, "Escape");
    expect(closePanel).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();

    // With the menu gone, the Escape is the panel's again.
    document.removeEventListener("keydown", radixMenu, true);
    press(button, "Escape");
    expect(closePanel).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
    document.removeEventListener("keydown", panel);
    cleanup();
  });

  it("still closes every open panel on one Escape, as before, keeping the selection", () => {
    // Panels run in mount order; if the first one's claim stopped the
    // rest, Escape in the newer panel (in use) would close the older one.
    const closeFind = vi.fn();
    const closeShare = vi.fn();
    const find = panelCloser(closeFind);
    const share = panelCloser(closeShare);
    document.addEventListener("keydown", find);
    document.addEventListener("keydown", share);
    const { cancel, cleanup } = boardEscape();
    press(document.body, "Escape");
    expect(closeFind).toHaveBeenCalledTimes(1);
    expect(closeShare).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
    document.removeEventListener("keydown", find);
    document.removeEventListener("keydown", share);
    cleanup();
  });

  const panels = {
    Find: (onClose: () => void) => (
      <FindBar
        objects={[]}
        viewportSize={{ w: 800, h: 600 }}
        onPanToRect={vi.fn()}
        onSelect={vi.fn()}
        onClose={onClose}
      />
    ),
    Activity: (onClose: () => void) => <ActivityStream boardId="b1" onClose={onClose} />,
  };

  it.each(Object.keys(panels) as (keyof typeof panels)[])(
    "closing the board's menu with Escape leaves %s open",
    async (name) => {
      const { cancel, cleanup } = boardEscape();
      const onClose = vi.fn();
      try {
        render(
          <>
            {panels[name](onClose)}
            <BoardBar mode="editor" actions={boardActions()} onExport={() => {}} />
          </>
        );
        const menuButton = screen.getByRole("button", { name: /Board menu$/ });
        menuButton.focus();
        fireEvent.keyDown(menuButton, { key: "ArrowDown" });
        await waitFor(() => expect(screen.queryByRole("menu")).not.toBeNull());
        fireEvent.keyDown(document.activeElement as Element, { key: "Escape" });
        await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
        expect(onClose).not.toHaveBeenCalled();
        expect(cancel).not.toHaveBeenCalled();

        // The next Escape is the panel's, and the selection still stays.
        fireEvent.keyDown(menuButton, { key: "Escape" });
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(cancel).not.toHaveBeenCalled();
      } finally {
        cleanup();
      }
    }
  );

  it("closes Activity on Escape without clearing the selection", () => {
    const onClose = vi.fn();
    render(<ActivityStream boardId="b1" onClose={onClose} />);
    // The board re-adds its window listener on every selection change, so
    // it often runs after the panel's: on window too, the panel's
    // stopPropagation couldn't stop it.
    const { cancel, cleanup } = boardEscape();
    press(screen.getByRole("button", { name: /close/i }), "Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
    cleanup();
  });

  it("the Tags popover marks its Escape handled, so Find and the drawer stay open", () => {
    const closeDrawer = vi.fn();
    render(
      <>
        <ActivityStream boardId="b1" onClose={closeDrawer} />
        <PropertyPanel
          selection={[shapeFixture("rect", { tags: ["alpha"] })]}
          selectionBbox={{ x: 100, y: 200, w: 200, h: 160 }}
          camera={{ x: 0, y: 0, zoom: 1 }}
          viewportHeight={600}
          onPatch={vi.fn()}
        />
      </>
    );
    const tagsButton = screen.getByRole("button", { name: "Tags" });
    fireEvent.click(tagsButton);
    const remove = screen.getByRole("button", { name: "Remove tag alpha" });
    remove.focus();
    // fireEvent returns false when a handler called preventDefault().
    expect(fireEvent.keyDown(remove, { key: "Escape" })).toBe(false);
    expect(screen.queryByRole("dialog", { name: "Tags" })).toBeNull();
    expect(document.activeElement).toBe(tagsButton);
    expect(closeDrawer).not.toHaveBeenCalled();
  });

  it("so does a sticky's colour popover, focus back on its chip", () => {
    const closeDrawer = vi.fn();
    render(
      <>
        <ActivityStream boardId="b1" onClose={closeDrawer} />
        <PropertyPanel
          selection={[stickyFixture({ color: "#bef264" })]}
          selectionBbox={{ x: 100, y: 200, w: 200, h: 160 }}
          camera={{ x: 0, y: 0, zoom: 1 }}
          viewportHeight={600}
          onPatch={vi.fn()}
        />
      </>
    );
    const chip = screen.getByRole("button", { name: "Sticky colour: Lime" });
    fireEvent.click(chip);
    // Focus starts on the colour the note has.
    const lime = screen.getByRole("button", { name: "Sticky colour Lime" });
    expect(document.activeElement).toBe(lime);
    expect(fireEvent.keyDown(lime, { key: "Escape" })).toBe(false);
    expect(screen.queryByRole("dialog", { name: "Sticky colour" })).toBeNull();
    expect(document.activeElement).toBe(chip);
    expect(closeDrawer).not.toHaveBeenCalled();
  });
});

describe("roving toolbars", () => {
  function toolbar(attrs: Record<string, string> = {}, labels = ["One", "Two", "Three"]) {
    const bar = document.createElement("div");
    bar.setAttribute("role", "toolbar");
    for (const [k, v] of Object.entries(attrs)) bar.setAttribute(k, v);
    const buttons = labels.map((label) => {
      const b = document.createElement("button");
      b.textContent = label;
      bar.append(b);
      return b;
    });
    document.body.append(bar);
    return { bar, buttons };
  }

  function key(target: Element, k: string, init: KeyboardEventInit = {}) {
    const e = new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...init });
    Object.defineProperty(e, "target", { value: target });
    return { handled: rovingToolbarKeyDown(e), e };
  }

  it("moves focus along a marked toolbar with the arrows, wrapping, and Home / End", () => {
    const { buttons } = toolbar({ [ROVING_TOOLBAR_ATTR]: "" });
    buttons[0].focus();
    const first = key(buttons[0], "ArrowRight");
    expect(first.handled).toBe(true);
    expect(first.e.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(buttons[1]);
    key(buttons[1], "ArrowLeft");
    expect(document.activeElement).toBe(buttons[0]);
    key(buttons[0], "ArrowLeft");
    expect(document.activeElement).toBe(buttons[2]);
    key(buttons[2], "ArrowRight");
    expect(document.activeElement).toBe(buttons[0]);
    key(buttons[0], "End");
    expect(document.activeElement).toBe(buttons[2]);
    key(buttons[2], "Home");
    expect(document.activeElement).toBe(buttons[0]);
    // Up / Down belong to the other axis.
    expect(key(buttons[0], "ArrowDown").handled).toBe(false);
  });

  it("uses Up / Down on a vertical toolbar and skips disabled buttons", () => {
    const { buttons } = toolbar({ [ROVING_TOOLBAR_ATTR]: "", "aria-orientation": "vertical" });
    buttons[1].disabled = true;
    buttons[0].focus();
    key(buttons[0], "ArrowDown");
    expect(document.activeElement).toBe(buttons[2]);
    key(buttons[2], "ArrowUp");
    expect(document.activeElement).toBe(buttons[0]);
    expect(key(buttons[0], "ArrowRight").handled).toBe(false);
  });

  it("skips buttons that aren't displayed (the slots a compact dock has no room for)", () => {
    const { buttons } = toolbar({ [ROVING_TOOLBAR_ATTR]: "" }, ["One", "Two", "Three", "Four"]);
    // jsdom reads an inline display, as a browser reads the dock's
    // container query hiding a slot.
    buttons[1].style.display = "none";
    buttons[3].style.display = "none";
    buttons[0].focus();
    key(buttons[0], "ArrowRight");
    expect(document.activeElement).toBe(buttons[2]);
    key(buttons[2], "ArrowRight");
    expect(document.activeElement).toBe(buttons[0]);
    key(buttons[0], "End");
    expect(document.activeElement).toBe(buttons[2]);
    key(buttons[2], "ArrowLeft");
    expect(document.activeElement).toBe(buttons[0]);
  });

  it("leaves a toolbar without the mark alone (the property bar's arrows still nudge)", () => {
    const { buttons } = toolbar();
    buttons[0].focus();
    const { handled, e } = key(buttons[0], "ArrowRight");
    expect(handled).toBe(false);
    expect(e.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(buttons[0]);
    // …and the board's arrow keys still apply there.
    expect(controlOwnsKey(buttons[0], "ArrowRight")).toBe(false);
  });

  it("owns the arrows inside a marked toolbar, so the board's nudge stands down", () => {
    const { buttons } = toolbar({ [ROVING_TOOLBAR_ATTR]: "" });
    expect(controlOwnsKey(buttons[0], "ArrowLeft")).toBe(true);
    expect(controlOwnsKey(buttons[0], "Enter")).toBe(true);
  });

  it("ignores modified keys and text fields", () => {
    const { bar, buttons } = toolbar({ [ROVING_TOOLBAR_ATTR]: "" });
    buttons[0].focus();
    expect(key(buttons[0], "ArrowRight", { ctrlKey: true }).handled).toBe(false);
    const input = document.createElement("input");
    bar.append(input);
    expect(key(input, "ArrowRight").handled).toBe(false);
  });
});

describe("describeSelection", () => {
  it("names the kind and text of a single selected object", () => {
    expect(describeSelection([stickyFixture({ content: "<p>Ship it</p>" })])).toBe(
      "Sticky note: Ship it, selected"
    );
    expect(describeSelection([stickyFixture({ content: "Blocked", locked: true })])).toBe(
      "Sticky note: Blocked, locked, selected"
    );
  });

  it("counts multi-selections and is silent when nothing is selected", () => {
    expect(describeSelection([stickyFixture(), stickyFixture()])).toBe("2 objects selected");
    expect(describeSelection([])).toBe("");
  });
});

describe("TableObject keyboard edit route", () => {
  it("opens the first cell when the board flags it as editing, and hands back on Esc", () => {
    const onEditEnd = vi.fn();
    const table = tableFixture();
    const { rerender } = render(
      <TableObject object={table} selected readOnly={false} onMutate={vi.fn()} editing={false} />
    );
    expect(screen.queryByRole("textbox")).toBeNull();

    rerender(
      <TableObject
        object={table}
        selected
        readOnly={false}
        onMutate={vi.fn()}
        editing
        onEditEnd={onEditEnd}
      />
    );
    const cell = screen.getByRole("textbox", { name: "Header, column 1" });
    expect(document.activeElement).toBe(cell);
    expect(onEditEnd).not.toHaveBeenCalled();

    act(() => {
      fireEvent.keyDown(cell, { key: "Escape" });
    });
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(onEditEnd).toHaveBeenCalledTimes(1);
  });

  it("hands straight back when the table is locked", () => {
    const onEditEnd = vi.fn();
    render(
      <TableObject
        object={tableFixture({ locked: true })}
        selected
        readOnly={false}
        onMutate={vi.fn()}
        editing
        onEditEnd={onEditEnd}
      />
    );
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(onEditEnd).toHaveBeenCalledTimes(1);
  });
});

describe("board focus for mouse users", () => {
  function board() {
    const el = document.createElement("div");
    el.tabIndex = 0;
    el.setAttribute(CANVAS_BOARD_ATTR, "");
    document.body.append(el);
    return el;
  }

  /** Mouse click as a browser does it: mousedown moves focus to the
   *  button unless it was default-prevented (jsdom doesn't do this). */
  function mouseClick(el: HTMLElement) {
    if (fireEvent.mouseDown(el)) el.focus();
    fireEvent.mouseUp(el);
    fireEvent.click(el, { detail: 1 });
  }

  afterEach(() => {
    act(() => useCanvasStore.setState({ tool: "select" }));
  });

  it("focuses the board on mount when nothing else has focus", () => {
    const el = board();
    expect(document.activeElement).toBe(document.body);
    renderHook(() => useFocusBoardOnMount({ current: el }));
    expect(document.activeElement).toBe(el);
  });

  it("never takes focus from something that already has it", () => {
    const el = board();
    const input = document.createElement("input");
    document.body.append(input);
    input.focus();
    renderHook(() => useFocusBoardOnMount({ current: el }));
    expect(document.activeElement).toBe(input);
  });

  it("tool buttons don't take focus on mousedown", () => {
    board();
    render(<ToolbarLeft />);
    const sticky = screen.getByRole("button", { name: "Sticky" });
    // fireEvent returns false when the handler called preventDefault().
    expect(fireEvent.mouseDown(sticky)).toBe(false);
    // Nor does a group's button, or a tool in the flyout it opens.
    const shapes = screen.getByRole("button", { name: "Shapes: Rectangle" });
    expect(fireEvent.mouseDown(shapes)).toBe(false);
    fireEvent.click(shapes, { detail: 1 });
    expect(fireEvent.mouseDown(screen.getByRole("button", { name: "Ellipse" }))).toBe(false);
  });

  it("keeps letter shortcuts working after a tool is picked with the mouse", async () => {
    const el = board();
    el.focus();
    const handler = makeShortcutHandler(
      defaultCanvasShortcuts({
        setTool: (t) => useCanvasStore.getState().setTool(t as CanvasTool),
      }),
      { scope: () => el }
    );
    window.addEventListener("keydown", handler);
    render(<ToolbarLeft />);

    mouseClick(screen.getByRole("button", { name: "Shapes: Rectangle" }));
    expect(useCanvasStore.getState().tool).toBe("rect");
    expect(document.activeElement).toBe(el);
    expect(screen.getByRole("button", { name: "Diamond" })).toBeInTheDocument();

    // With the flyout open too, which closes as the tool changes.
    press(document.activeElement as Element, "n");
    expect(useCanvasStore.getState().tool).toBe("sticky");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Diamond" })).toBeNull());
    window.removeEventListener("keydown", handler);
  });

  it("brings focus back to the board from a field outside it", () => {
    const el = board();
    const input = document.createElement("input");
    document.body.append(input);
    input.focus();
    render(<ToolbarLeft />);
    mouseClick(screen.getByRole("button", { name: "Pen: Pen" }));
    expect(document.activeElement).toBe(el);
  });
});
