import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { setScroll } from "./scroll-metrics";

/**
 * The tool rail down the board's left side: twelve buttons in five
 * sections (lib/tool-rail), tools of one kind sharing a button that opens
 * them beside it. Where a board is too short for it, it scrolls and the
 * end that still hides tools fades on touch. Its More shapes picker is
 * portalled out of the rail, so it takes focus when it opens and stays on
 * screen next to a low button.
 *
 * A phone's board is compact and has no rail (its thumb dock holds the
 * tools); a tablet's buttons are 44 px.
 */

import { ToolbarLeft } from "@/app/(tools)/canvas/components/toolbar-left";
import { clampMenuTop } from "@/app/(tools)/canvas/components/diagram-shape-picker";
import { DIAGRAM_SHAPE_KINDS } from "@/app/(tools)/canvas/components/objects/diagram-shape";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { TOOL_CATALOG } from "@/app/(tools)/canvas/lib/tool-catalog";
import { RAIL } from "@/app/(tools)/canvas/lib/tool-rail";
import {
  BOARD_PORTAL_HOST_ATTR,
  BoardPortalHost,
} from "@/app/(tools)/canvas/components/board-portal-host";
import { BOARD_Z } from "@/app/(tools)/canvas/lib/layers";
import {
  COARSE_SCROLL_FADE,
  readScrollEdges,
  scrollFadeMask,
} from "@/app/(tools)/canvas/hooks/use-scroll-edges";

const rail = () => screen.getByRole("toolbar", { name: "Canvas tools" });
const fade = (el: HTMLElement) => el.style.getPropertyValue("--scroll-fade");

const names = () =>
  within(rail())
    .getAllByRole("button")
    .map((b) => b.getAttribute("aria-label"));
/** A mouse's click (the keyboard's has no detail). */
const click = (el: Element) => fireEvent.click(el, { detail: 1 });

describe("ToolbarLeft position", () => {
  it("stands down the left, centred between the top bars and the board's foot", () => {
    render(<ToolbarLeft />);
    // Under the bars, which end at 58 px with a mouse and 66 px on touch.
    expect(rail()).toHaveClass(
      "left-3",
      "top-[4.25rem]",
      "pointer-coarse:top-[4.75rem]",
      "bottom-3",
      "my-auto",
      "h-max",
      "max-h-[calc(100%-5rem)]"
    );
  });

  it("isn't on a compact board, whose dock holds the tools", () => {
    render(<ToolbarLeft />);
    expect(rail().className).not.toMatch(/(^|\s)sm:/);
    expect(rail()).toHaveClass("compact-board:!hidden");
  });
});

