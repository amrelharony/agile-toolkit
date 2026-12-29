import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes,
});

/** The five kinds of icebreaker, each led by its own badge colour. */

/** Somebody asks, somebody answers. */
export const QUESTION = draw("question", [
  {
    d: "M20.4 4.6Q36 4.2 36.4 16.2Q36.2 28 21 28.4Q18 28.4 15.6 27.8L8.4 34L9.8 25.4Q4 22 4 16Q4.6 5 20.4 4.6Z",
    fill: "accent",
  },
  { d: "M15.8 12.6Q16.4 8.4 20.8 8.6Q25.4 9 25 13Q24.4 15.8 21.4 17Q20.2 17.6 20.2 19.4", w: 2.6 },
  { d: dot(20.2, 23.6), w: 3.6 },
  {
    d: "M35.6 27.2Q44.8 27.4 44.6 33.8Q44.4 37.6 41.2 39.2L42 44.4L36 40.4Q26.8 40.4 26.8 33.8Q27.2 27.4 35.6 27.2Z",
    fill: "paper",
  },
  { d: `${dot(31.6, 34)}${dot(35.6, 33.8)}${dot(39.6, 34)}`, w: 2.8 },
]);

/** Up on your feet: a star jump. */
export const ACTIVITY = draw("activity", [
  { d: "M19.4 18.4Q13 15.4 9.8 6.6", w: 3 },
  { d: "M28.6 18.2Q35.2 15 38.4 6.2", w: 3 },
  { d: "M21.2 30Q18.6 36 10.8 40.4", w: 3 },
  { d: "M26.8 30Q29.8 35.8 37.4 39.8", w: 3 },
  { d: "M18 17Q24 19 30 16.8L28.4 30.6L19.6 30.8Z", fill: "moss" },
  { d: ring(24, 9.8, 5, 5.2, -2.2, 0.3), fill: "paper" },
  { d: "M13.6 45Q24 43.8 34.6 45", tone: "sub", w: 1.6 },
  {
    d: "M4.6 18L8.6 20.4M43.6 17.6L39.6 20M4.4 28.4L8.8 27.8M43.8 28L39.4 27.6",
    tone: "sub",
    w: 1.6,
  },
]);

/** A pawn and its die. */
export const GAME = draw("game", [
  { d: "M13.4 20.6L23 20.4Q23.4 29.4 28.6 35.4L7.8 35.8Q13 29.4 13.4 20.6Z", fill: "plum" },
  { d: ring(18, 11.4, 7, 7, -2.2, 0.3), fill: "plum" },
  { d: "M11.8 20.6L24.8 20.2", w: 3 },
  { d: "M5 36.4L31 35.8L31.4 43L4.6 43.4Z", fill: "plum" },
  { d: "M27.4 28.4L41.4 25.4L44.4 39.6L30.4 42.8Z", fill: "paper" },
  { d: `${dot(32, 31.6)}${dot(35.8, 34)}${dot(39.6, 36.4)}`, w: 3.4 },
]);

/** A pencil halfway through a scribble. */
export const CREATIVE = draw("creative", [
  { d: "M4.4 34.4Q8 24.4 12.4 30Q15.6 36 9.6 39.4Q6.8 41 8.6 42.8Q14.6 45 24.2 38.6", w: 2.6 },
  { d: "M25 27.4L37 4.8L44.6 8.8L32.6 31.4L24.4 38.4Z", fill: "wood" },
  { d: "M25 27.4L32.6 31.4L24.4 38.4Z", fill: "paper" },
  { d: "M24.8 34.8L27.4 36.2L24.4 38.4Z", fill: "ink", w: 1.6 },
  { d: "M37 4.8L44.6 8.8L42 13.8L34.4 9.8Z", fill: "danger" },
]);

/** A board with its notes on the move. */
export const AGILE = draw("agile", [
  { d: "M13.2 38L10.6 44.8M34.8 37.6L37.6 44.4" },
  { d: "M4 6L44 5.2L44.4 37.2L4.2 38Z", fill: "paper" },
  { d: "M17.4 9.4L17.2 34.4M31 9L31 34.2", tone: "sub", w: 1.6 },
  { d: "M7.2 10.6L14 10.4L14.2 17.4L7.2 17.6Z", fill: "warning", w: 1.8 },
  { d: "M7.4 21.6L14.2 21.4L14.2 28.4L7.4 28.8Z", fill: "info", w: 1.8 },
  { d: "M20.8 14.6L27.6 14L28 21L21 21.4Z", fill: "info", w: 1.8 },
  { d: "M34.2 10.4L41 10.2L41 17.2L34.4 17.4Z", fill: "moss", w: 1.8 },
]);

/** Where a game is played. */

