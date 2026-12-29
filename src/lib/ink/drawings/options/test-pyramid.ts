import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/**
 * The shapes a test suite makes, widest layer for widest layer, and what the
 * page weighs it by. All of them in the tool's own paint: a shape is neither
 * good nor bad by its colour, the word beside it says that.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Wide at the foot, a tip at the top. */
export const SHAPE_PYRAMID = draw("shape-pyramid", [
  { d: "M24.2 4L44.6 43L3.6 43.6Z", fill: "info" },
  { d: "M17.4 17.4L31.2 17.2M10.6 30.4L37.8 30", w: 2 },
]);

/** The pyramid on its head: an ice-cream cone with its scoop. */
export const SHAPE_CONE = draw("shape-ice-cream-cone", [
  { d: "M10 20.4L24.4 44.8L38.4 20Z", fill: "info" },
  { d: "M17.4 21.4L28.8 36.8M30.8 21.2L19.6 36.4", w: 1.8 },
  {
    d: "M8.2 20.6Q4.4 17.8 8.6 14.8Q11 3.8 24 3.6Q37 3.8 39.6 14.6Q43.8 17.4 40 20.4Q36.6 22.8 32.8 20.2Q28.4 23.4 24.2 20.4Q20 23.4 15.8 20.4Q11.8 23 8.2 20.6Z",
    fill: "paper",
  },
]);

/** Wide at both ends, a waist in the middle. */
export const SHAPE_HOURGLASS = draw("shape-hourglass", [
  {
    d: "M10.4 7.6L37.8 7.2Q37.2 17.4 26.2 23.8Q37.4 30.6 38 40.6L10.2 41Q10.6 30.6 21.8 24Q10.8 17.6 10.4 7.6Z",
    fill: "paper",
  },
  {
    d: "M14.4 14.6Q24 17.4 33.8 14.2Q31 20 24.2 23.4Q17.4 20.4 14.4 14.6Z",
    fill: "info",
    w: 1.8,
  },
  { d: "M12 40.4Q15.4 33 24 31.6Q32.8 33 36.4 40.2Z", fill: "info", w: 1.8 },
  { d: "M6.4 5.4L41.8 5M6.2 43.2L42 42.8", w: 3.6 },
]);

/** Widest in the middle. */
export const SHAPE_DIAMOND = draw("shape-diamond", [
  { d: "M24.2 3.4L44.8 23.8L23.8 44.8L3.4 24.2Z", fill: "info" },
  { d: "M13.8 14.4L34.6 14M13.4 34.2L34.8 33.8", w: 2 },
]);

/** Three layers alike. */
export const SHAPE_BLOCK = draw("shape-block", [
  { d: "M7.4 5.2L40.8 4.6L41.2 43L7 43.6Z", fill: "info" },
  { d: "M7.4 17.8L41 17.4M7.2 30.8L41 30.4", w: 2 },
]);

/** Nothing counted: the pyramid only sketched. */
export const SHAPE_SKETCHED = draw("shape-sketched", [
  {
    d: "M21.6 9L24.2 4L26.8 9M29 13.2L31.8 18.6M34 23L36.8 28.4M39 32.6L41.8 38M44 42L44.6 43L39.4 43.1M34 43.2L27.6 43.3M22 43.3L15.6 43.4M10 43.5L3.6 43.6L5.4 40M7.6 35.6L10.4 30.2M12.6 26L15.4 20.6M17.4 16.6L19.4 13",
    tone: "sub",
    w: 2.2,
  },
]);

/** How much of the suite its lowest layer is: the other two only dashed. */
export const BOTTOM_LAYER = draw("bottom-layer", [
  {
    d: "M20.6 10.8L24.2 4L27.8 10.6M29.4 14L31.8 18.8M33.4 22L36 27M18.8 14.2L16.4 19M14.8 22.2L12.2 27.2M19.4 17.4L23 17.3M26 17.3L29.4 17.2",
    tone: "sub",
    w: 2,
  },
  { d: "M10.4 30.4L37.8 30L44.6 43L3.6 43.6Z", fill: "info" },
]);

/** Tests counted one by one: a pile of slips, the top one ticked. */
export const TEST_SLIPS = draw("test-slips", [
  { d: "M13.6 4.6L43.8 6.4L42 36L38 35.6", fill: "paper", w: 2 },
  { d: "M9.4 8.8L39.6 9.6L38.6 40L34.6 39.8", fill: "paper", w: 2 },
  { d: "M4.6 13.4L35 13.2L35.2 43.6L4.4 43.8Z", fill: "info" },
  { d: "M9.8 22.2L12.6 25L17.4 19.4M9.8 33.4L12.6 36.2L17.4 30.6", w: 2.6 },
  { d: "M21.6 23L30 22.8M21.8 34.2L29 34", w: 2 },
]);

/** The minutes they take. */
export const RUN_TIME = draw("run-time", [
  { d: "M24.2 11L24 4.4M18.8 4.2L29.4 4", w: 3.2 },
  { d: "M36.6 13.4L40.2 9.8", w: 3 },
  { d: ring(24, 27.4, 16.8, 16.6, -2.2, 0.3), fill: "paper" },
  { d: "M24 27.4L24 14.6A12.8 12.8 0 0 1 35 33.8Z", fill: "info", w: 1.8 },
  { d: "M24 27.4L24.2 16.8M24 27.4L31.8 32", w: 2.6 },
]);
