import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const ball = (x: number, y: number, r: number): string => `${ring(x, y, r, r, 0, 0)}Z`;

/** What each figure says about how long work took. */

/** The point where long and short balance. */
export const AVERAGE = draw("cycle-average", [
  { d: "M24 29.4L32.6 43.6L15.6 43.8Z", fill: "moss" },
  { d: "M3.4 26.4L44.6 25.4L44.8 29.6L3.6 30.4Z", fill: "wood" },
  { d: "M5.6 14.6L16.8 14.2L17 25.8L5.8 26.2Z", fill: "info" },
  { d: "M33.4 13.8L42.2 13.6L42.4 25.2L33.6 25.4Z", fill: "info" },
  { d: "M34.8 5.4L41 5.2L41.2 13.4L35 13.6Z", fill: "info" },
  { d: "M8.6 43.8L39.4 43.6" },
]);

/** The one in the middle, with the rest in order of size. */
export const MEDIAN = draw("cycle-median", [
  { d: "M4 33.6L10 33.4L10.2 43.6L4.2 43.8Z", fill: "paper" },
  { d: "M12.6 28.6L18.6 28.4L18.8 43.6L12.8 43.8Z", fill: "paper" },
  { d: "M21 22.8L27.2 22.6L27.4 43.6L21.2 43.8Z", fill: "moss" },
  { d: "M29.8 17L35.8 16.8L36 43.6L30 43.8Z", fill: "paper" },
  { d: "M38.2 9.8L44.2 9.6L44.4 43.6L38.4 43.8Z", fill: "paper" },
  { d: "M24.2 5.2L24 16.6M19.8 12.4L24 17.4L28.4 12.2", w: 2.8 },
]);

/** Most of them are in before the flag. */
export const MOST = draw("cycle-most", [
  { d: "M33.4 43.4L33 5", w: 2.8 },
  { d: "M33.2 5.8Q24.8 4.4 15.4 8L19.8 11.8L15.8 16.2Q25 14 33.2 17.4Z", fill: "danger" },
  { d: ball(7.6, 39, 4.4), fill: "moss" },
  { d: ball(17, 39, 4.4), fill: "moss" },
  { d: ball(26.4, 39, 4.4), fill: "moss" },
  { d: ball(12.2, 30.8, 4.4), fill: "moss" },
  { d: ball(21.6, 30.8, 4.4), fill: "moss" },
  { d: ball(40.6, 39, 4.4), fill: "warning" },
  { d: "M3 44L45 43.8", w: 2.4 },
]);

/** How far apart the short and the long ones are. */
export const SPREAD = draw("cycle-spread", [
  { d: "M4.4 6.6L18.6 6.2L18.8 13.6L4.6 14Z", fill: "info" },
  { d: "M4.4 17.4L29.8 17L30 24.4L4.6 24.8Z", fill: "info" },
  { d: "M4.4 28.2L43.4 27.6L43.6 35L4.6 35.6Z", fill: "info" },
  { d: "M19.4 41.6L43 41.2M23.6 38L19 41.8L23.8 45M38.8 37.8L43.6 41.2L39 44.8", w: 2.4 },
]);

/** Time the work was worked on, and time it lay there. */

export const PENCIL = draw("cycle-pencil", [
  { d: "M33.6 4.8L43.2 14L18.4 38.8L4.8 43.2L9 29.4Z", fill: "warning" },
  { d: "M28.4 10L38 19.4", w: 2.4 },
  { d: "M9 29.4L18.4 38.8", w: 2.2 },
  { d: "M7.2 36.4L11.8 41L4.8 43.2Z", fill: "ink", w: 1.6 },
]);

export const HOURGLASS = draw("cycle-hourglass", [
  {
    d: "M12 8.6Q12.2 17.6 22 23.8Q12.4 30.2 12 39.4L36 39.2Q35.8 30 26 23.8Q36 17.6 36 8.4Z",
    fill: "paper",
  },
  { d: "M16.4 16.2L31.8 16Q28.8 20.4 24 23Q19 20.4 16.4 16.2Z", fill: "wood", w: 1.4 },
  { d: "M14 38.8Q16 32.6 24 31.4Q32.2 32.6 34.2 38.6Z", fill: "wood", w: 1.4 },
  { d: "M24 23.6L24 31", w: 1.8 },
  { d: "M8.4 4.4L39.4 4L39.6 9L8.6 9.2Z", fill: "wood" },
  { d: "M8.4 39.2L39.4 38.8L39.6 43.8L8.6 44Z", fill: "wood" },
]);
