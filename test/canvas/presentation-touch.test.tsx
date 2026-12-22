/**
 * Presenting frames on a touch screen (mobile-first Canvas PR 14).
 *
 * - Previous, Next and Exit are 44 px targets on a coarse pointer; a mouse
 *   keeps the 32 px buttons it always had.
 * - A finger's swipe steps through the frames (left: the next one, right:
 *   the previous), through @use-gesture on the board viewport, and a tap
 *   (a finger's or a pen's) on a zone down either side steps too. A mouse
 *   drag, a pen's drag, a pinch and a palm under a pen step nothing. The
 *   arrow keys work as they did. Whatever tool is armed, and from a
 *   selection's handles too, a finger's swipe draws, makes, moves and
 *   resizes nothing.
 * - The control bar keeps to the board's bottom row box, so on a compact
 *   board Exit stops short of Amr whichever corner he's parked in.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { useRef } from "react";
import { frameFixture, stickyFixture } from "./object-fixtures";
import { stubBoardLayout } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));

import {
  BAR_LABEL,
  PRESENT_EDGE_ATTR,
  PRESENT_SWIPE_PX,
  PresentationMode,
  presentationSwipeStep,
} from "@/app/(tools)/canvas/components/presentation-mode";
import { PRESENT_IDLE_MS } from "@/app/(tools)/canvas/hooks/use-present-full-screen";
import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { PresenceChips } from "@/app/(tools)/canvas/components/canvas-overlays";
import { TOUCH_TIPS_SEEN_KEY } from "@/app/(tools)/canvas/components/canvas-touch-tips";
import { useBoardBottomRow } from "@/app/(tools)/canvas/hooks/use-board-bottom-row";
import { amrFigureBox, amrReservePx } from "@/app/(tools)/canvas/lib/amr-reserve";
import { notePenDown, notePenUp } from "@/app/(tools)/canvas/lib/palm-rejection";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useLaserStore } from "@/app/(tools)/canvas/hooks/use-laser";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import {
  BUTTON_SIDE,
  LAUNCHER_PLATE,
  type AmrCorner,
} from "@/components/agent/mascot/amr-geometry";
import type { WhiteboardFrame } from "@/lib/stores/workspace-types";

const FRAMES: WhiteboardFrame[] = [0, 1, 2].map((i) =>
  frameFixture({ id: `f${i}`, x: i * 500, y: 0, w: 400, h: 300, label: `Slide ${i + 1}` })
);

// Pointer capture, which @use-gesture takes on a press and jsdom lacks.
const CAPTURE = ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const;
beforeEach(() => {
  for (const name of CAPTURE) {
    Object.defineProperty(Element.prototype, name, {
      configurable: true,
      value: name === "hasPointerCapture" ? () => false : () => {},
    });
  }
});
afterEach(() => {
  cleanup();
  for (const name of CAPTURE)
    delete (Element.prototype as unknown as Record<string, unknown>)[name];
});

/** A pointer event @use-gesture takes: a press holds the primary button. */
function press(type: string, pointerType: string, x: number, y: number, init = {}) {
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerType,
    pointerId: 1,
    isPrimary: true,
    clientX: x,
    clientY: y,
    buttons: type === "pointerdown" || type === "pointermove" ? 1 : 0,
    ...init,
  });
}

/** A press at (x, y) on `el`, moved by (dx, dy) in two steps, and lifted. */
function drag(el: Element, pointerType: string, x: number, y: number, dx: number, dy: number) {
  fireEvent(el, press("pointerdown", pointerType, x, y));
  fireEvent(el, press("pointermove", pointerType, x + dx / 2, y + dy / 2));
  fireEvent(el, press("pointermove", pointerType, x + dx, y + dy));
  fireEvent(el, press("pointerup", pointerType, x + dx, y + dy));
}
const tap = (el: Element, pointerType: string, x: number, y: number) =>
  drag(el, pointerType, x, y, 0, 0);

