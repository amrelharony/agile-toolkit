import { describe, expect, it } from "vitest";
import { stripRatio, stripShape } from "@/lib/comics/strip-layout";
import type { Panel } from "@/lib/comics/types";

const panel = (width: number, height: number): Panel => ({
  pathFull: `p/${width}x${height}.webp`,
  pathSmall: `p/${width}x${height}.webp`,
  width,
  height,
  alt: "A panel.",
  dialogue: [],
  signs: [],
});

// The weekly editions' real sizes, from the edition zips.
/** AAW-976: the gutter cut out, so the rows aren't the same height. */
const FOUR = [panel(622, 652), panel(621, 652), panel(622, 593), panel(621, 593)];
/** A typical 4-panel edition. */
const FOUR_EVEN = [panel(622, 624), panel(618, 624), panel(622, 621), panel(618, 621)];
const PAIR = [panel(721, 1086), panel(715, 1086)];
const WIDE_SINGLE = [panel(1672, 941)];
/** AAW-1201: one square panel. */
const SQUARE_SINGLE = [panel(1254, 1254)];
/** The older stories: four 3:2 panels at 1536. */
const OLD = Array.from({ length: 4 }, () => panel(1536, 1024));

describe("a weekly strip's shape", () => {
  it("lays the editions out as drawn", () => {
    expect(stripShape(FOUR)).toBe("square");
    expect(stripShape(FOUR_EVEN)).toBe("square");
    expect(stripShape(PAIR)).toBe("pair");
    expect(stripShape(WIDE_SINGLE)).toBe("single");
    expect(stripShape(SQUARE_SINGLE)).toBe("single");
  });

  it("keeps the grid for the older stories' four 3:2 panels", () => {
    expect(stripShape(OLD)).toBe("grid");
  });

  it("keeps the grid for four panels when any one isn't near square", () => {
    expect(stripShape([...FOUR.slice(0, 3), panel(1672, 941)])).toBe("grid");
    expect(stripShape([...FOUR.slice(0, 3), panel(500, 1000)])).toBe("grid");
  });

  it("keeps the grid for three panels, or none", () => {
    expect(stripShape(FOUR.slice(0, 3))).toBe("grid");
    expect(stripShape([])).toBe("grid");
  });

  it("keeps the grid while a panel has no size yet, as a new one in the portal", () => {
    expect(stripShape([...FOUR.slice(0, 3), panel(0, 0)])).toBe("grid");
    expect(stripShape([PAIR[0], panel(0, 0)])).toBe("grid");
    expect(stripShape([panel(0, 0)])).toBe("grid");
    expect(stripShape([panel(1672, 0)])).toBe("grid");
    expect(stripShape([panel(0, 941)])).toBe("grid");
  });
});

describe("a weekly strip's ratio", () => {
  it("is the drawn strip's width over its height, to three places", () => {
    expect(stripRatio("square", FOUR_EVEN)).toBe("0.996");
    expect(stripRatio("square", FOUR)).toBe("0.998");
    expect(stripRatio("pair", PAIR)).toBe("1.322");
    expect(stripRatio("single", WIDE_SINGLE)).toBe("1.777");
    expect(stripRatio("single", SQUARE_SINGLE)).toBe("1.000");
  });

  it("takes a pair's taller panel for its height", () => {
    expect(stripRatio("pair", [panel(700, 1000), panel(700, 1050)])).toBe("1.333");
  });
});
