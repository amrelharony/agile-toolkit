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
 * Text, Pen, the last tool picked, Tools and Amr along the board's bottom
 * edge, its full width, in a thumb's reach. Which slots fit follows the
 * board's width and the text size (lib/thumb-dock-layout, mirrored by the
 * dock's container queries); the rest are in Tools. A roving toolbar, as the rail is: the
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
  dockSlotsFor,
  dockWidthRem,
} from "@/app/(tools)/canvas/lib/thumb-dock-layout";
import { useBoardBottomRow } from "@/app/(tools)/canvas/hooks/use-board-bottom-row";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { PEN_DEFAULTS, useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { PEN_KIT_GRID, PEN_WIDTHS, TILE_GRID } from "@/app/(tools)/canvas/components/tools-sheet";

/** The dock's room on a board `width` px wide: 0.5rem in from either edge. */
const slotsAt = (width: number, rem = 16) => dockSlotsFor(width - rem, rem);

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
    expect(dockWidthRem(6)).toBe(17.75);
    expect(dockWidthRem(5)).toBe(14.875);
    expect(dockWidthRem(4)).toBe(12);
    // The last picked goes first, then Text, then Pen, then Sticky; Select,
    // Tools and Amr always stay.
    expect(DOCK_DROP_ORDER).toEqual(["recent", "text", "freehand", "sticky"]);
    expect(DOCK_SHOW_FROM).toEqual({ recent: 21.375, text: 17.75, freehand: 14.875, sticky: 12 });
    expect(dockSlotsFor(0, 16)).toEqual(["select", "tools", "amr"]);
  });

  it("has all seven from 360 px, and all but the last picked at 320", () => {
    for (const w of [360, 375, 390, 430]) expect(slotsAt(w)).toEqual(DOCK_SLOTS);
    expect(slotsAt(320)).toEqual(["select", "sticky", "text", "freehand", "tools", "amr"]);
  });

  it("keeps what fits at 200% text", () => {
    expect(slotsAt(320, 32)).toEqual(["select", "tools", "amr"]);
    expect(slotsAt(390, 32)).toEqual(["select", "tools", "amr"]);
    expect(slotsAt(430, 32)).toEqual(["select", "sticky", "tools", "amr"]);
  });

  it("shows the same slots by container query, from the same widths", () => {
    // Written out for the content scan; they must say what the numbers say.
    for (const id of DOCK_DROP_ORDER) {
      expect(DOCK_SLOT_SHOW[id]).toBe(`hidden @[${DOCK_SHOW_FROM[id]}rem]:flex`);
    }
  });
});

