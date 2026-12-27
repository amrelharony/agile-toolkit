import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { lineFixture, stickyFixture } from "./object-fixtures";
import { pointerAt } from "./touch-harness";

/**
 * The board's mini-map: above the bottom-right bar (zoom-controls), full
 * size where it fits, and smaller on a short board so it never reaches the
 * top bars. It works with a finger as with a mouse.
 */

import { MiniMap, MINI_MAP_PLACE, MINI_MAP_SIZE } from "@/app/(tools)/canvas/components/mini-map";

const REM = 16;
const CAMERA = { x: 0, y: 0, zoom: 1 };
const VIEWPORT = { w: 800, h: 600 };

function renderMap(onPan = vi.fn()) {
  render(<MiniMap objects={[]} camera={CAMERA} viewportSize={VIEWPORT} onPan={onPan} />);
  const svg = screen.getByRole("img", { name: /Mini-map/ });
  return { svg, wrapper: svg.parentElement as HTMLElement, onPan };
}

/** The board point under a point of the full-size map, on an empty board. */
function world(x: number, y: number) {
  const scale = Math.min(200 / (VIEWPORT.w + 80), 140 / (VIEWPORT.h + 80));
  return [expect.closeTo(x / scale - 40, 5), expect.closeTo(y / scale - 40, 5)] as const;
}

/** Where the map stands and how tall it is (px) on a board this tall, at a 16 px root. */
function boxAt(height: number, touch: boolean) {
  const pre = touch ? "pointer-coarse:" : "(?<![\\w:-])";
  const bottom = MINI_MAP_PLACE.match(new RegExp(`${pre}bottom-\\[([\\d.]+)rem\\]`));
  const h = MINI_MAP_PLACE.match(
    new RegExp(`${pre}h-\\[min\\((\\d+)px,calc\\(100%-([\\d.]+)rem\\)\\)\\]`)
  );
  expect(bottom).not.toBeNull();
  expect(h).not.toBeNull();
  const tall = Math.min(Number(h![1]), height - Number(h![2]) * REM);
  const up = Number(bottom![1]) * REM;
  return { bottom: up, height: tall, top: height - up - tall };
}

