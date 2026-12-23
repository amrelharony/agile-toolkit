/**
 * What a phone's board shows over its dock and in its top bar, and only
 * while it's of use: Undo and Redo, the zoom as it changes, the way back
 * to a board that has gone out of view, the frame being read with the one
 * before and after, and the colours of the tool in hand or the notes
 * selected.
 */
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
import { frameFixture, freehandFixture, stickyFixture } from "./object-fixtures";

const h = vi.hoisted(() => ({
  actions: null as null | Record<string, ReturnType<typeof vi.fn>>,
  canUndo: false,
  canRedo: false,
  view: {
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    resetZoom: vi.fn(),
    fitToContent: vi.fn(),
    fitRect: vi.fn(),
  },
}));
vi.mock("@/app/(tools)/canvas/hooks/use-canvas-shortcuts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/(tools)/canvas/hooks/use-canvas-shortcuts")>()),
  useOpenCanvasActions: () => h.actions,
  useBoardViewApi: () => h.view,
}));
vi.mock("@/app/(tools)/canvas/use-undo-stack", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/(tools)/canvas/use-undo-stack")>()),
  useUndoAvailability: () => ({ canUndo: h.canUndo, canRedo: h.canRedo }),
}));

import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { FramePager } from "@/app/(tools)/canvas/components/frame-pager";
import {
  SelectionStrip,
  ToolStrip,
  hasToolStrip,
  nextWidth,
  stripKind,
} from "@/app/(tools)/canvas/components/tool-strip";
import { UndoRedo } from "@/app/(tools)/canvas/components/undo-redo";
import { ZOOM_CHIP_MS, ZoomChip } from "@/app/(tools)/canvas/components/zoom-chip";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { RECENT_TOOL_KEY, useRecentTool } from "@/app/(tools)/canvas/hooks/use-recent-tool";
import { firstFrameToRead, frameInView } from "@/app/(tools)/canvas/lib/frame-to-read";
import { PEN_DEFAULTS, useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";

const PHONE = { w: 390, h: 700 };

beforeEach(() => {
  h.actions = { undo: vi.fn(), redo: vi.fn(), patchStyles: vi.fn() };
  h.canUndo = false;
  h.canRedo = false;
  Object.values(h.view).forEach((fn) => fn.mockClear());
  localStorage.clear();
  useBoardChromeStore.setState({ sheet: null, keepToolLocked: false });
  useCanvasStore.setState({
    camera: { x: 0, y: 0, zoom: 1 },
    tool: "select",
    selection: [],
    drawing: null,
    drag: null,
    stickyColor: "#fde68a",
    penColor: PEN_DEFAULTS.color,
    penWidth: PEN_DEFAULTS.width,
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  useCanvasStore.setState({ camera: { x: 0, y: 0, zoom: 1 }, tool: "select" });
});

describe("Undo and Redo in the top bar", () => {
  it("are 44 px each, greyed out with nothing to take back", () => {
    h.canUndo = true;
    render(<UndoRedo boardId="b1" />);
    const undo = screen.getByRole("button", { name: "Undo" });
    expect(undo).toHaveClass("h-11", "w-11");
    fireEvent.click(undo);
    expect(h.actions!.undo).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Redo" })).toBeDisabled();
  });

  it("aren't there for anyone who can't edit", () => {
    h.actions = null;
    const { container } = render(<UndoRedo boardId="b1" />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the zoom", () => {
  const note = stickyFixture({ id: "n", x: 20, y: 20, w: 100, h: 100 });
  const chip = () => screen.queryByRole("button", { name: /^Zoom, / });
  const show = (objects = [note]) =>
    render(
      <BoardPortalHost>
        <ZoomChip objects={objects} viewportSize={PHONE} />
      </BoardPortalHost>
    );

  it("shows while it changes and a moment after, not all the time", () => {
    vi.useFakeTimers();
    show();
    expect(chip()).toBeNull();
    act(() => useCanvasStore.setState({ camera: { x: 0, y: 0, zoom: 0.5 } }));
    expect(chip()).toHaveTextContent("50%");
    // A pan isn't a zoom, and doesn't keep it up.
    act(() => useCanvasStore.setState({ camera: { x: 9, y: 0, zoom: 0.5 } }));
    act(() => void vi.advanceTimersByTime(ZOOM_CHIP_MS));
    expect(chip()).toBeNull();
  });

  it("opens its steps, 44 px each: in and out stay open, Fit and 100% close it", () => {
    show();
    act(() => useCanvasStore.setState({ camera: { x: 0, y: 0, zoom: 1.5 } }));
    fireEvent.click(chip()!);
    const menu = () => screen.getByTestId("zoom-chip-menu");
    for (const b of within(menu()).getAllByRole("button")) expect(b).toHaveClass("min-h-11");
    fireEvent.click(within(menu()).getByRole("button", { name: "Zoom in" }));
    expect(h.view.zoomIn).toHaveBeenCalledTimes(1);
    fireEvent.click(within(menu()).getByRole("button", { name: "Fit" }));
    expect(h.view.fitToContent).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("zoom-chip-menu")).toBeNull();
  });

  it("offers the way back once nothing on the board is in view", () => {
    vi.useFakeTimers();
    show();
    act(() => useCanvasStore.setState({ camera: { x: 5000, y: 0, zoom: 1 } }));
    act(() => void vi.advanceTimersByTime(ZOOM_CHIP_MS));
    fireEvent.click(screen.getByRole("button", { name: "Back to content" }));
    expect(h.view.fitToContent).toHaveBeenCalledTimes(1);
  });

  it("offers none on an empty board", () => {
    vi.useFakeTimers();
    show([]);
    act(() => useCanvasStore.setState({ camera: { x: 5000, y: 0, zoom: 1 } }));
    act(() => void vi.advanceTimersByTime(ZOOM_CHIP_MS));
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("the frame pager", () => {
  const column = (id: string, x: number, label: string) =>
    frameFixture({ id, x, y: 0, w: 440, h: 600, label });
  const retro = [
    column("stop", 0, "Stop"),
    column("keep", 480, "Keep"),
    column("start", 960, "Start"),
  ];
  const on = (x: number, zoom = 0.8) => ({ x, y: -40, zoom });
  const pager = () => screen.queryByRole("navigation", { name: "Frames" });
  const settle = () => act(() => void vi.advanceTimersByTime(300));

  beforeEach(() => vi.useFakeTimers());

  it("names the frame in view, and goes to the one before and after", () => {
    useCanvasStore.setState({ camera: on(0) });
    render(<FramePager objects={retro} viewportSize={PHONE} />);
    settle();
    expect(pager()).toHaveTextContent("Stop");
    expect(pager()).toHaveTextContent("1 of 3");
    expect(screen.getByRole("button", { name: "Previous frame" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next frame" }));
    expect(h.view.fitRect).toHaveBeenCalledWith({ x: 480, y: 0, w: 440, h: 600 }, 0.05, 1.5);
    // It says where it's going at once.
    expect(pager()).toHaveTextContent("Keep");
  });

  it("isn't there from too far out, with a tool or a selection in hand, or for one frame", () => {
    useCanvasStore.setState({ camera: on(0, 0.2) });
    const { rerender } = render(<FramePager objects={retro} viewportSize={PHONE} />);
    settle();
    expect(pager()).toBeNull();
    act(() => useCanvasStore.setState({ camera: on(0) }));
    settle();
    expect(pager()).not.toBeNull();
    act(() => useCanvasStore.setState({ tool: "sticky" }));
    expect(pager()).toBeNull();
    act(() => useCanvasStore.setState({ tool: "select", selection: ["stop"] }));
    expect(pager()).toBeNull();
    act(() => useCanvasStore.setState({ selection: [] }));
    rerender(<FramePager objects={retro.slice(0, 1)} viewportSize={PHONE} />);
    settle();
    expect(pager()).toBeNull();
  });

  it("reads the smallest frame under the middle of the view", () => {
    const inner = { id: "in", x: 100, y: 200, w: 300, h: 300 };
    const outer = { id: "out", x: 0, y: 0, w: 900, h: 900 };
    expect(frameInView([outer, inner], { x: 0, y: 0, zoom: 1 }, PHONE)?.id).toBe("in");
    expect(frameInView([outer, inner], { x: 500, y: 300, zoom: 1 }, PHONE)?.id).toBe("out");
  });

  it("opens a retro just added on its first column, and anything wider whole", () => {
    const all = { x: 0, y: -155, w: 1400, h: 755 };
    expect(firstFrameToRead(retro, all)).toEqual({ x: 0, y: 0, w: 440, h: 600 });
    // Not on a frame the board already had, outside what was added.
    const old = column("old", -900, "Old");
    expect(firstFrameToRead([old, ...retro], all)?.x).toBe(0);
    const rows = [0, 300].map((y) => frameFixture({ id: `r${y}`, x: 0, y, w: 1384, h: 240 }));
    expect(firstFrameToRead(rows, { x: 0, y: 0, w: 1384, h: 540 })).toBeNull();
    expect(firstFrameToRead(retro.slice(0, 1), all)).toBeNull();
  });
});

describe("the colours over the dock", () => {
  const strip = () => screen.queryByTestId("tool-strip");
  const arm = (tool: Parameters<typeof hasToolStrip>[0]) =>
    act(() => useCanvasStore.setState({ tool }));

  it("shows for the tools with a colour or a kit, unless their peek or Tools is open", () => {
    render(<ToolStrip />);
    expect(strip()).toBeNull();
    arm("rect");
    expect(strip()).toBeNull();
    arm("freehand");
    expect(strip()).not.toBeNull();
    act(() => useBoardChromeStore.setState({ sheet: "pen" }));
    expect(strip()).toBeNull();
    for (const t of ["sticky", "freehand", "highlighter", "eraser", "laser"] as const) {
      expect(hasToolStrip(t)).toBe(true);
    }
    expect(hasToolStrip("text")).toBe(false);
  });

  it("sets the Pen's colour and width, 44 px each", () => {
    render(<ToolStrip />);
    arm("freehand");
    const bar = screen.getByRole("toolbar", { name: "Pen options" });
    for (const b of within(bar).getAllByRole("button")) expect(b.className).toMatch(/\bh-11\b/);
    fireEvent.click(within(bar).getByRole("button", { name: "Pen colour Red" }));
    expect(useCanvasStore.getState().penColor).toBe("#f87171");
    const width = within(bar).getByRole("button", { name: /^Pen width/ });
    const before = useCanvasStore.getState().penWidth;
    fireEvent.click(width);
    expect(useCanvasStore.getState().penWidth).not.toBe(before);
    expect(useCanvasStore.getState().tool).toBe("freehand");
  });

  it("steps through the widths, round to the first, from one off the list too", () => {
    expect(nextWidth([2, 3, 5, 8], 2)).toBe(3);
    expect(nextWidth([2, 3, 5, 8], 8)).toBe(2);
    expect(nextWidth([2, 3, 5, 8], 13)).toBe(2);
  });

  it("goes to the Eraser and back to the pen it came from", () => {
    render(<ToolStrip />);
    arm("highlighter");
    fireEvent.click(screen.getByRole("button", { name: "Eraser" }));
    expect(useCanvasStore.getState().tool).toBe("eraser");
    expect(strip()).toHaveTextContent("Drag across strokes to erase them");
    fireEvent.click(screen.getByRole("button", { name: "Highlighter" }));
    expect(useCanvasStore.getState().tool).toBe("highlighter");
  });

  it("sets the next sticky's colour, and keeps Sticky on for a run of them", () => {
    render(<ToolStrip />);
    arm("sticky");
    fireEvent.click(screen.getByRole("button", { name: "Sticky colour Aqua" }));
    expect(useCanvasStore.getState().stickyColor).toBe("#a5f3fc");
    const keep = screen.getByRole("button", { name: "Keep Sticky on" });
    expect(keep).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(keep);
    expect(useBoardChromeStore.getState().keepToolLocked).toBe(true);
  });

  it("goes out of sight and out of the way of a stroke, its room kept", () => {
    render(<ToolStrip />);
    arm("freehand");
    expect(strip()).toHaveClass("pointer-events-auto");
    act(() => useCanvasStore.setState({ drawing: freehandFixture({ id: "ink" }) as never }));
    expect(strip()).toHaveClass("pointer-events-none", "opacity-0");
  });
});

describe("the colours of what's selected", () => {
  const a = stickyFixture({ id: "a", color: "#fde68a" });
  const b = stickyFixture({ id: "b", color: "#fde68a" });
  const ink = freehandFixture({ id: "ink" });

  it("is for stickies alone or strokes alone, none of them locked", () => {
    expect(stripKind([a, b])).toBe("sticky");
    expect(stripKind([ink])).toBe("ink");
    expect(stripKind([a, ink])).toBeNull();
    expect(stripKind([{ ...a, locked: true }])).toBeNull();
    expect(stripKind([{ ...ink, opacity: 0.35 } as typeof ink])).toBeNull();
    expect(stripKind([])).toBeNull();
  });

  it("colours every note selected in one step", () => {
    render(<SelectionStrip objects={[a, b]} />);
    expect(screen.getByRole("button", { name: "Sticky colour Yellow" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    fireEvent.click(screen.getByRole("button", { name: "Sticky colour Pink" }));
    expect(h.actions!.patchStyles).toHaveBeenCalledTimes(1);
    expect(h.actions!.patchStyles).toHaveBeenCalledWith([
      { id: "a", patch: { color: "#fbcfe8" } },
      { id: "b", patch: { color: "#fbcfe8" } },
    ]);
  });

  it("colours a stroke's line", () => {
    render(<SelectionStrip objects={[ink]} />);
    fireEvent.click(screen.getByRole("button", { name: "Stroke colour Green" }));
    expect(h.actions!.patchStyles).toHaveBeenCalledWith([
      { id: "ink", patch: { stroke: "#34d399" } },
    ]);
  });
});

describe("the last tool picked", () => {
  it("is a shape to begin with, then what was picked from Tools, kept on this device", () => {
    const { result } = renderHook(() => useRecentTool());
    expect(result.current).toBe("rect");
    act(() => useCanvasStore.setState({ tool: "comment" }));
    expect(result.current).toBe("comment");
    expect(localStorage.getItem(RECENT_TOOL_KEY)).toBe("comment");
    // One with a slot of its own, or Pan, doesn't take the place.
    for (const tool of ["sticky", "hand", "eraser", "select"] as const) {
      act(() => useCanvasStore.setState({ tool }));
      expect(result.current).toBe("comment");
    }
  });
});
