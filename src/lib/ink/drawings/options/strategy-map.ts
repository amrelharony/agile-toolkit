import { disc, dot, ring, turn } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes,
});

/** The four levels of an impact map: why, who, how, what. */

export const GOAL_HILL = draw("goal-hill", [
  {
    d: "M3 43Q9.6 41.6 14.4 34.4Q20 25.6 26 25.4Q32.4 25.6 37 33.4Q40.8 40.6 45 42.6Z",
    fill: "moss",
  },
  { d: "M26.2 25.6L25.6 4.4", w: 2.6 },
  { d: "M25.8 5.4Q32.4 3 42 7.6Q36.4 11 41 16.4Q32.6 13.6 26 16.8Z", fill: "accent" },
  { d: "M19 42Q24.4 38.4 22 34.4Q20.8 31 25 28", tone: "sub", w: 1.6 },
]);

export const ACTOR = draw("actor", [
  { d: "M5.4 44Q6.4 31 17 28.8L24 33L31 28.8Q41.6 31 42.6 44Z", fill: "accent2" },
  { d: ring(24, 17, 10, 10.6, -2.2, 0.3), fill: "paper" },
  {
    d: "M13.8 15.6Q13.4 5.6 23.6 4.8Q34.4 5 34.2 15.4Q29.6 14.6 27.4 10.8Q21.6 15.4 13.8 15.6Z",
    fill: "wood",
  },
  { d: `${dot(20.2, 19)}${dot(28, 19)}`, w: 2.8 },
  { d: "M21 23.4Q24 25.4 27 23.2", w: 1.6 },
]);

/** A shoe's print, heel down, its toe pointing up. */
const SOLE =
  "M11.8 44.6Q6.8 44.2 7.4 38.8Q8.6 34.8 6.6 29.6Q5 22.2 11 21.6Q17 21.8 16.4 29.2Q15 34.6 16.6 39.4Q16.8 44.6 11.8 44.6Z";
const HEEL = "M8 37.4Q12 38.8 16 37.2";

export const TURNING_STEPS = draw("turning-steps", [
  { d: SOLE, fill: "accent3" },
  { d: HEEL, w: 1.8 },
  { d: turn(SOLE, 66, 25.5, 46.8), fill: "accent3" },
  { d: turn(HEEL, 66, 25.5, 46.8), w: 1.8 },
  { d: "M11.6 15.4Q12.4 7.4 21 7.6Q30 8 41.6 7.8M36.4 3.6L42.8 8L37 12.8", w: 2.4 },
]);

export const PARCEL = draw("parcel", [
  { d: "M5 17.6L28.4 21.4L28.6 45L5.8 39.6Z", fill: "wood" },
  { d: "M28.4 21.4L43 14.6L42.4 37L28.6 45Z", fill: "wood" },
  { d: "M5 17.6L20.6 10.8L43 14.6L28.4 21.4Z", fill: "paper" },
  { d: "M13.6 14L36 18L35.8 24.4" },
  { d: "M9.4 28.4L18.6 30.4M9.6 33L15 34.2", tone: "sub", w: 1.6 },
]);

/** The levels of the Strategy Tree's three shapes. */

export const TALLY_SLIP = draw("tally-slip", [
  { d: "M5 8.4L42.6 7L43.2 40.4L6 41.6Z", fill: "paper" },
  { d: "M12 14.6L12.4 28.6M17.4 14.4L17.8 28.6M23 14.2L23 28.4M28.4 14.2L28.8 28.2", w: 2.4 },
  { d: "M8.8 26L32.2 16.4", tone: "danger", w: 2.6 },
  { d: "M36.4 14L36.8 28", w: 2.4 },
  { d: "M12 35L30.4 34.2", tone: "sub", w: 1.6 },
]);

export const LENS = draw("lens", [
  { d: "M31.4 30.2L43.4 42.2", tone: "wood", w: 5 },
  { d: ring(20, 19.4, 15, 15, -2.2, 0.3), fill: "info" },
  { d: "M12.6 13L13 25.6M18.8 12.4L19 26", w: 2.4 },
  { d: "M25.6 12.6L25.8 26", tone: "danger", w: 3.4 },
]);

export const HELD_DEAR = draw("held-dear", [
  {
    d: "M11 30Q3.4 28.6 4.6 21Q6 14.6 13.4 15Q15.6 6 24.6 6.8Q32.6 5 35.6 12.4Q43.6 12.8 43.8 20.6Q43 28.4 35 28.8Q30 34.4 23.4 31.4Q16.4 34 11 30Z",
    fill: "paper",
  },
  {
    d: "M24.4 26.4Q15.6 20.8 17.6 15.8Q20.8 12.2 24.4 16.6Q28.4 12 31.4 15.8Q33 20.8 24.4 26.4Z",
    fill: "danger",
  },
  { d: ring(14.4, 38, 3.2, 2.8, -2, 0.3), fill: "paper" },
  { d: ring(8, 43.4, 1.7, 1.5, -2, 0.3), w: 1.8 },
]);

