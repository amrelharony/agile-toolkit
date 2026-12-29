import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** What each of a sprint's figures counts, by the figure's id. */

/** Committed: the cards, signed. */
export const COMMITTED = draw("sprint-committed", [
  { d: "M14.4 7.2L39.4 4.8L41.8 32.8L16.8 35Z", fill: "accent" },
  { d: "M6.6 12.6L32.4 11.6L33.6 42.4L7.8 43.4Z", fill: "paper" },
  { d: "M12.4 19.8L26.6 19.2M12.6 25.6L22.8 25.2", tone: "sub", w: 1.9 },
  {
    d: "M12.6 36.6Q15.8 30 17 34.2Q17.6 38.4 20.4 34.6Q22 32.6 23.2 35.4Q25.2 37.4 28.6 34.4",
    w: 2,
  },
]);

/** Scope: one more slip joins the box, or leaves it. */
export const SCOPE = draw("sprint-scope", [
  { d: "M13 5.6L28.8 4L30.6 19.8L14.8 21.4Z", fill: "accent2" },
  { d: "M17.8 10.4L25.4 9.6M18.2 14.8L23.4 14.2", w: 1.8 },
  { d: "M4.4 27.2L43.2 26.4L38.2 43.2L9.6 43.8Z", fill: "wood" },
  { d: "M37.4 14.2L37.6 4.6M33.8 8L37.6 4.2L41.6 7.8M42.8 11.4L43 20.8", w: 2 },
  { d: "M39.2 17.4L43 21.2L46.4 17.2", w: 2 },
]);

/** Done: the pile with a tick across it. */
export const DONE = draw("sprint-done", [
  { d: "M13.6 9.4L38.6 7L41 33.8L16 36Z", fill: "success" },
  { d: "M6.4 14.6L32 13.6L33.2 42.2L7.6 43.2Z", fill: "paper" },
  { d: "M11.4 27.6Q15.8 30.6 18.4 36.6Q24.8 20.4 38.4 9.6", tone: "success", w: 4 },
]);

/** Remaining: what is still in the tray. */
export const REMAINING = draw("sprint-remaining", [
  { d: "M18.6 5.4L36.4 7.4L34.6 28L17 27.4Z", fill: "accent" },
  { d: "M11.6 11L29.4 9.6L30.6 28.4L12.6 29Z", fill: "paper" },
  { d: "M16.4 16.2L24.8 15.6M16.8 21L22.4 20.6", tone: "sub", w: 1.8 },
  {
    d: "M4.4 25.8L13.8 25.6Q15.8 32.4 24 32.4Q32.2 32.4 34 25.2L43.6 25L43.8 42.6L4.8 43.4Z",
    fill: "wood",
  },
]);

/** Pace against the ideal line: how fast the feet go. */
export const PACE = draw("sprint-pace", [
  {
    d: "M6.2 15.8Q10.6 19.4 15.8 15.6L18.8 12.6Q22.4 21 30 25.4Q36.8 27.8 41.8 29.8Q44.8 31.6 44 36.2L5.6 36.6Q4 25.8 6.2 15.8Z",
    fill: "accent",
  },
  { d: "M4.8 36.6L44.6 36Q45 41.4 40.2 41.8L9.4 42.2Q5 41.8 4.8 36.6Z", fill: "paper" },
  { d: "M20.8 20.4L25.4 16.6M24.4 23.6L28.8 19.8M28.6 26L32.6 22.4", w: 1.9 },
  { d: "M30.4 7L43.4 6.4M35.6 13L45.2 12.6", tone: "sub", w: 1.8 },
]);

/** The projected finish. */
export const FINISH = draw("sprint-finish", [
  { d: "M10 6.4Q24.6 2.6 41.6 7L42 28.6Q25.6 24.6 11 28.6Z", fill: "paper" },
  {
    d: "M10 6.4Q15.4 5 20.6 4.7L20.9 11.8Q15.6 12.2 10.3 13.6ZM31.2 5.2Q36.4 5.8 41.6 7L41.7 14.2Q36.6 12.9 31.3 12.4Z",
    fill: "ink",
    w: 1.4,
  },
  {
    d: "M20.9 11.8Q26 11.6 31.3 12.4L31.4 19.4Q26.4 18.6 21.1 18.8ZM10.6 21.2Q15.8 19.6 21.1 18.8L21.4 26Q16 26.8 11 28.6Z",
    fill: "ink",
    w: 1.4,
  },
  { d: "M31.4 19.4Q36.8 20.2 41.9 21.6L42 28.6Q36.8 27.2 31.6 26.6Z", fill: "ink", w: 1.4 },
  { d: "M9.6 4L11.2 44", w: 2.8 },
  { d: "M4 44.6Q15 43 28.4 44.4", tone: "sub", w: 1.6 },
]);

