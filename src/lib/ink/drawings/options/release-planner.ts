import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* ---- How sure a date is ---- */

/** A coin flip: it lands on one side or the other. */
export const COIN = draw("sure-coin", [
  { d: ring(24, 17.4, 14.6, 9.6, -2.4, 0.3, -18), fill: "warning" },
  { d: ring(24, 17.2, 9.2, 5.4, -1, 0.2, -18), w: 1.9 },
  { d: "M9.8 23.4Q11.4 29.6 18.8 29.8Q30.6 29.6 38.4 18.4", w: 2.4 },
  { d: "M13.4 43.8Q10.4 40.8 10.8 36.8M34.8 43.4Q38.4 40.2 38.2 35.6M24.2 44.8L24.4 37", w: 2.2 },
]);

/** A commitment: signed and sealed. */
export const PROMISE = draw("sure-promise", [
  { d: "M8.4 4.8L36.2 4.2L37 40.4L8 41Z", fill: "paper" },
  { d: "M14 12.2L30.4 11.8M14.2 18.4L27.4 18", tone: "sub", w: 2.2 },
  { d: "M13.4 30.8Q16.6 23.4 18.2 27.8Q18.6 31.4 21.4 27.8Q23.4 26.2 24.4 29.8", w: 2.3 },
  { d: "M30.6 36.6L28.8 45.4L34 42L38.8 45L37.2 36.4Z", fill: "danger" },
  { d: ring(33.9, 31.8, 6.6, 6.4, -2.2, 0.3), fill: "danger" },
]);

/** The safe answer: dry whatever the weather. */
export const UMBRELLA = draw("sure-umbrella", [
  {
    d: "M4 25.4Q5.6 6.8 24 6.4Q42.4 6.8 44 25Q38.6 20.6 33.8 25Q29 20.6 24 25.2Q19 20.8 14.2 25.2Q9.4 21 4 25.4Z",
    fill: "accent2",
  },
  { d: "M24 6.6L24 3M24 25.2L24.2 39.4Q24 44.2 28 44.2Q31.6 44 31.4 39.8", w: 2.8 },
  { d: "M14.2 25Q15.6 12 24 6.6Q32.6 12 33.8 24.8", w: 1.8 },
]);

/* ---- What it is made from ---- */

/** All the work that is left, in its crate. */
export const SCOPE_CRATE = draw("scope-crate", [
  { d: "M11.6 23L13 5.4L25.4 6L24.6 23Z", fill: "paper" },
  { d: "M22.8 23.4L25.6 9.4L38 11.8L35.6 23.8Z", fill: "warning" },
  { d: "M4.6 20.6L43.4 20L41.4 43.4L7 44Z", fill: "wood" },
  { d: "M5.8 28.2L42.6 27.6M6.6 35.8L42 35.4", w: 2 },
]);

/** How fast the team goes: a running shoe. */
export const SHOE = draw("pace-shoe", [
  {
    d: "M12.4 13.2Q17.6 17.4 23 12.8Q27.6 22.4 38 25.2Q45.4 27.2 44.6 34.4L11.6 34.8Q9.4 23.4 12.4 13.2Z",
    fill: "accent",
  },
  { d: "M11.4 34.8L44.8 34.2Q45 40.4 40.8 40.6L13.6 41Q11 40 11.4 34.8Z", fill: "paper" },
  { d: "M25 17.4L20.6 20.8M28.4 21.2L24.2 24.8", w: 2.2 },
  { d: "M2.8 19.8L7.4 19.6M1.8 27.4L6.8 27.2M3 35.2L6.4 35.2", tone: "sub", w: 2.2 },
]);

/** The day that was asked about: is it reached? */
export const TARGET_DAY = draw("target-day", [
  { d: "M8.6 4L7.6 43.8", w: 2.8 },
  { d: "M8.6 5.8Q19.8 10.4 32.6 5.4L29.4 14.6L32.8 24Q19.8 28.8 8 24.4Z", fill: "success" },
  { d: "M2.8 44Q24 42 45 44", tone: "sub", w: 1.8 },
  { d: `${dot(18.4, 38)}${dot(26.6, 38)}${dot(34.8, 38)}`, tone: "sub", w: 2.8 },
]);

/* ---- What is counted ---- */

/** Story points: a card with its number. */
export const POINTS_CARD = draw("count-points", [
  { d: "M10.4 4.8Q23.6 3.4 37.4 4.4L38 43.2Q24 44.6 10 43.6Z", fill: "accent" },
  { d: "M30 13.6L19.6 13.8L18.8 22.4Q30.4 19.6 30.2 27.4Q29.2 35.4 17.8 33.2", w: 3.6 },
]);

/** Items: cards of one size, one after another. */
export const ITEM_CARDS = draw("count-items", [
  { d: "M4 6.4L20.6 6L21 21L4.2 21.4Z", fill: "accent" },
  { d: "M27 6L43.6 5.6L44 20.8L27.2 21.2Z", fill: "accent" },
  { d: "M4.2 27.4L20.8 27L21.2 42L4.4 42.4Z", fill: "accent" },
  { d: "M27.2 27.2L43.8 26.8L44.2 41.8L27.4 42.2Z", fill: "paper" },
]);
