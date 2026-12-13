/**
 * The selection's bars and the stage's chrome. The board viewport is its
 * own stacking context (lib/layers.ts), so the board toolbar, the tag row
 * and the tool rail, out on the stage, paint over anything on the board.
 * The property bar's last-resort place was 8 px from the board's top,
 * right under the toolbar, and its "above the selection" place could land
 * there too: it now keeps under the chrome's reach (and right of the
 * rail), measured from the chrome marked with BOARD_CHROME_ATTR. That
 * sends it below the selection more often, into the align bar's slot:
 * the align bar then goes under it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout, stubFrames } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import {
  anchorScreenY,
  clampBarCenterX,
  propertyBarSpan,
} from "@/app/(tools)/canvas/components/property-panel";
import {
  ALIGN_BAR_H,
  AlignToolbar,
  alignBarTop,
} from "@/app/(tools)/canvas/components/align-toolbar";
import { ChatComposer } from "@/app/(tools)/canvas/components/chat-composer";
import {
  BOARD_CHROME_ATTR,
  measureChromeInsets,
} from "@/app/(tools)/canvas/hooks/use-stage-chrome-insets";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

const BOARD = "board-1";

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    x: left,
    y: top,
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    toJSON: () => ({}),
  } as DOMRect;
}

/** Board at 0,0 800x600; marked chrome where `chrome` puts it (by test id). */
function layout(chrome: Record<string, DOMRect>) {
  return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement
  ) {
    const id = this.getAttribute("data-testid");
    if (id && chrome[id]) return chrome[id];
    if (this.hasAttribute(BOARD_CHROME_ATTR)) return rect(0, 0, 0, 0);
    return rect(0, 0, 800, 600);
  });
}

afterEach(cleanup);

describe("anchorScreenY and clampBarCenterX with the chrome's reach", () => {
  const camera = { x: 0, y: 0, zoom: 1 };

  it("puts the bar under the top chrome when neither above nor below fits", () => {
    // Fit, then Select all: the selection fills the board, 10% padding.
    const all = { x: 80, y: 60, w: 640, h: 480 };
    expect(anchorScreenY(all, camera, 600, false).top).toBe(8);
    expect(anchorScreenY(all, camera, 600, false, 54).top).toBe(62);
  });

  it("doesn't count room above the selection that the chrome covers", () => {
    // Its top 100 px down: 30 px above (the bar's 70 px slot, clear of
    // the rotation knob) would be under a toolbar ending at 54.
    const one = { x: 300, y: 100, w: 120, h: 80 };
    expect(anchorScreenY(one, camera, 600, false)).toEqual({ top: 30, below: false });
    expect(anchorScreenY(one, camera, 600, false, 54)).toEqual({ top: 188, below: true });
    // Well clear of it, above as always.
    expect(anchorScreenY({ ...one, y: 200 }, camera, 600, false, 54)).toEqual({
      top: 130,
      below: false,
    });
  });

  it("needs room below only for the bar, the rotation knob being above", () => {
    // Its bottom at 525: the bar starts at 533 and ends by 567, well
    // inside 600. Only the slot above makes room for the knob.
    const tall = { x: 300, y: 100, w: 300, h: 425 };
    expect(anchorScreenY(tall, camera, 600, false, 54)).toEqual({ top: 533, below: true });
    // Too low for even that: just under the chrome, as a last resort.
    expect(anchorScreenY({ ...tall, h: 450 }, camera, 600, false, 54)).toEqual({
      top: 62,
      below: false,
    });
  });

  it("keeps the bar right of the tool rail", () => {
    expect(clampBarCenterX(60, 200, 800)).toBe(108);
    expect(clampBarCenterX(60, 200, 800, 8, 52)).toBe(160);
  });
});

/** The bands two bars at these tops take overlap. */
function bandsMeet(a: { top: number; bottom: number }, b: { top: number; bottom: number }) {
  return a.top < b.bottom && b.top < a.bottom;
}

