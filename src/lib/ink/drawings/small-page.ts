import { dot } from "../pen";
import { OPTION_PEN, type InkDrawing } from "../types";

/**
 * A page of the toolkit in small: its bar, a heading, two cards and a button. The
 * theme picker draws it once in each theme's own colours.
 */
export const SMALL_PAGE: InkDrawing = {
  name: "small-page",
  viewBox: "0 0 72 48",
  pen: OPTION_PEN,
  strokes: [
    { d: "M4 4.4Q36 3.4 68 4.2L67.6 43.8Q36 44.8 4.2 43.8Z", fill: "paper" },
    { d: "M4.2 11.4Q36 10.8 67.8 11.2", w: 1.8 },
    { d: `${dot(8.6, 7.8)}${dot(13, 7.8)}${dot(17.4, 7.7)}`, tone: "sub", w: 2.6 },
    { d: "M11 18.4L31 18", w: 3.2 },
    { d: "M11 23.4L41 23", tone: "sub", w: 1.6 },
    { d: "M11 28.4L25.4 28L25.8 38.4L11.2 38.8Z", fill: "accent2", w: 1.8 },
    { d: "M30.6 28.2L45 28L45.2 38.6L30.8 38.6Z", fill: "warning", w: 1.8 },
    { d: "M50.6 33.4L62 33L62.2 38.4L50.8 38.8Z", tone: "accent", fill: "accent", w: 1.8 },
  ],
};
