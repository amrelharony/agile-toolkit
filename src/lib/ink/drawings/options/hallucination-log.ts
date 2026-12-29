import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/**
 * The hallucination log: a plate for each severity, worse from one to the next,
 * the same plate mended or kept with its chip once an incident is closed, and
 * the balloons of its counts.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const PLATE = ring(24, 24, 19.6, 19.4, -2.4, 0.3);
const WELL: InkStroke = { d: ring(24, 24.2, 11.4, 11.2, 2.6, 0.1), tone: "sub", w: 1.5 };

/** Low: a hairline from the rim. */
export const HAIRLINE = draw("plate-hairline", [
  { d: PLATE, fill: "success" },
  WELL,
  { d: "M37.8 9.6L33.4 13L34.4 17.2L29.6 19.6L30.4 23", w: 1.8 },
]);

/** Medium: split from the rim to past the middle, still in one piece. */
export const CRACKED = draw("plate-cracked", [
  {
    d: "M25.4 4.4Q13.8 4 7.6 13Q1.8 23 7 33.4Q13.6 43.8 24.6 43.6Q36 43 41.4 33Q46 22.6 40.6 13.2Q37.6 8.4 32.4 6L29.8 13L33.8 18.2L27.2 24L29.2 29L22.8 35.6L25 28.8L22.2 23.2L28.4 17.6L24.6 12.6Z",
    fill: "accent3",
  },
  {
    d: "M22 12.8Q13 14.6 12.6 24.4Q13.4 34.4 23.6 35.6Q33.4 35 35.4 26.4Q36 22 34.6 19.6",
    tone: "sub",
    w: 1.5,
  },
  { d: "M33.8 18.4L39.4 20.2L41.8 19M22.4 23.2L16 21.6L12.8 23.6", w: 1.9 },
]);

/** High: in pieces. */
export const BROKEN = draw("plate-broken", [
  {
    d: "M23 4.4Q12.4 4.6 6.6 12.8Q1.4 22 4.6 31Q8 38.8 15.4 42.2L18 34.4L14.2 28.6L21.6 23.8L19.4 15.6L24.4 11.6Z",
    fill: "warning",
  },
  {
    d: "M29.6 5.2L30.4 12.8L25.8 17.4L28 25L20.8 30.2L24.4 35.4L22.6 43.4Q33.8 44 40.4 35.6Q46.6 27 43.8 17.8Q40 8 29.6 5.2Z",
    fill: "warning",
  },
  { d: "M17.6 14.2Q11.4 18 11.6 25.4M35.4 17Q38.6 24.6 34 31.4Q31.6 34.4 28.6 35.4", w: 1.7 },
]);

/** Critical: on fire. */
export const ON_FIRE = draw("plate-on-fire", [
  { d: "M4 36.4Q4.4 31.6 24 31.4Q43.6 31.6 44 36.4Q43 43.8 24 44Q5 43.8 4 36.4Z", fill: "paper" },
  { d: "M10.8 36.6Q12.6 33.8 24 33.8Q35.4 33.8 37.2 36.6", w: 1.7 },
  {
    d: "M24.2 37Q12.4 36.8 11.4 26.6Q11 20.8 15.8 15.8Q16.4 20 19.4 21Q18 11.4 26.6 3.8Q26.4 10.6 31.4 14.6Q36.8 19.4 36.8 26.6Q36.4 36.6 24.2 37Z",
    fill: "danger",
  },
  {
    d: "M24.4 36.8Q18 36 18.2 30.2Q18.6 26 23.6 21.8Q24.4 25.6 27.6 27.2Q30.4 29.4 30 32.2Q29 36.6 24.4 36.8Z",
    fill: "warning",
    w: 1.8,
  },
]);