describe("the align bar beside the property bar", () => {
  const camera = { x: 0, y: 0, zoom: 1 };

  it("goes under the property bar when that one has to go below the selection", () => {
    // Two stickies 80-280 px down, under a toolbar ending at 52: no room
    // above for the property bar (24 < 60), so it goes below, at 288.
    const two = { x: 300, y: 80, w: 300, h: 200 };
    const property = propertyBarSpan(two, camera, 600, false, 52);
    expect(property).toEqual({ top: 288, bottom: 322 });
    const top = alignBarTop(two, camera, 600, 52, property);
    expect(top).toBe(330);
    expect(bandsMeet(property, { top, bottom: top + ALIGN_BAR_H })).toBe(false);
  });

  it("takes the slot under the chrome when there's no room under the property bar", () => {
    // 70-520 px down: the property bar fits below (528), the align bar under it doesn't.
    const tall = { x: 300, y: 70, w: 300, h: 450 };
    const property = propertyBarSpan(tall, camera, 600, false, 52);
    expect(property.top).toBe(528);
    const top = alignBarTop(tall, camera, 600, 52, property);
    expect(top).toBe(60);
    expect(bandsMeet(property, { top, bottom: top + ALIGN_BAR_H })).toBe(false);
  });

  it("goes under the property bar in its last-resort slot", () => {
    // The selection's bottom is under the chrome: the property bar can go
    // neither above nor below it, and sits just under the chrome.
    const high = { x: 300, y: -200, w: 300, h: 220 };
    const property = propertyBarSpan(high, camera, 600, false, 52);
    expect(property.top).toBe(60);
    const top = alignBarTop(high, camera, 600, 52, property);
    expect(top).toBe(property.bottom + 8);
  });

  it("stays 12 px under the selection while the property bar is above it, or hidden", () => {
    const two = { x: 300, y: 200, w: 300, h: 100 };
    const property = propertyBarSpan(two, camera, 600, false, 52);
    expect(property.top).toBe(130);
    expect(alignBarTop(two, camera, 600, 52, property)).toBe(312);
    // Touch: the bar is taller and sits higher; the align bar doesn't move.
    expect(alignBarTop(two, camera, 600, 52, propertyBarSpan(two, camera, 600, true, 52))).toBe(
      312
    );
    // Editing: no property bar.
    expect(alignBarTop({ ...two, y: 80 }, camera, 600, 52, null)).toBe(192);
  });
});

describe("the align bar and the cursor chat beside the tool rail and the toolbar", () => {
  const camera = { x: 0, y: 0, zoom: 1 };
  let width: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    // The align bar is about 250 px wide.
    width = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (
      this: HTMLElement
    ) {
      return this.getAttribute("aria-label") === "Align and distribute" ? 250 : 0;
    });
  });
  afterEach(() => width.mockRestore());

  it("keeps the align bar right of the rail and inside the board", () => {
    // Centred 130 px from the board's left: its first buttons would sit
    // under a rail reaching 56 px in.
    const near = { x: 30, y: 200, w: 200, h: 100 };
    const props = {
      selectionBbox: near,
      camera,
      canDistribute: true,
      onAlign: () => {},
      onDistribute: () => {},
      viewportHeight: 600,
      viewportWidth: 800,
    };
    const { rerender } = render(<AlignToolbar {...props} chromeInsets={{ top: 54, left: 56 }} />);
    const bar = screen.getByRole("toolbar", { name: "Align and distribute" });
    // 56 + 8 + 125.
    expect(bar.style.left).toBe("189px");
    rerender(
      <AlignToolbar
        {...props}
        selectionBbox={{ ...near, x: 680 }}
        chromeInsets={{ top: 54, left: 56 }}
      />
    );
    // 800 - 8 - 125.
    expect(bar.style.left).toBe("667px");
    // Clear of the rail already: centred on the selection.
    rerender(
      <AlignToolbar
        {...props}
        selectionBbox={{ ...near, x: 300 }}
        chromeInsets={{ top: 54, left: 56 }}
      />
    );
    expect(bar.style.left).toBe("400px");
  });

  it("opens the cursor-chat field below the toolbar and right of the rail", () => {
    const { rerender } = render(
      <ChatComposer
        screen={{ x: 300, y: 20 }}
        viewportRect={{ left: 0, top: 0 }}
        chromeInsets={{ top: 54, left: 56 }}
        onPublish={() => {}}
        onClose={() => {}}
      />
    );
    const box = () => screen.getByRole("textbox", { name: "Cursor chat" }).parentElement!;
    expect(box().style.top).toBe("62px");
    expect(box().style.left).toBe("320px");
    rerender(
      <ChatComposer
        screen={{ x: 10, y: 300 }}
        viewportRect={{ left: 0, top: 0 }}
        chromeInsets={{ top: 54, left: 56 }}
        onPublish={() => {}}
        onClose={() => {}}
      />
    );
    expect(box().style.top).toBe("320px");
    expect(box().style.left).toBe("64px");
  });

  it("keeps the cursor-chat field in the board's room, above the keyboard as it comes up", () => {
    // The board's room: 400 x 300, then 400 x 180 once a keyboard is up.
    let room = { x: 0, y: 0, w: 400, h: 300 };
    const listeners = new Map<string, () => void>();
    Object.defineProperty(window, "visualViewport", {
      configurable: true,
      value: {
        height: 600,
        offsetTop: 0,
        addEventListener: (type: string, fn: () => void) => listeners.set(type, fn),
        removeEventListener: (type: string) => listeners.delete(type),
      },
    });
    const frames = stubFrames();
    try {
      const getSafeRect = () => room;
      render(
        <ChatComposer
          screen={{ x: 390, y: 290 }}
          viewportRect={{ left: 0, top: 0 }}
          chromeInsets={{ top: 54, left: 56 }}
          getSafeRect={getSafeRect}
          onPublish={() => {}}
          onClose={() => {}}
        />
      );
      const box = () => screen.getByRole("textbox", { name: "Cursor chat" }).parentElement!;
      // Its 220 x 32 field kept 8 px inside the room: 400 - 220 - 8, 300 - 32 - 8.
      expect(box().style.left).toBe("172px");
      expect(box().style.top).toBe("260px");
      room = { x: 0, y: 0, w: 400, h: 180 };
      act(() => {
        listeners.get("resize")?.();
        frames.run(1);
      });
      expect(box().style.top).toBe("140px");
      expect(box().style.left).toBe("172px");
    } finally {
      frames.restore();
      Reflect.deleteProperty(window, "visualViewport");
    }
  });
});

