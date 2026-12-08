import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";

/**
 * The room a compact board's bottom row takes, as useBoardBottomRow
 * measures and publishes it (mobile-first Canvas PR 8). Everything that
 * keeps clear of the row reads these: the status slot stands on
 * --board-dock-room; the empty board's card and hint, the touch tips and
 * the guest's alert on the stage's --board-chrome-bottom; the toasts and
 * an open mic's notice, fixed to the screen, on <html>'s. The toaster is on
 * every page, so <html>'s must come off when the board goes.
 *
 * jsdom has no layout: each piece gets its box by hand.
 */

import {
  CHROME_BOTTOM_VAR,
  DOCK_ROOM_VAR,
  DOCK_ROW_ATTR,
  DOCK_ROW_HIDDEN_ATTR,
  useBoardBottomRow,
  type BottomRowInput,
} from "@/app/(tools)/canvas/hooks/use-board-bottom-row";
import { stubFrames } from "./touch-harness";

/** An element with a fixed box, from `top` to `bottom` (0 x 0 when both are 0). */
function boxed(el: HTMLElement, top: number, bottom: number) {
  const width = top === 0 && bottom === 0 ? 0 : 300;
  el.getBoundingClientRect = () =>
    ({
      x: 0,
      y: top,
      left: 0,
      top,
      right: width,
      bottom,
      width,
      height: bottom - top,
      toJSON: () => ({}),
    }) as DOMRect;
  return el;
}

function piece(attrs: Record<string, string>, top: number, bottom: number) {
  const el = document.createElement("div");
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return boxed(el, top, bottom);
}

const realInnerHeight = window.innerHeight;
let stage: HTMLElement;
let row: HTMLElement;
let status: HTMLElement;
let frames: ReturnType<typeof stubFrames>;

beforeEach(() => {
  frames = stubFrames();
  // The screen is 800 px tall; the stage runs from 100 to 700.
  window.innerHeight = 800;
  stage = boxed(document.createElement("div"), 100, 700);
  // The row (the dock and the pill in it) from 620: 80 px of room.
  row = piece({ [DOCK_ROW_ATTR]: "" }, 620, 692);
  row.append(
    piece({ "data-board-chrome": "bottom" }, 634, 692),
    piece({ "data-board-chrome": "bottom" }, 620, 692)
  );
  // The status slot over it, from 560.
  status = piece({ "data-board-chrome": "bottom" }, 560, 604);
  // The zoom bars, hidden on a compact board: no box, so they don't count.
  const zoomBars = piece({ "data-board-chrome": "bottom" }, 0, 0);
  stage.append(row, status, zoomBars);
  document.body.append(stage);
});

afterEach(() => {
  frames.restore();
  stage.remove();
  window.innerHeight = realInnerHeight;
  document.documentElement.style.removeProperty(CHROME_BOTTOM_VAR);
});

const input = (over: Partial<BottomRowInput> = {}): BottomRowInput => ({
  compact: true,
  active: true,
  corner: "bottomRight",
  mounted: true,
  ...over,
});

const stageVar = (name: string) => stage.style.getPropertyValue(name);
const rootVar = () => document.documentElement.style.getPropertyValue(CHROME_BOTTOM_VAR);

describe("useBoardBottomRow's measures", () => {
  it("publishes the row's room, all the bottom chrome's, and the same from the screen's bottom", () => {
    renderHook((p: BottomRowInput) => useBoardBottomRow({ current: stage }, p), {
      initialProps: input(),
    });
    // The stage's bottom (700) less the row's top (620).
    expect(stageVar(DOCK_ROOM_VAR)).toBe("80px");
    // Less the status slot's top (560), not the hidden zoom bars' 0.
    expect(stageVar(CHROME_BOTTOM_VAR)).toBe("140px");
    // From the screen's bottom (800), for what is fixed to the screen.
    expect(rootVar()).toBe("240px");
  });

  it("measures again when the status slot goes", async () => {
    renderHook((p: BottomRowInput) => useBoardBottomRow({ current: stage }, p), {
      initialProps: input(),
    });
    expect(stageVar(CHROME_BOTTOM_VAR)).toBe("140px");
    await act(async () => {
      status.remove();
      // The mutation's note, then the frame it asks for.
      await Promise.resolve();
      frames.run(1);
    });
    expect(stageVar(CHROME_BOTTOM_VAR)).toBe("80px");
    expect(rootVar()).toBe("180px");
  });

  it("keeps the row's room while a peek stands in for it, and measures it again as it comes back", async () => {
    renderHook((p: BottomRowInput) => useBoardBottomRow({ current: stage }, p), {
      initialProps: input(),
    });
    expect(stageVar(DOCK_ROOM_VAR)).toBe("80px");
    // The Style peek: the row is display:none, so it and its bars have no box.
    const bars = Array.from(row.children) as HTMLElement[];
    await act(async () => {
      row.setAttribute(DOCK_ROW_HIDDEN_ATTR, "");
      for (const el of [row, ...bars]) boxed(el, 0, 0);
      await Promise.resolve();
      frames.run(1);
    });
    // A change in the stage while it's gone (a colour picked in the peek
    // redraws the hidden property bar's check mark) measures nothing.
    await act(async () => {
      stage.append(document.createElement("span"));
      await Promise.resolve();
      frames.run(1);
    });
    expect(stageVar(DOCK_ROOM_VAR)).toBe("80px");
    expect(stageVar(CHROME_BOTTOM_VAR)).toBe("140px");
    // Back, by its class alone: the mark coming off measures it again.
    boxed(row, 600, 692);
    boxed(bars[0], 600, 692);
    boxed(bars[1], 614, 692);
    await act(async () => {
      row.removeAttribute(DOCK_ROW_HIDDEN_ATTR);
      await Promise.resolve();
      frames.run(1);
    });
    expect(stageVar(DOCK_ROOM_VAR)).toBe("100px");
    expect(rootVar()).toBe("240px");
  });

  it("takes all three off once the row stops showing (presenting) or the board goes", () => {
    const { rerender, unmount } = renderHook(
      (p: BottomRowInput) => useBoardBottomRow({ current: stage }, p),
      { initialProps: input() }
    );
    expect(rootVar()).toBe("240px");
    rerender(input({ active: false }));
    // The toaster on every other page reads <html>'s: left behind, the
    // toasts would sit 240 px up everywhere.
    expect(rootVar()).toBe("");
    expect(stageVar(DOCK_ROOM_VAR)).toBe("");
    expect(stageVar(CHROME_BOTTOM_VAR)).toBe("");
    rerender(input());
    expect(rootVar()).toBe("240px");
    unmount();
    expect(rootVar()).toBe("");
    expect(stageVar(CHROME_BOTTOM_VAR)).toBe("");
  });

  it("publishes nothing while the board isn't compact", () => {
    renderHook((p: BottomRowInput) => useBoardBottomRow({ current: stage }, p), {
      initialProps: input({ compact: false }),
    });
    expect(rootVar()).toBe("");
    expect(stageVar(DOCK_ROOM_VAR)).toBe("");
  });
});