describe("ToolbarLeft's twelve buttons", () => {
  afterEach(() => {
    act(() => useCanvasStore.setState({ tool: "select" }));
  });

  it("has the tools used all the time, and the rest by kind", () => {
    render(<ToolbarLeft />);
    expect(names()).toEqual([
      "Select",
      "Pan",
      "Sticky",
      "Card",
      "Text",
      "Shapes: Rectangle",
      "Lines: Arrow",
      "Pen: Pen",
      "Image",
      "Frame",
      "Widgets",
      "Comment",
    ]);
  });

  it("leaves no tool out, and has none twice", () => {
    const onRail = RAIL.flat().flatMap((slot) =>
      slot.kind === "tool" ? [slot.id] : slot.kind === "group" ? slot.tools.map((t) => t.id) : []
    );
    expect([...onRail].sort()).toEqual(TOOL_CATALOG.map((t) => t.id).sort());
  });

  it("sizes its buttons by pointer: 44 px on touch, at any width", () => {
    render(<ToolbarLeft />);
    for (const b of within(rail()).getAllByRole("button")) {
      expect(b).toHaveClass("pointer-coarse:w-11", "pointer-coarse:h-11");
      // No width breakpoint resizes them (a narrow window with a mouse
      // keeps the dense rail).
      expect(b.className).not.toMatch(/(sm|md):[wh]-/);
    }
  });

  it("arms a group's usual tool on a click, and opens the rest beside the rail", () => {
    render(
      <BoardPortalHost>
        <ToolbarLeft />
      </BoardPortalHost>
    );
    click(within(rail()).getByRole("button", { name: "Shapes: Rectangle" }));
    expect(useCanvasStore.getState().tool).toBe("rect");
    const flyout = screen.getByRole("toolbar", { name: "Shapes" });
    // Radix's popover is a dialog: named for the group, not a bare "dialog".
    expect(screen.getByRole("dialog", { name: "Shapes" })).toContainElement(flyout);
    // In the board's portal host, over its sheets, a roving toolbar.
    expect(document.querySelector(`[${BOARD_PORTAL_HOST_ATTR}]`)).toContainElement(flyout);
    expect(rail().contains(flyout)).toBe(false);
    expect(flyout).toHaveAttribute("data-roving-toolbar");
    expect((flyout.closest("[style*='z-index']") as HTMLElement).style.zIndex).toBe(
      String(BOARD_Z.chromeMenu)
    );
    // Each with its name and its key.
    expect(
      within(flyout)
        .getAllByRole("button")
        .map((b) => b.textContent)
    ).toEqual(["RectangleR", "EllipseO", "DiamondD", "Triangle", "More shapes…"]);

    // A pick arms it, closes the flyout, and the button wears it from then.
    click(within(flyout).getByRole("button", { name: "Diamond" }));
    expect(useCanvasStore.getState().tool).toBe("diamond");
    expect(screen.queryByRole("toolbar", { name: "Shapes" })).toBeNull();
    expect(within(rail()).getByRole("button", { name: "Shapes: Diamond" })).toHaveClass(
      "text-accent"
    );
    act(() => useCanvasStore.getState().setTool("select"));
    click(within(rail()).getByRole("button", { name: "Shapes: Diamond" }));
    expect(useCanvasStore.getState().tool).toBe("diamond");
  });

  it("only opens the widgets, which are too unlike for one to stand for all", () => {
    render(<ToolbarLeft />);
    click(within(rail()).getByRole("button", { name: "Widgets" }));
    expect(useCanvasStore.getState().tool).toBe("select");
    const flyout = screen.getByRole("toolbar", { name: "Widgets" });
    expect(
      within(flyout)
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label"))
    ).toEqual(["Kanban", "Table", "Mind map", "Timer", "Vote"]);
    click(within(flyout).getByRole("button", { name: "Table" }));
    expect(useCanvasStore.getState().tool).toBe("table");
    expect(names()).toContain("Widgets: Table");
    act(() => useCanvasStore.getState().setTool("select"));
    expect(names()).toContain("Widgets");
  });

  it("wears a tool turned on with its key", () => {
    render(<ToolbarLeft />);
    act(() => useCanvasStore.getState().setTool("connector"));
    expect(within(rail()).getByRole("button", { name: "Lines: Connector" })).toHaveClass(
      "text-accent"
    );
  });

  it("moves the keyboard into the flyout, and back to its button on Escape", async () => {
    render(<ToolbarLeft />);
    const button = within(rail()).getByRole("button", { name: "Pen: Pen" });
    act(() => button.focus());
    fireEvent.click(button, { detail: 0 });
    const flyout = screen.getByRole("toolbar", { name: "Pen" });
    expect(flyout.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("toolbar", { name: "Pen" })).toBeNull());
    await waitFor(() => expect(button).toHaveFocus());
  });
});

/** Opens Shapes, then its More shapes…; returns the Shapes button, the picker's anchor. */
function openMoreShapes(): HTMLElement {
  const button = within(rail()).getByRole("button", { name: /^Shapes/ });
  click(button);
  click(screen.getByRole("button", { name: "More shapes…" }));
  return button;
}

describe("ToolbarLeft scroll cue", () => {
  it("fades the end that still hides tools, on touch only", () => {
    render(<ToolbarLeft />);
    const el = rail();
    expect(el).toHaveClass(...COARSE_SCROLL_FADE.split(" "));
    expect(fade(el)).toBe("none");

    // A rail taller than its board: more below.
    setScroll(el, { scrollTop: 0, clientHeight: 420, scrollHeight: 958 });
    fireEvent.scroll(el);
    expect(fade(el)).toBe(scrollFadeMask("y", { before: false, after: true }));

    // Partway: both ends.
    setScroll(el, { scrollTop: 200 });
    fireEvent.scroll(el);
    expect(fade(el)).toBe(scrollFadeMask("y", { before: true, after: true }));

    // At the end: only the top.
    setScroll(el, { scrollTop: 538 });
    fireEvent.scroll(el);
    expect(fade(el)).toBe(scrollFadeMask("y", { before: true, after: false }));
  });

  it("opens the diagram picker outside the rail, so the fade can't clip it", () => {
    render(<ToolbarLeft />);
    openMoreShapes();
    const picker = screen.getByRole("dialog", { name: "More shapes" });
    expect(rail().contains(picker)).toBe(false);
    expect(picker.parentElement?.parentElement).toBe(document.body);
  });
});