describe("measureChromeInsets", () => {
  let spy: ReturnType<typeof layout>;
  afterEach(() => spy.mockRestore());

  it("takes the lowest top chrome and the widest left chrome over the board", () => {
    spy = layout({
      toolbar: rect(200, 12, 400, 42),
      tags: rect(300, 56, 200, 30),
      rail: rect(12, 64, 40, 400),
      elsewhere: rect(900, 0, 100, 900),
    });
    render(
      <>
        <div data-testid="board" />
        <div data-testid="toolbar" data-board-chrome="top" />
        <div data-testid="tags" data-board-chrome="top" />
        <div data-testid="rail" data-board-chrome="left" />
        <div data-testid="elsewhere" data-board-chrome="top" />
        <div data-testid="gone" data-board-chrome="top" />
      </>
    );
    expect(measureChromeInsets(screen.getByTestId("board"))).toEqual({ top: 86, left: 52 });
  });

  it("leaves the bottom row and the right edge to the safe rect", () => {
    // A compact board's zoom row and status slot sit below the bars,
    // never over their top.
    spy = layout({
      toolbar: rect(200, 12, 400, 42),
      row: rect(72, 540, 300, 48),
      side: rect(700, 100, 88, 300),
    });
    render(
      <>
        <div data-testid="board" />
        <div data-testid="toolbar" data-board-chrome="top" />
        <div data-testid="row" data-board-chrome="bottom" />
        <div data-testid="side" data-board-chrome="right" />
      </>
    );
    expect(measureChromeInsets(screen.getByTestId("board"))).toEqual({ top: 54, left: 0 });
  });

  it("is the attribute the stage's chrome carries", () => {
    expect(BOARD_CHROME_ATTR).toBe("data-board-chrome");
    const src = (file: string) =>
      readFileSync(join(process.cwd(), "src/app/(tools)/canvas", file), "utf8");
    expect(src("components/toolbar-top.tsx")).toContain('data-board-chrome="top"');
    expect(src("components/tag-filter-row.tsx")).toContain('data-board-chrome="top"');
    expect(src("components/toolbar-left.tsx")).toContain('data-board-chrome="left"');
    // The read-only badge on /canvas (the mic sits in the bars now).
    expect(src("canvas-client.tsx").match(/data-board-chrome="top"/g)).toHaveLength(1);
    // A compact board's top bar, and its bottom row (the zoom controls and
    // the status slot), which only the safe rect counts.
    expect(src("components/board-top-bar.tsx")).toContain('data-board-chrome="top"');
    expect(src("components/zoom-controls.tsx")).toContain('data-board-chrome="bottom"');
    expect(src("components/board-status-slot.tsx")).toContain('data-board-chrome="bottom"');
  });
});