describe("MiniMap", () => {
  it("is 200 x 140, its drawing area inside the border", () => {
    const { svg, wrapper } = renderMap();
    expect(wrapper).toHaveClass("absolute", "right-3", ...MINI_MAP_PLACE.split(" "));
    expect(svg).toHaveAttribute("width", "200");
    expect(svg).toHaveAttribute("height", "140");
    expect(svg).toHaveAttribute("viewBox", "0 0 198 138");
    expect(svg).toHaveClass(...MINI_MAP_SIZE.split(" "));
  });

  it("stands above the bottom bar, and never reaches the top ones", () => {
    // The bars are 0.75rem in from the board's edges, 2.75rem tall with a
    // mouse and 3.25rem on touch, and their borders.
    for (const [touch, bar] of [
      [false, (0.75 + 2.75) * REM + 2],
      [true, (0.75 + 3.25) * REM + 2],
    ] as const) {
      for (const height of [844, 644, 400, 300]) {
        const box = boxAt(height, touch);
        expect(box.bottom).toBeGreaterThanOrEqual(bar + 8);
        expect(box.top).toBeGreaterThanOrEqual(bar + 8);
      }
      expect(boxAt(600, touch).height).toBe(140);
      expect(boxAt(260, touch).height).toBeLessThan(140);
    }
  });

  it("shows the whole view in it on an empty board", () => {
    const { svg } = renderMap();
    const view = svg.querySelector("rect")!;
    const n = (a: string) => Number(view.getAttribute(a));
    expect(n("x")).toBeGreaterThan(0);
    expect(n("y")).toBeGreaterThan(0);
    expect(n("x") + n("width")).toBeLessThan(198);
    expect(n("y") + n("height")).toBeLessThan(138);
  });

  it("keeps the board's origin out when a connector or an up-left line is far from it", () => {
    const far = { x: 5000, y: 4000 };
    const view = (objects: WhiteboardObject[]) => {
      const { container, unmount } = render(
        <MiniMap objects={objects} camera={{ ...far, zoom: 1 }} viewportSize={VIEWPORT} />
      );
      const rects = container.querySelectorAll("rect");
      const width = Number(rects[rects.length - 1].getAttribute("width"));
      unmount();
      return width;
    };
    const notes = [
      stickyFixture({ id: "a", x: 5100, y: 4100 }),
      stickyFixture({ id: "b", x: 5500, y: 4300 }),
    ];
    const alone = view(notes);
    // Stored at 0,0 with no size: it stretched the map from the origin.
    const join = {
      ...lineFixture("line", { x: 0, y: 0, w: 0, h: 0 }),
      type: "connector",
      fromId: "a",
      toId: "b",
    } as unknown as WhiteboardObject;
    expect(view([...notes, join])).toBe(alone);
    // Drawn up and to the left from its start: it lies inside the view.
    expect(view([...notes, lineFixture("line", { x: 5700, y: 4500, w: -600, h: -400 })])).toBe(
      alone
    );
    // One that reaches past the view on the left makes the map take it in.
    expect(view([lineFixture("line", { x: 5100, y: 4100, w: -900, h: -20 })])).toBeLessThan(alone);
  });

  it("pans to the same point when drawn smaller", () => {
    const { svg, onPan } = renderMap();
    const at = (w: number, h: number) =>
      vi.spyOn(svg, "getBoundingClientRect").mockReturnValue({
        left: 10,
        top: 20,
        right: 10 + w,
        bottom: 20 + h,
        width: w,
        height: h,
        x: 10,
        y: 20,
        toJSON: () => ({}),
      } as DOMRect);
    // The empty board's map holds the 800 x 600 view and 40 px around it.
    at(200, 140);
    fireEvent(svg, pointerAt("pointerdown", "mouse", 10 + 100, 20 + 70, { button: 0 }));
    fireEvent(svg, pointerAt("pointerup", "mouse", 10 + 100, 20 + 70));
    expect(onPan).toHaveBeenLastCalledWith(...world(100, 70));
    // Half size (a short touch board): the same spot on the map, same point.
    at(100, 70);
    fireEvent(svg, pointerAt("pointerdown", "touch", 10 + 50, 20 + 35));
    expect(onPan).toHaveBeenLastCalledWith(...world(100, 70));
  });

  it("goes on panning while a finger drags across it, holding the pointer", () => {
    const { svg, onPan } = renderMap();
    vi.spyOn(svg, "getBoundingClientRect").mockReturnValue({
      left: 10,
      top: 20,
      right: 210,
      bottom: 160,
      width: 200,
      height: 140,
      x: 10,
      y: 20,
      toJSON: () => ({}),
    } as DOMRect);
    const captured = new Set<number>();
    svg.setPointerCapture = (id: number) => void captured.add(id);
    svg.releasePointerCapture = (id: number) => void captured.delete(id);
    svg.hasPointerCapture = (id: number) => captured.has(id);
    fireEvent(svg, pointerAt("pointerdown", "touch", 10 + 50, 20 + 35));
    expect(captured.has(1)).toBe(true);
    expect(onPan).toHaveBeenLastCalledWith(...world(50, 35));
    // Off the map's edge too: it's captured.
    fireEvent(svg, pointerAt("pointermove", "touch", 10 + 250, 20 + 35));
    expect(onPan).toHaveBeenLastCalledWith(...world(250, 35));
    fireEvent(svg, pointerAt("pointerup", "touch", 10 + 250, 20 + 35));
    expect(captured.size).toBe(0);
    // Moves after the lift don't pan.
    const calls = onPan.mock.calls.length;
    fireEvent(svg, pointerAt("pointermove", "touch", 10 + 20, 20 + 20));
    expect(onPan).toHaveBeenCalledTimes(calls);
  });

  it("isn't on a compact board, whose bottom row has its corner", () => {
    const { wrapper } = renderMap();
    expect(wrapper).toHaveClass("compact-board:!hidden");
  });
});
