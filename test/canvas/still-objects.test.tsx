/**
 * What surrounds the board doesn't redraw with every frame of a drag: its
 * bars take the board as it was when the drag began, then as it ended, and
 * Amr's reading of it waits until it holds still.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { SETTLED_MS, useSettled } from "@/app/(tools)/canvas/hooks/use-settled";
import { useStillObjects } from "@/app/(tools)/canvas/hooks/use-still-objects";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { stickyFixture } from "./object-fixtures";

const put = (x: number) =>
  act(() => useWorkspaceStore.setState({ whiteboardObjects: [stickyFixture({ id: "n", x })] }));
const drag = (on: boolean) =>
  act(() => useCanvasStore.setState({ drag: on ? ({ objectIds: ["n"] } as never) : null }));

beforeEach(() => {
  useCanvasStore.setState({ drag: null, resize: null, rotation: null });
  useWorkspaceStore.setState({ whiteboardObjects: [stickyFixture({ id: "n", x: 0 })] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useStillObjects", () => {
  it("holds through a drag, and has the board as it ended", () => {
    let draws = 0;
    const { result } = renderHook(() => {
      draws += 1;
      return useStillObjects();
    });
    put(5);
    expect(result.current![0].x).toBe(5);
    drag(true);
    const before = draws;
    for (let x = 10; x < 60; x += 10) put(x);
    expect(draws).toBe(before);
    expect(result.current![0].x).toBe(5);
    drag(false);
    expect(result.current![0].x).toBe(50);
    put(70);
    expect(result.current![0].x).toBe(70);
  });
});

describe("useSettled", () => {
  it("takes a value once it stops changing, and another board's at once", () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ v, k }) => useSettled(v, k), {
      initialProps: { v: "a", k: "1" },
    });
    rerender({ v: "b", k: "1" });
    act(() => void vi.advanceTimersByTime(SETTLED_MS - 100));
    rerender({ v: "c", k: "1" });
    act(() => void vi.advanceTimersByTime(SETTLED_MS - 100));
    expect(result.current).toBe("a");
    act(() => void vi.advanceTimersByTime(100));
    expect(result.current).toBe("c");
    rerender({ v: "other", k: "2" });
    expect(result.current).toBe("other");
  });
});