/** Fixed: put together again, its seams filled with gold. */
export const MENDED = draw("plate-mended", [
  { d: PLATE, fill: "success" },
  WELL,
  {
    d: "M27.6 4.2L25.4 12.6L29.2 17.8L22 24.2L24.6 30.6L18.4 35.4L19.4 43.2L22.6 43.6L21.8 36.8L28 31.6L25.6 25L32.8 18.4L28.8 12.4L31 5Z",
    fill: "warning",
    w: 1.2,
  },
  { d: "M23.6 24L13.6 21.6L4.8 24.6L5 27.4L13.6 24.8L23.4 27Z", fill: "warning", w: 1.2 },
]);

/** An accepted limitation: the chip stays, and a label says so. */
export const LABELLED = draw("plate-labelled", [
  {
    d: "M28.4 4.8Q17.4 3 10.2 10.2Q3.2 17.6 4.8 27.4Q7.4 39 18.4 42.8Q29 45.4 37.2 38Q45.4 29.6 42.8 18.6L37.4 19.8L35.6 14.4L31 13.2Z",
    fill: "info",
  },
  { d: "M27.4 13.6Q17 11.6 13.2 20.6Q11.4 29.8 19.8 34.4Q23 35.8 26.2 35", tone: "sub", w: 1.5 },
  { d: "M24.4 21.6Q29.4 22.6 30.8 29.6", w: 1.8 },
  { d: "M26.4 30.4L31 27.2L45.2 31.6L42 43L23.6 37.6Z", fill: "paper" },
  { d: `${dot(30.6, 31.6)}M32.4 35.8L39.4 37.8`, w: 2 },
]);

const BALLOON =
  "M9.4 6.4Q24 4.6 38.6 6.2Q44.2 7.4 44.4 14L44.2 25.6Q43.6 32 38 32.8L24.6 33.4L14.4 42.8L15.4 33.2L9 32.6Q3.8 31.4 3.8 25.4L3.8 13.6Q4.2 7.4 9.4 6.4Z";

/** Every incident: the log itself. */
export const NOTEBOOK = draw("log-notebook", [
  { d: "M11.4 5.4L38.2 5Q41 5.2 41.2 8L41.4 40Q41 43 38.2 43.2L11.6 43.4Z", fill: "accent2" },
  { d: "M17.4 11.6L35.4 11.4L35.6 21.2L17.6 21.4Z", fill: "paper", w: 2 },
  { d: "M20.8 16.6Q23.2 13.8 25.6 16.4T32 16.2", w: 1.9 },
  {
    d: "M14.4 10.6Q6 8.6 6.4 12.4Q7 14.4 12 13.6M14.4 19.6Q6 17.6 6.4 21.4Q7 23.4 12 22.6M14.4 28.6Q6 26.6 6.4 30.4Q7 32.4 12 31.6M14.4 37.6Q6 35.6 6.4 39.4Q7 41.4 12 40.6",
    w: 1.9,
  },
]);

/** Something said that isn't so: the line in it wobbles. */
export const WOBBLY = draw("answer-wobbly", [
  { d: BALLOON, fill: "danger" },
  {
    d: "M10 15.6Q13.4 10.4 17 15.4T24 15.2T31 15T38 14.8M10.2 25Q13.6 19.8 17.2 24.8T24.2 24.6T31 24.4",
    w: 2.4,
  },
]);

/** The same answer, right. */
export const RIGHT = draw("answer-right", [
  { d: BALLOON, fill: "success" },
  { d: "M14.6 19.4Q18.6 21.4 21.2 27Q25.4 17 34.6 11", w: 4 },
]);

/** The same answer, dangerous. */
export const WARNED = draw("answer-warned", [
  {
    d: "M24.4 3.2L29.2 8.8L36.6 5.6L37.4 12.4L45.4 13.6L41.6 20L45.6 26.6L37.6 28L36.4 34.6L28.8 32L20 43.6L19.6 32.4L11.4 34.4L10.6 27.8L2.6 26L6.6 19.6L2.8 13L11 12L12 5.4L19 8.8Z",
    fill: "danger",
  },
  { d: "M24 12.4L24.2 22", w: 4 },
  { d: dot(24.2, 27.4), w: 4.4 },
]);
