import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** What a reader's figures count on /comics: stories, time and colleagues. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes,
});

/** Two comics, the top one's page ruled in panels. */
export const COMICS_READ = draw("comics-read", [
  {
    d: "M17.6 5.4L43.2 8.2L39.4 41L33 40.4",
    fillD: "M17.6 5.4L43.2 8.2L39.4 41L13 38Z",
    fill: "accent2",
  },
  { d: "M4.8 9.6L33.8 7.4L36 41.6L6.8 43.4Z", fill: "paper" },
  { d: "M9.8 14.2L29.4 12.8L30 23.4L10.4 24.6Z", fill: "accent3", w: 2.2 },
  { d: "M10.8 28.8L18.8 28.2L19.4 38L11.4 38.6Z", w: 2.2 },
  { d: "M23 28L30.4 27.4L31 37.2L23.6 37.8Z", fill: "accent", w: 2.2 },
]);

/** A clock on the wall. */
export const TIME_READING = draw("time-reading", [
  { d: ring(24, 24.4, 19.6, 19.4, -2.2, 0.25), fill: "accent3" },
  { d: ring(24, 24.4, 14.4, 14.2, -1.2, 0.2), fill: "paper", w: 2 },
  { d: "M24 13.4L24.1 15.4M35 24.4L33 24.5M24 35.4L24 33.4M13 24.4L15 24.4", w: 2 },
  { d: "M17.4 18.6L24 24.8L31.4 19.4", w: 2.8 },
]);

/** The badge everybody in the office wears, with nobody's face on it. */
export const CAST_MET = draw("cast-met", [
  { d: "M10.6 3.4Q14.8 12 23.4 15.4M37.4 3.2Q33.4 12 25 15.4", tone: "accent", w: 3.2 },
  { d: "M9.4 16.4L38.2 15.4L39.4 43.4L10 44.4Z", fill: "paper" },
  { d: "M20.8 19.6L27.6 19.4", w: 2.4 },
  { d: ring(24.4, 27, 4.2, 4.3, -2, 0.25), fill: "accent3", w: 2.2 },
  { d: "M16 40.4Q16.6 33.6 24.6 33.4Q32.4 33.4 33.2 39.8Z", fill: "accent2", w: 2.2 },
]);
