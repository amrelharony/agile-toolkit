/**
 * Dragged into a row or a column, an object is pulled to the spacing its
 * neighbours have, with a measure across each equal gap.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { lineFixture, stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout, stubFrames } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { spacedRects } from "@/app/(tools)/canvas/lib/selection-box";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { snapToSpacing } from "@/lib/whiteboard/spacing";

const box = (x: number, y = 100) => ({ x, y, w: 100, h: 100 });
const snap = (x: number, others: ReturnType<typeof box>[], extra = {}) =>
  snapToSpacing(box(x), others, { tol: 6, maxGap: 400, ...extra });

describe("snapToSpacing", () => {
  it("is as far from the last of a row as that is from the one before", () => {
    // 40 between them, so 40 after the second.
    expect(snap(383, [box(100), box(240, 120)])).toEqual({
      rect: box(380),
      guides: [
        { orientation: "horizontal", position: 160, rangeMin: 200, rangeMax: 240, gap: 40 },
        { orientation: "horizontal", position: 160, rangeMin: 340, rangeMax: 380, gap: 40 },
      ],
    });
    // And before the first of it.
    expect(snap(-37, [box(100), box(240)]).rect.x).toBe(-40);
  });

  it("is halfway between two", () => {
    const out = snap(304, [box(100), box(500)]);
    expect(out.rect.x).toBe(300);
    expect(out.guides.map((g) => g.gap)).toEqual([100, 100]);
  });

  it("measures the whole row when all of it is even", () => {
    const out = snap(379, [box(100), box(240), box(520), box(660)]);
    expect(out.rect.x).toBe(380);
    expect(out.guides.map((g) => [g.rangeMin, g.rangeMax]).sort((a, b) => a[0] - b[0])).toEqual([
      [200, 240],
      [340, 380],
      [480, 520],
      [620, 660],
    ]);
  });

  it("works down a column too", () => {
    const out = snapToSpacing(box(100, 477), [box(100, 0), box(110, 240)], {
      tol: 6,
      maxGap: 400,
    });
    expect(out.rect).toEqual(box(100, 480));
    expect(out.guides[0]).toMatchObject({ orientation: "vertical", gap: 140 });
  });

  it("leaves alone what isn't in its row, too far apart, or held by an edge", () => {
    expect(snap(383, [box(100, 400), box(240, 400)]).guides).toEqual([]);
    expect(snap(1100, [box(-500), box(300)], { maxGap: 400 }).guides).toEqual([]);
    expect(snap(383, [box(100), box(240)], { held: { x: true } })).toEqual({
      rect: box(383),
      guides: [],
    });
    expect(snap(380, [box(100), box(240)], { held: { x: true } }).guides).toHaveLength(2);
  });

  it("isn't put off by an arrow between two notes", () => {
    const note = stickyFixture({ id: "n", x: 0, y: 0, w: 100, h: 100 });
    expect(spacedRects([note, lineFixture("arrow", { id: "ar" })])).toHaveLength(1);
  });
});

describe("a drag on the board", () => {
  const BOARD = "board-spacing";
  let restoreLayout: () => void;
  let frames: ReturnType<typeof stubFrames>;
  beforeEach(() => {
    restoreLayout = stubBoardLayout();
    frames = stubFrames();
    localStorage.clear();
    useWorkspaceStore.setState({
      whiteboardObjects: [100, 240, 430].map((x, i) =>
        stickyFixture({ id: `s${i}`, boardId: BOARD, x, y: 100 + i * 7, w: 100, h: 100, z: i })
      ),
    });
    useCanvasStore.setState({
      activeBoardId: BOARD,
      selection: [],
      tool: "select",
      editingObjectId: null,
      camera: { x: 0, y: 0, zoom: 1 },
      snapToGrid: false,
      snapToObjects: true,
      drag: null,
      resize: null,
      drawing: null,
      marquee: null,
    });
  });
  afterEach(() => {
    cleanup();
    frames.restore();
    restoreLayout();
  });

  it("lands evenly, its gaps measured while it moves", () => {
    render(<WhiteboardCanvas boardId={BOARD} />);
    const board = screen.getByRole("application");
    const last = document.querySelector('[data-canvas-object-id="s2"]')!;
    fireEvent(last, pointerAt("pointerdown", "mouse", 480, 160));
    fireEvent(board, pointerAt("pointermove", "mouse", 460, 200));
    fireEvent(board, pointerAt("pointermove", "mouse", 433, 187));
    act(() => frames.run());
    expect(document.querySelectorAll("[data-gap-guide='40']")).toHaveLength(2);
    fireEvent(board, pointerAt("pointerup", "mouse", 433, 187));
    const at = useWorkspaceStore.getState().whiteboardObjects!.find((o) => o.id === "s2")!;
    expect(at.x).toBe(380);
    expect(document.querySelector("[data-gap-guide]")).toBeNull();
  });
});
