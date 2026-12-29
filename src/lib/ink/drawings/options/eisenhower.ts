import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The four panes of the Eisenhower matrix: what happens to a task that lands there. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Do: the alarm is ringing now. */
export const RINGING_ALARM = draw("ringing-alarm", [
  { d: "M13.6 37.4L9.4 44M34.4 37.2L38.8 43.8", w: 3 },
  { d: "M8.8 17.4Q6.4 8 14.6 7Q18.8 7.2 20.2 11Z", fill: "warning" },
  { d: "M39 17Q41.4 7.8 33.2 6.8Q29 7 27.8 10.8Z", fill: "warning" },
  { d: ring(24, 26, 15.4, 15.2, -2.3, 0.3), fill: "danger" },
  { d: ring(24, 26, 10.6, 10.4, -2, 0.3), fill: "paper", w: 1.9 },
  { d: "M24 19.4L24.2 26.4L29.4 29.2", w: 2.4 },
  { d: "M3.4 15L6 16.2M3 22.4L5.8 22.2M44.6 14.6L42 16M45 22L42.2 22", tone: "sub", w: 1.7 },
]);

/** Schedule: a day of its own, ringed on the calendar. */
export const RINGED_DAY = draw("ringed-day", [
  { d: "M5.8 10.2L42 9.6L42.6 43.4L5.4 44Z", fill: "paper" },
  { d: "M5.8 10.2L42 9.6L42.2 19.4L5.6 19.8Z", fill: "accent" },
  { d: "M14.4 5.6L14.6 14M33.4 5.2L33.6 13.8", w: 2.8 },
  {
    d: `${dot(12.4, 26.4)}${dot(20, 26.2)}${dot(27.8, 26.2)}${dot(35.6, 26)}${dot(12.4, 36.8)}${dot(35.8, 36.6)}`,
    tone: "sub",
    w: 3.2,
  },
  { d: ring(24, 35.4, 7.4, 6, -2.4, 0.7, -6), tone: "danger", w: 2.4 },
  { d: dot(23.8, 35.6), w: 4 },
]);

/** Delegate: one person passes the card to another. */
export const CARD_PASSED_ON = draw("card-passed-on", [
  { d: "M3.4 44.2Q3.4 33.4 11.6 33Q19.8 33.2 20.2 44Z", fill: "accent2" },
  { d: ring(11.6, 26, 5.8, 5.8, -2.2, 0.3), fill: "paper" },
  { d: "M27.8 44Q28.2 33.2 36.4 33Q44.6 33.4 44.8 44.2Z", fill: "warning" },
  { d: ring(36.4, 26, 5.8, 5.8, -2.2, 0.3), fill: "paper" },
  { d: "M16.8 6.4L29.8 4.4L31.4 15.6L18.4 17.6Z", fill: "paper" },
  { d: "M20.6 9.4L27 8.4M21.2 12.8L25.4 12.2", tone: "sub", w: 1.6 },
  { d: "M9.4 16.4Q9.4 11 13.6 9.4", tone: "sub", w: 1.8 },
  { d: "M34.2 8.4Q38.8 9.6 38.8 15.4M35 13L38.9 16.6L42.2 12.4", w: 2 },
]);

/** Delete: crumpled up and dropped. */
export const PAPER_IN_BIN = draw("paper-in-bin", [
  { d: "M10 20.4L38.2 20L35 44.2L13.4 44.6Z", fill: "sub" },
  { d: "M6.8 20.4Q24 18 41.4 20", w: 3 },
  { d: "M18 25.8L19.4 39.6M24.2 25.8L24.2 39.6M30.4 25.6L29.2 39.4", w: 1.9 },
  { d: "M20 6L26.6 3.6L32 7.6L30.2 14L22.8 14.6L18 10.8Z", fill: "paper" },
  { d: "M23 7.6L26 10L24.6 12.6M29 7.8L26 10", w: 1.4 },
  { d: "M14.8 15.4L13 12M35.2 14.4L37 10.8", tone: "sub", w: 1.7 },
]);
