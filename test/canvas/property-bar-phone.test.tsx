import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { frameFixture, shapeFixture, stickyFixture, textFixture } from "./object-fixtures";
import { stubBoardLayout } from "./touch-harness";

// For the whole board (WhiteboardCanvas), in the align bar's touch case.
vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

/**
 * The selection property bar on phones (mobile audit #21, #24). It was
 * centred on the object with no clamp and a `95vw` cap wider than a
 * phone's stage, so the stage clipped one end ("Tags" unreachable). Its
 * colour swatches were 14 px with 2 px gaps and the font buttons 24 px
 * tall. Now it stays inside the stage and its controls are 44 px on
 * touch, with the desktop sizes unchanged.
 */

import {
  BAR_EDGE_MARGIN,
  PropertyPanel,
  clampBarCenterX,
} from "@/app/(tools)/canvas/components/property-panel";
import {
  BOARD_PORTAL_HOST_ATTR,
  BoardPortalHost,
} from "@/app/(tools)/canvas/components/board-portal-host";
import {
  ALIGN_BAR_H,
  ALIGN_BAR_H_COARSE,
  AlignToolbar,
  SELECTION_GAP_COARSE,
  alignBarTop,
} from "@/app/(tools)/canvas/components/align-toolbar";
import { anchorScreenY, propertyBarSpan } from "@/app/(tools)/canvas/components/property-panel";
import { BOARD_Z } from "@/app/(tools)/canvas/lib/layers";
import { HANDLE_REACH_COARSE } from "@/app/(tools)/canvas/lib/handle-subset";
import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";

describe("clampBarCenterX", () => {
  const STAGE = 336; // the 360 px phone's stage

  it("keeps the selection's centre when the bar fits there", () => {
    expect(clampBarCenterX(168, 200, STAGE)).toBe(168);
  });

  it("moves the bar in from the right edge, 8 px clear", () => {
    const left = clampBarCenterX(250, 200, STAGE);
    expect(left + 100).toBe(STAGE - BAR_EDGE_MARGIN);
  });

  it("moves the bar in from the left edge, 8 px clear", () => {
    const left = clampBarCenterX(20, 200, STAGE);
    expect(left - 100).toBe(BAR_EDGE_MARGIN);
  });

  it("centres a bar as wide as the stage allows", () => {
    expect(clampBarCenterX(300, STAGE - 2 * BAR_EDGE_MARGIN, STAGE)).toBe(STAGE / 2);
    expect(clampBarCenterX(10, STAGE, STAGE)).toBe(STAGE / 2);
  });

  it("leaves the centre alone before anything is measured", () => {
    expect(clampBarCenterX(250, 0, STAGE)).toBe(250);
    expect(clampBarCenterX(250, 200, 0)).toBe(250);
  });
});

