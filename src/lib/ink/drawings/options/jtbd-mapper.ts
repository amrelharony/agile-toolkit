import { dot, ring, turn } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes,
});

/** The three parts of a job story: when it happens, what they reach for, what that opens. */

export const ALARM = draw("alarm", [
  { d: "M13.6 38L9.8 44M34.6 38L38.4 43.8", w: 2.8 },
  { d: "M5.6 17.4Q3.6 9.4 10 6.8Q15.6 4.8 19.6 9.6Z", fill: "accent2" },
  { d: "M42.6 17.2Q44.4 9 38 6.6Q32.4 4.8 28.6 9.4Z", fill: "accent2" },
  { d: ring(24, 26, 16, 16, -2.2, 0.3), fill: "paper" },
  { d: "M24 16.6L24.2 26.4L31 30.6", w: 2.8 },
  { d: `${dot(24, 13.4)}${dot(24, 38.6)}${dot(11.6, 26)}${dot(36.4, 26)}`, tone: "sub", w: 2 },
]);

const HAND =
  "M17 41L16.4 35.4L7.6 29.2Q4.8 26 7.4 23.8Q9.8 22 12.4 24.4L15.6 27L15 15.6Q15.2 12.2 18 12.2Q20.8 12.2 21 15.2L21.4 10.4Q21.8 7.2 24.4 7.4Q27 7.6 27 10.8L27.2 15.8Q27.8 12.8 30.4 13.2Q33 13.8 32.8 17L32 32Q31.6 37 30.6 41Z";
const FINGERS = "M21 15.2L21.2 24.4M27 15.4L27 24.8";
const CUFF = "M14.6 46.4L14.4 40.8L33.4 40.6L33 46.2Z";
const lean = (d: string) => turn(d, 14, 14, 47);

export const REACH = draw("reach", [
  { d: lean(HAND), fill: "paper" },
  { d: lean(FINGERS), w: 1.8 },
  { d: lean(CUFF), fill: "accent" },
  {
    d: "M11 4L12.6 8.6L17.4 9L13.6 12L15 16.6L11 13.8L7 16.4L8.4 11.8L4.6 8.8L9.4 8.6Z",
    fill: "warning",
    w: 1.8,
  },
]);

export const OPEN_DOOR = draw("open-door", [
  { d: "M7.6 42.6L7.4 5L30 4.8L30 42.6Z", fill: "paper" },
  { d: "M8 34.4Q15 26.6 21 31.4Q25.4 28.6 30 31.6L30 42.6L7.8 42.6Z", fill: "moss" },
  { d: ring(18, 17.4, 4.6, 4.6, -2, 0.3), fill: "warning" },
  { d: "M30 4.8L42.8 9.6L42.6 46L30 42.6Z", fill: "accent" },
  { d: dot(34, 27.4), w: 3.4 },
  { d: "M3 42.8L7.6 42.6", tone: "sub", w: 1.6 },
]);

/** An opportunity tied to a job, and one that is gone from its tree. */

const LABEL = "M17.6 13.4L43 12.6L43.4 34.8L18 35.6L8.6 24.6Z";

export const TIED_TAG = draw("tied-tag", [
  { d: LABEL, fill: "accent3" },
  { d: ring(17.4, 24.4, 2.4, 2.4, -2, 0.3), fill: "paper", w: 1.8 },
  { d: "M16.6 23Q9 16.4 4.6 9.4", w: 1.8 },
  { d: "M25 21.4L36.6 21M25.2 27L33 26.8", tone: "sub", w: 1.8 },
]);

export const CUT_TAG = draw("cut-tag", [
  { d: LABEL, fill: "paper" },
  { d: ring(17.4, 24.4, 2.4, 2.4, -2, 0.3), w: 1.8 },
  { d: "M16.6 23Q13.6 20.6 12 17.4M7.6 11.6Q6 9 4 7.6", tone: "warning", w: 2.2 },
]);

/** A job that has become a card on the backlog. */
export const STORY_CARD = draw("story-card", [
  { d: "M4.4 14L41 11.4L43.4 39.6L6.4 41.8Z", fill: "paper" },
  { d: ring(23, 12, 3.4, 3.4, -2, 0.3), fill: "danger" },
  { d: "M14 27.6L20.6 34L34.6 20.4", tone: "success", w: 4 },
]);
