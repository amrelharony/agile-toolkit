/**
 * A finger on bare board (PR 5 of the mobile-first Canvas plan, the touch
 * model). With the Select tool one finger used to draw a marquee and the
 * board only moved under two. Now a tap clears the selection, a drag past
 * the touch slop pans, and a hold opens the board's own menu on release,
 * or draws a marquee from where it began if the finger moves on. A mouse
 * and a pen keep the marquee.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { stickyFixture } from "./object-fixtures";
import { pointerAt, stubBoardLayout, stubFrames } from "./touch-harness";

vi.mock("@/lib/auth/auth-provider", () => ({
  useAuthOptional: () => ({ status: "anonymous", user: null }),
}));
vi.mock("@/lib/utils/toast", () => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
}));
// The pinch recognisers aren't under test here.
vi.mock("@use-gesture/react", () => ({ useGesture: () => {} }));
const haptics = vi.hoisted(() => ({ fire: vi.fn(() => true) }));
vi.mock("@/lib/haptics/engine", () => haptics);

import { WhiteboardCanvas } from "@/app/(tools)/canvas/components/whiteboard-canvas";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { LONG_PRESS_MS } from "@/app/(tools)/canvas/lib/gesture-constants";
import { copyObjects } from "@/lib/whiteboard/clipboard";

const BOARD = "board-1";
// At the default camera a client point is the board point.
const s1 = stickyFixture({ id: "s1", boardId: BOARD, x: 100, y: 100, w: 100, h: 100, z: 1 });

let restoreLayout: () => void;
let frames: ReturnType<typeof stubFrames>;

beforeEach(() => {
  restoreLayout = stubBoardLayout();
  frames = stubFrames();
  haptics.fire.mockClear();
  useBoardChromeStore.setState({ selectMore: false });
  useWorkspaceStore.setState({ whiteboardObjects: [s1] });
  useCanvasStore.setState({
    selection: ["s1"],
    tool: "select",
    editingObjectId: null,
    camera: { x: 0, y: 0, zoom: 1 },
    drag: null,
    resize: null,
    rotation: null,
    marquee: null,
    drawing: null,
    presentationFrameIndex: null,
  });
  render(<WhiteboardCanvas boardId={BOARD} />);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  frames.restore();
  restoreLayout();
});

const board = () => screen.getByRole("application");
const at = (type: string, x: number, y: number, pointerType = "touch") =>
  fireEvent(board(), pointerAt(type, pointerType, x, y));
const state = () => useCanvasStore.getState();

describe("one finger on bare board", () => {
  it("taps to clear the selection", () => {
    at("pointerdown", 600, 500);
    // Nothing yet: the press could still be a pan or a hold.
    expect(state().selection).toEqual(["s1"]);
    expect(state().marquee).toBeNull();
    // A wobble inside the slop is still a tap.
    at("pointermove", 605, 503);
    at("pointerup", 605, 503);
    expect(state().selection).toEqual([]);
    expect(state().camera).toEqual({ x: 0, y: 0, zoom: 1 });
  });

  it("pans past the slop (9 px), keeping the selection, with no marquee", () => {
    at("pointerdown", 600, 500);
    at("pointermove", 609, 500);
    expect(state().marquee).toBeNull();
    act(() => frames.run());
    // From where the finger landed: the board point under it stays there.
    expect(state().camera).toEqual({ x: -9, y: 0, zoom: 1 });
    at("pointermove", 650, 520);
    act(() => frames.run());
    expect(state().camera).toEqual({ x: -50, y: -20, zoom: 1 });
    at("pointerup", 650, 520);
    expect(state().selection).toEqual(["s1"]);
    expect(state().marquee).toBeNull();
  });

  it("keeps the selection on a tap in Select more", () => {
    act(() => useBoardChromeStore.getState().setSelectMore(true));
    at("pointerdown", 600, 500);
    at("pointerup", 600, 500);
    expect(state().selection).toEqual(["s1"]);
  });

  it("leaves a cancelled touch alone", () => {
    at("pointerdown", 600, 500);
    fireEvent(board(), pointerAt("pointercancel", "touch", 600, 500));
    expect(state().selection).toEqual(["s1"]);
  });
});

describe("a mouse and a pen keep the marquee", () => {
  it.each(["mouse", "pen"])("%s: a drag on bare board draws one", (pointerType) => {
    at("pointerdown", 600, 500, pointerType);
    expect(state().marquee).not.toBeNull();
    expect(state().selection).toEqual([]);
    at("pointermove", 90, 90, pointerType);
    expect(state().selection).toEqual(["s1"]);
    at("pointerup", 90, 90, pointerType);
    expect(state().camera).toEqual({ x: 0, y: 0, zoom: 1 });
  });
});

describe("a hold on bare board", () => {
  function hold(x: number, y: number) {
    vi.useFakeTimers();
    at("pointerdown", x, y);
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
  }

  it("shows a ring and buzzes, then opens the board menu where it was held", () => {
    hold(600, 500);
    const ring = screen.getByTestId("board-hold-ring");
    expect(ring).toHaveAttribute("aria-hidden", "true");
    expect(ring).toHaveStyle({ left: "600px", top: "500px" });
    expect(ring).toHaveClass("motion-safe:animate-in", "motion-safe:zoom-in-50");
    // Centred on the finger by its margins (half its 3.5rem): the grow-in
    // sets `transform`, so a translate there would be lost while it runs.
    expect(ring).toHaveClass("h-14", "w-14", "-ml-7", "-mt-7");
    expect(ring.className).not.toMatch(/translate/);
    expect(haptics.fire).toHaveBeenCalledWith("long-press-confirm");
    // Not before the finger lifts.
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    at("pointerup", 600, 500);
    expect(screen.queryByTestId("board-hold-ring")).not.toBeInTheDocument();
    const menu = screen.getByRole("menu", { name: "Board actions" });
    expect(within(menu).getByRole("menuitem", { name: "Add sticky here" })).toBeInTheDocument();
    // The hold wasn't a tap: the selection stays.
    expect(state().selection).toEqual(["s1"]);
  });

  it("adds a sticky where it was held, from the menu", () => {
    hold(600, 500);
    at("pointerup", 600, 500);
    vi.useRealTimers();
    fireEvent.click(screen.getByRole("menuitem", { name: "Add sticky here" }));
    const added = (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id !== "s1");
    expect(added?.type).toBe("sticky");
    // Centred on the held point; the tool stays Select.
    expect(added!.x + added!.w / 2).toBe(600);
    expect(added!.y + added!.h / 2).toBe(500);
    expect(state().tool).toBe("select");
  });

  it("pastes where it was held, from the menu", async () => {
    await copyObjects([s1]);
    hold(600, 500);
    at("pointerup", 600, 500);
    vi.useRealTimers();
    fireEvent.click(screen.getByRole("menuitem", { name: "Paste" }));
    // Centred on the held point (in view), not offset from the original.
    await waitFor(() =>
      expect(useWorkspaceStore.getState().whiteboardObjects ?? []).toHaveLength(2)
    );
    const pasted = (useWorkspaceStore.getState().whiteboardObjects ?? []).find(
      (o) => o.id !== "s1"
    )!;
    expect(pasted.x + pasted.w / 2).toBe(600);
    expect(pasted.y + pasted.h / 2).toBe(500);
  });

  it("then a drag draws a marquee from where it was held", () => {
    hold(600, 500);
    at("pointermove", 90, 90);
    expect(screen.queryByTestId("board-hold-ring")).not.toBeInTheDocument();
    expect(state().marquee).toMatchObject({ startWorld: { x: 600, y: 500 }, additive: false });
    at("pointermove", 80, 80);
    expect(state().selection).toEqual(["s1"]);
    at("pointerup", 80, 80);
    expect(state().marquee).toBeNull();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    act(() => frames.run());
    expect(state().camera).toEqual({ x: 0, y: 0, zoom: 1 });
  });

  it("a second finger ends it: no ring, no menu", () => {
    vi.useFakeTimers();
    at("pointerdown", 600, 500);
    fireEvent(
      board(),
      pointerAt("pointerdown", "touch", 650, 520, { pointerId: 2, isPrimary: false })
    );
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    expect(screen.queryByTestId("board-hold-ring")).not.toBeInTheDocument();
    at("pointerup", 600, 500);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(state().selection).toEqual(["s1"]);
  });
});

describe("while frames are presented", () => {
  // Presenting holds the camera on the frame: the wheel, a pinch and the
  // double-tap fit leave it alone, and so does a finger on the board.
  beforeEach(() => {
    act(() => useCanvasStore.setState({ presentationFrameIndex: 0 }));
  });

  it("a drag pans nothing, and isn't a tap", () => {
    at("pointerdown", 600, 500);
    at("pointermove", 650, 520);
    act(() => frames.run());
    at("pointermove", 700, 540);
    act(() => frames.run());
    at("pointerup", 700, 540);
    expect(state().camera).toEqual({ x: 0, y: 0, zoom: 1 });
    expect(state().marquee).toBeNull();
    expect(state().selection).toEqual(["s1"]);
  });

  it("a tap still clears the selection", () => {
    at("pointerdown", 600, 500);
    at("pointerup", 600, 500);
    expect(state().selection).toEqual([]);
  });

  it("a hold shows no ring, buzzes nothing and opens no menu", () => {
    vi.useFakeTimers();
    at("pointerdown", 600, 500);
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
    expect(screen.queryByTestId("board-hold-ring")).not.toBeInTheDocument();
    expect(haptics.fire).not.toHaveBeenCalled();
    at("pointerup", 600, 500);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(state().selection).toEqual(["s1"]);
  });
});