/** PresentationMode on a stand-in board viewport. */
function Presenting(props: {
  index?: number;
  onPrev: () => void;
  onNext: () => void;
  laserOn?: boolean;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={viewportRef} data-testid="viewport">
      <div data-testid="bare-board" />
      <PresentationMode
        frames={FRAMES}
        index={props.index ?? 1}
        onPrev={props.onPrev}
        onNext={props.onNext}
        onExit={() => {}}
        viewportRef={viewportRef}
        laserOn={props.laserOn}
      />
    </div>
  );
}

describe("the swipe", () => {
  it("reads a sideways swipe of 48 px or more, mostly sideways", () => {
    expect(PRESENT_SWIPE_PX).toBe(48);
    expect(presentationSwipeStep(-60, 10)).toBe(1);
    expect(presentationSwipeStep(60, -10)).toBe(-1);
    expect(presentationSwipeStep(-47, 0)).toBe(0);
    // Mostly up or down: a scroll of the eye, not a page turn.
    expect(presentationSwipeStep(-60, 50)).toBe(0);
    expect(presentationSwipeStep(0, 0)).toBe(0);
  });

  it("a finger swiping left goes to the next frame, right to the previous", () => {
    const onPrev = vi.fn();
    const onNext = vi.fn();
    render(<Presenting onPrev={onPrev} onNext={onNext} />);
    const board = screen.getByTestId("bare-board");
    drag(board, "touch", 400, 300, -120, 10);
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(onPrev).not.toHaveBeenCalled();
    drag(board, "touch", 300, 300, 120, -10);
    expect(onPrev).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it("a short, or mostly up-and-down, finger drag steps nothing", () => {
    const onPrev = vi.fn();
    const onNext = vi.fn();
    render(<Presenting onPrev={onPrev} onNext={onNext} />);
    const board = screen.getByTestId("bare-board");
    drag(board, "touch", 400, 300, -30, 0);
    drag(board, "touch", 400, 300, -80, 120);
    expect(onNext).not.toHaveBeenCalled();
    expect(onPrev).not.toHaveBeenCalled();
  });

  it("a mouse's drag and a pen's drag step nothing: the desktop is as it was", () => {
    const onPrev = vi.fn();
    const onNext = vi.fn();
    render(<Presenting onPrev={onPrev} onNext={onNext} />);
    const board = screen.getByTestId("bare-board");
    drag(board, "mouse", 400, 300, -150, 0);
    drag(board, "pen", 400, 300, -150, 0);
    expect(onNext).not.toHaveBeenCalled();
  });

  it("a pinch's fingers step nothing", () => {
    const onNext = vi.fn();
    render(<Presenting onPrev={() => {}} onNext={onNext} />);
    const board = screen.getByTestId("bare-board");
    fireEvent(board, press("pointerdown", "touch", 400, 300));
    fireEvent(board, press("pointerdown", "touch", 500, 300, { pointerId: 2, isPrimary: false }));
    fireEvent(board, press("pointermove", "touch", 300, 300));
    fireEvent(board, press("pointerup", "touch", 300, 300));
    fireEvent(board, press("pointerup", "touch", 500, 300, { pointerId: 2, isPrimary: false }));
    expect(onNext).not.toHaveBeenCalled();
  });

  it("a palm under a pen steps nothing", () => {
    const onNext = vi.fn();
    render(<Presenting onPrev={() => {}} onNext={onNext} />);
    notePenDown(9);
    drag(screen.getByTestId("bare-board"), "touch", 400, 300, -150, 0);
    notePenUp(9);
    expect(onNext).not.toHaveBeenCalled();
  });
});

describe("the edge zones", () => {
  const zone = (edge: "prev" | "next") => screen.getByTestId(`presentation-edge-${edge}`);

  it("are tap targets down each side, on a touch screen only, for no one's tab order", () => {
    render(<Presenting onPrev={() => {}} onNext={() => {}} />);
    for (const edge of ["prev", "next"] as const) {
      const el = zone(edge);
      expect(el).toHaveAttribute(PRESENT_EDGE_ATTR, edge);
      expect(el).toHaveClass("hidden", "pointer-coarse:flex", "pointer-events-auto");
      expect(el).toHaveClass("bottom-0", "w-[max(2.75rem,12%)]");
      expect(el).toHaveAttribute("aria-hidden", "true");
      // The board's long-press and double-tap leave them be.
      expect(el).toHaveAttribute("data-board-control");
      expect(el.tabIndex).toBe(-1);
    }
    expect(zone("prev")).toHaveClass("left-0", "top-0");
    expect(zone("next")).toHaveClass("right-0");
  });

  it("leaves the presence chips' row its taps: the right one starts under it", () => {
    render(
      <>
        <PresenceChips
          members={[
            { id: "me", name: "Me", color: "#fff" },
            { id: "p1", name: "Pat", color: "#0f0" },
          ]}
          selfId="me"
          followUserId="p1"
          setFollowUserId={() => {}}
          camera={{ x: 0, y: 0, zoom: 1 }}
          size={{ w: 800, h: 600 }}
          broadcastFocus={() => {}}
          selectionBbox={null}
          selection={[]}
          logActivity={() => {}}
        />
        <Presenting onPrev={() => {}} onNext={() => {}} />
      </>
    );
    // The chips' row: top-3 (12 px), its buttons a 1rem text line with
    // py-1 and a 1 px border (26 px), its avatars 26 px: 38 px down.
    const spotlight = screen.getByRole("button", { name: "Spotlight" });
    const row = spotlight.parentElement!;
    expect(row).toHaveClass("absolute", "top-3", "right-3");
    for (const name of ["Spotlight", "Bring everyone to my view", "Stop following"]) {
      const b = screen.getByRole("button", { name });
      expect(b).toHaveClass("text-xs", "py-1", "border");
      expect(b.className).not.toMatch(/min-touch|(^|\s)h-|min-h-/);
    }
    expect(screen.getByRole("button", { name: "Stop following Pat" }).style.height).toBe("26px");
    const rowBottom = 12 + 16 + 8 + 2;
    // The right edge zone (over the chips' layer) starts 52 px down.
    expect(zone("next")).toHaveClass("top-[3.25rem]");
    expect(zone("next").className).not.toMatch(/(^|\s)(inset-y-0|top-0)(\s|$)/);
    expect(3.25 * 16).toBeGreaterThan(rowBottom + 8);
  });

  it("a finger's tap on one steps that way; a tap mid-board steps nothing", () => {
    const onPrev = vi.fn();
    const onNext = vi.fn();
    render(<Presenting onPrev={onPrev} onNext={onNext} />);
    tap(zone("next"), "touch", 790, 300);
    expect(onNext).toHaveBeenCalledTimes(1);
    tap(zone("prev"), "touch", 10, 300);
    expect(onPrev).toHaveBeenCalledTimes(1);
    tap(screen.getByTestId("bare-board"), "touch", 400, 300);
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(onPrev).toHaveBeenCalledTimes(1);
  });

  it("a pen's tap on one steps too", () => {
    const onNext = vi.fn();
    render(<Presenting onPrev={() => {}} onNext={onNext} />);
    tap(zone("next"), "pen", 790, 300);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it("a swipe that begins on one is a swipe, not a tap", () => {
    const onPrev = vi.fn();
    const onNext = vi.fn();
    render(<Presenting onPrev={onPrev} onNext={onNext} />);
    drag(zone("next"), "touch", 790, 300, -150, 0);
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(onPrev).not.toHaveBeenCalled();
  });

  it("are gone while the Laser is on, when a finger's swipe or tap steps nothing", () => {
    const onPrev = vi.fn();
    const onNext = vi.fn();
    const { rerender } = render(<Presenting laserOn onPrev={onPrev} onNext={onNext} />);
    // A finger there points, as anywhere on the board: no strip takes it.
    expect(screen.queryByTestId("presentation-edge-prev")).toBeNull();
    expect(screen.queryByTestId("presentation-edge-next")).toBeNull();
    const bare = screen.getByTestId("bare-board");
    drag(bare, "touch", 400, 300, -150, 0);
    drag(bare, "touch", 300, 300, 150, 0);
    tap(bare, "touch", 10, 300);
    tap(bare, "pen", 790, 300);
    expect(onNext).not.toHaveBeenCalled();
    expect(onPrev).not.toHaveBeenCalled();
    // The Laser off: they're back, and a swipe steps again.
    rerender(<Presenting onPrev={onPrev} onNext={onNext} />);
    expect(zone("prev")).toBeInTheDocument();
    expect(zone("next")).toBeInTheDocument();
    drag(bare, "touch", 400, 300, -150, 0);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it("shows a chevron only where there's a frame to go to", () => {
    const { rerender } = render(<Presenting index={0} onPrev={() => {}} onNext={() => {}} />);
    expect(zone("prev").querySelector("svg")).toBeNull();
    expect(zone("next").querySelector("svg")).not.toBeNull();
    rerender(<Presenting index={2} onPrev={() => {}} onNext={() => {}} />);
    expect(zone("prev").querySelector("svg")).not.toBeNull();
    expect(zone("next").querySelector("svg")).toBeNull();
  });
});

describe("the control bar", () => {
  it("has 44 px Previous, Next and Exit on a touch screen, 32 px for a mouse", () => {
    render(<Presenting onPrev={() => {}} onNext={() => {}} />);
    for (const name of ["Previous frame", "Next frame", "Exit presentation"]) {
      const button = screen.getByRole("button", { name });
      expect(button).toHaveClass("min-touch-coarse", "w-8", "h-8");
      expect(button.querySelector("svg")).toHaveClass(
        "w-4",
        "h-4",
        "pointer-coarse:w-5",
        "pointer-coarse:h-5"
      );
    }
  });

  it("keeps to the board's bottom row box, standing 16 px up or on the row's line", () => {
    render(<Presenting onPrev={() => {}} onNext={() => {}} />);
    const box = screen.getByTestId("presentation-bar-box");
    expect(box).toHaveClass(
      "absolute",
      "left-[var(--board-row-left,0.75rem)]",
      "right-[var(--board-row-right,0.75rem)]",
      "bottom-[max(16px,var(--board-row-bottom,16px))]",
      "flex",
      "flex-col",
      "items-center",
      "pointer-events-none"
    );
    // Exit is the bar's last button: the bar is no wider than the box.
    const bar = screen.getByTestId("presentation-bar");
    expect(bar.style.maxWidth).toBe("100%");
    expect(bar.lastElementChild).toBe(screen.getByRole("button", { name: "Exit presentation" }));
    expect(box.lastElementChild).toBe(bar);
  });

  it("puts the frame's name and place over the bar where the box is too narrow for them in it", () => {
    render(<Presenting onPrev={() => {}} onNext={() => {}} />);
    const box = screen.getByTestId("presentation-bar-box");
    // The box is the width container the label's two places follow.
    expect(box).toHaveClass("@container");
    expect(BAR_LABEL).toEqual({ inBar: "hidden @[20rem]:flex", chip: "flex @[20rem]:hidden" });
    const inBar = screen.getByTestId("presentation-label");
    const chip = screen.getByTestId("presentation-label-chip");
    expect(inBar).toHaveClass(...BAR_LABEL.inBar.split(" "));
    expect(chip).toHaveClass(...BAR_LABEL.chip.split(" "));
    // The chip stands over the bar, in the box.
    expect(chip.parentElement).toBe(box);
    expect(chip.nextElementSibling).toBe(screen.getByTestId("presentation-bar"));
    for (const el of [inBar, chip]) {
      const [name, place] = Array.from(el.children) as HTMLElement[];
      expect(name).toHaveTextContent("Slide 2");
      expect(name).toHaveClass("truncate", "min-w-0");
      // The place is never cut: the name gives way first.
      expect(place).toHaveTextContent("2 / 3");
      expect(place).toHaveClass("shrink-0", "whitespace-nowrap");
    }
  });

  it("stands the speaker notes over the chip and the bar, 16 px in from the board's side", () => {
    const frames = FRAMES.map((f) => ({ ...f, presenterNotes: "Say hello" }));
    render(
      <PresentationMode
        frames={frames}
        index={0}
        onPrev={() => {}}
        onNext={() => {}}
        onExit={() => {}}
      />
    );
    // Not until asked for: everyone watching the screen would read them.
    expect(screen.queryByTestId("presentation-notes")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Speaker notes" }));
    const notes = screen.getByTestId("presentation-notes");
    const box = screen.getByTestId("presentation-bar-box");
    // First in the box's column, so a taller bar (or the chip) never
    // runs into them; at its left.
    expect(box.firstElementChild).toBe(notes);
    expect(notes).toHaveTextContent("Say hello");
    expect(notes.style.alignSelf).toBe("flex-start");
    expect(notes.style.marginLeft).toBe("max(0px, calc(16px - var(--board-row-left, 0.75rem)))");
    expect(notes.style.pointerEvents).toBe("auto");
  });

  it("is narrow on the common phones, with Amr beside the row: the buttons alone fit it", () => {
    const REM = 16;
    // Previous, Next and Exit at 44 px, the divider (1 + 8), the gaps
    // (6 px each), the bar's padding and border.
    const buttonsOnly = 3 * 44 + 9 + 3 * 6 + 2 * 10 + 2;
    // With the name and place in it, their 12 px each side and a gap more.
    const withLabel = buttonsOnly + 6 + 2 * 12;
    for (const [w, h] of [
      [360, 800],
      [375, 667],
      [390, 844],
    ]) {
      const reserve = amrReservePx(
        { width: w, height: h, compact: true, corner: "bottomRight", mounted: true },
        REM
      );
      const box = w - 8 - reserve;
      // Under 20rem: the chip. The label in the bar would have had under
      // 60 px; the buttons alone have room.
      expect(box).toBeLessThan(20 * REM);
      expect(box - withLabel).toBeLessThan(60);
      expect(buttonsOnly).toBeLessThanOrEqual(box);
    }
    // At 20rem the label in the bar has 100 px or more.
    expect(20 * REM - withLabel).toBeGreaterThanOrEqual(100);
  });

  describe("Exit stays clear of Amr in every corner he can be parked in", () => {
    const realW = window.innerWidth;
    const realH = window.innerHeight;
    afterEach(() => {
      window.innerWidth = realW;
      window.innerHeight = realH;
    });
    /** The row box a compact board publishes for Amr in `corner` on a w x h screen. */
    function rowOn(w: number, h: number, corner: AmrCorner) {
      window.innerWidth = w;
      window.innerHeight = h;
      const stage = document.createElement("div");
      Object.defineProperty(stage, "clientWidth", { value: w });
      Object.defineProperty(stage, "clientHeight", { value: h - 56 });
      document.body.appendChild(stage);
      const { result, unmount } = renderHook(() =>
        useBoardBottomRow(
          { current: stage },
          { compact: true, active: false, corner, mounted: true }
        )
      );
      const row = result.current;
      unmount();
      stage.remove();
      return row;
    }
    const corners: AmrCorner[] = ["bottomRight", "bottomLeft", "topRight", "topLeft"];

    for (const [w, h] of [
      [375, 667],
      [390, 844],
      [812, 375],
      [667, 375],
    ]) {
      it(`at ${w} x ${h}`, () => {
        for (const corner of corners) {
          const row = rowOn(w, h, corner);
          const vars = row.vars as Record<string, string>;
          const amrSide = corner.endsWith("Left") ? "left" : "right";
          const farSide = amrSide === "left" ? "right" : "left";
          if (row.side === null) {
            // At the top of a tall phone: far above the bar at the board's
            // foot, which takes the full width.
            expect(corner.startsWith("top")).toBe(true);
            expect(h).toBeGreaterThan(540);
            continue;
          }
          // His side of the box stops at his reserve...
          expect(vars[`--board-row-${amrSide}`]).toBe("var(--board-amr-reserve)");
          expect(vars[`--board-row-${farSide}`]).not.toBe("var(--board-amr-reserve)");
          // ...which is wider than his figure, his plate and his inset.
          const amr = { width: w, height: h, compact: true, corner, mounted: true };
          const room = Math.max(amrFigureBox(w).w, LAUNCHER_PLATE.w) + BUTTON_SIDE;
          expect(amrReservePx(amr, 16)).toBeGreaterThan(room);
        }
      });
    }
  });
});

describe("on the board", () => {
  const BOARD = "board-present";
  const sticky = stickyFixture({ id: "s1", boardId: BOARD, x: 60, y: 60, w: 100, h: 100, z: 5 });
  const frames = FRAMES.map((f, i) => ({ ...f, boardId: BOARD, z: i + 1 }));

  let restoreLayout: () => void;
  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    useWorkspaceStore.setState({ whiteboardObjects: [...frames, sticky] });
    useCanvasStore.setState({
      activeBoardId: BOARD,
      selection: [],
      tool: "select",
      editingObjectId: null,
      camera: { x: 0, y: 0, zoom: 1 },
      drag: null,
      resize: null,
      rotation: null,
      marquee: null,
      drawing: null,
      presentationFrameIndex: 0,
    });
  });
  afterEach(() => {
    act(() => useCanvasStore.setState({ presentationFrameIndex: null }));
    restoreLayout();
  });

  const board = () => screen.getByRole("application");
  const index = () => useCanvasStore.getState().presentationFrameIndex;

  it("a finger's swipe on the board steps through the frames, and pans nothing", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    const camera = useCanvasStore.getState().camera;
    drag(board(), "touch", 600, 300, -150, 0);
    expect(index()).toBe(1);
    // The camera is the frame's fit, not a pan: frame 2's.
    expect(useCanvasStore.getState().camera).not.toEqual(camera);
    const fitted = useCanvasStore.getState().camera;
    drag(board(), "touch", 300, 300, 150, 0);
    expect(index()).toBe(0);
    drag(board(), "touch", 300, 300, 150, 0);
    // Already at the first: it stays.
    expect(index()).toBe(0);
    expect(fitted).not.toEqual(useCanvasStore.getState().camera);
  });

  it("a swipe that starts on an object moves the frame on, not the object", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    const el = document.querySelector('[data-canvas-object-id="s1"]') as HTMLElement;
    const r = el.getBoundingClientRect();
    drag(el, "touch", r.left + 10, r.top + 10, -150, 0);
    expect(index()).toBe(1);
    const s1 = useWorkspaceStore.getState().whiteboardObjects!.find((o) => o.id === "s1")!;
    expect({ x: s1.x, y: s1.y }).toEqual({ x: 60, y: 60 });
  });

  it("a finger's tap on an object still selects it (an embed can play)", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    const el = document.querySelector('[data-canvas-object-id="s1"]') as HTMLElement;
    tap(el, "touch", 20, 20);
    expect(useCanvasStore.getState().selection).toEqual(["s1"]);
  });

  // A finger's Pen, Line and Arrow stay armed (and the dock that shows
  // them is gone while presenting); a tool picked before presenting
  // waits too. A swipe is still only a swipe: nothing drawn or made.
  for (const tool of ["freehand", "line", "arrow", "sticky", "rect"] as const) {
    it(`a swipe with ${tool} armed draws and makes nothing, on bare board or an object`, () => {
      useCanvasStore.setState({ tool });
      render(<WhiteboardCanvas boardId={BOARD} />);
      const count = () => useWorkspaceStore.getState().whiteboardObjects!.length;
      const before = count();
      // From the sticky on the first frame (off screen on the next one).
      const el = document.querySelector('[data-canvas-object-id="s1"]') as HTMLElement;
      const r = el.getBoundingClientRect();
      drag(el, "touch", r.left + 10, r.top + 10, -150, 0);
      expect(index()).toBe(1);
      drag(board(), "touch", 300, 300, 150, 0);
      expect(index()).toBe(0);
      expect(count()).toBe(before);
      expect(useCanvasStore.getState().drawing).toBeNull();
      const s1 = useWorkspaceStore.getState().whiteboardObjects!.find((o) => o.id === "s1")!;
      expect({ x: s1.x, y: s1.y }).toEqual({ x: 60, y: 60 });
    });
  }

  it("with the Laser on, a finger points from anywhere, the edges too, and never steps", () => {
    useLaserStore.setState({ trails: {} });
    useCanvasStore.setState({ tool: "laser" });
    render(<WhiteboardCanvas boardId={BOARD} />);
    expect(screen.queryByTestId("presentation-edge-prev")).toBeNull();
    expect(screen.queryByTestId("presentation-edge-next")).toBeNull();
    // A sideways drag from the sticky, near the frame's left side: a
    // trail, not the next frame, and the sticky neither picked nor moved.
    const el = document.querySelector('[data-canvas-object-id="s1"]') as HTMLElement;
    const r = el.getBoundingClientRect();
    drag(el, "touch", r.left + 10, r.top + 10, -150, 0);
    expect(index()).toBe(0);
    const trails = Object.values(useLaserStore.getState().trails);
    expect(trails).toHaveLength(1);
    expect(trails[0].points.length).toBeGreaterThan(1);
    expect(useCanvasStore.getState().selection).toEqual([]);
    const s1 = useWorkspaceStore.getState().whiteboardObjects!.find((o) => o.id === "s1")!;
    expect({ x: s1.x, y: s1.y }).toEqual({ x: 60, y: 60 });
    // The bar's arrows still step.
    fireEvent.click(screen.getByRole("button", { name: "Next frame" }));
    expect(index()).toBe(1);
    act(() => useLaserStore.getState().clear());
  });

  it("starts with nothing selected, and an object picked shows no handles, knob or bars", () => {
    const matchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query === "(pointer: coarse)",
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      useCanvasStore.setState({ selection: ["s1"], camera: { x: 7, y: 9, zoom: 1 } });
      render(<WhiteboardCanvas boardId={BOARD} />);
      expect(useCanvasStore.getState().selection).toEqual([]);
      act(() => useCanvasStore.setState({ selection: ["s1"] }));
      // They're no part of the slide, and their targets would sit over the
      // edge zones.
      expect(document.querySelector("[data-resize-handle]")).toBeNull();
      expect(screen.queryByRole("slider", { name: "Rotate selection" })).toBeNull();
      expect(screen.queryByRole("toolbar", { name: /properties/i })).toBeNull();
      tap(screen.getByTestId("presentation-edge-next"), "touch", 790, 300);
      expect(index()).toBe(1);
      // Back to editing, they're back, and so is the board's place.
      act(() => useCanvasStore.setState({ presentationFrameIndex: null }));
      expect(useCanvasStore.getState().camera).toEqual({ x: 7, y: 9, zoom: 1 });
      expect(document.querySelector("[data-resize-handle]")).not.toBeNull();
    } finally {
      window.matchMedia = matchMedia;
    }
  });

  it("keeps a first visit's touch tips for after the presentation", () => {
    const matchMedia = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query === "(pointer: coarse)",
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    window.localStorage.removeItem(TOUCH_TIPS_SEEN_KEY);
    try {
      // A first visit: the board opens, its tips show (and count as seen).
      useCanvasStore.setState({ presentationFrameIndex: null });
      render(<WhiteboardCanvas boardId={BOARD} />);
      expect(screen.getByRole("note", { name: "Touch tips" })).toBeInTheDocument();
      expect(window.localStorage.getItem(TOUCH_TIPS_SEEN_KEY)).toBe("1");
      // Present: they'd stand under the bar, and point to a dock that's gone.
      act(() => useCanvasStore.setState({ presentationFrameIndex: 0 }));
      expect(screen.queryByRole("note", { name: "Touch tips" })).toBeNull();
      // The slides end: the same visit's tips come back.
      act(() => useCanvasStore.setState({ presentationFrameIndex: null }));
      expect(screen.getByRole("note", { name: "Touch tips" })).toBeInTheDocument();
    } finally {
      window.matchMedia = matchMedia;
      window.localStorage.removeItem(TOUCH_TIPS_SEEN_KEY);
    }
  });

  it("shades the board round the slide, and hides the app's bars until it ends", () => {
    const root = document.documentElement;
    render(<WhiteboardCanvas boardId={BOARD} />);
    const frame = document.querySelector(`[data-canvas-object-id="${FRAMES[0].id}"]`);
    const shade = screen.getByTestId("presentation-shade");
    const zoom = useCanvasStore.getState().camera.zoom;
    expect(frame).not.toBeNull();
    expect(parseFloat(shade.style.width)).toBeCloseTo(FRAMES[0].w * zoom);
    expect(root.dataset.presenting).toBe("true");
    expect(root.dataset.boardPresenting).toBe("");
    act(() => useCanvasStore.setState({ presentationFrameIndex: null }));
    expect(root.dataset.presenting).toBeUndefined();
    expect(root.dataset.boardPresenting).toBeUndefined();
  });

  it("asks for the full screen, and leaving it ends the slides", async () => {
    let full: Element | null = null;
    const change = () => document.dispatchEvent(new Event("fullscreenchange"));
    const request = vi.fn(async () => {
      full = document.documentElement;
      change();
    });
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => full });
    document.documentElement.requestFullscreen = request;
    try {
      render(<WhiteboardCanvas boardId={BOARD} />);
      expect(request).toHaveBeenCalledTimes(1);
      await act(async () => {});
      expect(index()).toBe(0);
      act(() => {
        full = null;
        change();
      });
      expect(index()).toBeNull();
    } finally {
      Reflect.deleteProperty(document, "fullscreenElement");
      Reflect.deleteProperty(document.documentElement, "requestFullscreen");
    }
  });

  it("the bar goes while the mouse rests, and comes back when it moves", () => {
    vi.useFakeTimers();
    try {
      render(<WhiteboardCanvas boardId={BOARD} />);
      const box = screen.getByTestId("presentation-bar-box");
      act(() => void vi.advanceTimersByTime(PRESENT_IDLE_MS + 10));
      expect(box).toHaveClass("opacity-0");
      expect(document.documentElement.dataset.boardPresenting).toBe("idle");
      fireEvent.pointerMove(window);
      expect(box).not.toHaveClass("opacity-0");
      // Not while the mouse is on it.
      fireEvent.pointerMove(screen.getByRole("button", { name: "Next frame" }));
      act(() => void vi.advanceTimersByTime(PRESENT_IDLE_MS + 10));
      expect(box).not.toHaveClass("opacity-0");
    } finally {
      vi.useRealTimers();
    }
  });

  it("the arrow keys step as before", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(index()).toBe(1);
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(index()).toBe(0);
  });
});
