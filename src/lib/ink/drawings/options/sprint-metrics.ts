import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** Sprint Metrics: what is worth checking, and what each of its averages counts. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const ASKED = "M20.4 23.4Q20.6 19 24.6 19Q29.4 19.2 28.8 23.4Q28.2 26.2 24.8 27.6L24.6 31";

/** A sprint without its completed points: an estimating card nobody turned a number on. */
const POINTS_ASKED = draw("points-asked", [
  { d: "M17.6 6.4L41 3.4L45.2 39L38.4 40", fill: "sub", w: 1.8 },
  { d: "M8.4 7L37.6 6.2L38.4 43.8L9 44.4Z", fill: "paper" },
  { d: "M13 11.4L17.2 11.2M29.6 40L33.8 39.8", tone: "accent2", w: 2.8 },
  { d: ASKED, w: 2.8 },
  { d: "M24.4 35L24.6 35.4", w: 3.6 },
]);

/** A sprint without real dates: a calendar leaf with no day on it. */
const DATES_ASKED = draw("dates-asked", [
  { d: "M5.2 9L42.6 8.2L43.2 43.4Q36.6 42 30.4 43.8T16.6 43.6T5 43.8Z", fill: "paper" },
  { d: "M5.2 9L42.6 8.2L42.8 16.4L5.2 17Z", fill: "warning", w: 1.8 },
  { d: "M14.6 4.4L14.8 12M33 4L33.2 11.6", w: 3 },
  { d: ASKED, w: 2.8 },
  { d: "M24.4 35.4L24.6 35.8", w: 3.6 },
]);

/** A sprint made from older data: a box from the move, not unpacked yet. */
const MOVING_BOX = draw("moving-box", [
  { d: "M13.8 21L14.6 4.8L34 6L33.2 21Z", fill: "paper", w: 1.9 },
  { d: "M18.8 10.4L29.4 11M18.6 15L26 15.4", tone: "sub", w: 1.7 },
  { d: "M5.4 19.2L43 18.4L42.2 43.2L6.2 44Z", fill: "wood" },
  { d: "M5.4 19.2L2.6 26M43 18.4L45.8 25", w: 2 },
  { d: "M15 26.6L33.4 26L33.2 36.4L15.2 36.8Z", fill: "paper", w: 1.8 },
  { d: "M19 31.6L29.4 31.2", tone: "sub", w: 1.7 },
]);

/** What each nudge asks for, by its kind. */
export const NUDGE_ART = {
  "no-points": POINTS_ASKED,
  "synthetic-dates": DATES_ASKED,
  migrated: MOVING_BOX,
} as const;

/** The retro's actions that got done: a note from the board, ticked. */
export const NOTE_TICKED = draw("note-ticked", [
  { d: "M5.6 7.4L40.4 5.2L42.4 31.6L32.4 42.6L7.8 43.8Z", fill: "accent3" },
  { d: "M42.4 31.6L31.4 32.6L32.4 42.6Z", fill: "paper", w: 1.8 },
  { d: "M13.6 23.4Q17.8 26 20.4 31.4Q25 20.4 33.6 14.4", w: 3.2 },
]);

/** Work that moved on: a story leaving one sprint for the next. */
export const CARRIED_ON = draw("carried-on", [
  { d: "M22.4 13L45 12.2L45.4 43.2L22.6 43.8Z", fill: "paper" },
  { d: "M22.4 13L45 12.2L45.1 19.4L22.4 20Z", fill: "accent2", w: 1.8 },
  { d: "M28.6 9.4L28.8 15.6M38.8 9L39 15.2", w: 2.6 },
  { d: "M3 25L24.4 24.2L24.8 38.2L3.2 38.8Z", fill: "warning" },
  { d: "M7.4 29.8L18.6 29.4M7.4 34L15 33.8", tone: "sub", w: 1.7 },
  { d: "M5.6 17.4Q9 9 17.2 7.8M12.4 4L18 7.6L13.8 12.6", w: 2.4 },
]);

/** Scope that came and went during the sprint: in and out of the tray. */
export const SCOPE_MOVED = draw("scope-moved", [
  { d: "M4.6 28.4L14 28.2L17 34L31.6 33.6L34.4 27.8L43.8 27.4L43 43.4L5.4 44Z", fill: "accent" },
  { d: "M14.8 4L14.6 21.6M8.6 15.8L14.6 22.4L20.4 15.4", tone: "success", w: 3 },
  { d: "M33.6 22L33.8 4.8M27.6 11L33.8 4.2L39.8 10.6", tone: "danger", w: 3 },
]);
