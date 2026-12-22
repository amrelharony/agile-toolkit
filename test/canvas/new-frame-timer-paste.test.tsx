/**
 * A new frame has a number, its own shape and a name to type; the timer's
 * box holds its label, time and buttons; and Cmd+V of the board's objects
 * lands under the pointer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { timerButtonsBox } from "@/app/(tools)/canvas/components/objects/timer-object";
import { FrameSizeSection } from "@/app/(tools)/canvas/components/property-sections/paint-sections";
import { groupSelection } from "@/app/(tools)/canvas/components/property-sections/shared";
import { usePastePoint } from "@/app/(tools)/canvas/hooks/use-paste-point";
import { makeFrame, makeTimer } from "@/app/(tools)/canvas/lib/create-object";
import { placedNew } from "@/app/(tools)/canvas/lib/frame-membership";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { newFrameName } from "@/lib/whiteboard/frame-order";
import type { WhiteboardFrame, WhiteboardObject } from "@/lib/stores/workspace-types";

const ctx = (id: string, z = 1) => ({ id, boardId: "b", z, now: "2026-12-22T00:00:00.000Z" });
const RECT = { x: 0, y: 0, w: 400, h: 300 };

afterEach(cleanup);

describe("a new frame", () => {
  it("takes the next number no frame has, once it lands", () => {
    const one = placedNew(makeFrame(ctx("a"), RECT), []);
    expect(one.label).toBe("Frame 1");
    const two = placedNew(makeFrame(ctx("b"), RECT), [one]);
    expect(two.label).toBe("Frame 2");
    // One gone, the numbers left aren't used twice.
    expect(newFrameName([two])).toBe("Frame 3");
    expect(newFrameName([{ ...two, label: "Wins" }, one])).toBe("Frame 3");
  });

  it("keeps a name it was made with", () => {
    expect(placedNew(makeFrame(ctx("a"), RECT, "Glad"), []).label).toBe("Glad");
  });

  it("goes to a slide's or a page's shape at the width it has", () => {
    const onPatch = vi.fn();
    const frame = makeFrame(ctx("a"), RECT) as WhiteboardFrame;
    const bar = (f: WhiteboardFrame) => (
      <FrameSizeSection sel={groupSelection([f] as WhiteboardObject[])} onPatch={onPatch} />
    );
    const { rerender } = render(bar(frame));
    expect(screen.getByRole("radio", { name: "4:3 slide" })).toHaveAttribute(
      "aria-checked",
      "true"
    );
    fireEvent.click(screen.getByRole("radio", { name: "16:9 slide" }));
    expect(onPatch).toHaveBeenLastCalledWith([{ id: "a", patch: { h: 225 } }]);
    rerender(bar({ ...frame, h: 217 }));
    for (const r of screen.getAllByRole("radio"))
      expect(r).toHaveAttribute("aria-checked", "false");
  });
});

describe("a new timer", () => {
  it("has room for its label, its time and its buttons", () => {
    const t = makeTimer(ctx("t"), { x: 0, y: 0 }, { label: "Writing" });
    const row = timerButtonsBox(t);
    expect(row.y + row.h).toBeLessThanOrEqual(t.y + t.h - 10);
    // As far from the top as from the foot: nothing runs over either.
    expect(row.x).toBeCloseTo(-row.w / 2);
  });
});

describe("Cmd+V of the board's objects", () => {
  const originals = { x: 100, y: 100, w: 200, h: 100 };
  const boardEl = document.createElement("div");
  beforeEach(() => {
    boardEl.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 1000, height: 600, right: 1000, bottom: 600 }) as DOMRect;
    useCanvasStore.getState().setCamera({ x: 0, y: 0, zoom: 1 });
  });
  const hook = () =>
    renderHook(() => usePastePoint({ current: boardEl }, () => ({ x: 0, y: 0, w: 1000, h: 600 })))
      .result.current;
  const moveTo = (clientX: number, clientY: number) =>
    fireEvent.pointerMove(boardEl, { clientX, clientY, pointerType: "mouse" });

  it("lands under a pointer that's somewhere else, a second one beside the first", () => {
    const paste = hook();
    moveTo(700, 400);
    expect(paste.forCopies(originals)).toEqual({ x: 700, y: 400 });
    expect(paste.forCopies(originals)).toEqual({ x: 724, y: 424 });
    moveTo(500, 300);
    expect(paste.forCopies(originals)).toEqual({ x: 500, y: 300 });
  });

  it("is a duplicate with the pointer still on the originals, or off the board", () => {
    const paste = hook();
    moveTo(150, 150);
    expect(paste.forCopies(originals)).toBeNull();
    fireEvent.pointerLeave(boardEl);
    expect(paste.forCopies(originals)).toBeNull();
  });

  it("comes into view when the originals are out of it", () => {
    const paste = hook();
    fireEvent.pointerLeave(boardEl);
    expect(paste.forCopies({ ...originals, x: 9000 })).toEqual({ x: 500, y: 300 });
  });
});
