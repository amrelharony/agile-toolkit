import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/*
 * The four key value areas, as one orchard: the apples are the value. They lie
 * in the basket, still hang on the tree, or are on their way to market; and
 * somebody has time to plant the next tree, or hasn't.
 */

/** Current Value: what people have in their hands today. */
export const CURRENT_VALUE = draw("current-value", [
  { d: ring(24, 11.6, 6.8, 6.4, -2.2, 0.3), fill: "danger" },
  { d: "M24.2 5.6Q24.6 4 26.4 3.4", w: 1.8 },
  { d: ring(14.4, 16.6, 6.4, 6.2, -2, 0.3), fill: "danger" },
  { d: ring(33.8, 16.2, 6.4, 6.2, -2.4, 0.3), fill: "danger" },
  { d: ring(24, 19.4, 5.8, 5.6, -2.2, 0.3), fill: "danger" },
  { d: "M7.2 25.4L41 25L36.6 43.6L11.6 44Z", fill: "wood" },
  {
    d: "M17 27L18.6 43.4M24.2 26.6L24.2 43.4M31.4 26.6L29.8 43.2M9.2 32L39 31.6M10.6 38L37.6 37.6",
    w: 1.5,
  },
  { d: "M4.2 21L43.8 20.4L43.2 26.4L4.8 27Z", fill: "wood" },
]);

/** Unrealized Value: it is there, and nobody has picked it yet. */
export const UNREALIZED_VALUE = draw("unrealized-value", [
  { d: "M20.8 29L19.6 43.8L28.8 43.6L27.4 29Z", fill: "wood" },
  {
    d: "M23.6 4.2Q33.6 2.4 37 10Q45.4 13 43.4 21.8Q42.2 31.4 32.8 30.8Q24.6 35.4 16.6 31Q6.4 32 4.8 22.8Q3.2 13.2 11.2 10.4Q14.4 4 23.6 4.2Z",
    fill: "moss",
  },
  { d: ring(14, 19.8, 3.7, 3.7, -2, 0.3), fill: "danger", w: 1.9 },
  { d: ring(25, 12.4, 3.7, 3.7, -2, 0.3), fill: "danger", w: 1.9 },
  { d: ring(35, 20.4, 3.7, 3.7, -2, 0.3), fill: "danger", w: 1.9 },
  { d: ring(24.4, 24.4, 3.7, 3.7, -2, 0.3), fill: "danger", w: 1.9 },
  { d: "M5 44.4Q24 45.4 43 44.2", tone: "sub", w: 1.6 },
]);

/** Time to Market: how fast it gets to people. */
export const TIME_TO_MARKET = draw("time-to-market", [
  { d: ring(19.6, 14.6, 5, 4.9, -2, 0.3), fill: "danger" },
  { d: ring(36, 14.4, 5, 4.9, -2.4, 0.3), fill: "danger" },
  { d: ring(27.8, 12.2, 5.4, 5.2, -2.2, 0.3), fill: "danger" },
  { d: "M11.4 18.4L44.6 17.8L41 32.8L15.4 33.2Z", fill: "wood" },
  { d: "M13.6 25.4L42.6 25", w: 1.6 },
  { d: ring(20.4, 37.6, 5.8, 5.8, -2, 0.3), fill: "paper" },
  { d: ring(36.4, 37.4, 5.8, 5.8, -2.4, 0.3), fill: "paper" },
  { d: `${dot(20.4, 37.6)}${dot(36.4, 37.4)}`, w: 3.4 },
  { d: "M3.2 20.6L8 20.6M3 27.4L10.4 27.4M3.6 34.4L11.4 34.4", tone: "sub", w: 1.8 },
]);

/** Ability to Innovate: time to plant something new. */
export const ABILITY_TO_INNOVATE = draw("ability-to-innovate", [
  { d: "M30.2 38.6Q29.4 26 30.4 13", w: 2.4 },
  { d: "M30.2 27.6Q35.6 18 44.4 18.6Q42.2 28 30.2 29.4Z", fill: "moss" },
  { d: "M30 21.4Q24.6 12.6 17 13.8Q19 22.6 30 23.4Z", fill: "moss" },
  { d: "M30.4 13.6Q26 8 30.6 3.4Q35.4 8.2 30.4 13.6Z", fill: "moss" },
  { d: "M10.4 6.6L10.2 28.6", w: 2.8 },
  { d: "M5.8 5.6L15 5.4", w: 3.4 },
  { d: "M4.8 27.6L15.8 27.4L15.4 37.4Q10.6 43.6 5.2 37.8Z", fill: "sub" },
  { d: "M3 44Q4.8 38.6 12.6 38.8Q22 35.6 31 37.6Q40.4 38 45 44Z", fill: "wood" },
]);

/** The way up to the strategic goal: where the team stands, and where it camps. */

export const BOOT = draw("boot", [
  {
    d: "M12.6 6.4L28.4 5.6L28.8 18.6Q30 24.6 37.4 27Q44.2 29.4 44.4 36.2L11.6 37Q14.6 21.6 12.6 6.4Z",
    fill: "warning",
  },
  { d: "M10.8 36.8L44.8 36L44.4 42L36 42.4L34.4 40.2L22.4 40.6L21 42.8L11 43Z", fill: "wood" },
  { d: "M21 12.6L28.6 12.2M21.2 17.6L28.8 17.2M23 23L30.6 21.2", w: 1.9 },
  { d: "M35.2 26.4Q33.4 31.4 35 36.2", w: 1.6 },
]);

export const CAMP = draw("camp", [
  { d: "M4.4 41.8L22.6 10.4L43.8 41.2Z", fill: "warning" },
  { d: "M22.8 11L18 41.6L30.6 41.4Z", fill: "paper" },
  { d: "M19.8 5.4L25.4 14.8M26.4 5.8L19.6 15", w: 2.2 },
  { d: "M3 43.4Q24 44.6 45 43", tone: "sub", w: 1.6 },
]);
