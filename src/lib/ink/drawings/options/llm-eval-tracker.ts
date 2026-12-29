import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The four figures over the eval log. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** An empty comparison sheet until there are two runs to compare. */
export const UNCHECKED = draw("eval-unchecked", [
  { d: "M8.4 6L39 5.2L40 42L8 43Z", fill: "paper" },
  { d: "M13 13L34 12.8M13 19L35 18.9M24 19L24.3 37" },
  { d: "M14 27L20 26.9M28 27L34 26.8M14 34L20 34.2M28 34L34 34.3", w: 1.7 },
]);

/** A test paper gone through: this one right, that one wrong. */
export const RUNS = draw("eval-runs", [
  { d: "M8.4 7.4L39 6.6L39.8 43.4L9 44Z", fill: "paper" },
  { d: "M17.4 4L30 3.6L30.4 10.6L17.8 11Z", fill: "wood" },
  { d: "M14 20L16.8 23L21.8 16.4M14.4 35.4L17.2 38.2L22.2 31.8", tone: "success", w: 2.8 },
  { d: "M14.6 25.4L20.6 30.4M20.8 25L14.6 30.8", tone: "danger", w: 2.5 },
  { d: "M26.6 20.2L34.4 19.9M26.8 27.9L34.6 27.6M27 35.6L33.4 35.4", tone: "sub", w: 2 },
]);

/** The cases a model is tested on, in a box. */
export const DATASETS = draw("eval-datasets", [
  { d: "M12.6 22.4L11.4 7L34.6 5.4L36 22Z", fill: "paper" },
  { d: "M10.4 25L9.6 12L35.4 11L36.8 25Z", fill: "accent2" },
  { d: "M16 17.6L29.4 17.1", w: 2 },
  { d: "M4.6 21.8L18 21.4L20 25L43.4 24.4L41.6 43.4L6.6 44Z", fill: "warning" },
  { d: "M18.4 33.6L30 33.3", w: 2.4 },
]);

/** How near the middle the latest run came. */
export const SCORE = draw("eval-score", [
  { d: ring(21.4, 26, 17.6, 17.4, -2.2, 0.3), fill: "paper" },
  { d: ring(21.4, 26, 11.4, 11.2, -1.6, 0.3), fill: "danger" },
  { d: ring(21.4, 26, 5, 5, -2, 0.3), fill: "paper", w: 2 },
  { d: "M21.8 25.8L37.8 10.4", w: 2.6 },
  { d: "M36.4 11.8L36.2 5.8L41 3.2L41.4 7.6L45 8.4L42 13L36.4 11.8Z", fill: "accent" },
]);

/** The scores of one version going down the stairs. */
export const SLIPPED = draw("eval-slipped", [
  { d: "M4 12.6L15.4 12.2L15.8 22.4L26.4 22L26.8 32.4L37 32", w: 2.6 },
  { d: "M4 12.6L15.4 12.2L15.8 22.4L26.4 22L26.8 32.4L37 32L37.4 43.6L4.4 44Z", fill: "danger" },
  { d: "M23.6 6.6Q35.4 8.4 41.2 21.8M33.8 17.6L41.6 23L44.6 14.2", w: 2.8 },
]);

/** Nothing has slipped. */
export const HOLDS = draw("eval-holds", [
  { d: "M5.4 24.4L25 24M25 24L5.6 24.4", w: 1.8 },
  { d: ring(24, 24, 19.4, 19.2, -2.2, 0.3), fill: "success" },
  { d: "M14.4 24.8L21.4 32L34.4 15.8", w: 4 },
]);