export const CHIPS = draw("chips", [
  {
    d: "M4.6 35.4L4.8 39.6Q8 44.6 20 44.4Q32 44.2 34.6 39.4L34.4 35.2",
    fill: "danger",
    fillD: "M4.6 34.4L4.8 39.6Q8 44.6 20 44.4Q32 44.2 34.6 39.4L34.4 34.2Z",
  },
  {
    d: "M8.6 27.4L8.8 32Q12 37 24 36.8Q36 36.6 38.6 31.6L38.4 27",
    fill: "accent2",
    fillD: "M8.6 26.4L8.8 32Q12 37 24 36.8Q36 36.6 38.6 31.6L38.4 26Z",
  },
  { d: ring(21.6, 21.4, 15, 6.6, -2.4, 0.3), fill: "warning" },
  { d: ring(21.6, 21.2, 8, 3, -2, 0.2), w: 1.6 },
  { d: "M6.6 21.8L6.8 25.6Q9.6 30.2 21.6 30Q33.4 29.8 36.6 25.2L36.6 21.4", fill: "warning" },
  { d: "M40.6 10L44 6.6M36 7L36.8 2.8M43.4 15.4L46 15", tone: "sub", w: 1.6 },
]);

export const TELESCOPE = draw("telescope", [
  { d: "M22 28.4L13.4 44.4M23.4 28.4L24 44.8M25 28L35 44", w: 2 },
  { d: "M4.4 28.6L30 13.6L34.6 21.6L9 35Z", fill: "accent" },
  { d: "M29 11.2L36.8 7L42.6 17L34.8 21.8Z", fill: "warning" },
  { d: "M4.4 28.6Q2.2 32.6 9 35" },
  {
    d: "M9 7.6L10.4 11.6L14.6 12.4L11 14.8L11 19L7.8 16.2L3.8 17.2L5.6 13.4L3.6 9.8L7.6 10.4Z",
    fill: "paper",
    w: 1.6,
  },
]);

export const WHEELBARROW = draw("wheelbarrow", [
  { d: "M15.6 20L15.8 8.6L25.4 8.4L25.6 20Z", fill: "wood" },
  { d: "M25.6 20L25.8 12.2L34.6 12L34.6 20Z", fill: "paper" },
  { d: "M9 19.6L38.6 19L32.4 33L16.6 33.4Z", fill: "accent" },
  { d: "M12.4 38.4L31.4 33.4L45 23.4", w: 2.6 },
  { d: "M31 34L34 44" },
  { d: ring(12, 38.4, 6, 6, -2.2, 0.3), fill: "paper" },
  { d: dot(12, 38.4), w: 3.4 },
]);

export const PEAK = draw("peak", [
  { d: "M23.6 14.4L23.2 3.4L32.8 6.4L23.6 9.6", fill: "danger" },
  { d: "M28 42.4L37.4 26.6L46 42.2Z", fill: "accent2" },
  { d: "M2.4 42.8L23.6 14.4L40.4 42.4Z", fill: "accent2" },
  { d: "M15 26L19.4 29.6L23.4 25.4L27.4 29.6L31 26.8L23.6 14.4Z", fill: "paper" },
]);

export const FLAGGED_MONTH = draw("flagged-month", [
  { d: "M5.4 10.4L42.4 9.6L42.8 42.6L6 43.2Z", fill: "paper" },
  { d: "M5.4 10.4L42.4 9.6L42.6 18.4L5.6 19Z", fill: "accent2" },
  { d: "M14.4 5.4L14.6 13.4M33.4 5L33.6 13", w: 2.8 },
  { d: "M19.4 38.6L19.2 23.6" },
  { d: "M19.2 24.2L31.6 27.6L19.4 31.6Z", fill: "danger" },
]);

export const SPADE = draw("spade", [
  { d: "M4 38.4Q14 33.6 21 37.8Q31.4 31.8 44 38.2L43.8 43Q24 45.4 4.4 43.2Z", fill: "wood" },
  { d: "M19 4.6L31 4.2M25 4.4L25.2 21", w: 3 },
  { d: "M17.4 20.6L33 20.2Q33.6 32.6 25.4 40Q17 33 17.4 20.6Z", fill: "accent2" },
  { d: "M25.2 24L25.4 34", tone: "sub", w: 1.6 },
]);

export const BULLSEYE = draw("bullseye", [
  { d: ring(21.6, 26.4, 17.4, 17.4, -2.2, 0.3), fill: "danger" },
  { d: ring(21.6, 26.4, 11.4, 11.4, -2, 0.3), fill: "paper" },
  { d: ring(21.6, 26.4, 5.2, 5.2, -2.4, 0.3), fill: "danger" },
  { d: "M21.8 26.2L38.6 9.4", w: 2.6 },
  {
    d: "M35.4 12.4L35.8 6L41 2.8L41.4 6.8L45.4 7.4L42 12.2Z",
    fill: "warning",
    fillD: disc(40, 8, 3.4),
  },
]);
