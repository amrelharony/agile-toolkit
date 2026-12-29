import { disc, dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import type { InvestId, SplitPattern } from "@/app/(tools)/refinement/invest";

/**
 * The six questions asked of a story, and five ways to cut one that is too big.
 * Every split is one card, cut its own way: the piece to build first is painted.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** One card goes up by itself; the other stays where it is. */
const INDEPENDENT = draw("independent", [
  { d: "M4.4 19.6L20 19L20.8 42.4L4.8 43Z", fill: "paper" },
  { d: "M8.4 26.4L16 26.1M8.6 32L13.4 31.8", tone: "sub", w: 1.8 },
  { d: "M27 5.4L42.4 4.2L43.6 27.2L28.2 28.4Z", fill: "accent2" },
  { d: "M31.4 11.8L38.8 11.2M31.8 17.4L36.4 17", w: 1.8 },
  { d: "M30.8 33.6L31.2 42.6M36 33L36.2 39.6M41.2 32.6L41.6 42.4", tone: "sub", w: 1.8 },
]);

/** The card's words can still be changed. */
const NEGOTIABLE = draw("negotiable", [
  { d: "M5 7L33.6 5.4L35.4 42.2L6.2 43.4Z", fill: "paper" },
  { d: "M11 15.4L27.6 14.6M11.4 22.4L22.4 21.8M11.8 29.4L18.4 29", tone: "sub", w: 1.8 },
  { d: "M9.6 17.4L28.8 12.4", tone: "danger", w: 2.4 },
  { d: "M39.4 11.2L45 16.4L27.4 36L21.6 30.6Z", fill: "warning" },
  { d: "M21.6 30.6L27.4 36L18.8 39.6Z", fill: "paper" },
  { d: "M35.2 15.8L40.8 21", w: 1.8 },
]);

/** A coin somebody would miss. */
const VALUABLE = draw("valuable", [
  { d: ring(17.4, 32.8, 13, 10.4, -2.2, 0.3), fill: "wood" },
  { d: ring(28, 20, 16.6, 16.6, -2.2, 0.3), fill: "warning" },
  { d: ring(28, 20, 12, 12, -1.4, 0.2), w: 1.6 },
  {
    d: "M28 11.4L30.6 17L36.4 17.6L32 21.6L33.4 27.4L28.2 24.4L23 27.6L24.2 21.8L19.8 17.8L25.6 17.2Z",
    fill: "paper",
    w: 1.8,
  },
]);

/** The card lies along a ruler. */
const ESTIMABLE = draw("estimable", [
  { d: "M9 4.8L33.4 4L34 26.6L9.6 27.2Z", fill: "accent2" },
  { d: "M14 11.4L27 11M14.2 17.6L21.6 17.4", w: 1.8 },
  { d: "M3.6 30.4L44.2 29.4L44.6 42.6L4 43.6Z", fill: "warning" },
  {
    d: "M9.6 30.4L9.8 37.6M15.6 30.2L15.7 34.6M21.6 30.1L21.8 37.4M27.6 29.9L27.7 34.2M33.8 29.8L34 37M39.6 29.6L39.7 34",
    w: 1.8,
  },
]);

/** A card that fits in the hand. */
const SMALL = draw("small", [
  { d: "M17.4 4.4L32.4 3.6L33.2 23.4L18 24.2Z", fill: "accent2" },
  { d: "M21.6 10L28.4 9.6M21.8 15.4L25.8 15.2", w: 1.8 },
  {
    d: "M10.4 31.6Q15.6 28 21 31L27.8 32L40 26.6Q44.2 25.2 44.8 28.4Q44.8 30.4 42 32.2L29 40.6Q25.4 42.6 20.6 42L10.8 41Z",
    fill: "paper",
  },
  { d: "M21 31L28 32Q31 33 30 35.4Q28.8 37 20.6 36.2", w: 2 },
  { d: "M3.2 29.4L10 28.8L11 43.4L3.8 44Z", fill: "wood" },
]);

/** A lens held over the tick. */
const TESTABLE = draw("testable", [
  { d: "M4 5.8L31 4.6L32.2 41.4L5 42.6Z", fill: "paper" },
  { d: "M9.4 12.6L17.4 12.2M9.8 35.6L18.4 35.2", tone: "sub", w: 1.8 },
  { d: "M35.2 34.4L43.8 43.2", w: 5 },
  { d: ring(26.6, 24.4, 12.6, 12.6, -2.2, 0.3), fill: "success", fillD: disc(26.6, 24.4, 12.6) },
  { d: "M20.4 25.4Q23 27 24.8 30.4Q27.4 22.4 33.4 18", w: 3.4 },
]);

export const INVEST_ART: Record<InvestId, InkDrawing> = {
  independent: INDEPENDENT,
  negotiable: NEGOTIABLE,
  valuable: VALUABLE,
  estimable: ESTIMABLE,
  small: SMALL,
  testable: TESTABLE,
};

/** The corner nobody knows is cut off, to be looked into first. */
const SPIKE = draw("split-spike", [
  { d: "M5 33.6L33.2 5.4L43.4 6L44 43.4L5.4 44Z", fill: "paper" },
  { d: "M31.4 17.6L38 17.8M23.4 27L38 26.8M15.6 36L32 35.8", tone: "sub", w: 1.8 },
  { d: "M3.4 3.8L28.4 3L3.8 27.6Z", fill: "warning" },
  { d: "M7.8 9Q8.2 6.2 10.8 6.4Q13.8 6.8 13.2 9.4Q12.6 11 10.8 12L10.6 13.6", w: 2 },
  { d: dot(10.4, 16.8), w: 2.6 },
]);

/** The main path runs down the card; the side roads are cut away. */
const PATH = draw("split-path", [
  { d: "M4.6 4.4L43.4 3.8L44 43.6L4.2 44Z", fill: "paper" },
  { d: "M29 20.6Q34.4 17.4 43.6 17.8M19.4 31.6Q13 29.4 4.6 31", tone: "sub", w: 2 },
  {
    d: "M17.4 4.2L28.2 4Q29.8 12.8 26.6 19.6Q21.8 28.8 31.6 43.8L19.4 44Q10.4 28 15.6 18.2Q19.2 11.4 17.4 4.2Z",
    fill: "accent2",
  },
  { d: "M23 8.4L23 12.8M21 19.4L20 23.6M20.8 30.4L22.6 35", w: 2.2 },
]);

/** One screen first, the other after it. */
const INTERFACE = draw("split-interface", [
  {
    d: "M4.6 9.4Q4.8 5.6 8 5.4L16.4 5.2Q19.6 5.4 19.8 9L20.2 39Q20 42.6 17 42.8L8.2 43Q5 42.8 4.8 39.4Z",
    fill: "accent2",
  },
  { d: "M9.6 11.6L15.2 11.4M11 37L14 36.9", w: 2 },
  { d: "M25.4 4L25.8 44", tone: "sub", w: 1.6 },
  { d: "M29.6 12.4L44.8 12L45 31L30.8 31.4Z", fill: "paper" },
  { d: "M37.6 31.4L37.8 38.8M31.6 39.2L44.4 38.8", w: 2.2 },
]);

/** One kind of data comes off the top. */
const DATA = draw("split-data", [
  {
    d: "M6.6 25Q8 20.4 24 20.2Q40.4 20.4 41.4 25L41.6 38.6Q39.6 43.8 24.2 44Q8.4 43.8 6.8 38.8Z",
    fill: "paper",
  },
  {
    d: "M6.8 25.4Q9.4 29.8 24 30Q39.2 29.8 41.4 25.2M6.8 32Q9.4 36.8 24 37Q39.2 36.8 41.4 32",
    w: 2,
  },
  {
    d: "M8.6 8.4Q10.4 4.4 25 3.8Q41 4 42.8 8L42.8 12.4Q41.2 16.8 26 17Q10.6 17 8.8 12.8Z",
    fill: "accent2",
  },
  { d: "M8.8 8.8Q11.6 12.4 25.8 12.4Q40.4 12.2 42.6 8.4", w: 2 },
]);

/** The first rule is torn off the sheet; the others wait under it. */
const RULES = draw("split-rules", [
  { d: "M7 22.4L13.6 20L20 22.6L26.6 19.8L33.2 22.2L41.4 19.8L42 43.4L7.4 44Z", fill: "paper" },
  { d: "M20 29.4L36 29.2M20.2 36.8L31.4 36.6", tone: "sub", w: 1.8 },
  { d: `${dot(13.4, 29.6)}${dot(13.6, 37)}`, tone: "sub", w: 3.4 },
  {
    d: "M4.4 4.6L38.8 3.4L39.2 14.4L31.2 16.8L24.6 14.4L18 17.2L11.6 14.8L4.8 17.2Z",
    fill: "accent2",
  },
  { d: "M9 9.6Q11 10.4 12 12.6Q13.8 8.4 17 6.6M21.4 9.6L33.6 9.2", w: 2.2 },
]);

export const SPLIT_ART: Record<SplitPattern["id"], InkDrawing> = {
  spike: SPIKE,
  path: PATH,
  interface: INTERFACE,
  data: DATA,
  rules: RULES,
};
