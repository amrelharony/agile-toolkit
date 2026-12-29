import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/**
 * The Wardley map's own signs: how evolved a component is, from a thing nobody
 * has made before to one that comes out of the wall, and the two ends of the
 * value chain.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Genesis: it has only just come up. */
export const SPROUT = draw("genesis-sprout", [
  { d: "M24.2 35.4Q23.2 27 24.6 18.4", w: 2.8 },
  { d: "M24 27.4Q11.4 28.6 6.6 15.8Q20.8 13.4 24 27.4Z", fill: "moss" },
  { d: "M24.6 19.4Q25.8 5.8 41.4 5.6Q40.8 20 24.6 19.4Z", fill: "moss" },
  { d: "M4.6 43Q11.8 34 24.4 34.2Q37 34.4 43.4 43.2Z", fill: "wood" },
]);

/** Custom built: a pot thrown by hand, a little askew. */
export const HAND_MADE_POT = draw("custom-pot", [
  {
    d: "M14 13.6Q3.6 22.4 7 32.4Q10.4 43 23.8 43.4Q38 43.6 41 32.6Q43.4 21.8 33.6 13Z",
    fill: "wood",
  },
  { d: ring(23.8, 12.2, 11.4, 4.6, -2.4, 0.3, -3), fill: "paper" },
  {
    d: "M7.4 27.4Q11.4 22.6 15.4 27.2Q19.4 31.6 23.6 27Q27.8 22.4 32 26.8Q36 30.8 41.2 26",
    w: 2,
  },
  { d: "M9.6 35.4Q24 38.6 38.8 35", tone: "sub", w: 1.6 },
]);

/** Product: made to be sold, in a box with a label. */
export const BOXED_PRODUCT = draw("product-box", [
  { d: "M4.6 15.6L13.6 7.4L43.6 7L34.4 15.2Z", fill: "paper" },
  { d: "M34.4 15.2L43.6 7L43.8 34.6L34.6 43.4Z", fill: "accent2" },
  { d: "M4.6 15.6L34.4 15.2L34.6 43.4L4.8 43.8Z", fill: "accent2" },
  { d: "M10.4 23L28.4 22.6L28.6 35.6L10.6 36Z", fill: "paper", w: 1.9 },
  { d: "M14.4 27.6L24.6 27.4M14.6 31.6L20.8 31.4", tone: "sub", w: 1.8 },
]);

/** Commodity: turn the tap and there it is. */
export const TAP = draw("commodity-tap", [
  { d: "M21 18L20.8 10.6", w: 3.4 },
  { d: "M9.6 6.2Q20.6 4 31.8 5.8L31.8 10Q20.6 11.6 9.8 10.4Z", fill: "danger" },
  {
    d: "M9.4 17.8L29.4 17.4Q42.4 17.6 42.8 29L42.8 31L32.2 31.2L32 29.4Q31.6 27.2 28.4 27.2L9.6 27.4Z",
    fill: "info",
  },
  { d: "M4 13.6L9.4 13.4L9.8 31.8L4.2 32Z", fill: "sub" },
  { d: "M37.4 34.6Q42.2 41 40.4 43.2Q38.4 45.2 35.4 43.8Q33 41.8 37.4 34.6Z", fill: "accent2" },
]);

/** The top of the chain: whoever it is for. */
export const USER = draw("wardley-user", [
  { d: "M6.4 43.4Q7.2 27.8 23.8 27.4Q40.4 27.8 41.4 43.2Z", fill: "accent3" },
  { d: ring(24, 15, 9.6, 9.8, -2.2, 0.3), fill: "paper" },
  { d: `${dot(20.6, 14)}${dot(27.4, 13.8)}`, w: 2.8 },
  { d: "M20.4 19Q24 21.8 27.6 18.8", w: 1.9 },
]);

/** The foot of the chain: what nobody sees, in the wall and under the floor. */
export const PIPES = draw("wardley-pipes", [
  { d: "M18.4 4L29 3.8L29.2 22.4L18.6 22.6Z", fill: "info" },
  { d: "M3.4 28.4L44.4 27.8L44.8 39.6L3.6 40.2Z", fill: "info" },
  { d: "M15.2 20.8L32.2 20.4L32.6 28.2L15.4 28.6Z", fill: "paper" },
  { d: "M6.4 25L12.4 24.8L12.8 43.4L6.6 43.6Z", fill: "sub" },
  { d: "M35.6 24.6L41.6 24.4L42 43L35.8 43.2Z", fill: "sub" },
]);

/** One component, as the map has it: a dot with its name beside it. */
export const COMPONENT = draw("wardley-component", [
  { d: ring(13.6, 24, 9, 9, -2.2, 0.3), fill: "accent" },
  { d: "M28.4 20.6L44 20.2M28.6 28L38.4 27.8", w: 2.4 },
]);

/** Two components and the need between them. */
export const LINKED = draw("wardley-link", [
  { d: "M31.4 15.4L16.8 32.4", w: 2.8 },
  { d: ring(35, 11.6, 7.8, 7.8, -2.2, 0.3), fill: "accent" },
  { d: ring(12.8, 36, 7.8, 7.8, -2.4, 0.3), fill: "paper" },
]);
