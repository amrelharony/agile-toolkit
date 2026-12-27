/**
 * A compact board's Style peek (PR 9 of the mobile-first Canvas plan),
 * opened from the selection bar's Style: the property bar's controls in a
 * strip at most 45% of the board tall, in the bottom row's place. Not
 * modal: a tap on the board, on another object, keeps it open and makes
 * it that object's; it closes as the selection clears. A finger's
 * selection, and the peek's, are panned (never zoomed) into the room the
 * chrome leaves.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { frameFixture, shapeFixture, stickyFixture, timerFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout, stubFrames } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { BoardBottomRow } from "@/app/(tools)/canvas/components/thumb-dock";
import { BottomRowBar } from "@/app/(tools)/canvas/components/selection-action-bar";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { FORCE_COMPACT_ATTR, FORCE_COMPACT_STORAGE_KEY } from "@/lib/layout/breakpoints";

const BOARD = "board-style";
// At the default camera a client point is the board point.
const s1 = stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 200, h: 160 });
const r1 = shapeFixture("rect", { id: "r1", boardId: BOARD, x: 400, y: 100, w: 100, h: 100 });

let restoreLayout: () => void;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  localStorage.clear();
  localStorage.setItem(FORCE_COMPACT_STORAGE_KEY, "1");
  useBoardChromeStore.setState({ selectMore: false, keepToolLocked: false, sheet: null });
  useWorkspaceStore.setState({ whiteboardObjects: [s1, r1] });
  useCanvasStore.setState({
    activeBoardId: BOARD,
    selection: [],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    snapToGrid: false,
    snapToObjects: false,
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
  localStorage.clear();
  document.documentElement.removeAttribute(FORCE_COMPACT_ATTR);
  useBoardChromeStore.setState({ sheet: null });
  restoreLayout();
});

function Row() {
  const styleOpen = useBoardChromeStore((s) => s.sheet === "style");
  return (
    <BoardBottomRow hidden={styleOpen}>
      <BottomRowBar role="editor" />
    </BoardBottomRow>
  );
}

function renderBoard() {
  return render(
    <BoardPortalHost>
      <WhiteboardCanvas boardId={BOARD} />
      <Row />
    </BoardPortalHost>
  );
}

const board = () => screen.getByRole("application");
const objectEl = (id: string) =>
  document.querySelector(`[data-canvas-object-id="${id}"]`) as HTMLElement;
const tabEl = (id: string) =>
  document.querySelector(`[data-canvas-title-tab="${id}"]`) as HTMLElement;
const peek = () => screen.getByRole("dialog", { name: "Style" });
const queryPeek = () => screen.queryByRole("dialog", { name: "Style" });
const find = (id: string) =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id) as
    | WhiteboardObject
    | undefined;

/** A finger's tap on `el` at (x, y): down and up in place. */
function tap(el: Element, x: number, y: number) {
  fireEvent(el, pointerAt("pointerdown", "touch", x, y));
  fireEvent(board(), pointerAt("pointerup", "touch", x, y));
}

function openStyle() {
  fireEvent.click(
    within(screen.getByRole("toolbar", { name: "Selection" })).getByRole("button", {
      name: "Style",
    })
  );
}

