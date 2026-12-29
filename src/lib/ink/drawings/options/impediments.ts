import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/**
 * The impediment tracker's figures and sides. What is in the way is the barrier
 * every tool has (options/signs).
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Taken up the stairs, to somebody who can move it. */
export const ESCALATED = draw("escalated", [
  {
    d: "M3.6 44.2L3.8 36.8L15.6 36.6L15.8 29.8L27.4 29.6L27.6 23L44.4 22.6L44.4 43.8Z",
    fill: "paper",
  },
  { d: "M36 3.4L44.6 18.8Q45.2 20.8 43 20.8L29 21.2Q26.8 21.2 27.6 19.2Z", fill: "warning" },
  { d: "M35.8 9L36 14", w: 2.6 },
  { d: "M35.9 17.2L36.1 17.3", w: 2.8 },
  { d: "M4.4 28.4L20.6 12.4", w: 3 },
  { d: "M11.4 11.2L21.6 11.4L21.4 21.4", w: 3 },
]);

/** The day has come, and it rings. */
export const OVERDUE = draw("overdue", [
  { d: "M13.6 38.4L9.6 44M34.4 38.2L38.8 43.8", w: 2.8 },
  { d: "M6.8 17.8Q4.4 11.4 9.6 8.4Q14.8 6 18.4 10.6Z", fill: "danger" },
  { d: "M29.8 10.4Q33.6 5.8 38.8 8.4Q43.6 11.4 41 17.6Z", fill: "danger" },
  { d: ring(24, 25.8, 15.2, 15, -2.2, 0.3), fill: "paper", w: 2.4 },
  { d: "M24 17L24.2 26L30.8 29.8", w: 2.8 },
  { d: "M24 7.6L24 3.4M3.4 25.4L4.4 20.8M44.6 25L43.4 20.6", w: 2 },
]);

/** Nothing in the way any more. */
export const CLEAR_ROAD = draw("clear-road", [
  { d: "M3.2 28.6Q12.6 20.6 22.6 22.4Q34.6 18.8 44.8 26.4L44.6 44L3.4 44.2Z", fill: "moss" },
  { d: "M9.4 44L20.4 22.6L27.2 22.4L38.6 43.8Z", fill: "paper" },
  { d: "M23.9 41.4L23.9 37M23.8 32.8L23.8 29.8M23.8 26.8L23.8 25", tone: "sub", w: 2.2 },
  { d: "M31.6 22L31.2 4", w: 2.6 },
  { d: "M31.4 4.8Q37 7 43.4 8.4Q37.4 11.4 31.6 13.8Z", fill: "success" },
]);

/** Inside the team. */
export const INSIDE = draw("inside", [
  { d: "M9 21.8L9.4 43.4L39 43L39 21.4", fill: "paper" },
  { d: "M4 24L24 5.4L44 23.6L39 23.8L24 10.4L9 24.2Z", fill: "accent" },
  { d: "M19.4 43.2L19.6 29.6L28.8 29.4L29 43Z", fill: "wood" },
]);

/** Outside it: over the fence. */
export const OUTSIDE = draw("outside", [
  { d: "M4 23.4L44 22.6L44 27L4 27.8ZM4 34.8L44 34L44 38.4L4 39.2Z", fill: "wood", w: 1.8 },
  { d: "M8 44L7.8 15.6L11.6 10L15.6 15.4L15.8 43.8Z", fill: "wood" },
  { d: "M20.2 43.8L20 15.4L23.9 9.8L27.8 15.2L28 43.6Z", fill: "wood" },
  { d: "M32.4 43.6L32.2 15.2L36.1 9.6L40 15L40.2 43.4Z", fill: "wood" },
]);
