import { disc, dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/**
 * Giving feedback and asking for it: the three models, the two things a note
 * can be about, and the two people a round can be about.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** When it was, what was seen, and the rings it made. */
export const SBI = draw("feedback-sbi", [
  { d: ring(12, 12, 8.6, 8.6, -2.2, 0.3), fill: "paper" },
  { d: "M12 6.8L12.2 12.2L16 14.2", w: 2.2 },
  { d: "M24.6 20Q33.4 10.8 44.4 19.4Q35 29.4 24.6 20Z", fill: "paper" },
  { d: disc(34.4, 19.8, 3.4), fill: "accent", w: 2 },
  { d: ring(21, 37.8, 17.4, 6.6, -2, 0.2), fill: "info", w: 2 },
  { d: ring(21, 37.6, 9.8, 3.5, -1.4, 0.2), w: 1.8 },
  { d: dot(21, 37.4), w: 2.6 },
]);

/** A talk that is sat down for: two chairs, and what lies between them. */
export const COIN = draw("feedback-coin", [
  { d: ring(24, 13.4, 9.6, 9.6, -2.2, 0.3), fill: "warning" },
  { d: ring(24, 13.4, 5.6, 5.6, -1, 0.2), tone: "sub", w: 1.6 },
  { d: "M4 18.6L5.4 33L17.6 32.8L17.4 36.4L5.6 36.6Z", fill: "accent", w: 2.2 },
  { d: "M6.4 36.6L5.4 44.6M16.2 36.4L17 44.4", w: 2.4 },
  { d: "M44 18.4L42.6 32.8L30.4 33L30.6 36.6L42.4 36.4Z", fill: "accent", w: 2.2 },
  { d: "M41.6 36.4L42.6 44.4M31.8 36.6L31 44.6", w: 2.4 },
]);

/** Something written, wrapped before it is handed over. */
export const WRAP = draw("feedback-wrap", [
  { d: "M12.6 20.4L12.2 4L30.6 3.6L36 9L36.2 20Z", fill: "paper", w: 2.2 },
  { d: "M17 10.2L27.6 10M17 15.2L31.4 15", tone: "sub", w: 1.8 },
  { d: "M4 20.6L44 20L43.4 44L4.6 44.4Z", fill: "accent" },
  { d: "M20.8 20.4L27.2 20.3L27 44.1L21 44.2Z", fill: "danger", w: 2 },
  { d: "M4.4 29.4L43.6 29", w: 1.8 },
  {
    d: "M23.8 29.2Q15.4 21.6 13.4 27.4Q13 33.6 23.8 29.2Q33 21.4 34.8 27.2Q35 33.4 23.8 29.2Z",
    fill: "danger",
    w: 2,
  },
]);

/** Something that grows if it is looked after. */
export const KEEP = draw("feedback-keep", [
  { d: "M4 42.6Q23.6 28.4 44 42.4Z", fill: "wood" },
  { d: "M24 36Q23 26.4 24.4 18.8", w: 2.8 },
  { d: "M24.2 21Q21.4 7 6.2 8.2Q8.4 22.6 24.2 21Z", fill: "success" },
  { d: "M24.4 17.6Q27.6 3.8 42.4 5.6Q39.6 19.4 24.4 17.6Z", fill: "success" },
]);

/** Another way round the same stone. */
export const CHANGE = draw("feedback-change", [
  { d: "M14.6 43.6Q12.2 30.4 21.8 26.6Q32.8 25.4 34.4 43.2Z", fill: "sub" },
  { d: "M20.4 34.6L24 31.6M27.6 37.8L30 35.4", w: 1.8 },
  { d: "M4.4 42.8Q2.8 12.4 24 12.2Q40.4 12.6 41.6 31.4", tone: "accent", w: 3.4 },
  { d: "M35.4 28.6L41.8 36.6L46 27.6", tone: "accent", w: 3 },
]);

const PERSON = (x: number, y: number, r: number): string =>
  `M${x - r * 1.9} ${y + r * 4.2}Q${x - r * 1.7} ${y + r * 1.5} ${x} ${y + r * 1.4}Q${x + r * 1.7} ${y + r * 1.5} ${x + r * 1.9} ${y + r * 4.2}Z`;

/** What a team says to the person who leads it: from below, going up. */
export const UPWARD = draw("feedback-upward", [
  { d: PERSON(24, 8.6, 4.6), fill: "accent", w: 2.2 },
  { d: disc(24, 8.6, 4.7), fill: "paper", w: 2.2 },
  { d: PERSON(9.6, 33.4, 2.9), fill: "info", w: 2 },
  { d: disc(9.6, 32.6, 3.2), fill: "paper", w: 2 },
  { d: PERSON(38.4, 33.2, 2.9), fill: "info", w: 2 },
  { d: disc(38.4, 32.4, 3.2), fill: "paper", w: 2 },
  { d: "M24 44.4L24 32.6M19.4 37L24 31.8L28.6 37", w: 2.6 },
]);

/** One person, heard from every side. */
export const ALL_ROUND = draw("feedback-all-round", [
  { d: ring(24, 24, 17.4, 17.4, -1.4, -0.3), tone: "sub", w: 1.8 },
  { d: PERSON(24, 20, 3.2), fill: "accent", w: 2.2 },
  { d: disc(24, 18.6, 4), fill: "paper", w: 2.2 },
  { d: disc(24, 6.8, 4), fill: "info", w: 2 },
  { d: disc(41.2, 24, 4), fill: "info", w: 2 },
  { d: disc(24, 41.4, 4), fill: "info", w: 2 },
  { d: disc(6.8, 24, 4), fill: "info", w: 2 },
]);
