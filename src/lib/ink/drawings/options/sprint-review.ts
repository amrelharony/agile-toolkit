import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The review: what stakeholders say by its kind, the room as one, and the points beside it. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const BALLOON =
  "M4 9.2Q4 4.2 9.2 4L38.6 3.4Q43.9 3.6 44.2 8.6L44.4 29.4Q44.2 34.2 39.2 34.4L23 34.8L11.8 44.6L13 35L9.4 35Q4.2 34.8 4.1 30Z";

/** It works for them as it is. */
export const SAID_GOOD = draw("said-good", [
  { d: BALLOON, fill: "success" },
  { d: "M12.6 17.8L18 17.6L18.2 29.4L12.8 29.6Z", fill: "accent2", w: 2 },
  {
    d: "M18.2 18.4Q22.8 15 23 8.8Q27.8 7.4 28.4 12.4L27.6 16.4L34 16.4Q36.6 17.4 35 20.2Q36.2 22.4 34.4 24.2Q34.8 26.8 32.6 27.4Q32 29.8 29.2 29.8L18.4 29.2Z",
    fill: "paper",
    w: 2,
  },
]);

/** A problem or a risk they see. */
export const SAID_WORRY = draw("said-worry", [
  { d: BALLOON, fill: "danger" },
  { d: "M24.4 9.8L24 20.8", w: 5 },
  { d: dot(23.8, 28.6), w: 5.4 },
]);

/** Something they would add or change: a pencil at work. */
export const SAID_ADD = draw("said-add", [
  { d: BALLOON, fill: "warning" },
  { d: "M30.4 7.4L36.6 13.4L23 27.4L16.6 21.4Z", fill: "accent2", w: 2 },
  { d: "M16.6 21.4L23 27.4L13.2 30Z", fill: "paper", w: 2 },
  { d: "M27 11L33.2 17", w: 1.8 },
  { d: "M26 29.6L35.4 29.2", w: 2.4 },
]);

/** Posts out of a feedback room: nobody's name, so the room itself. */
export const THE_ROOM = draw("the-room", [
  { d: "M3.2 39.4Q3.6 28.2 12 27.8Q20.2 28.2 20.6 39.2Z", fill: "accent2" },
  { d: ring(12, 20, 5.8, 5.8, -2.2, 0.3), fill: "accent2" },
  { d: "M27.6 39.2Q28 28.2 36.2 27.8Q44.4 28.2 44.8 39.2Z", fill: "accent3" },
  { d: ring(36, 20, 5.8, 5.8, -2, 0.3), fill: "accent3" },
  { d: "M12.6 44Q13 26 24.2 25.6Q35.2 26 35.6 43.8Z", fill: "accent" },
  { d: ring(24, 14.6, 7.2, 7.2, -2.2, 0.3), fill: "accent" },
]);

/** Committed: the sprint's slip of work, signed. */
export const SIGNED = draw("review-signed", [
  { d: "M15 6.4L40 5.2L41.4 33.4L16.6 34.8Z", fill: "accent" },
  { d: "M7 12L32 11.2L33.4 42.6L8.2 43.6Z", fill: "paper" },
  { d: "M12.8 19L26.4 18.4M13 24.6L22.2 24.2", tone: "sub", w: 1.9 },
  {
    d: "M12.8 37Q15.6 30.2 17.2 34.4Q18 38.2 20.6 34.4Q22.4 32.4 23.6 35.6Q25.4 37.2 28.8 34",
    w: 2,
  },
]);

/** Completed: the same slip, ticked off. */
export const TICKED_OFF = draw("review-ticked-off", [
  { d: "M15 7.6L40 6.4L41.4 33.8L16.6 35.2Z", fill: "success" },
  { d: "M7 13.4L32 12.6L33.4 42.8L8.2 43.8Z", fill: "paper" },
  { d: "M11.8 27.2Q16 30.4 18.6 36.8Q24.6 20.2 38.6 9.2", tone: "success", w: 4 },
]);

export const SAID = {
  positive: SAID_GOOD,
  concern: SAID_WORRY,
  suggestion: SAID_ADD,
} as const;
