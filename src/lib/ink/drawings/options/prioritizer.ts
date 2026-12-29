import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** What each prioritization method looks at, one picture a method. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const pail = (x: number, y: number): string =>
  `M${x} ${y}L${x + 10} ${y - 0.2}L${x + 8.6} 43.8L${x + 1.4} 44Z`;

/** MoSCoW: four buckets, and a card on its way into the first. */
export const FOUR_BUCKETS = draw("four-buckets", [
  { d: pail(2.2, 25), fill: "danger" },
  { d: pail(13.6, 28.4), fill: "accent" },
  { d: pail(25, 31.8), fill: "warning" },
  { d: pail(36.2, 35.2), fill: "paper", tone: "sub" },
  { d: "M3.4 5.4L14.6 3.6L16.2 14.4L5 16.2Z", fill: "paper" },
  { d: "M6.6 9L12.2 8.2", tone: "sub", w: 1.6 },
  { d: "M8.4 18.6L8.2 22.4", tone: "sub", w: 1.8 },
]);

/** WSJF: the short job drives out in front of the long one. */
export const SHORT_JOB_FIRST = draw("short-job-first", [
  { d: "M2 14.6L15.6 14.2L15.8 35.6L2.2 36Z", fill: "accent2" },
  { d: "M15.6 21.4L20.4 21.2L23.2 27.4L23.2 35.6L15.8 35.8Z", fill: "accent2" },
  { d: "M27.8 36L28 28.6L31.2 27.6L34.4 21L41.4 20.8L43.2 27.8L46 29L45.8 35.8Z", fill: "warning" },
  { d: "M34.2 27.4L36.2 23.6L39.6 23.4L40.6 27.2Z", fill: "paper", w: 1.6 },
  {
    d: `${ring(6.8, 37, 3)}${ring(18.6, 37, 3)}${ring(32.4, 37, 3)}${ring(41.6, 37, 3)}`,
    fill: "paper",
    w: 2.2,
  },
  { d: "M2.4 42.6Q24 43.6 46 42.4", tone: "sub", w: 1.7 },
  { d: "M29.4 13.8L44 13.4M39.8 9L44.6 13.4L40 18", w: 2.2 },
]);

/** RICE: how many it reaches, and how loud it is there. */
export const CALLED_OUT = draw("called-out", [
  { d: "M3.4 18.4L10.4 18L21.6 8.4L22.4 32.6L11 26.4L4 26.6Z", fill: "danger" },
  { d: "M7.6 26.6L10.2 36.6L14.6 36L12.8 27.6", fill: "danger", w: 2 },
  { d: "M26.4 15.4Q29 20.4 26.8 25.6M30.6 11.4Q34.8 20.2 31 29", tone: "sub", w: 1.8 },
  { d: "M20.4 45.4Q20.8 38.6 26 38.6Q31 38.8 31.2 45.2Z", fill: "info", w: 2 },
  { d: ring(25.8, 35, 3.4), fill: "paper", w: 2 },
  { d: "M34.4 45.2Q34.8 36.4 40.4 36.4Q45.6 36.6 45.8 45Z", fill: "moss", w: 2 },
  { d: ring(40.2, 32.4, 3.8), fill: "paper", w: 2 },
]);

/** Value/Effort: the four panes, and a job in the one to do first. */
export const FOUR_PANES = draw("four-panes", [
  { d: "M7.6 4.6L25.6 4.4L25.8 21.8L7.8 22Z", fill: "success" },
  { d: "M25.6 4.4L44 4.2L44.2 21.6L25.8 21.8Z", fill: "accent2" },
  { d: "M7.8 22L25.8 21.8L26 39.2L8 39.4Z", fill: "paper" },
  { d: "M25.8 21.8L44.2 21.6L44.4 39L26 39.2Z", fill: "danger" },
  { d: ring(16.4, 13, 3.8), fill: "warning", w: 2 },
  { d: "M3.4 40.8L3 6.4M7.4 44.2L43 44M39.8 41.4L43.6 44L40 46.4M0.8 9.6L3 5.6L5.6 9.4", w: 1.8 },
]);

/** ICE: a cube of it, quick to take and gone soon. */
export const ICE_CUBE = draw("ice-cube", [
  {
    d: "M4.6 41.6Q3.6 38 12 37.8L38.4 37.6Q45.4 38.4 43.8 42Q40 45.4 23.6 45.2Q7 45 4.6 41.6Z",
    fill: "info",
    w: 1.8,
  },
  { d: "M8.4 13.4L22.6 19.8L22.8 41.2L9.2 34.6Z", fill: "info" },
  { d: "M22.6 19.8L39.6 13L39 34.2L22.8 41.2Z", fill: "accent2" },
  { d: "M8.4 13.4L25.2 6.8L39.6 13L22.6 19.8Z", fill: "paper" },
  { d: "M12.6 19.4L12.8 26.4M16.4 21.2L16.6 24.6M34.6 19.4L34.4 24", tone: "sub", w: 1.7 },
]);

/** Kano: one is delighted, the other shrugs. */
export const TWO_FACES = draw("two-faces", [
  { d: ring(33.4, 30.4, 12.4, 12.6, -2, 0.3), fill: "paper", tone: "sub" },
  { d: `${dot(29.6, 27.6)}${dot(38.2, 27.4)}`, w: 3 },
  { d: "M29 35.2L38.4 34.8", w: 2 },
  { d: ring(16.4, 17.6, 13.8, 13.6, -2.4, 0.3), fill: "warning" },
  { d: "M9.4 14.6Q11.4 11.6 13.4 14.4M19 14.2Q21 11.4 23 14.2", w: 2 },
  { d: "M8.6 19.8L24.2 19.4Q23.4 27 16.6 27.2Q9.8 27 8.6 19.8Z", fill: "danger", w: 2 },
]);

/** Cost of Delay: time runs through the glass, and it is money. */
export const MONEY_RUNS_OUT = draw("money-runs-out", [
  {
    d: "M10.6 6.8L37.4 6.4Q37.6 16.4 26.4 23.8Q37.8 31.4 37.6 41.4L10.4 41.6Q10.8 31.2 21.8 23.8Q10.4 16.4 10.6 6.8Z",
    fill: "paper",
  },
  { d: "M14.4 13.4L33.8 13.2Q31.4 18.4 24.2 22.4Q17 18.6 14.4 13.4Z", fill: "warning", w: 1.8 },
  { d: "M7.2 6.8L41 6.4M7 41.8L41.2 41.4", w: 3.4 },
  { d: ring(24, 28, 2.8, 2.4), fill: "warning", w: 1.8 },
  { d: `${ring(18.4, 37.4, 4, 2.6)}${ring(29.4, 37.2, 4, 2.6)}`, fill: "warning", w: 1.8 },
  { d: ring(24, 34.6, 4.2, 2.6), fill: "warning", w: 1.8 },
]);
