/** The five sections of a model card. */

import { disc, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** What it is for: an arrow in the middle of its target. */
export const USE = draw("model-card-use", [
  { d: ring(20.6, 27.4, 16.6, 16.4, -2.2, 0.3), fill: "paper" },
  { d: ring(20.6, 27.4, 9.6, 9.4, -1.6, 0.3), fill: "accent" },
  { d: disc(20.6, 27.4, 2), fill: "ink", w: 1.6 },
  { d: "M20.8 27.2L38.4 9.6", w: 2.6 },
  { d: "M36.6 11.4L36.2 6.4L41 3L41.6 6.8L45 7.4L41.6 12Z", fill: "warning", w: 2 },
]);

/** What it has read. */
export const TRAINING = draw("model-card-training", [
  { d: "M5.4 8.4L15.6 7.8L16.4 42L6.2 42.6Z", fill: "accent2" },
  { d: "M16 13L26 12.4L26.6 42L16.6 42.4Z", fill: "warning" },
  { d: "M28 14.6L37 11.6L44.6 38.8L35.4 41.8Z", fill: "danger" },
  { d: "M5.8 15L15.8 14.5M6.2 35.4L16.2 34.9M16.3 19.6L26.2 19M30 21.6L38.8 18.6", w: 1.9 },
]);

/** How it measured up. */
export const EVALUATION = draw("model-card-evaluation", [
  { d: "M4 33.4L33 4L44 14.8L15 44Z", fill: "wood" },
  {
    d: "M9 28.4L13.8 33.2M14 23.3L17 26.3M19 18.2L23.8 23M24 13.2L27 16.2M29 8.1L33.8 12.9",
    w: 2.1,
  },
]);

/** Where not to trust it. */
export const LIMITS = draw("model-card-limits", [
  {
    d: "M24 5Q26 5 27.2 7.2L43.6 38Q44.8 42 41 42.4L7 42.8Q3.2 42.4 4.6 38.4L20.8 7.4Q22 5 24 5Z",
    fill: "warning",
  },
  { d: "M23.8 17L24.2 29", w: 3.4 },
  { d: disc(24.3, 35.4, 1.3), fill: "ink", w: 1.8 },
]);

/** What anyone may do with it: a seal and its ribbons. */
export const LICENCE = draw("model-card-licence", [
  { d: "M16 28L11.6 43.6L18.4 40.6L22.6 45L25 31Z", fill: "danger" },
  { d: "M32 28L36.6 43.4L29.8 40.6L25.6 45L23 31Z", fill: "danger" },
  {
    d: "M24 3.6L28.2 5.8L33 5.6L35 10L39 12.8L38 17.6L39 22.4L35 25.2L33 29.6L28.2 29.4L24 31.6L19.8 29.4L15 29.6L13 25.2L9 22.4L10 17.6L9 12.8L13 10L15 5.6L19.8 5.8Z",
    fill: "warning",
  },
  { d: "M17.6 17.8L22.4 22.4L31 12.8", w: 3 },
]);
