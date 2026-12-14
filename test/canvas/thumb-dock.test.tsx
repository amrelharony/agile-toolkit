import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react";

/**
 * A compact board's thumb dock (mobile-first Canvas PR 8): Select, Sticky,
 * Text, Pen and Tools along the board's bottom edge, in a thumb's reach,
 * stopping short of Amr. Which slots fit follows the room beside him and
 * the text size (lib/thumb-dock-layout, mirrored by the dock's container
 * queries); the rest are in Tools. A roving toolbar, as the rail is: the
 * arrows move along it, and each slot is a Tab stop of its own.
 */

const h = vi.hoisted(() => ({ importImages: vi.fn() }));
vi.mock("@/app/(tools)/canvas/hooks/use-canvas-shortcuts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/(tools)/canvas/hooks/use-canvas-shortcuts")>()),
  useOpenCanvasActions: () => ({ importImages: h.importImages }),
}));

import {
  BoardBottomRow,
  DOCK_SLOT_SHOW,
  ThumbDock,
} from "@/app/(tools)/canvas/components/thumb-dock";
import {
  DOCK_DROP_ORDER,
  DOCK_SHOW_FROM,
  DOCK_SLOT_H_REM,
  DOCK_SLOTS,
  dockColumnSlotsFor,
  dockPlacement,
  dockSlotsFor,
  dockWidthRem,
} from "@/app/(tools)/canvas/lib/thumb-dock-layout";
import { useBoardBottomRow } from "@/app/(tools)/canvas/hooks/use-board-bottom-row";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { PEN_DEFAULTS, useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { PEN_KIT_GRID, PEN_WIDTHS, TILE_GRID } from "@/app/(tools)/canvas/components/tools-sheet";
import { DIAGRAM_SHAPE_KINDS } from "@/app/(tools)/canvas/components/objects/diagram-shape";
import type { AmrCorner } from "@/components/agent/mascot/amr-geometry";

const phone = (width: number, height: number, corner: AmrCorner = "bottomRight") => ({
  width,
  height,
  compact: true,
  corner,
  mounted: true,
});

beforeEach(() => {
  useCanvasStore.setState({
    tool: "select",
    stickyColor: "#fde68a",
    penColor: PEN_DEFAULTS.color,
    penWidth: PEN_DEFAULTS.width,
  });
  useBoardChromeStore.setState({ sheet: null, sheetFocus: true, keepToolLocked: false });
  h.importImages.mockClear();
});

afterEach(() => {
  cleanup();
  useBoardChromeStore.setState({ sheet: null, keepToolLocked: false });
  useCanvasStore.setState({ tool: "select" });
});

describe("which slots fit", () => {
  it("sizes the dock in rem: 44 px slots, a hairline gap, its padding and border", () => {
    expect(dockWidthRem(5)).toBe(14.875);
    expect(dockWidthRem(4)).toBe(12);
    expect(dockWidthRem(3)).toBe(9.125);
    // Text goes first, then Pen, then Sticky; Select and Tools always stay.
    expect(DOCK_DROP_ORDER).toEqual(["text", "freehand", "sticky"]);
    expect(DOCK_SHOW_FROM).toEqual({ text: 14.875, freehand: 12, sticky: 9.125 });
    expect(dockSlotsFor(0, 16)).toEqual(["select", "tools"]);
  });

  it("drops Text into Tools at 360 px, beside Amr", () => {
    // 360 - 8 (the board's edge) - 120 (Amr's reserve) = 232 px = 14.5rem.
    const at = dockPlacement(360, 16, phone(360, 640));
    expect(at).toMatchObject({ lifted: false, beside: true, containerPx: 232 });
    expect(at.slots).toEqual(["select", "sticky", "freehand", "tools"]);
  });

  it("has all five at 375 and 390 px", () => {
    for (const [w, h] of [
      [375, 667],
      [390, 844],
    ]) {
      const at = dockPlacement(w, 16, phone(w, h));
      expect(at.lifted).toBe(false);
      expect(at.slots).toEqual(DOCK_SLOTS);
    }
  });

  it("goes up over Amr's spot at 200% text, the full width, with three slots", () => {
    // The plate widens to 216 px: beside him is 146 px = 4.6rem, too few.
    for (const w of [360, 375, 390]) {
      const at = dockPlacement(w, 32, phone(w, 800));
      expect(at.lifted).toBe(true);
      expect(at.containerPx).toBe(w - 32);
      expect(at.slots).toEqual(["select", "sticky", "tools"]);
    }
  });

  it("keeps all five beside him on a landscape phone (812 x 375)", () => {
    const at = dockPlacement(812, 16, phone(812, 375));
    expect(at).toMatchObject({ lifted: false, beside: true, containerPx: 812 - 8 - 144 });
    expect(at.slots).toEqual(DOCK_SLOTS);
  });

  it("shows the same slots by container query, from the same widths", () => {
    // Written out for the content scan; they must say what the numbers say.
    for (const id of DOCK_DROP_ORDER) {
      expect(DOCK_SLOT_SHOW[id]).toBe(`hidden @[${DOCK_SHOW_FROM[id]}rem]:flex`);
    }
  });
});

describe("the bottom row at each corner", () => {
  const realW = window.innerWidth;
  const realH = window.innerHeight;
  function rowVars(corner: AmrCorner, w: number, h: number) {
    window.innerWidth = w;
    window.innerHeight = h;
    const stage = document.createElement("div");
    Object.defineProperty(stage, "clientWidth", { value: w });
    document.body.appendChild(stage);
    const { result, unmount } = renderHook(() =>
      useBoardBottomRow({ current: stage }, { compact: true, active: false, corner, mounted: true })
    );
    const out = result.current;
    unmount();
    stage.remove();
    return out;
  }
  afterEach(() => {
    window.innerWidth = realW;
    window.innerHeight = realH;
  });

  it("stops at Amr's reserve on his side, and mirrors for bottom-left", () => {
    const right = rowVars("bottomRight", 390, 844);
    expect(right.side).toBe("right");
    expect(right.vars).toMatchObject({
      "--board-row-left": "0.5rem",
      "--board-row-right": "var(--board-amr-reserve)",
      "--board-row-bottom": "0.5rem",
    });
    const left = rowVars("bottomLeft", 390, 844);
    expect(left.side).toBe("left");
    expect(left.vars).toMatchObject({
      "--board-row-left": "var(--board-amr-reserve)",
      "--board-row-right": "0.5rem",
    });
  });

  it("takes the full width with Amr at the top of a phone held upright", () => {
    for (const corner of ["topLeft", "topRight"] as const) {
      const row = rowVars(corner, 390, 844);
      expect(row.side).toBeNull();
      expect(row.vars).toMatchObject({
        "--board-amr-reserve": "0px",
        "--board-row-left": "0.5rem",
        "--board-row-right": "0.5rem",
      });
    }
    // A landscape phone is short: his top spot reaches the row's height.
    expect(rowVars("topRight", 812, 375).side).toBe("right");
  });

  it("lays the dock first and the pill at Amr's end, mirrored on the left", () => {
    const { rerender } = render(
      <BoardBottomRow side="right">
        <span>dock</span>
      </BoardBottomRow>
    );
    const row = screen.getByText("dock").parentElement!;
    expect(row).toHaveAttribute("data-board-dock-row");
    expect(row).toHaveClass("@container", "flex", "flex-wrap-reverse", "pointer-events-none");
    expect(row).not.toHaveClass("flex-row-reverse");
    expect(row.style.left).toBe("var(--board-row-left, 0.5rem)");
    expect(row.style.bottom).toBe("var(--board-row-bottom, 0.5rem)");
    rerender(
      <BoardBottomRow side="left">
        <span>dock</span>
      </BoardBottomRow>
    );
    expect(row).toHaveClass("flex-row-reverse");
  });
});

describe("ThumbDock", () => {
  const dock = () => screen.getByRole("toolbar", { name: "Board tools" });
  const slot = (name: string | RegExp) => within(dock()).getByRole("button", { name });

  it("is a labelled roving toolbar of 44 px slots", () => {
    render(<ThumbDock />);
    expect(dock()).toHaveAttribute("data-roving-toolbar");
    expect(dock()).toHaveAttribute("data-board-chrome", "bottom");
    const buttons = within(dock()).getAllByRole("button");
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual([
      "Select",
      "Sticky",
      "Text",
      "Pen",
      "Tools",
    ]);
    for (const b of buttons) {
      // 44 px wide (what lib/thumb-dock-layout counts), its name shown
      // under its icon: a first-time user can read what each one is, and
      // touch shows no tooltip.
      expect(b).toHaveClass("w-11", "h-12", "shrink-0", "flex-col");
      const name = b.querySelector("span")!;
      expect(name).toHaveTextContent(b.getAttribute("aria-label")!);
      expect(name).toHaveAttribute("aria-hidden", "true");
      expect(name).toHaveClass("text-xs");
      // On a short board (a landscape phone's, by the stage's own height
      // query) the names go: 44 px squares.
      expect(b).toHaveClass("board-short:h-11");
      expect(name).toHaveClass("board-short:hidden");
    }
    expect(DOCK_SLOT_H_REM).toBe(3);
    // The tool slots say which is on; Tools says it opens a sheet.
    expect(slot("Select")).toHaveAttribute("aria-pressed", "true");
    expect(slot("Sticky")).toHaveAttribute("aria-pressed", "false");
    expect(slot("Tools")).toHaveAttribute("aria-haspopup", "dialog");
    expect(slot("Tools")).toHaveAttribute("aria-expanded", "false");
    // Droppable slots show by container query.
    expect(slot("Text")).toHaveClass("hidden", "@[14.875rem]:flex");
    expect(slot("Pen")).toHaveClass("hidden", "@[12rem]:flex");
    expect(slot("Sticky")).toHaveClass("hidden", "@[9.125rem]:flex");
    expect(slot("Select")).toHaveClass("flex");
  });

  it("keeps each slot a Tab stop of its own, in the dock's order", () => {
    render(<ThumbDock />);
    const buttons = within(dock()).getAllByRole("button");
    // No roving tabindex (as on the rail): Tab goes slot by slot.
    for (const b of buttons) expect(b.tabIndex).toBe(0);
    expect(buttons.map((b) => b.getAttribute("data-dock-slot"))).toEqual(DOCK_SLOTS);
  });

  it("moves focus along with the arrows, Home and End", () => {
    render(<ThumbDock />);
    slot("Select").focus();
    fireEvent.keyDown(slot("Select"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(slot("Sticky"));
    fireEvent.keyDown(slot("Sticky"), { key: "End" });
    expect(document.activeElement).toBe(slot("Tools"));
    fireEvent.keyDown(slot("Tools"), { key: "ArrowRight" });
    expect(document.activeElement).toBe(slot("Select"));
    fireEvent.keyDown(slot("Select"), { key: "ArrowLeft" });
    expect(document.activeElement).toBe(slot("Tools"));
    fireEvent.keyDown(slot("Tools"), { key: "Home" });
    expect(document.activeElement).toBe(slot("Select"));
  });

  it("arms a tool, and a tap on the armed Pen opens its colour and width", () => {
    render(<ThumbDock />);
    fireEvent.click(slot("Sticky"));
    expect(useCanvasStore.getState().tool).toBe("sticky");
    // Armed, the Sticky opens its colours (below) rather than toggling off.
    expect(slot("Sticky colour")).toHaveAttribute("aria-pressed", "true");
    expect(useBoardChromeStore.getState().sheet).toBeNull();
    fireEvent.click(slot("Pen"));
    expect(useCanvasStore.getState().tool).toBe("freehand");
    expect(useBoardChromeStore.getState().sheet).toBeNull();
    // Armed, it says it opens a sheet now, rather than toggling off; its
    // shown name, "Pen", starts its accessible one.
    const pen = slot("Pen colour and width");
    expect(pen).toHaveAttribute("aria-pressed", "true");
    expect(pen).toHaveAttribute("aria-haspopup", "dialog");
    expect(pen).toHaveAttribute("aria-expanded", "false");
    expect(pen).toHaveTextContent("Pen");
    fireEvent.click(pen);
    expect(useBoardChromeStore.getState().sheet).toBe("pen");
    expect(pen).toHaveAttribute("aria-expanded", "true");
    const peek = screen.getByTestId("pen-peek-sheet");
    // Its picks are the Pen's own, for every stroke after.
    fireEvent.click(within(peek).getByRole("button", { name: "Pen colour Red" }));
    fireEvent.click(within(peek).getByRole("button", { name: `Pen width ${PEN_WIDTHS[3]} px` }));
    expect(useCanvasStore.getState()).toMatchObject({ penColor: "#f87171", penWidth: 8 });
    expect(within(peek).getByRole("button", { name: "Pen colour Red" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    // The Pen stays armed through it.
    expect(useCanvasStore.getState().tool).toBe("freehand");
  });

  it("holds the Pen's kit in its slot: a 44 px row switches Pen, Highlighter, Eraser, Laser", () => {
    render(<ThumbDock />);
    fireEvent.click(slot("Pen"));
    fireEvent.click(slot("Pen colour and width"));
    const peek = screen.getByTestId("pen-peek-sheet");
    const row = within(peek).getByRole("radiogroup", { name: "Pen tool" });
    const radios = within(row).getAllByRole("radio");
    expect(radios.map((r) => r.textContent)).toEqual(["Pen", "Highlighter", "Eraser", "Laser"]);
    for (const r of radios) expect(r).toHaveClass("min-h-11");
    // Four across only where the row's box has 20rem: two by two in the
    // side sheet of a phone held sideways (18rem at most), so no name
    // breaks mid-word.
    expect(row).toHaveClass(...PEN_KIT_GRID.split(" "));
    expect(PEN_KIT_GRID).toContain("grid-cols-2");
    expect(PEN_KIT_GRID).toContain("@[20rem]:grid-cols-4");
    expect(PEN_KIT_GRID.split(" ")).not.toContain("grid-cols-4");
    expect(row.parentElement).toHaveClass("@container");
    expect(radios[0]).toHaveAttribute("aria-checked", "true");
    // One Tab stop; the arrows pick, and arm, as they go.
    expect(radios.map((r) => r.tabIndex)).toEqual([0, -1, -1, -1]);
    fireEvent.keyDown(radios[0], { key: "ArrowRight" });
    expect(useCanvasStore.getState().tool).toBe("highlighter");
    expect(document.activeElement).toBe(radios[1]);
    // The Highlighter's own colours and widths, kept as its style.
    expect(within(peek).queryByRole("group", { name: "Pen colour" })).toBeNull();
    fireEvent.click(within(peek).getByRole("button", { name: "Highlighter colour Hot pink" }));
    fireEvent.click(within(peek).getByRole("button", { name: "Highlighter width 32 px" }));
    expect(useCanvasStore.getState().toolStyles.highlighter).toEqual({
      color: "#f472b6",
      width: 32,
    });
    // The dock's slot shows the one armed, still named for the Pen.
    const pen = slot(/^Pen tools/);
    expect(pen).toHaveAccessibleName("Pen tools (Highlighter on)");
    expect(pen).toHaveAttribute("aria-pressed", "true");
    expect(pen).toHaveAttribute("aria-expanded", "true");
    expect(pen.querySelector("span")).toHaveTextContent("Pen");
    // The Eraser and the Laser say what they do, and have nothing to set.
    fireEvent.click(within(row).getByRole("radio", { name: "Eraser" }));
    expect(useCanvasStore.getState().tool).toBe("eraser");
    expect(peek).toHaveTextContent("Drag across pen and highlighter strokes to erase them");
    expect(within(peek).queryByRole("group", { name: /colour/ })).toBeNull();
    fireEvent.click(within(row).getByRole("radio", { name: "Laser" }));
    expect(useCanvasStore.getState().tool).toBe("laser");
    expect(peek).toHaveTextContent("Two fingers move the board");
    expect(slot(/^Pen tools/)).toHaveAccessibleName("Pen tools (Laser on)");
    // The dock keeps its five slots: nothing new by Amr's corner, and
    // Tools doesn't light up for a tool the Pen's slot shows.
    expect(within(dock()).getAllByRole("button")).toHaveLength(5);
    expect(slot(/^Tools/)).toHaveAccessibleName("Tools");
    // Its tap closes the peek, and the Laser stays on.
    fireEvent.click(slot(/^Pen tools/));
    expect(useBoardChromeStore.getState().sheet).toBeNull();
    expect(useCanvasStore.getState().tool).toBe("laser");
  });

  it("shows the sticky's colour as a dot, and a tap on the armed Sticky opens its six", () => {
    render(<ThumbDock />);
    const dot = () =>
      slot(/^Sticky/).querySelector('[data-testid="dock-color-dot"]') as HTMLElement;
    // The dot is the colour the next sticky gets, armed or not, after the name.
    expect(dot()).toHaveStyle({ background: "#fde68a" });
    expect(slot("Sticky").querySelector("span")).toHaveTextContent("Sticky");
    fireEvent.click(slot("Sticky"));
    const sticky = slot("Sticky colour");
    expect(sticky).toHaveAttribute("aria-haspopup", "dialog");
    expect(sticky).toHaveAttribute("aria-expanded", "false");
    expect(sticky).toHaveTextContent("Sticky");
    fireEvent.click(sticky);
    expect(useBoardChromeStore.getState().sheet).toBe("sticky");
    expect(sticky).toHaveAttribute("aria-expanded", "true");
    const peek = screen.getByTestId("sticky-peek-sheet");
    const swatches = within(
      within(peek).getByRole("group", { name: "Sticky colour" })
    ).getAllByRole("button");
    expect(swatches.map((b) => b.getAttribute("aria-label"))).toEqual([
      "Sticky colour Yellow",
      "Sticky colour Coral",
      "Sticky colour Lime",
      "Sticky colour Aqua",
      "Sticky colour Pink",
      "Sticky colour Lavender",
    ]);
    // 44 px targets.
    for (const b of swatches) expect(b).toHaveClass("h-11", "w-11");
    expect(swatches[0]).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(peek).getByRole("button", { name: "Sticky colour Aqua" }));
    expect(useCanvasStore.getState().stickyColor).toBe("#a5f3fc");
    expect(useCanvasStore.getState().toolStyles.sticky.color).toBe("#a5f3fc");
    expect(dot()).toHaveStyle({ background: "#a5f3fc" });
    // Keep tool selected, for a run of them: a lock on the slot says so.
    // The Tools sheet's own switch, by the same name: one setting, which
    // keeps whatever tool is picked next on as well.
    const keep = within(peek).getByRole("switch", { name: /^Keep tool selected/ });
    expect(keep).toHaveAttribute("aria-checked", "false");
    fireEvent.click(keep);
    expect(useBoardChromeStore.getState().keepToolLocked).toBe(true);
    expect(slot("Sticky colour (kept selected)")).toBe(sticky);
    expect(sticky.querySelector('[data-testid="dock-lock"]')).not.toBeNull();
    // Sticky stays armed through it.
    expect(useCanvasStore.getState().tool).toBe("sticky");
  });

  it("shows a kept tool with no slot of its own on Tools", () => {
    useBoardChromeStore.setState({ keepToolLocked: true });
    useCanvasStore.setState({ tool: "rect" });
    render(<ThumbDock />);
    const tools = slot("Tools (Rectangle on, kept selected)");
    expect(tools.querySelector('[data-testid="dock-lock"]')).not.toBeNull();
    // Select and Pan are never kept.
    act(() => useCanvasStore.setState({ tool: "hand" }));
    expect(slot("Tools (Pan on)")).toBeInTheDocument();
    act(() => useCanvasStore.setState({ tool: "select" }));
    expect(slot("Select").querySelector('[data-testid="dock-lock"]')).toBeNull();
  });

  it("opens Tools, where a pick arms the tool and closes the sheet", () => {
    render(<ThumbDock />);
    fireEvent.click(slot("Tools"));
    expect(useBoardChromeStore.getState().sheet).toBe("tools");
    expect(slot("Tools")).toHaveAttribute("aria-expanded", "true");
    const sheet = screen.getByTestId("tools-sheet");
    // The catalog's groups, as labelled tiles.
    for (const group of ["Cursor", "Notes", "Shapes", "Lines", "Text", "Pen", "Containers"]) {
      expect(within(sheet).getByRole("region", { name: group })).toBeInTheDocument();
    }
    const rect = within(sheet).getByRole("button", { name: "Rectangle" });
    expect(rect).toHaveClass("min-h-11");
    // At a large text size the names wrap, never cut to "Rec…", and the
    // grid reflows to fewer, wider tiles.
    for (const name of Array.from(sheet.querySelectorAll("button[aria-pressed] > span"))) {
      expect(name).not.toHaveClass("truncate");
      expect(name).toHaveClass("break-words");
    }
    expect(rect.parentElement).toHaveClass(...TILE_GRID.split(" "));
    expect(TILE_GRID).toContain("grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))]");
    fireEvent.click(rect);
    expect(useCanvasStore.getState().tool).toBe("rect");
    expect(useBoardChromeStore.getState().sheet).toBeNull();
    // A tool with no slot of its own lights Tools up.
    expect(slot("Tools (Rectangle on)")).toHaveClass("text-accent");
  });

  it("lights Tools up for Pan, which has no slot either", () => {
    render(<ThumbDock />);
    // An unarmed Pen slot is a plain toggle.
    expect(slot("Pen")).not.toHaveAttribute("aria-haspopup");
    fireEvent.click(slot("Tools"));
    fireEvent.click(within(screen.getByTestId("tools-sheet")).getByRole("button", { name: "Pan" }));
    expect(useCanvasStore.getState().tool).toBe("hand");
    // No dock slot is pressed, so Tools says what's on.
    expect(slot("Tools (Pan on)")).toHaveClass("text-accent");
    for (const name of ["Select", "Sticky", "Text", "Pen"]) {
      expect(slot(name)).toHaveAttribute("aria-pressed", "false");
    }
  });

  it("opens the Pen's colour and width from Tools, for when the dock has no Pen", () => {
    // At 200% text (a 32 px root) on a phone, the row is too narrow for Pen.
    for (const w of [360, 375, 390]) {
      expect(dockPlacement(w, 32, phone(w, 667)).slots).not.toContain("freehand");
    }
    render(<ThumbDock />);
    fireEvent.click(slot("Tools"));
    const way = within(screen.getByTestId("tools-sheet")).getByRole("button", {
      name: "Pen colour and width",
    });
    expect(way).toHaveAttribute("aria-haspopup", "dialog");
    fireEvent.click(way);
    // The Pen armed, and its peek in Tools' place.
    expect(useCanvasStore.getState().tool).toBe("freehand");
    expect(useBoardChromeStore.getState().sheet).toBe("pen");
    const peek = screen.getByTestId("pen-peek-sheet");
    fireEvent.click(within(peek).getByRole("button", { name: `Pen width ${PEN_WIDTHS[0]} px` }));
    expect(useCanvasStore.getState().penWidth).toBe(PEN_WIDTHS[0]);
    expect(screen.queryByTestId("tools-sheet")).toBeNull();
  });

  it("opens the Sticky's colours from Tools, for when the dock has no Sticky", () => {
    // A landscape phone's column dock at 200% text has no room for Sticky.
    expect(dockColumnSlotsFor(330, 32)).not.toContain("sticky");
    render(<ThumbDock />);
    fireEvent.click(slot("Tools"));
    const way = within(screen.getByTestId("tools-sheet")).getByRole("button", {
      name: "Sticky colour",
    });
    expect(way).toHaveAttribute("aria-haspopup", "dialog");
    // Its dot is the next sticky's colour.
    expect(way.querySelector('[data-testid="tools-sheet-sticky-dot"]')).toHaveStyle({
      background: "#fde68a",
    });
    fireEvent.click(way);
    // The Sticky armed, and its peek in Tools' place.
    expect(useCanvasStore.getState().tool).toBe("sticky");
    expect(useBoardChromeStore.getState().sheet).toBe("sticky");
    const peek = screen.getByTestId("sticky-peek-sheet");
    fireEvent.click(within(peek).getByRole("button", { name: "Sticky colour Pink" }));
    expect(useCanvasStore.getState().stickyColor).toBe("#fbcfe8");
    expect(screen.queryByTestId("tools-sheet")).toBeNull();
  });

  it("picks a diagram shape in place, and keeps a tool selected when asked", () => {
    render(<ThumbDock />);
    fireEvent.click(slot("Tools"));
    const sheet = screen.getByTestId("tools-sheet");
    const keep = within(sheet).getByRole("switch", { name: /Keep tool selected/ });
    expect(keep).toHaveAttribute("aria-checked", "false");
    fireEvent.click(keep);
    expect(useBoardChromeStore.getState().keepToolLocked).toBe(true);
    const diagrams = within(sheet).getByRole("region", { name: "Diagram shapes" });
    const first = within(diagrams).getAllByRole("button")[0];
    fireEvent.click(first);
    expect(useCanvasStore.getState().tool).toBe("diagramShape");
    expect(useCanvasStore.getState().pickedDiagramShape).toBe(Object.keys(DIAGRAM_SHAPE_KINDS)[0]);
  });

  it("puts a photo or image on the board through the Board menu's picker", () => {
    render(<ThumbDock />);
    fireEvent.click(slot("Tools"));
    const sheet = screen.getByTestId("tools-sheet");
    expect(within(sheet).getByRole("button", { name: "Photo or image" })).toBeEnabled();
    const input = screen.getByTestId("tools-sheet-image-input") as HTMLInputElement;
    expect(input).toHaveAttribute("accept", "image/*");
    const file = new File(["x"], "photo.png", { type: "image/png" });
    act(() => {
      fireEvent.change(input, { target: { files: [file] } });
    });
    expect(h.importImages).toHaveBeenCalledWith([file]);
    expect(useBoardChromeStore.getState().sheet).toBeNull();
  });

  it("closes its sheets when it goes (the board no longer compact)", () => {
    for (const id of ["tools", "pen", "sticky"] as const) {
      const { unmount } = render(<ThumbDock />);
      act(() => useBoardChromeStore.getState().openSheet(id));
      unmount();
      // Nothing left holding the board's one sheet slot.
      expect(useBoardChromeStore.getState().sheet).toBeNull();
    }
    // Another board sheet is left as it is.
    const { unmount } = render(<ThumbDock />);
    act(() => useBoardChromeStore.getState().openSheet("ai"));
    unmount();
    expect(useBoardChromeStore.getState().sheet).toBe("ai");
  });

  it("gives a commenter Pan and Comment", () => {
    render(<ThumbDock commenter />);
    const bar = screen.getByRole("toolbar", { name: "Commenting" });
    const [pan, comment] = within(bar).getAllByRole("button");
    expect(pan).toHaveAccessibleName("Pan");
    expect(comment).toHaveAccessibleName("Comment");
    // Named on screen too, as wide as "Comment" needs.
    expect(pan).toHaveTextContent("Pan");
    expect(comment).toHaveTextContent("Comment");
    expect(comment).toHaveClass("min-w-11");
    expect(comment).not.toHaveClass("w-11");
    expect(pan).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(comment);
    expect(useCanvasStore.getState().tool).toBe("comment");
    expect(comment).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(pan);
    expect(useCanvasStore.getState().tool).toBe("select");
  });
});
