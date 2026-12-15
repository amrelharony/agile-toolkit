import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import {
  BOARD_PANEL_ATTR,
  barTabStops,
  focusBoardBar,
  useTabNavigation,
} from "@/app/(tools)/canvas/hooks/use-tab-navigation";

const objects = [
  { id: "a", x: 0, y: 0, w: 10, h: 10, z: 1 },
  { id: "b", x: 20, y: 0, w: 10, h: 10, z: 2 },
];

function setup(selection: string[]) {
  const viewport = document.createElement("div");
  viewport.tabIndex = 0;
  const outside = document.createElement("button");
  document.body.append(viewport, outside);
  const setSelection = vi.fn();
  renderHook(() =>
    useTabNavigation({
      objects,
      selection,
      size: { w: 800, h: 600 },
      camera: { x: 0, y: 0, zoom: 1 },
      setSelection,
      setCamera: vi.fn(),
      viewportRef: { current: viewport },
    })
  );
  const tab = (target: HTMLElement, shiftKey = false, usedBy?: HTMLElement) => {
    const e = new KeyboardEvent("keydown", {
      key: "Tab",
      shiftKey,
      bubbles: true,
      cancelable: true,
    });
    // An editor's own handler, before the board's (a sticky's next sticky).
    const use = (ev: Event) => ev.preventDefault();
    usedBy?.addEventListener("keydown", use);
    target.dispatchEvent(e);
    usedBy?.removeEventListener("keydown", use);
    return e;
  };
  return { viewport, outside, setSelection, tab };
}

describe("canvas Tab navigation", () => {
  it("leaves Tab alone outside the board (no keyboard trap)", () => {
    const { outside, setSelection, tab } = setup([]);
    const e = tab(outside);
    expect(e.defaultPrevented).toBe(false);
    expect(setSelection).not.toHaveBeenCalled();
  });

  it("cycles objects while focus is on the board", () => {
    const { viewport, setSelection, tab } = setup([]);
    const e = tab(viewport);
    expect(e.defaultPrevented).toBe(true);
    expect(setSelection).toHaveBeenCalledWith(["a"]);
  });

  it("leaves a Tab an editor on the board used to it, Shift+Tab too", () => {
    const { viewport, setSelection, tab } = setup([]);
    const note = document.createElement("div");
    viewport.append(note);
    tab(note, false, note);
    tab(note, true, note);
    expect(setSelection).not.toHaveBeenCalled();
  });

  it("cycles as before from inside the board when nothing used the Tab", () => {
    const { viewport, setSelection, tab } = setup([]);
    const inner = document.createElement("div");
    viewport.append(inner);
    const e = tab(inner);
    expect(e.defaultPrevented).toBe(true);
    expect(setSelection).toHaveBeenCalledWith(["a"]);
  });

  it("lets focus leave the board after the last object", () => {
    const { viewport, setSelection, tab } = setup(["b"]);
    const e = tab(viewport);
    expect(e.defaultPrevented).toBe(false);
    expect(setSelection).toHaveBeenCalledWith([]);
  });

  it("leaves Tab to the browser in a board panel (the presence chips, a guest's role card)", () => {
    const { viewport, setSelection, tab } = setup([]);
    const panel = document.createElement("div");
    panel.setAttribute(BOARD_PANEL_ATTR, "");
    const chip = document.createElement("button");
    panel.append(chip);
    viewport.append(panel);
    // Each used to select the board's next object: a lap of the board
    // between one chip and the next.
    expect(tab(chip).defaultPrevented).toBe(false);
    expect(tab(chip, true).defaultPrevented).toBe(false);
    expect(setSelection).not.toHaveBeenCalled();
  });
});

describe("the selection's property bar", () => {
  /** A bar in the board: three controls, one pressed, one hidden. */
  function withBar(selection: string[] = ["a"]) {
    const env = setup(selection);
    const bar = document.createElement("div");
    bar.setAttribute("data-board-bar", "");
    const make = (label: string) => {
      const b = document.createElement("button");
      b.setAttribute("aria-label", label);
      bar.append(b);
      return b;
    };
    const fill = make("Fill");
    const stroke = make("Stroke");
    stroke.setAttribute("aria-pressed", "true");
    const hidden = make("Delete selection");
    hidden.style.display = "none";
    const more = make("More options");
    env.viewport.append(bar);
    return { ...env, bar, fill, stroke, hidden, more };
  }

  it("counts only the controls Tab can reach", () => {
    const { bar, fill, stroke, more } = withBar();
    expect(barTabStops(bar)).toEqual([fill, stroke, more]);
  });

  it("F6 focuses its pressed control, or its first; false with no bar", () => {
    const { viewport, stroke, bar } = withBar();
    expect(focusBoardBar(viewport)).toBe(true);
    expect(document.activeElement).toBe(stroke);
    stroke.removeAttribute("aria-pressed");
    focusBoardBar(viewport);
    expect(document.activeElement).toBe(bar.firstElementChild);
    bar.remove();
    expect(focusBoardBar(viewport)).toBe(false);
    expect(focusBoardBar(null)).toBe(false);
  });

  it("Tab goes round its controls, both ways, and selects no other object", () => {
    const { setSelection, tab, fill, stroke, more } = withBar();
    more.focus();
    expect(tab(more).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(fill);
    tab(fill);
    expect(document.activeElement).toBe(stroke);
    tab(stroke, true);
    expect(document.activeElement).toBe(fill);
    tab(fill, true);
    expect(document.activeElement).toBe(more);
    expect(setSelection).not.toHaveBeenCalled();
  });

  it("Escape in it goes back to the board, selection kept", () => {
    const { viewport, setSelection, fill } = withBar();
    fill.focus();
    const e = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    fill.dispatchEvent(e);
    expect(document.activeElement).toBe(viewport);
    // Claimed, so the board's own Escape (clear the selection) stands down.
    expect(e.defaultPrevented).toBe(true);
    expect(setSelection).not.toHaveBeenCalled();
  });
});