describe("PropertyPanel inside the stage", () => {
  beforeEach(() => {
    // jsdom has no layout: the bar measures 200 px wide.
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(200);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const props = {
    selection: [stickyFixture()],
    camera: { x: 0, y: 0, zoom: 1 },
    viewportHeight: 600,
    onPatch: vi.fn(),
  };
  const bar = () => screen.getByRole("toolbar", { name: "Object properties" });

  it("clamps a bar over an object near the right edge", () => {
    // Object x 150–350 on a 336 px stage: centred, the bar would run to 350.
    render(
      <PropertyPanel
        {...props}
        selectionBbox={{ x: 150, y: 200, w: 200, h: 160 }}
        viewportWidth={336}
      />
    );
    expect(bar().style.left).toBe(`${336 - 8 - 100}px`);
    expect(bar().style.transform).toBe("translateX(-50%)");
  });

  it("clamps a bar over an object near the left edge", () => {
    render(
      <PropertyPanel
        {...props}
        selectionBbox={{ x: -20, y: 200, w: 200, h: 160 }}
        viewportWidth={336}
      />
    );
    expect(bar().style.left).toBe(`${8 + 100}px`);
  });

  it("stays centred over an object with room either side", () => {
    render(
      <PropertyPanel
        {...props}
        selectionBbox={{ x: 68, y: 200, w: 200, h: 160 }}
        viewportWidth={336}
      />
    );
    expect(bar().style.left).toBe("168px");
  });

  it("caps its width at the stage, not the window", () => {
    render(<PropertyPanel {...props} selectionBbox={{ x: 68, y: 200, w: 200, h: 160 }} />);
    expect(bar()).toHaveClass("w-max", "max-w-[min(calc(100%-1rem),640px)]");
    expect(bar().className).not.toMatch(/95vw/);
  });
});

describe("PropertyPanel touch sizes", () => {
  const renderWith = (
    selection: Parameters<typeof PropertyPanel>[0]["selection"],
    onPatch = vi.fn()
  ) =>
    render(
      <BoardPortalHost>
        <PropertyPanel
          selection={selection}
          selectionBbox={{ x: 100, y: 200, w: 200, h: 160 }}
          camera={{ x: 0, y: 0, zoom: 1 }}
          viewportHeight={600}
          onPatch={onPatch}
        />
      </BoardPortalHost>
    );

  const expectTouchSwatches = (group: HTMLElement) => {
    const swatches = within(group).getAllByRole("button");
    expect(swatches.length).toBeGreaterThan(5);
    for (const b of swatches) {
      expect(b).toHaveClass("pointer-coarse:h-11", "pointer-coarse:w-11", "shrink-0");
      // The visible dot: 14 px with a mouse (unchanged), 20 px on touch.
      const dot = b.firstElementChild as HTMLElement;
      expect(dot).toHaveClass("w-3.5", "h-3.5", "rounded-full", "pointer-coarse:w-5");
      expect(dot).toHaveAttribute("aria-hidden", "true");
    }
  };

  it("gives every colour swatch a 44 px touch target around a small dot", () => {
    renderWith([shapeFixture()]);
    // The fill's and the stroke's swatches are each in a chip's popover.
    fireEvent.click(screen.getByRole("button", { name: /^Fill: / }));
    expectTouchSwatches(screen.getByRole("group", { name: "Fill" }));
    fireEvent.click(screen.getByRole("button", { name: "Stroke: Grey" }));
    expectTouchSwatches(screen.getByRole("group", { name: "Stroke" }));
  });

  it("gives a sticky's colours, in its colour chip's popover, the same targets", () => {
    renderWith([stickyFixture({ color: "#bef264" })]);
    fireEvent.click(screen.getByRole("button", { name: "Sticky colour: Lime" }));
    expectTouchSwatches(screen.getByRole("group", { name: "Sticky colour" }));
  });

  it("swatches still set the colour", () => {
    const onPatch = vi.fn();
    renderWith([stickyFixture({ color: "#bef264" })], onPatch);
    fireEvent.click(screen.getByRole("button", { name: "Sticky colour: Lime" }));
    fireEvent.click(screen.getByRole("button", { name: "Sticky colour Coral" }));
    expect(onPatch).toHaveBeenCalledWith([
      expect.objectContaining({ patch: { color: "#fca5a5" } }),
    ]);
    // The popover closes on a pick.
    expect(screen.queryByRole("group", { name: "Sticky colour" })).not.toBeInTheDocument();
  });

  it("makes font size, font family and Tags 44 px on touch", () => {
    renderWith([textFixture({ fontSize: 20 })]);
    const buttons = [
      ...within(screen.getByRole("radiogroup", { name: "Font size" })).getAllByRole("radio"),
      ...within(screen.getByRole("radiogroup", { name: "Font family" })).getAllByRole("radio"),
      screen.getByRole("button", { name: "Custom size" }),
      screen.getByRole("button", { name: "Tags" }),
    ];
    for (const b of buttons) {
      expect(b).toHaveClass("pointer-coarse:min-h-11", "pointer-coarse:min-w-11");
    }
    // Desktop density unchanged.
    expect(screen.getByRole("radio", { name: "Medium" })).toHaveClass("h-6", "min-w-6");
  });

  it("makes a sticky's chips 44 px on touch", () => {
    renderWith([stickyFixture()]);
    for (const name of [/^Sticky colour/, /^Text colour/, "Custom size", "More options"]) {
      expect(screen.getByRole("button", { name })).toHaveClass(
        "pointer-coarse:min-h-11",
        "pointer-coarse:min-w-11",
        "h-7"
      );
    }
  });
});

describe("PropertyPanel colour swatches", () => {
  const renderWith = (selection: Parameters<typeof PropertyPanel>[0]["selection"]) =>
    render(
      <PropertyPanel
        selection={selection}
        selectionBbox={{ x: 100, y: 200, w: 200, h: 160 }}
        camera={{ x: 0, y: 0, zoom: 1 }}
        viewportHeight={600}
        onPatch={vi.fn()}
      />
    );

  it("names each colour rather than reading out its hex", () => {
    renderWith([shapeFixture("rect", { fill: "#f59e0b" })]);
    fireEvent.click(screen.getByRole("button", { name: "Fill: Amber" }));
    const fill = screen.getByRole("group", { name: "Fill" });
    // #f59e0b is Amber: Yellow is the sticky's pastel.
    expect(within(fill).getByRole("button", { name: "Fill Amber" })).toBeInTheDocument();
    expect(within(fill).getByRole("button", { name: "Fill None" })).toBeInTheDocument();
    for (const b of within(fill).getAllByRole("button")) {
      expect(b.getAttribute("aria-label")).not.toMatch(/#/);
    }
  });

  it("presses the selection's colour, with a check mark high contrast keeps", () => {
    renderWith([shapeFixture("rect", { fill: "#f59e0b", stroke: "#94a3b8" })]);
    fireEvent.click(screen.getByRole("button", { name: "Fill: Amber" }));
    const fill = screen.getByRole("group", { name: "Fill" });
    const amber = within(fill).getByRole("button", { name: "Fill Amber" });
    expect(amber).toHaveAttribute("aria-pressed", "true");
    // Drawn in the text colour inside the dot, not a ring (a shadow).
    expect(amber.querySelector("[data-swatch-check]")).not.toBeNull();
    const red = within(fill).getByRole("button", { name: "Fill Red" });
    expect(red).toHaveAttribute("aria-pressed", "false");
    expect(red.querySelector("[data-swatch-check]")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Stroke: Grey" }));
    const stroke = screen.getByRole("group", { name: "Stroke" });
    expect(within(stroke).getByRole("button", { name: "Stroke Grey" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("presses None for a shape with no fill, and nothing for a mixed selection", () => {
    const { unmount } = renderWith([shapeFixture("rect", { fill: undefined })]);
    fireEvent.click(screen.getByRole("button", { name: "Fill: None" }));
    expect(screen.getByRole("button", { name: "Fill None" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    unmount();
    renderWith([
      shapeFixture("rect", { fill: "#f59e0b" }),
      shapeFixture("ellipse", { fill: "#f87171" }),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Fill: Mixed" }));
    const fill = screen.getByRole("group", { name: "Fill" });
    for (const b of within(fill).getAllByRole("button")) {
      expect(b).toHaveAttribute("aria-pressed", "false");
    }
  });

  it("matches a frame's background through its 20% tint", () => {
    renderWith([frameFixture({ fill: "#60a5fa33" })]);
    fireEvent.click(screen.getByRole("button", { name: "Background: Blue" }));
    expect(screen.getByRole("button", { name: "Background Blue" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("presses a sticky's colour by name", () => {
    render(
      <BoardPortalHost>
        <PropertyPanel
          selection={[stickyFixture({ color: "#bef264" })]}
          selectionBbox={{ x: 100, y: 200, w: 200, h: 160 }}
          camera={{ x: 0, y: 0, zoom: 1 }}
          viewportHeight={600}
          onPatch={vi.fn()}
        />
      </BoardPortalHost>
    );
    fireEvent.click(screen.getByRole("button", { name: "Sticky colour: Lime" }));
    expect(screen.getByRole("button", { name: "Sticky colour Lime" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });
});

describe("PropertyPanel Tags popover", () => {
  it("opens in the board's portal host, out of the bar's sideways scroll", () => {
    const onPatch = vi.fn();
    render(
      <BoardPortalHost>
        <PropertyPanel
          selection={[shapeFixture("rect", { tags: ["alpha"] })]}
          selectionBbox={{ x: 100, y: 200, w: 200, h: 160 }}
          camera={{ x: 0, y: 0, zoom: 1 }}
          viewportHeight={600}
          onPatch={onPatch}
        />
      </BoardPortalHost>
    );
    const trigger = screen.getByRole("button", { name: "Tags" });
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    fireEvent.click(trigger);
    const popover = screen.getByRole("dialog", { name: "Tags" });
    const host = document.querySelector(`[${BOARD_PORTAL_HOST_ATTR}]`);
    expect(host).not.toBeNull();
    expect(host!.contains(popover)).toBe(true);
    // Not inside the bar, whose overflow cut the old popover off.
    expect(trigger.closest("[class*='overflow-x-auto']")?.contains(popover)).toBe(false);
    expect(popover.style.zIndex).toBe(String(BOARD_Z.barPopover));
    // The input takes focus, as before; a new tag goes on the selection.
    const input = within(popover).getByRole("textbox", { name: "Add tag" });
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: "beta" } });
    fireEvent.submit(input.closest("form")!);
    expect(onPatch).toHaveBeenCalledWith([
      expect.objectContaining({ patch: { tags: ["alpha", "beta"] } }),
    ]);
  });
});

describe("the align bar", () => {
  const camera = { x: 0, y: 0, zoom: 1 };
  const renderBar = (isCoarse = false) =>
    render(
      <AlignToolbar
        selectionBbox={{ x: 100, y: 100, w: 300, h: 100 }}
        camera={camera}
        canDistribute
        onAlign={vi.fn()}
        onDistribute={vi.fn()}
        viewportHeight={600}
        viewportWidth={800}
        isCoarse={isCoarse}
      />
    );

  it("has 44 px buttons on touch, its desktop size kept", () => {
    renderBar(true);
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(8);
    for (const b of buttons) expect(b).toHaveClass("min-touch-coarse", "w-7", "h-7");
  });

  it("flips above the selection when there's no room below it", () => {
    // 380-560 px down on a 600 px board: under it, a 38 px bar would end at 610.
    const low = { x: 300, y: 380, w: 300, h: 180 };
    const top = alignBarTop(low, camera, 600);
    expect(top).toBe(380 - 12 - ALIGN_BAR_H);
    // Room below: under it, as before.
    expect(alignBarTop({ ...low, y: 100 }, camera, 600)).toBe(292);
  });

  it("goes over the property bar when that one is above the selection too", () => {
    const low = { x: 300, y: 380, w: 300, h: 180 };
    const property = propertyBarSpan(low, camera, 600, false, 0);
    expect(property.bottom).toBeLessThanOrEqual(380);
    const top = alignBarTop(low, camera, 600, 0, property);
    expect(top).toBe(property.top - 8 - ALIGN_BAR_H);
    expect(top + ALIGN_BAR_H).toBeLessThanOrEqual(property.top);
  });

  it("counts its touch height, flipping sooner", () => {
    // Under it from 452: a 38 px bar ends at 490, inside a 505 px board
    // less 8 px; a 54 px one would end at 506.
    const sel = { x: 300, y: 340, w: 300, h: 100 };
    expect(alignBarTop(sel, camera, 505, 0, null, false)).toBe(452);
    expect(alignBarTop(sel, camera, 505, 0, null, true)).toBe(
      340 - SELECTION_GAP_COARSE.above - ALIGN_BAR_H_COARSE
    );
  });

  it("keeps both bars clear of a finger's handle targets, which are over them", () => {
    const sel = { x: 300, y: 200, w: 300, h: 100 };
    // The property bar ends 4 px over the rotation knob's 44 px target,
    // 36 px over the selection.
    const property = propertyBarSpan(sel, camera, 600, true, 0);
    expect(property.bottom).toBe(200 - HANDLE_REACH_COARSE.above - 4);
    // The align bar starts 4 px past the bottom handles' 22 px reach.
    expect(alignBarTop(sel, camera, 600, 0, property, true)).toBe(
      300 + HANDLE_REACH_COARSE.below + 4
    );
    // With no room over it, the property bar goes under, past them too.
    expect(anchorScreenY({ ...sel, y: 50 }, camera, 600, true)).toEqual({
      top: 150 + HANDLE_REACH_COARSE.below + 4,
      below: true,
    });
    // A mouse's handles reach no further than before.
    // The property bar now keeps clear of the rotation knob too (70 px over the top).
    expect(propertyBarSpan(sel, camera, 600, false, 0)).toEqual({ top: 130, bottom: 164 });
    expect(alignBarTop(sel, camera, 600, 0, null, false)).toBe(312);
    expect(anchorScreenY({ ...sel, y: 50 }, camera, 600, false)).toEqual({ top: 158, below: true });
  });

  it("stays under a selection that fills the board, with no room either side", () => {
    const tall = { x: 300, y: 20, w: 300, h: 560 };
    expect(alignBarTop(tall, camera, 600)).toBe(592);
  });
});

describe("the board's align bar on a touch screen", () => {
  // A tablet: a coarse pointer, not a compact board.
  const realMatchMedia = window.matchMedia;
  let restoreLayout: () => void;
  const BOARD = "board-align";
  // Two objects whose bottom is 65 px over the 600 px board's: under them
  // a 38 px bar fits, a 54 px one doesn't.
  const a = stickyFixture({ id: "a", boardId: BOARD, x: 100, y: 435, w: 150, h: 100 });
  const b = shapeFixture("rect", { id: "b", boardId: BOARD, x: 400, y: 435, w: 100, h: 100 });
  const bbox = { x: 100, y: 435, w: 400, h: 100 };
  const camera = { x: 0, y: 0, zoom: 1 };

  function stubPointer(coarse: boolean) {
    window.matchMedia = ((query: string) => ({
      matches: coarse && query === "(pointer: coarse)",
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  }

  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    useWorkspaceStore.setState({ whiteboardObjects: [a, b] });
    useCanvasStore.setState({
      activeBoardId: BOARD,
      selection: [],
      tool: "select",
      editingObjectId: null,
      camera,
      drag: null,
      resize: null,
      rotation: null,
      marquee: null,
      drawing: null,
      presentationFrameIndex: null,
    });
  });
  afterEach(() => {
    cleanup();
    window.matchMedia = realMatchMedia;
    restoreLayout();
    act(() => useCanvasStore.setState({ selection: [] }));
  });

  const barTop = () =>
    parseFloat(screen.getByRole("toolbar", { name: "Align and distribute" }).style.top);

  it("is told the pointer is coarse, so its 54 px bar flips above the selection in time", () => {
    stubPointer(true);
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setSelection(["a", "b"]));
    const property = propertyBarSpan(bbox, camera, 600, true, 0);
    expect(barTop()).toBe(alignBarTop(bbox, camera, 600, 0, property, true));
    // Above the selection (and the property bar over it), not under it.
    expect(barTop() + ALIGN_BAR_H_COARSE).toBeLessThanOrEqual(property.top);
  });

  it("stays under the selection with a mouse, where its 38 px bar fits", () => {
    stubPointer(false);
    render(<WhiteboardCanvas boardId={BOARD} />);
    act(() => useCanvasStore.getState().setSelection(["a", "b"]));
    expect(barTop()).toBe(547);
    expect(barTop() + ALIGN_BAR_H).toBeLessThanOrEqual(600 - BAR_EDGE_MARGIN);
  });
});

describe("on a compact board", () => {
  it("hides the property bar: the selection bar and its Style peek stand in", () => {
    render(
      <PropertyPanel
        selection={[stickyFixture()]}
        selectionBbox={{ x: 100, y: 200, w: 200, h: 160 }}
        camera={{ x: 0, y: 0, zoom: 1 }}
        viewportHeight={600}
        onPatch={vi.fn()}
      />
    );
    // Important: the variant sorts before the bar's own `flex`.
    expect(screen.getByRole("toolbar", { name: "Object properties" })).toHaveClass(
      "flex",
      "compact-board:!hidden"
    );
  });

  it("keeps a read-only role's property bar: no selection bar stands in for them", () => {
    render(
      <PropertyPanel
        selection={[stickyFixture()]}
        selectionBbox={{ x: 100, y: 200, w: 200, h: 160 }}
        camera={{ x: 0, y: 0, zoom: 1 }}
        viewportHeight={600}
        onPatch={vi.fn()}
        keepOnCompact
      />
    );
    const bar = screen.getByRole("toolbar", { name: "Object properties" });
    expect(bar).toHaveClass("flex");
    expect(bar).not.toHaveClass("compact-board:!hidden");
  });

  it("hides the align bar: the More sheet has its actions", () => {
    render(
      <AlignToolbar
        selectionBbox={{ x: 100, y: 100, w: 300, h: 100 }}
        camera={{ x: 0, y: 0, zoom: 1 }}
        canDistribute
        onAlign={vi.fn()}
        onDistribute={vi.fn()}
        viewportHeight={600}
        viewportWidth={800}
        isCoarse
      />
    );
    expect(screen.getByRole("toolbar", { name: "Align and distribute" })).toHaveClass(
      "flex",
      "compact-board:!hidden"
    );
  });
});
