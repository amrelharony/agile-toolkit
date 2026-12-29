import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** What stands on an opportunity solution tree, from the outcome at the top to the test at the foot. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** The outcome: a flag on the top the team is making for. */
export const OUTCOME_PEAK = draw("outcome-peak", [
  {
    d: "M2.6 45Q9.4 40.6 17.4 26.6Q21 21.4 25 26.4Q32.6 39.6 45.4 45Q24 46.2 2.6 45Z",
    fill: "success",
  },
  { d: "M14 32.6Q17.6 35.4 20.6 31.4Q23.6 35.6 28.6 32.2", w: 2, tone: "sub" },
  { d: "M21.4 23.6L21.6 3.4", w: 3 },
  { d: "M22 4.4Q30 2.4 41.6 7.4Q34.6 10.2 34 11.4Q28.8 14.2 22 15Z", fill: "accent" },
]);

/** An opportunity: a customer who says what they need. */
export const OPPORTUNITY_VOICE = draw("opportunity-voice", [
  {
    d: "M20.4 5Q22 2.6 26 2.8L41 3Q45.6 3 45.6 7.4L45.4 17.4Q45.2 21.8 41 21.8L31.6 21.6L25.6 27.4L26 21.2Q21.6 20.6 21 17.4Z",
    fill: "warning",
  },
  { d: "M27 9.4L40 9.2M27.2 15L35.6 14.8", w: 2.2 },
  { d: ring(13.2, 22.4, 7, 7.2, -1, 0.3), fill: "paper" },
  { d: "M2.4 45.2Q2.2 32.8 13 32.6Q24.4 32.8 24.6 45.2Q13 46 2.4 45.2Z", fill: "info" },
]);

/** A solution: drawn on paper, the pencil still on it. */
export const SOLUTION_SKETCH = draw("solution-sketch", [
  { d: "M4.4 5.6L35.8 4.4L37 44L5.6 45Z", fill: "paper" },
  { d: "M10.4 11.4L30 10.8L30.2 20.6L10.8 21.2Z", fill: "success", w: 2.2 },
  { d: "M11 27.4L23.6 27M11.2 33L18.8 32.8M11.4 38.6L17 38.4", w: 2, tone: "sub" },
  { d: "M20.8 42.6L23.2 35.4L39.8 18.4Q43 16.8 45.4 21.4L28.4 38.8Z", fill: "warning", w: 2.6 },
  { d: "M23.4 35.6L28.2 38.8M36.4 22L41.4 25.6", w: 1.8 },
]);

const FLASK =
  "M18.4 3.8L30 3.6M19.8 4.2L20 17.4L6 39.6Q3.8 44.8 9.6 45.2L38.6 45Q44.4 44.6 42 39.4L28.4 17.2L28.6 4";
const GLASS =
  "M19.8 4.2L20 17.4L6 39.6Q3.8 44.8 9.6 45.2L38.6 45Q44.4 44.6 42 39.4L28.4 17.2L28.6 4Z";

/** An experiment nobody has started: the flask is clean. */
export const FLASK_EMPTY = draw("ost-flask-empty", [
  { d: FLASK, fill: "paper", fillD: GLASS },
  { d: "M13.4 35.6L19.6 25.6", w: 1.8, tone: "sub" },
]);

/** On its way as a hypothesis: something is in it. */
export const FLASK_RUNNING = draw("ost-flask-running", [
  { fill: "paper", d: GLASS, w: 0.1 },
  {
    d: "M10.8 32.4Q17.4 29.6 24 32.4Q30.6 35 37.4 32L42 39.4Q44.4 44.6 38.6 45L9.6 45.2Q3.8 44.8 6 39.6Z",
    fill: "warning",
    w: 2,
  },
  { d: FLASK },
  { d: `${ring(20.4, 38.6, 1.8)}${ring(29.4, 40, 2.2)}`, w: 1.6 },
]);

/** Tested: full, and the answer is on its label, whichever way it went. */
export const FLASK_ANSWERED = draw("ost-flask-answered", [
  { fill: "paper", d: GLASS, w: 0.1 },
  {
    d: "M18 20.6Q24 18.4 30.4 20.4L42 39.4Q44.4 44.6 38.6 45L9.6 45.2Q3.8 44.8 6 39.6Z",
    fill: "info",
    w: 2,
  },
  { d: FLASK },
  { d: "M14 27.6L34.2 27L35 39.4L14.4 40Z", fill: "paper", w: 2.4 },
  { d: "M18 31.6L30.6 31.2M18.2 35.8L26.4 35.6", w: 2 },
]);

/** The target opportunity: an arrow in the middle of it. */
export const TARGET_HIT = draw("target-hit", [
  { d: ring(21.4, 26.6, 18.8, 18.8, -1.6, 0.3), fill: "danger" },
  { d: ring(21.4, 26.6, 12, 12, -1.6, 0.3), fill: "paper", w: 2.2 },
  { d: ring(21.4, 26.6, 5.4, 5.4, -1.6, 0.2), fill: "danger", w: 2.2 },
  { d: "M21.6 26.4L39 9", w: 3 },
  { d: "M36 12.4L36.4 5.4L42 2.6L42.4 6.4L45.8 6.6L43 12Z", fill: "accent", w: 2.2 },
  { d: dot(21.6, 26.4), w: 3.4 },
]);