describe("the property bar on the board, under the stage's toolbar", () => {
  let restoreLayout: () => void;
  let frames: ReturnType<typeof stubFrames>;
  let spy: ReturnType<typeof layout>;

  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    frames = stubFrames();
    spy = layout({ toolbar: rect(200, 12, 400, 42) });
    useWorkspaceStore.setState({
      whiteboardObjects: [
        stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 100, h: 100, z: 1 }),
      ],
      whiteboardCommentThreads: [],
    });
    useBoardChromeStore.setState({ sheet: null, findOpen: false, selectMore: false });
  });

  afterEach(() => {
    spy.mockRestore();
    frames.restore();
    restoreLayout();
  });

  it("stays below the toolbar when the selection fills the board", () => {
    // The sticky fills the board from 60 px down to 60 px from the bottom.
    useCanvasStore.setState({
      selection: ["s1"],
      tool: "select",
      editingObjectId: null,
      drag: null,
      resize: null,
      marquee: null,
      presentationFrameIndex: null,
      camera: { x: 100 - 160 / 4.8, y: 100 - 60 / 4.8, zoom: 4.8 },
    });
    render(
      <div>
        <WhiteboardCanvas boardId={BOARD} />
        <div data-testid="toolbar" data-board-chrome="top" />
      </div>
    );
    const bar = screen.getByRole("toolbar", { name: "Object properties" });
    expect(parseFloat(bar.style.top)).toBeGreaterThanOrEqual(54);
    expect(bar.style.top).toBe("62px");
  });

  it("stacks the align bar under the property bar when both go below a selection", () => {
    // Two stickies 80-280 px down; the toolbar ends at 54.
    useWorkspaceStore.setState({
      whiteboardObjects: [
        stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 80, w: 100, h: 100, z: 1 }),
        stickyFixture({ id: "s2", boardId: BOARD, x: 300, y: 180, w: 100, h: 100, z: 2 }),
      ],
    });
    useCanvasStore.setState({
      selection: ["s1", "s2"],
      tool: "select",
      editingObjectId: null,
      drag: null,
      resize: null,
      marquee: null,
      presentationFrameIndex: null,
      camera: { x: 0, y: 0, zoom: 1 },
    });
    render(
      <div>
        <WhiteboardCanvas boardId={BOARD} />
        <div data-testid="toolbar" data-board-chrome="top" />
      </div>
    );
    const property = screen.getByRole("toolbar", { name: "Object properties" });
    const align = screen.getByRole("toolbar", { name: "Align and distribute" });
    const propertyTop = parseFloat(property.style.top);
    const alignTop = parseFloat(align.style.top);
    expect(propertyTop).toBe(288);
    // Fine pointer: the property bar is 34 px tall.
    expect(
      bandsMeet(
        { top: propertyTop, bottom: propertyTop + 34 },
        { top: alignTop, bottom: alignTop + ALIGN_BAR_H }
      )
    ).toBe(false);
  });

  it("opens the cursor chat below the toolbar, with nothing selected", () => {
    useCanvasStore.setState({
      selection: [],
      tool: "select",
      editingObjectId: null,
      drag: null,
      resize: null,
      marquee: null,
      presentationFrameIndex: null,
      camera: { x: 0, y: 0, zoom: 1 },
    });
    render(
      <div>
        <WhiteboardCanvas boardId={BOARD} />
        <div data-testid="toolbar" data-board-chrome="top" />
      </div>
    );
    const board = screen.getByRole("application");
    // The pointer just left of the toolbar, 20 px down; then "/".
    act(() => {
      board.dispatchEvent(pointerAt("pointermove", "mouse", 150, 20));
    });
    fireEvent.keyDown(board, { key: "/" });
    const field = screen.getByRole("textbox", { name: "Cursor chat" });
    expect(field.parentElement!.style.top).toBe("62px");
  });
});