describe("the Style peek", () => {
  it("opens from the selection bar as a peek in the row's place, with the property bar's controls", () => {
    renderBoard();
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    openStyle();
    const p = peek();
    expect(p).toHaveAttribute("data-sheet-size", "peek");
    expect(p).toHaveAttribute("data-sheet-placement", "bottom");
    // At most 45% of the board tall.
    expect(p.style.maxHeight).toMatch(/^min\(45dvh,/);
    // Not modal: no scrim, the board stays in use under it.
    expect(screen.queryByTestId("canvas-sheet-scrim")).toBeNull();
    // Fits and reveals keep clear of it.
    expect(p).toHaveAttribute("data-board-chrome", "bottom");
    // The row steps aside for it.
    expect(document.querySelector("[data-board-dock-row]")).toHaveClass("hidden");
    // The property bar's sections, swatches named.
    fireEvent.click(within(p).getByRole("button", { name: "Sticky colour Lime" }));
    expect(find("s1")).toMatchObject({ color: "#bef264" });
    expect(within(p).getByRole("button", { name: "Sticky colour Lime" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(within(p).getByRole("button", { name: "Tags" })).toBeInTheDocument();
  });

  it("lays a sticky's sections out as titled rows of 44 px targets that wrap", () => {
    renderBoard();
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    openStyle();
    const p = peek();
    // A heading per row, in the bar's order; no ⋯ (everything shows here).
    const rows = within(p).getAllByRole("region");
    expect(rows.map((r) => r.getAttribute("aria-label"))).toEqual([
      "Colour",
      "Size",
      "Text colour",
      "Font",
      "Tags",
    ]);
    for (const r of rows) {
      expect(within(r).getByRole("heading", { level: 3 })).toHaveTextContent(
        r.getAttribute("aria-label")!
      );
    }
    expect(within(p).queryByRole("button", { name: "More options" })).toBeNull();
    // Swatches 44 px whatever the pointer, rows that wrap inside a phone.
    const colours = within(p).getByRole("group", { name: "Sticky colour" });
    expect(colours).toHaveClass("flex-wrap");
    for (const b of within(colours).getAllByRole("button")) expect(b).toHaveClass("h-11", "w-11");
    const inks = within(p).getByRole("group", { name: "Text colour" });
    expect(within(inks).getByRole("button", { name: "Text colour Auto" })).toHaveClass("min-h-11");
    for (const r of within(p).getAllByRole("radio")) expect(r).toHaveClass("min-h-11", "min-w-11");
    // No separators: the headings part the rows.
    expect(p.querySelector("[data-bar-separator]")).toBeNull();
  });

  it("a tap on the board, on another object, keeps it open and makes it that object's", () => {
    renderBoard();
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    openStyle();
    expect(within(peek()).getByRole("group", { name: "Sticky colour" })).toBeInTheDocument();
    tap(objectEl("r1"), 450, 150);
    expect(useCanvasStore.getState().selection).toEqual(["r1"]);
    expect(useBoardChromeStore.getState().sheet).toBe("style");
    const p = peek();
    expect(within(p).queryByRole("group", { name: "Sticky colour" })).toBeNull();
    expect(within(p).getByRole("group", { name: "Fill" })).toBeInTheDocument();
  });

  it.each([
    ["the bare board", () => board()],
    ["another object", () => objectEl("r1")],
  ])("a tap on %s sets the length still being typed in a timer's peek", (_name, target) => {
    const timer = timerFixture({ id: "t1", boardId: BOARD, x: 100, y: 300, w: 140, h: 100 });
    useWorkspaceStore.setState({ whiteboardObjects: [r1, timer] });
    renderBoard();
    act(() => useCanvasStore.getState().setSelection(["t1"]));
    openStyle();
    const length = within(peek()).getByRole("textbox", {
      name: "Timer length, minutes and seconds",
    });
    act(() => length.focus());
    fireEvent.change(length, { target: { value: "8" } });
    tap(target(), 450, 150);
    expect(useCanvasStore.getState().selection).not.toContain("t1");
    expect(find("t1")).toMatchObject({ durationSec: 480 });
  });

  it("closes as the selection clears, and the row comes back", () => {
    renderBoard();
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    openStyle();
    expect(queryPeek()).not.toBeNull();
    // A tap on bare board clears the selection.
    tap(board(), 700, 500);
    expect(useCanvasStore.getState().selection).toEqual([]);
    expect(queryPeek()).toBeNull();
    expect(useBoardChromeStore.getState().sheet).toBeNull();
    expect(document.querySelector("[data-board-dock-row]")).toHaveClass("flex");
  });

  it("closes when the tool leaves Select", () => {
    renderBoard();
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    openStyle();
    expect(queryPeek()).not.toBeNull();
    act(() => useCanvasStore.getState().setTool("hand"));
    expect(useBoardChromeStore.getState().sheet).toBeNull();
    expect(queryPeek()).toBeNull();
  });
});

/**
 * Boxes for the reveal: the board 800 x 600 at the page's origin, and the
 * chrome given here per element (the rest has no box).
 */
function stubChrome(boxOf: (el: HTMLElement) => [number, number, number, number] | null) {
  const full: [number, number, number, number] = [0, 0, 800, 600];
  return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement
  ) {
    const chrome = this.hasAttribute("data-board-chrome");
    const [left, top, right, bottom] = chrome ? (boxOf(this) ?? [0, 0, 0, 0]) : full;
    return {
      x: left,
      y: top,
      left,
      top,
      right,
      bottom,
      width: right - left,
      height: bottom - top,
      toJSON: () => ({}),
    } as DOMRect;
  });
}

describe("the touch reveal", () => {
  let frames: ReturnType<typeof stubFrames>;
  beforeEach(() => {
    frames = stubFrames();
  });
  afterEach(() => frames.restore());

  it("pans a tapped object out from under the bottom row, without zooming", () => {
    // The bar and the dock along the bottom 60 px.
    stubChrome((el) =>
      el.getAttribute("data-board-chrome") === "bottom" && el.getAttribute("role") === "toolbar"
        ? [0, 540, 800, 600]
        : null
    );
    useWorkspaceStore.setState({
      whiteboardObjects: [{ ...s1, y: 440 }, r1],
    });
    renderBoard();
    tap(objectEl("s1"), 150, 500);
    expect(useCanvasStore.getState().selection).toEqual(["s1"]);
    act(() => frames.run(2));
    const cam = useCanvasStore.getState().camera;
    expect(cam.zoom).toBe(1);
    expect(cam.x).toBe(0);
    // Its bottom (600) now 8 px over the row (540).
    expect(600 - cam.y).toBe(532);
  });

  it("leaves a selection already in view, a drag and a mouse's click alone", () => {
    stubChrome((el) =>
      el.getAttribute("data-board-chrome") === "bottom" && el.getAttribute("role") === "toolbar"
        ? [0, 540, 800, 600]
        : null
    );
    useWorkspaceStore.setState({ whiteboardObjects: [s1, { ...r1, y: 480 }] });
    renderBoard();
    tap(objectEl("s1"), 150, 150);
    act(() => frames.run(2));
    expect(useCanvasStore.getState().camera).toEqual({ x: 0, y: 0, zoom: 1 });
    // A mouse's click on the one under the row.
    fireEvent(objectEl("r1"), pointerAt("pointerdown", "mouse", 450, 500));
    fireEvent(board(), pointerAt("pointerup", "mouse", 450, 500));
    act(() => frames.run(2));
    expect(useCanvasStore.getState().selection).toEqual(["r1"]);
    expect(useCanvasStore.getState().camera).toEqual({ x: 0, y: 0, zoom: 1 });
    // A finger's drag of it, along the row: the drag moves it itself.
    fireEvent(objectEl("r1"), pointerAt("pointerdown", "touch", 450, 500));
    fireEvent(board(), pointerAt("pointermove", "touch", 480, 500));
    fireEvent(board(), pointerAt("pointermove", "touch", 520, 500));
    fireEvent(board(), pointerAt("pointerup", "touch", 520, 500));
    act(() => frames.run(2));
    expect(find("r1")).toMatchObject({ x: 470, y: 480 });
    expect(useCanvasStore.getState().camera).toEqual({ x: 0, y: 0, zoom: 1 });
  });

  describe("a frame tapped by its name", () => {
    // The top bar's 44 px and the bottom row's 60: the room (less its
    // 8 px margin) runs from 52 to 532, 480 px.
    beforeEach(() => {
      stubChrome((el) => {
        const edge = el.getAttribute("data-board-chrome");
        if (edge === "top") return [0, 0, 800, 44];
        return edge === "bottom" && el.getAttribute("role") === "toolbar"
          ? [0, 540, 800, 600]
          : null;
      });
    });

    function tapName(frame: WhiteboardObject) {
      useWorkspaceStore.setState({ whiteboardObjects: [frame] });
      render(<div data-board-chrome="top" />);
      renderBoard();
      // Its name tab sits over its top edge (26 px).
      tap(tabEl(frame.id), frame.x + 30, frame.y - 15);
      expect(useCanvasStore.getState().selection).toEqual([frame.id]);
      act(() => frames.run(2));
    }

    it("stays where it is when it's taller than the room, its name kept out from under the top bar", () => {
      // Its top, and the name over it, well down the room; its body runs
      // off past the bottom row.
      tapName(frameFixture({ id: "f1", boardId: BOARD, x: 100, y: 200, w: 600, h: 900 }));
      expect(useCanvasStore.getState().camera).toEqual({ x: 0, y: 0, zoom: 1 });
    });

    it("doesn't push its name under the top bar to bring its bottom up", () => {
      // 470 px fits the room, but not with the name over it: its bottom
      // (570) brought up over the row would take the name (74) under the
      // bar. Name and all are taller than the room, so it stays.
      tapName(frameFixture({ id: "f1", boardId: BOARD, x: 100, y: 100, w: 600, h: 470 }));
      expect(useCanvasStore.getState().camera).toEqual({ x: 0, y: 0, zoom: 1 });
    });

    it("brings a name half under the top bar out from under it", () => {
      // The tab from 34, the bar down to 44.
      tapName(frameFixture({ id: "f1", boardId: BOARD, x: 100, y: 60, w: 300, h: 200 }));
      const cam = useCanvasStore.getState().camera;
      expect(cam.zoom).toBe(1);
      expect(cam.x).toBe(0);
      // The tab's top now at the room's (52).
      expect(34 - cam.y).toBe(52);
    });
  });

  describe("in Select more", () => {
    // One sticky far off to the left, out of view; the shape in view.
    const far = { ...s1, x: -900 };
    beforeEach(() => {
      stubChrome(() => null);
      useBoardChromeStore.setState({ selectMore: true });
      useWorkspaceStore.setState({ whiteboardObjects: [far, r1] });
    });
    afterEach(() => useBoardChromeStore.setState({ selectMore: false }));

    it("reveals only what a tap adds, so the camera doesn't jump to the whole selection", () => {
      renderBoard();
      act(() => useCanvasStore.getState().setSelection(["s1"]));
      tap(objectEl("r1"), 450, 150);
      expect(useCanvasStore.getState().selection).toEqual(["s1", "r1"]);
      act(() => frames.run(2));
      // The shape stays under the finger.
      expect(useCanvasStore.getState().camera).toEqual({ x: 0, y: 0, zoom: 1 });
    });

    it("reveals nothing when a tap takes one out", () => {
      renderBoard();
      act(() => useCanvasStore.getState().setSelection(["s1", "r1"]));
      tap(objectEl("r1"), 450, 150);
      expect(useCanvasStore.getState().selection).toEqual(["s1"]);
      act(() => frames.run(2));
      expect(useCanvasStore.getState().camera).toEqual({ x: 0, y: 0, zoom: 1 });
    });

    it("with the Style peek open, reveals only what joins the selection", () => {
      renderBoard();
      act(() => useCanvasStore.getState().setSelection(["r1"]));
      openStyle();
      act(() => frames.run(2));
      expect(useCanvasStore.getState().camera).toEqual({ x: 0, y: 0, zoom: 1 });
      // Joined from off screen (a long-press's lasso, Select all): revealed.
      act(() => useCanvasStore.getState().setSelection(["r1", "s1"]));
      act(() => frames.run(2));
      expect(useCanvasStore.getState().camera.x).toBe(-908);
      // Back to the shape, with both selected: a tap on it changes nothing
      // there, and the camera doesn't go to the pair.
      act(() => useCanvasStore.getState().setCamera({ x: 0, y: 0, zoom: 1 }));
      act(() => useCanvasStore.getState().setSelection(["r1", "s1"].reverse()));
      act(() => frames.run(2));
      expect(useCanvasStore.getState().camera).toEqual({ x: 0, y: 0, zoom: 1 });
    });
  });

  it("keeps the selection clear of the Style peek as it opens", () => {
    // The peek takes the board's bottom 200 px.
    stubChrome((el) => (el.getAttribute("role") === "dialog" ? [0, 400, 800, 600] : null));
    useWorkspaceStore.setState({ whiteboardObjects: [{ ...s1, y: 300 }, r1] });
    renderBoard();
    act(() => useCanvasStore.getState().setSelection(["s1"]));
    openStyle();
    act(() => frames.run(2));
    const cam = useCanvasStore.getState().camera;
    expect(cam.zoom).toBe(1);
    // Its bottom (460) now 8 px over the peek (400).
    expect(460 - cam.y).toBe(392);
  });

  describe("an object taller than the room the peek leaves", () => {
    // The top bar's 44 px and a peek settled at 330..600 (45% of 600): the
    // room (less its 8 px margin) runs from 52 to 322, 270 px.
    const big = shapeFixture("rect", { id: "b1", boardId: BOARD, x: 400, y: 200, w: 300, h: 300 });
    beforeEach(() => {
      stubChrome((el) => {
        if (el.getAttribute("data-board-chrome") === "top") return [0, 0, 800, 44];
        return el.getAttribute("role") === "dialog" ? [0, 330, 800, 600] : null;
      });
    });

    it("fills the room as the peek opens, its top to the room's top", () => {
      useWorkspaceStore.setState({ whiteboardObjects: [s1, big] });
      render(<div data-board-chrome="top" />);
      renderBoard();
      act(() => useCanvasStore.getState().setSelection(["b1"]));
      openStyle();
      act(() => frames.run(2));
      // 200 - 52: it shows from the room's top down to the peek, not 130
      // of its 300 px over the peek.
      expect(useCanvasStore.getState().camera).toEqual({ x: 0, y: 148, zoom: 1 });
    });

    it("stays under the finger that taps it while the peek is open", () => {
      useWorkspaceStore.setState({ whiteboardObjects: [s1, big] });
      render(<div data-board-chrome="top" />);
      renderBoard();
      act(() => useCanvasStore.getState().setSelection(["s1"]));
      openStyle();
      act(() => frames.run(2));
      expect(useCanvasStore.getState().camera).toEqual({ x: 0, y: 0, zoom: 1 });
      // Tapped where it shows above the peek: the peek goes to it, the
      // camera stays.
      tap(objectEl("b1"), 450, 250);
      expect(useCanvasStore.getState().selection).toEqual(["b1"]);
      act(() => frames.run(4));
      expect(peek()).toBeInTheDocument();
      expect(useCanvasStore.getState().camera).toEqual({ x: 0, y: 0, zoom: 1 });
    });
  });

  describe("while the peek slides in", () => {
    // jsdom has no Web Animations: the peek's motion-safe slide-in, given
    // by hand. Its box is read with the slide's transform.
    type Anims = { getAnimations?: () => unknown[] };
    const proto = Element.prototype as unknown as Anims;
    const previous = proto.getAnimations;
    let sliding: boolean;
    let finish: () => void;
    beforeEach(() => {
      sliding = true;
      const finished = new Promise<void>((resolve) => {
        finish = () => {
          sliding = false;
          resolve();
        };
      });
      proto.getAnimations = function (this: Element) {
        if (!sliding || this.getAttribute("role") !== "dialog") return [];
        return [
          {
            playState: "running",
            finished,
            effect: { getComputedTiming: () => ({ endTime: 150 }) },
          },
        ];
      };
    });
    afterEach(() => {
      if (previous) proto.getAnimations = previous;
      else delete proto.getAnimations;
    });

    it("keeps the selection clear of where the peek settles, not where it is mid-slide", async () => {
      // Its first frame: translated down its whole height, off the board.
      // Settled: the board's bottom 200 px.
      stubChrome((el) =>
        el.getAttribute("role") !== "dialog"
          ? null
          : sliding
            ? [0, 600, 800, 800]
            : [0, 400, 800, 600]
      );
      useWorkspaceStore.setState({ whiteboardObjects: [{ ...s1, y: 300 }, r1] });
      renderBoard();
      act(() => useCanvasStore.getState().setSelection(["s1"]));
      openStyle();
      act(() => frames.run(2));
      // Mid-slide it covers nothing yet: no pan on that reading.
      expect(useCanvasStore.getState().camera).toEqual({ x: 0, y: 0, zoom: 1 });
      await act(async () => {
        finish();
        await Promise.resolve();
        await Promise.resolve();
      });
      const cam = useCanvasStore.getState().camera;
      expect(cam.zoom).toBe(1);
      // Its bottom (460) 8 px over the settled peek (400).
      expect(460 - cam.y).toBe(392);
    });

    it("leaves the camera be if the peek closes mid-slide", async () => {
      stubChrome((el) =>
        el.getAttribute("role") !== "dialog"
          ? null
          : sliding
            ? [0, 600, 800, 800]
            : [0, 400, 800, 600]
      );
      useWorkspaceStore.setState({ whiteboardObjects: [{ ...s1, y: 300 }, r1] });
      renderBoard();
      act(() => useCanvasStore.getState().setSelection(["s1"]));
      openStyle();
      act(() => frames.run(2));
      act(() => useBoardChromeStore.getState().closeSheet("style"));
      await act(async () => {
        finish();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(useCanvasStore.getState().camera).toEqual({ x: 0, y: 0, zoom: 1 });
    });
  });
});