/** One screen, and everybody round it. */
export const THIS_SCREEN = draw("this-screen", [
  { d: "M7 4.6L41 4.2L41.4 25.8L7.2 26.4Z", fill: "accent3" },
  { d: "M20.8 9.6L29.4 15L21 20.4Z", fill: "paper" },
  { d: "M3.6 44.4Q4.6 38 11 37.8Q17.6 38 18.4 44.4Z", fill: "wood" },
  { d: ring(11, 32.6, 4.4, 4.4, -2.2, 0.3), fill: "paper" },
  { d: "M29.6 44.4Q30.6 38 37 37.8Q43.6 38 44.4 44.4Z", fill: "moss" },
  { d: ring(37, 32.6, 4.4, 4.4, -1.8, 0.3), fill: "paper" },
  { d: "M15.8 44.6Q17 36.8 24 36.6Q31.2 36.8 32.2 44.6Z", fill: "info" },
  { d: ring(24, 30.8, 4.8, 4.8, -2.4, 0.3), fill: "paper" },
]);

/** The same game in every hand: three phones joined up. */
export const EVERY_PHONE = draw("every-phone", [
  { d: "M12.6 26.4L17.2 18.4M35.6 26.2L31 18.2M18.4 35.6L29.8 35.4", tone: "sub", w: 1.8 },
  { d: "M18.4 3.8L29.8 3.6L30 22.2L18.6 22.4Z", fill: "paper" },
  { d: "M20.8 7L27.6 6.8L27.6 17.2L20.8 17.4Z", fill: "accent3", w: 1.6 },
  { d: "M5.4 26.4L16.8 26L17.2 44.4L5.8 44.6Z", fill: "paper" },
  { d: "M7.8 29.4L14.6 29.2L14.8 39.4L8 39.6Z", fill: "wood", w: 1.6 },
  { d: "M31 26L42.6 26.2L42.6 44.6L31.2 44.4Z", fill: "paper" },
  { d: "M33.4 29.2L40.2 29.4L40.2 39.6L33.6 39.4Z", fill: "moss", w: 1.6 },
  { d: `${dot(24.2, 19.8)}${dot(11.4, 42)}${dot(36.8, 42)}`, w: 2.2 },
]);

/** How lively an activity is: a candle, a lantern, a bonfire. */

export const ENERGY_LOW = draw("energy-low", [
  { d: "M16.6 25L31.2 24.8L31.4 41L16.8 41.4Z", fill: "paper", w: 3 },
  {
    d: "M23.8 4.4Q32 12.4 30 17Q28 21 23.8 21Q18.8 20.6 18 16.2Q17.6 11.4 23.8 4.4Z",
    fill: "warning",
    w: 3,
  },
  { d: "M10.4 43.4Q24 44.8 37.8 43.2", w: 3 },
]);

export const ENERGY_MEDIUM = draw("energy-medium", [
  { d: "M15.4 13.4Q15.8 4 24 4Q32.4 4 32.8 13.2", w: 2.8 },
  { d: "M14.8 17L33.4 16.8L35.2 36.6L13 36.8Z", fill: "paper", w: 3 },
  {
    d: "M24.2 19.4Q30.6 26.2 28.8 30.6Q27.2 34 24 34Q20.2 33.8 19.4 30.2Q19 26 24.2 19.4Z",
    fill: "warning",
    w: 2.4,
  },
  { d: "M13 12.6L35.4 12.2L33.6 17.6L14.8 17.8Z", fill: "wood", w: 3 },
  { d: "M10.4 37L37.8 36.6L38.2 43.6L10.2 44Z", fill: "wood", w: 3 },
]);

export const ENERGY_HIGH = draw("energy-high", [
  {
    d: "M23.6 3.6Q30.6 9.4 31 15.6Q34.6 14.6 35 10.4Q42.6 19.4 39.8 28Q36.4 35.6 24 35.8Q11 35.8 8.4 27.4Q6.4 19 13 12.6Q14 17.4 17.4 17.6Q17.6 10 23.6 3.6Z",
    fill: "danger",
    w: 3,
  },
  { d: "M24.2 18Q31.4 25 28.4 30.8Q24 34.4 19.6 30.8Q17 25.4 24.2 18Z", fill: "warning", w: 2.4 },
  { d: "M6.4 44.2L41.6 36.4M6.6 36.6L41.4 44.4", w: 4 },
]);

/** How many people it takes. */
export const HEADS = draw("heads", [
  { d: "M24.6 38.4Q26.4 26.6 33.8 26.4Q42.8 26.8 44.2 38.2Z", fill: "wood", w: 3 },
  { d: ring(33, 15, 6.4, 6.6, -2, 0.3), fill: "paper", w: 3 },
  { d: "M3.8 43Q5.2 28.6 18 28.2Q31 28.6 32 42.8Z", fill: "accent2", w: 3 },
  { d: ring(18, 15.6, 7.6, 7.8, -2.4, 0.3), fill: "paper", w: 3 },
]);
