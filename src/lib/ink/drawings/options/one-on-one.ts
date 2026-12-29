import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* ---- Where a point on the agenda stands ---- */

/** Still pinned up: not talked about yet. */
export const NOTE_PINNED = draw("one-on-one-open", [
  { d: "M6.4 9.6L41 8.4L42 33.4L32.4 42.6L7.4 43.4Z", fill: "warning" },
  { d: "M42 33.4L32.8 33.8L32.4 42.6Z", fill: "paper", w: 2 },
  { d: "M13.4 23L34 22.4M13.6 30.4L25.6 30.2", w: 2.6 },
  { d: ring(24, 9.6, 5, 5, -2, 0.3), fill: "danger", w: 2.2 },
]);

export const TALKED_OVER = draw("one-on-one-discussed", [
  {
    d: "M4.6 8.4Q4.4 5 8 4.8L27 4.4Q30.4 4.4 30.6 7.8L30.8 18.6Q30.8 21.8 27.4 22L15.4 22.2L8.6 28.2L9.6 22.4Q5 22.2 4.8 19Z",
    fill: "success",
  },
  {
    d: "M17.4 29.4Q17.2 26.2 20.6 26L40 25.6Q43.4 25.6 43.6 29L43.8 36.6Q43.8 40 40.4 40.2L38.6 40.3L39.8 45.4L32.6 40.5L20.8 40.8Q17.6 40.8 17.5 37.6Z",
    fill: "paper",
  },
  { d: `${dot(24.8, 33.4)}${dot(30.6, 33.3)}${dot(36.4, 33.2)}`, w: 3.4 },
]);

/** Somebody has to do something. */
export const HAND_POINTS = draw("one-on-one-action", [
  { d: "M3.4 19.4L11.4 18.4L12.8 37L4.8 37.8Z", fill: "accent" },
  {
    d: "M11.6 20.2Q17 14.4 23.4 15L40.6 14.8Q44.6 15 44.6 18.6Q44.6 22 40.8 22.2L28.8 22.6Q32.8 23.6 32.2 27Q31.8 29 29.8 29.2Q32 31 30.6 33.6Q29.6 35 27.8 34.8Q28 38.2 24.4 38.6L18 38.8Q14.2 38.4 12.6 35.6Z",
    fill: "paper",
  },
  { d: "M22 23L28.8 22.6M22.6 29.4L29.6 29.2M22 34.9L27.6 34.8", w: 1.9 },
]);

export const NOTE_TICKED = draw("one-on-one-done", [
  { d: "M8.6 6.4L36.4 5.6L37.4 42.6L9.2 43.4Z", fill: "paper" },
  { d: "M15 13.6L30.4 13.2M15 20L24 19.8", tone: "sub", w: 2.4 },
  { d: "M15.4 28Q19.8 31 22.8 36.4Q29 23 42 13.4", tone: "success", w: 4.6 },
]);

/* ---- The meeting itself ---- */

export const TABLE_FOR_TWO = draw("one-on-one-table", [
  { d: "M22.2 30.6L21.4 42.4M26 30.6L26.8 42.2M13.6 43.8Q24 41 34.6 43.4", w: 2.6 },
  { d: ring(24, 26, 20.6, 6, -2.2, 0.3), fill: "wood" },
  { d: "M12 15Q8 15 8.4 18Q9 20.4 12.6 19.6M36 14.8Q40 14.8 39.6 17.8Q39 20.2 35.4 19.4", w: 2 },
  { d: "M11.8 12.8L20.2 12.6L19.4 23Q16 24.6 12.8 23.2Z", fill: "accent" },
  { d: "M27.8 12.6L36.2 12.8L35.2 23.2Q32 24.6 28.6 23Z", fill: "paper" },
  { d: "M15.4 9Q13.8 7 15.8 4.6M32.4 9Q30.8 7 32.8 4.6", tone: "sub", w: 2 },
]);
