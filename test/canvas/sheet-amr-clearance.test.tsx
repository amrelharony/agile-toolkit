/**
 * A bottom sheet on a compact phone board keeps every row clear of Amr,
 * wherever he stands. At rest he stands in his band (--amr-band-bottom)
 * and the sheet's edge sits on it. Stepped up off his corner for a
 * control under him (mascot-nudge's lifts), he's drawn that much higher:
 * the sheet's edge goes up with him (sheetBottom's lift), and the sheet
 * is a surface he never steps aside for (data-amr-pass), so it can't
 * send him up over its own lower rows, as it did when its slide-in
 * passed his spot ('Ask Amr' 705 -> 656 at 375 x 812, over the peek's
 * buttons).
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import {
  CanvasSheet,
  SHEET_BOTTOM,
  SHEET_TOP,
  sheetBottom,
  sheetBottomPx,
  sheetTop,
} from "@/app/(tools)/canvas/components/canvas-sheet";
import { amrFigureBandPx, amrFigureTopY } from "@/app/(tools)/canvas/lib/amr-reserve";
import { AMR_PASS_ATTR, NUDGE_CANDIDATES } from "@/components/agent/mascot/mascot-nudge";
import { useMascotStore } from "@/lib/agent/mascot/store";
import { COMPACT_BOARD_MEDIA } from "@/lib/layout/breakpoints";

const PHONES = [
  [375, 812],
  [390, 844],
  [360, 640],
] as const;
/** Every lift his step-aside can give him. */
const LIFTS = Array.from(new Set(NUDGE_CANDIDATES.map((n) => n.lift))).sort((a, b) => a - b);

describe("a bottom sheet's edge and Amr's figure, portrait phones", () => {
  it("steps him 0, 48, 96 and 144 px up", () => {
    expect(LIFTS).toEqual([0, 48, 96, 144]);
  });

  it.each(PHONES)("%i x %i: the edge is never under his figure, at any lift", (w, h) => {
    const band = amrFigureBandPx(w);
    for (const lift of LIFTS) {
      const edgeY = h - sheetBottomPx(band, 0, lift);
      expect(edgeY).toBeLessThanOrEqual(amrFigureTopY(w, h, lift));
      // With the keyboard up the edge only rises.
      expect(h - sheetBottomPx(band, 300, lift)).toBeLessThanOrEqual(edgeY);
    }
  });

  it.each(PHONES)(
    "%i x %i: the edge that didn't follow him was under him once he stepped up",
    (w, h) => {
      const band = amrFigureBandPx(w);
      const restEdge = h - sheetBottomPx(band, 0);
      expect(restEdge).toBeLessThanOrEqual(amrFigureTopY(w, h));
      for (const lift of LIFTS.filter((l) => l > 0)) {
        expect(restEdge).toBeGreaterThan(amrFigureTopY(w, h, lift));
      }
    }
  );

  it("at 375 x 812: his band is 97 px, the sheet's edge 715 px down, his figure from 719.5", () => {
    expect(amrFigureBandPx(375)).toBe(97);
    expect(812 - sheetBottomPx(97, 0)).toBe(715);
    expect(amrFigureTopY(375, 812)).toBeCloseTo(719.5, 1);
    // Stepped 48 px up: the edge goes to 667, his figure from 671.5.
    expect(812 - sheetBottomPx(97, 0, 48)).toBe(667);
    expect(amrFigureTopY(375, 812, 48)).toBeCloseTo(671.5, 1);
  });

  it("as CSS: the band, plus his lift, or the keyboard, whichever is higher", () => {
    expect(sheetBottom(0)).toBe(`max(${SHEET_BOTTOM}, 0px)`);
    expect(sheetBottom(0, 48)).toBe(`max(calc(${SHEET_BOTTOM} + 48px), 0px)`);
    expect(sheetBottom(320, 96)).toBe(`max(calc(${SHEET_BOTTOM} + 96px), 320px)`);
    expect(sheetTop()).toBe(SHEET_TOP);
    expect(sheetTop(48)).toBe(`calc(${SHEET_TOP} + 48px)`);
  });
});

const realMatchMedia = window.matchMedia;

function phonePortrait() {
  window.matchMedia = ((query: string) => ({
    matches: query === COMPACT_BOARD_MEDIA,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

function Sheet({ size }: { size: "peek" | "half" | "full" }) {
  return (
    <CanvasSheet open onOpenChange={() => {}} title="Style" closeLabel="Close style" size={size}>
      <button type="button">Fill</button>
    </CanvasSheet>
  );
}

describe("a bottom sheet on the page", () => {
  beforeEach(() => {
    phonePortrait();
    useMascotStore.setState({
      corner: "bottomRight",
      placed: { side: "right", edge: "bottom" },
      lift: 0,
    });
  });
  afterEach(() => {
    cleanup();
    window.matchMedia = realMatchMedia;
    useMascotStore.setState({ placed: { side: "right", edge: "bottom" }, lift: 0 });
  });

  const sheet = () => screen.getByRole("dialog");

  it.each(["peek", "half", "full"] as const)(
    "%s: is a surface he never steps aside for",
    (size) => {
      render(<Sheet size={size} />);
      expect(sheet()).toHaveAttribute("data-sheet-placement", "bottom");
      expect(sheet()).toHaveAttribute(AMR_PASS_ATTR);
      // Its controls too: he looks past them, as past the board's objects.
      expect(screen.getByRole("button", { name: "Fill" }).closest(`[${AMR_PASS_ATTR}]`)).toBe(
        sheet()
      );
    }
  );

  it.each(["peek", "half", "full"] as const)("%s: its bottom edge follows his lift", (size) => {
    render(<Sheet size={size} />);
    expect(sheet().style.bottom).toBe(`max(${SHEET_BOTTOM}, 0px)`);
    act(() => useMascotStore.getState().setPlacement({ side: "right", edge: "bottom" }, 48));
    expect(sheet().style.bottom).toBe(`max(calc(${SHEET_BOTTOM} + 48px), 0px)`);
    // Flipped to the other side, still lifted: the same.
    act(() => useMascotStore.getState().setPlacement({ side: "left", edge: "bottom" }, 96));
    expect(sheet().style.bottom).toBe(`max(calc(${SHEET_BOTTOM} + 96px), 0px)`);
    act(() => useMascotStore.getState().setPlacement({ side: "right", edge: "bottom" }, 0));
    expect(sheet().style.bottom).toBe(`max(${SHEET_BOTTOM}, 0px)`);
  });

  it("a full sheet's top edge follows him down from a top corner", () => {
    useMascotStore.setState({ corner: "topRight" });
    render(<Sheet size="full" />);
    expect(sheet().style.top).toBe(SHEET_TOP);
    act(() => useMascotStore.getState().setPlacement({ side: "right", edge: "top" }, 48));
    expect(sheet().style.top).toBe(`calc(${SHEET_TOP} + 48px)`);
    // Up top, he's off the bottom edge: it stays where it was.
    expect(sheet().style.bottom).toBe(`max(${SHEET_BOTTOM}, 0px)`);
  });

  it("leaves a side sheet (landscape) as it was: no pass, no lift", () => {
    window.matchMedia = ((query: string) => ({
      matches: query === COMPACT_BOARD_MEDIA || query === "(orientation: landscape)",
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    useMascotStore.setState({ lift: 48 });
    render(<Sheet size="half" />);
    expect(sheet()).toHaveAttribute("data-sheet-placement", "left");
    expect(sheet()).not.toHaveAttribute(AMR_PASS_ATTR);
    expect(sheet().style.bottom).toBe(`max(${SHEET_BOTTOM}, 0px)`);
  });
});