/** The plan beside what the last sprints finished. */
export const AVERAGE = draw("sprint-average", [
  { d: "M6.6 43.4L6.9 27.4L15.2 27.2L15 43.4Z", fill: "info" },
  { d: "M19.6 43.4L19.8 15.4L28.2 15.2L28 43.4Z", fill: "info" },
  { d: "M32.8 43.4L33.1 21.2L41.4 21L41.2 43.4Z", fill: "info" },
  { d: "M2.6 24.6Q24 22.4 45.6 23.2", tone: "danger", w: 2.6 },
  { d: "M2.8 44L45.2 43.6", w: 2 },
]);

/** How the team rated its sprints. */
export const RATING = draw("sprint-rating", [
  {
    d: "M24.2 3.8L30.2 16.6L44.4 18L34 27.8L36.8 42L24.4 34.8L11.8 42.4L14.6 28L4 18.4L18.2 16.6Z",
    fill: "warning",
  },
  { d: "M20 21.6L20.2 23.8M28 21.4L28.2 23.6", w: 2.6 },
  { d: "M18.6 27.6Q24 32.4 29.8 27.2", w: 2 },
]);

/** The buffer for interrupts: what rains in stays off the sprint. */
export const INTERRUPTS = draw("sprint-interrupts", [
  {
    d: "M3.6 26Q6 7.2 24 6.8Q42 7.4 44.4 25.6Q40.6 21.8 37.4 25.6Q34.2 21.8 30.8 25.7Q27.6 21.8 24.2 25.8Q20.8 21.8 17.4 25.8Q14 22 10.6 26Q7 22.2 3.6 26Z",
    fill: "info",
  },
  { d: "M24.2 25.8L24.4 39.6Q24.2 44.2 19.8 43.8Q16.4 43.2 16.8 39.4M24 6.8L24 3.2", w: 2.6 },
  { d: "M6.4 2.8L5 7M14.8 1.8L13.6 5M36.6 2.6L35.2 6.4M44 7.4L42.8 11.4", tone: "sub", w: 2 },
  { d: "M31.4 34.6Q36.4 32.8 42.6 34.4", tone: "sub", w: 1.6 },
]);

/** Where a story goes that the sprint didn't finish. */

/** On into the next sprint. */
export const CARRY_NEXT = draw("carry-next", [
  { d: "M20.6 9.6L43.6 8.6L44.6 42L21.6 43Z", fill: "paper" },
  { d: "M20.6 9.6L43.6 8.6L43.9 17.8L20.9 18.8Z", fill: "accent" },
  { d: "M27 5.6L27.2 12.4M37.2 5.2L37.4 12", w: 2.4 },
  { d: "M2.8 22.4L14.8 21.4L16 36L4 37Z", fill: "warning" },
  { d: "M19 31.2Q26.6 26 35.8 30.6M31 25.6L36.4 30.8L30.4 34.4", w: 2.6 },
]);

/** Back into the backlog's tray. */
export const CARRY_BACKLOG = draw("carry-backlog", [
  { d: "M15.8 4L31.6 3L32.6 16.6L16.8 17.6Z", fill: "warning" },
  { d: "M20.4 8.4L27.4 8M20.8 12.6L25.4 12.2", w: 1.8 },
  { d: "M24.2 20.4L24.4 30M19.8 25.8L24.4 30.4L28.8 25.6", w: 2.6 },
  {
    d: "M4.2 28L12.8 27.8L15.8 35.8L32.8 35.6L35.4 27.6L44 27.4L43.8 43.6L4.6 44Z",
    fill: "wood",
  },
]);

/** Left where it is. */
export const CARRY_STAY = draw("carry-stay", [
  { d: "M8 11.4L39 9.8L40.6 41.6L9.6 43.2Z", fill: "paper" },
  { d: "M15.8 24L33.6 23.2M16.2 30.4L29 29.8M16.6 36.4L24.6 36", tone: "sub", w: 1.9 },
  { d: "M24.2 14L24.6 19.4", w: 2.2 },
  { d: ring(24, 9, 5, 5, -2.2, 0.3), fill: "danger" },
]);

/** A day nobody works: a calendar leaf with the sun on it. */
export const DAY_OFF = draw("day-off", [
  { d: "M5.2 9L42.6 8.2L43.2 43.4Q36.6 42 30.4 43.8T16.6 43.6T5 43.8Z", fill: "paper" },
  { d: "M5.2 9L42.6 8.2L42.8 16.4L5.2 17Z", fill: "wood", w: 1.8 },
  { d: "M14.6 4.4L14.8 12M33 4L33.2 11.6", w: 3 },
  { d: ring(24, 30, 5.4, 5.4), fill: "warning", w: 2 },
  {
    d: "M24 20.4L24 22M33.6 30L32 30M16 30L14.4 30M30.8 23.4L29.6 24.6M18.4 24.6L17.2 23.4",
    w: 2.2,
  },
]);