describe("ToolbarLeft diagram picker focus", () => {
  const initialPick = useCanvasStore.getState().pickedDiagramShape;
  afterEach(() => {
    useCanvasStore.setState({ pickedDiagramShape: initialPick, tool: "select" });
  });

  const openPicker = openMoreShapes;

  it("moves focus onto the picked shape when it opens (it sits at the end of <body>)", () => {
    const [kind, def] = Object.entries(DIAGRAM_SHAPE_KINDS)[1];
    useCanvasStore.setState({ pickedDiagramShape: kind });
    render(<ToolbarLeft />);
    openPicker();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: def.label }));
  });

  it("falls back to the first shape when the picked one isn't listed", () => {
    useCanvasStore.setState({ pickedDiagramShape: "" });
    render(<ToolbarLeft />);
    openPicker();
    const items = within(screen.getByRole("dialog", { name: "More shapes" })).getAllByRole(
      "button"
    );
    expect(document.activeElement).toBe(items[0]);
  });

  it("gives focus back to the Shapes button on Escape", () => {
    render(<ToolbarLeft />);
    const trigger = openPicker();
    // From the focused shape, as a real key press starts: the picker
    // listens on document, ahead of the board's window-level Escape.
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "More shapes" })).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("gives focus back to the Shapes button after a shape is picked", () => {
    render(<ToolbarLeft />);
    const trigger = openPicker();
    fireEvent.click(document.activeElement as HTMLElement);
    expect(screen.queryByRole("dialog", { name: "More shapes" })).toBeNull();
    expect(useCanvasStore.getState().tool).toBe("diagramShape");
    expect(document.activeElement).toBe(trigger);
  });

  it("closes on a press outside, which then takes focus as usual", () => {
    render(
      <>
        <ToolbarLeft />
        <button type="button">elsewhere</button>
      </>
    );
    const trigger = openPicker();
    const elsewhere = screen.getByRole("button", { name: "elsewhere" });
    // The press lands while the menu has focus; the browser then moves
    // focus to what was pressed (jsdom doesn't, so do it by hand).
    fireEvent.pointerDown(elsewhere);
    expect(screen.queryByRole("dialog", { name: "More shapes" })).toBeNull();
    expect(document.activeElement).toBe(trigger);
    elsewhere.focus();
    expect(document.activeElement).toBe(elsewhere);
  });
});

describe("diagram picker placement", () => {
  it("moves up to stay on screen when its button is near the bottom", () => {
    // 360x640: a 310 px menu beside a button at y=560 would end at 870.
    expect(clampMenuTop(560, 310, 640)).toBe(640 - 310 - 8);
    // Room below: level with the button.
    expect(clampMenuTop(120, 310, 640)).toBe(120);
    // Taller than the screen (it scrolls inside): pinned to the top gap.
    expect(clampMenuTop(300, 700, 640)).toBe(8);
  });

  it("applies the clamp to the open picker", () => {
    const innerHeight = window.innerHeight;
    const rect = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        const menu = this.getAttribute("role") === "dialog";
        return {
          top: menu ? 0 : 560,
          bottom: menu ? 310 : 600,
          left: 8,
          right: 58,
          width: 50,
          height: menu ? 310 : 40,
          x: 8,
          y: 560,
          toJSON: () => ({}),
        } as DOMRect;
      });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 640 });
    try {
      render(<ToolbarLeft />);
      openMoreShapes();
      const picker = screen.getByRole("dialog", { name: "More shapes" });
      expect(picker.style.top).toBe(`${640 - 310 - 8}px`);
      expect(picker.style.left).toBe(`${58 + 8}px`);
    } finally {
      rect.mockRestore();
      Object.defineProperty(window, "innerHeight", { configurable: true, value: innerHeight });
    }
  });
});

describe("scroll fade helpers", () => {
  it("reads which ends hide content", () => {
    const el = document.createElement("div");
    setScroll(el, { scrollLeft: 0, clientWidth: 316, scrollWidth: 527 });
    expect(readScrollEdges(el, "x")).toEqual({ before: false, after: true });
    setScroll(el, { scrollLeft: 211 });
    expect(readScrollEdges(el, "x")).toEqual({ before: true, after: false });
    setScroll(el, { scrollWidth: 316, scrollLeft: 0 });
    expect(readScrollEdges(el, "x")).toEqual({ before: false, after: false });
  });

  it("masks only the hidden ends", () => {
    expect(scrollFadeMask("x", { before: false, after: false })).toBeUndefined();
    expect(scrollFadeMask("x", { before: false, after: true })).toBe(
      "linear-gradient(to right, black 0, black calc(100% - 24px), transparent 100%)"
    );
    expect(scrollFadeMask("y", { before: true, after: false })).toBe(
      "linear-gradient(to bottom, transparent 0, black 24px, black 100%)"
    );
  });
});