describe("the bottom row", () => {
  function rowOn(w: number, h: number) {
    const stage = document.createElement("div");
    Object.defineProperty(stage, "clientWidth", { value: w });
    Object.defineProperty(stage, "clientHeight", { value: h });
    document.body.appendChild(stage);
    const { result, unmount } = renderHook(() =>
      useBoardBottomRow({ current: stage }, { compact: true, active: false })
    );
    const out = result.current;
    unmount();
    stage.remove();
    return out;
  }

  it("takes the board's full width, and is a column down its left on its side", () => {
    expect(rowOn(390, 780)).toEqual({
      column: false,
      vars: {
        "--board-row-left": "0.5rem",
        "--board-row-right": "0.5rem",
        "--board-row-bottom": "0.5rem",
      },
    });
    // What stands on the row keeps clear of the column.
    const side = rowOn(844, 390);
    expect(side.column).toBe(true);
    expect(side.vars).toMatchObject({
      "--board-row-left": "calc(0.5rem + var(--board-dock-col, 0px))",
      "--board-row-right": "0.5rem",
    });
  });

  it("lays the dock out in it, the board between its slots still the finger's", () => {
    render(
      <BoardBottomRow>
        <span>dock</span>
      </BoardBottomRow>
    );
    const row = screen.getByText("dock").closest<HTMLElement>("[data-board-dock-row]")!;
    expect(row).toHaveClass("@container", "pointer-events-none");
    expect(row.style.left).toBe("var(--board-row-left, 0.5rem)");
    expect(row.style.right).toBe("var(--board-row-right, 0.5rem)");
    expect(row.style.bottom).toBe("var(--board-row-bottom, 0.5rem)");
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
      // The last tool picked from Tools: a shape to begin with.
      "Shape: Rectangle",
      "Tools",
    ]);
    for (const b of buttons) {
      // 44 px wide (what lib/thumb-dock-layout counts), its name shown
      // under its icon: a first-time user can read what each one is, and
      // touch shows no tooltip.
      expect(b).toHaveClass("h-12", "shrink-0", "flex-col");
      // The last picked's is wider, for names such as Comment.
      const recent = b.getAttribute("data-dock-slot") === "recent";
      expect(b).toHaveClass(recent ? "w-14" : "w-11");
      const name = b.querySelector("span")!;
      if (!recent) expect(name).toHaveTextContent(b.getAttribute("aria-label")!);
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
    expect(slot("Text")).toHaveClass("hidden", "@[17.75rem]:flex");
    expect(slot("Pen")).toHaveClass("hidden", "@[14.875rem]:flex");
    expect(slot("Sticky")).toHaveClass("hidden", "@[12rem]:flex");
    expect(slot("Shape: Rectangle")).toHaveClass("hidden", "@[21.375rem]:flex");
    expect(slot("Select")).toHaveClass("flex");
  });

  it("keeps each slot a Tab stop of its own, in the dock's order", () => {
    render(<ThumbDock amr />);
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
    // In the narrow sheet at a board's side the widest goes to a second line, not out of sight.
    expect(within(peek).getByRole("group", { name: "Pen width" })).toHaveClass("flex-wrap");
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
    // The dock keeps its slots: nothing new in it, and
    // Tools doesn't light up for a tool the Pen's slot shows.
    expect(within(dock()).getAllByRole("button")).toHaveLength(6);
    expect(slot(/^Tools/)).toHaveAccessibleName("Tools");
    // Its tap closes the peek, and the Laser stays on.
    fireEvent.click(slot(/^Pen tools/));
    expect(useBoardChromeStore.getState().sheet).toBeNull();
    expect(useCanvasStore.getState().tool).toBe("laser");
  });

  it("draws the Sticky on its colour, and a tap on the armed Sticky opens its six", () => {
    render(<ThumbDock />);
    const note = () => slot(/^Sticky/).querySelector('[data-mark="sticky"]') as SVGElement;
    // The note is the colour the next sticky gets, armed or not.
    expect(note()).toHaveStyle({ "--mark-paint": "#fde68a" });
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
    // As the Pen's widths: Wide goes to a second line in a narrow sheet.
    expect(within(peek).getByRole("radiogroup", { name: "Sticky size" })).toHaveClass("flex-wrap");
    expect(swatches[0]).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(peek).getByRole("button", { name: "Sticky colour Aqua" }));
    expect(useCanvasStore.getState().stickyColor).toBe("#a5f3fc");
    expect(useCanvasStore.getState().toolStyles.sticky.color).toBe("#a5f3fc");
    expect(note()).toHaveStyle({ "--mark-paint": "#a5f3fc" });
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
    // (A diagram shape's picture is a span of its own, hidden from a screen reader.)
    const names = sheet.querySelectorAll("button[aria-pressed] > span:not([aria-hidden])");
    expect(names).toHaveLength(sheet.querySelectorAll("button[aria-pressed]").length);
    for (const name of Array.from(names)) {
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
    for (const w of [360, 375, 390]) expect(slotsAt(w, 32)).not.toContain("freehand");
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
    // The note on it is the next sticky's colour.
    expect(way.querySelector('[data-mark="sticky"]')).toHaveStyle({ "--mark-paint": "#fde68a" });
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
    const diagrams = within(sheet).getByRole("region", { name: "More shapes" });
    fireEvent.click(within(diagrams).getByRole("button", { name: "Database" }));
    expect(useCanvasStore.getState().tool).toBe("diagramShape");
    expect(useCanvasStore.getState().pickedDiagramShape).toBe("database");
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
