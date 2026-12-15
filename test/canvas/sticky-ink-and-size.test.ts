/**
 * The helpers behind a sticky's Auto size and its "A" text colour: the
 * size the renderer draws a note's text at (which Auto names), and the
 * WCAG contrast that decides which inks a note is offered.
 */
import { describe, expect, it } from "vitest";
import {
  STICKY_AUTO_FONT_MAX,
  STICKY_AUTO_FONT_MIN,
  stickyAutoFontSize,
  stickyFontSize,
} from "@/app/(tools)/canvas/lib/sticky-font";
import {
  MIN_TEXT_CONTRAST,
  contrastRatio,
  parseHexColor,
  readableOnAll,
} from "@/app/(tools)/canvas/lib/color-contrast";
import {
  AUTO_STICKY_INK,
  STICKY_COLORS,
  STICKY_INKS,
  clampFontSize,
  nextFontSize,
} from "@/app/(tools)/canvas/components/property-sections/shared";

describe("a sticky's auto text size", () => {
  it("scales with the shorter side, between 16 and 64 px", () => {
    expect(stickyAutoFontSize(200, 160)).toBe(22);
    expect(stickyAutoFontSize(160, 400)).toBe(22);
    expect(stickyAutoFontSize(80, 60)).toBe(STICKY_AUTO_FONT_MIN);
    expect(stickyAutoFontSize(600, 500)).toBe(STICKY_AUTO_FONT_MAX);
  });

  it("is what a note with no size of its own draws at; a set size wins", () => {
    expect(stickyFontSize({ w: 400, h: 300 })).toBe(42);
    expect(stickyFontSize({ w: 400, h: 300, fontSize: 14 })).toBe(14);
  });
});

describe("contrast", () => {
  it("reads #rgb, #rrggbb and their alpha forms, and nothing else", () => {
    expect(parseHexColor("#fff")).toEqual([255, 255, 255]);
    expect(parseHexColor("#00f0ff")).toEqual([0, 240, 255]);
    expect(parseHexColor("#60a5fa33")).toEqual([96, 165, 250]);
    expect(parseHexColor("#ffff")).toEqual([255, 255, 255]);
    expect(parseHexColor("red")).toBeNull();
    expect(parseHexColor("#12345")).toBeNull();
  });

  it("is 21:1 for black on white, 1:1 for a colour on itself", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#bef264", "#bef264")).toBeCloseTo(1, 5);
    expect(contrastRatio("#000", "transparent")).toBeNull();
  });

  it("checks every fill, skipping one it can't read", () => {
    expect(readableOnAll("#334155", ["#fde68a", "#f59e0b"])).toBe(true);
    expect(readableOnAll("#ffffff", ["#0b0f17", "#fde68a"])).toBe(false);
    expect(readableOnAll("#334155", ["hsl(0 0% 100%)"])).toBe(true);
  });

  it("gives every pastel six dark inks that read on it, and the default ink too", () => {
    for (const note of STICKY_COLORS) {
      expect(contrastRatio(AUTO_STICKY_INK, note)!).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      const dark = STICKY_INKS.filter((ink) => ink !== "#ffffff");
      expect(dark).toHaveLength(6);
      for (const ink of dark) {
        expect(contrastRatio(ink, note)!).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      }
      // White never reads on a pastel.
      expect(readableOnAll("#ffffff", [note])).toBe(false);
    }
  });
});

describe("the custom size stepper", () => {
  it("goes up and down the ladder of usual sizes, kept in 10–96", () => {
    expect(nextFontSize(16, 1)).toBe(18);
    expect(nextFontSize(17, 1)).toBe(18);
    expect(nextFontSize(16, -1)).toBe(14);
    expect(nextFontSize(96, 1)).toBe(96);
    expect(nextFontSize(10, -1)).toBe(10);
  });

  it("rounds a typed size and keeps it in range", () => {
    expect(clampFontSize(33.4)).toBe(33);
    expect(clampFontSize(4)).toBe(10);
    expect(clampFontSize(400)).toBe(96);
  });
});
