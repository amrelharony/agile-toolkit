import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** What each note template is for: watching, asking, trying, sitting down together, what keeps coming back. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Observation: an open eye over the page it is written on. */
export const EYE_OVER_PAGE = draw("notebook-eye-over-page", [
  { d: "M8.4 21L39.8 20.4L40.4 44L8 44.4Z", fill: "paper" },
  { d: "M14 34.4L34 33.8M14 39.2L27 38.8", tone: "sub", w: 1.9 },
  {
    d: "M3.4 17.4Q13 5.4 24.2 5.4Q35.6 5.6 44.8 17Q35.6 28.6 24 28.8Q12.4 28.6 3.4 17.4Z",
    fill: "paper",
  },
  { d: ring(24.2, 17, 7.6, 7.8, -2.2, 0.3), fill: "accent" },
  { d: dot(24.2, 17), w: 7 },
]);

/** Coaching moment: a question, and the answer that comes back. */
export const ASK_AND_ANSWER = draw("notebook-ask-and-answer", [
  {
    d: "M6.8 3.8L25 3.6Q28.6 3.8 28.6 7.4L28.4 22.8Q28.2 26.4 24.6 26.4L15.6 26.6L9 33L9.2 26.6L6.8 26.6Q3.4 26.4 3.4 23L3.2 7.4Q3.4 4 6.8 3.8Z",
    fill: "accent",
  },
  { d: "M11.8 11.4Q12.2 7.8 16 7.8Q20 8 19.8 11.4Q19.6 13.8 16.8 15.2Q15.8 16 15.8 18", w: 2.6 },
  { d: dot(15.8, 21.8), w: 3.4 },
  {
    d: "M23.6 22L41 21.8Q44.4 22 44.4 25.4L44.2 34.6Q44 38 40.6 38L39.4 38L39.6 44L33 38.2L23.8 38.2Q20.4 38 20.4 34.6L20.2 25.4Q20.4 22.2 23.6 22Z",
    fill: "paper",
  },
  { d: "M26 27.8L38.8 27.6M26 32.6L34 32.4", tone: "sub", w: 1.9 },
]);

/** Experiment: a flask with something going on in it. */
export const FLASK = draw("notebook-flask", [
  {
    d: "M18.6 5.4L18.8 18L6.8 38.4Q5.2 43.6 10.4 44L37.8 43.8Q42.8 43.4 41.2 38.2L29.4 18L29.4 5.2Z",
    fill: "paper",
  },
  {
    d: "M13.2 27.6Q18.8 25.2 24 27.6Q29.4 30 34.8 27.4L41.2 38.2Q42.8 43.4 37.8 43.8L10.4 44Q5.2 43.6 6.8 38.4Z",
    fill: "accent2",
  },
  { d: "M15.6 5.4L32.4 5", w: 3.4 },
  { d: ring(18.4, 36.6, 2.8, 2.8, -2.2, 0.3), fill: "paper", w: 1.9 },
  { d: ring(28.6, 34.2, 2.2, 2.2, -2, 0.3), fill: "paper", w: 1.9 },
  { d: ring(24.2, 20.6, 1.8, 1.8, -2, 0.3), w: 1.8 },
]);

/** 1:1: two chairs turned to each other. */
export const TWO_CHAIRS = draw("notebook-two-chairs", [
  { d: "M3.6 5Q6.4 3.4 9.2 5L11.2 25.6L21 25.2L21.4 32.2L5.6 32.8Z", fill: "accent" },
  { d: "M8 32.8L6 44.2M19.2 32.4L20.6 44", w: 2.8 },
  { d: "M44.4 5Q41.6 3.4 38.8 5L36.8 25.6L27 25.2L26.6 32.2L42.4 32.8Z", fill: "wood" },
  { d: "M40 32.8L42 44.2M28.8 32.4L27.4 44", w: 2.8 },
]);

/** Impediment pattern: the same barrier, three times over. */
export const THREE_BARRIERS = draw("notebook-three-barriers", [
  { d: "M20.8 10L20.6 21M42 9.8L42.2 21", w: 2.2 },
  { d: "M17.4 4.2L44.6 3.8L44.8 11L17.6 11.4Z", fill: "paper", w: 2 },
  {
    d: "M24 4.1L28.4 4L25.6 11.3L20.8 11.3ZM35.4 3.9L39.8 3.9L37 11.1L32.4 11.2Z",
    fill: "danger",
    w: 1.4,
  },
  { d: "M13.6 23.4L13.4 34M35.6 23.2L35.8 34", w: 2.4 },
  { d: "M10 16.4L38.8 16L39 24.4L10.2 24.8Z", fill: "paper", w: 2.1 },
  {
    d: "M17.2 16.3L22 16.2L18.8 24.7L13.6 24.7ZM29.6 16.1L34.4 16.1L31.2 24.5L26 24.6Z",
    fill: "danger",
    w: 1.4,
  },
  { d: "M7.2 38.6L6.6 44.6M29.4 38.4L30 44.4", w: 2.8 },
  { d: "M3.2 30.4L33.4 30L33.6 39.4L3.4 39.8Z", fill: "paper", w: 2.3 },
  {
    d: "M10.8 30.3L16.2 30.2L12.6 39.7L6.8 39.7ZM24.2 30.1L29.4 30.1L25.8 39.5L20.2 39.6Z",
    fill: "danger",
    w: 1.4,
  },
]);
