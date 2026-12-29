import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes,
});

/** Where a hypothesis stands: on paper, in the flask, or with its result. */

export const DRAFTED = draw("drafted", [
  { d: "M7 6.4L32.6 5L34 41.6L8.6 43Z", fill: "paper" },
  { d: "M13.4 14.6L26.4 14M13.8 21.4L23 21M14 28.2L19.6 28", tone: "sub", w: 1.8 },
  { d: "M22.4 37.6L24 30.4L39 12.4L44.4 17L29.4 34.8Z", fill: "warning" },
  { d: "M35.4 16.6L40.8 21.2M24 30.4L29.4 34.8", w: 1.8 },
]);

export const IN_THE_FLASK = draw("in-the-flask", [
  {
    d: "M18.6 5.4L18.8 18.4L6.4 38.4Q4.6 43.8 10.6 44L38 43.8Q43.6 43.4 41.6 38.2L29.4 18.2L29.6 5.2",
    fill: "paper",
    fillD:
      "M18.6 5.4L18.8 18.4L6.4 38.4Q4.6 43.8 10.6 44L38 43.8Q43.6 43.4 41.6 38.2L29.4 18.2L29.6 5.2Z",
  },
  {
    d: "M12 29.8Q18 26.6 24 29.6Q30 32.4 36.4 29.6L41.6 38.2Q43.6 43.4 38 43.8L10.6 44Q4.6 43.8 6.4 38.4Z",
    fill: "info",
  },
  { d: "M15.4 5.4L32.8 5.2", w: 3 },
  {
    d: `${ring(20, 37.4, 2.6, 2.6, -2, 0.3)}${ring(29.4, 36.4, 1.9, 1.9, -2, 0.3)}${ring(24, 22.6, 1.8, 1.8, -2, 0.3)}`,
    w: 1.8,
  },
]);

const SEAL = ring(24, 24, 19, 19, -2.2, 0.3);

export const HELD_UP = draw("held-up", [
  { d: SEAL, fill: "success" },
  { d: "M14 24.6L21.4 32.4L35.4 15.8", w: 4.6 },
]);

export const FELL = draw("fell", [
  { d: SEAL, fill: "danger" },
  { d: "M16 15.8L32.4 32.6M32.6 15.6L15.8 32.4", w: 4.6 },
]);

export const UNSURE = draw("unsure", [
  { d: SEAL, fill: "warning" },
  { d: "M17.4 18.4Q18 11.6 24.8 11.8Q31.8 12.4 31 18.8Q30 23 25 25L24.6 29.6", w: 4.2 },
  { d: dot(24.6, 35.8), w: 5 },
]);

/** What the test is: what is done, what it teaches, what winning looks like. */

export const LEVER = draw("lever", [
  { d: "M22.4 34L32.4 13.6", w: 3.6 },
  { d: ring(34, 10.4, 5.6, 5.6, -2.2, 0.3), fill: "danger" },
  { d: "M7 33.4L41 32.8L43.4 44L4.8 44.2Z", fill: "accent2" },
  { d: "M15 38.6L31.4 38.4", w: 1.8 },
  { d: "M7.6 25Q8 12.6 20.4 8.8M14.4 7L21.2 8.6L18 15", tone: "sub", w: 2 },
]);

export const MAGNIFIER = draw("magnifier", [
  { d: "M31 30.4L43.2 42.6", tone: "wood", w: 5.2 },
  { d: ring(19.6, 19.4, 15, 15, -2.2, 0.3), fill: "info" },
  { d: "M11.4 17.6Q13.4 11 20 10.4", w: 2 },
  { d: "M13 24.4L18 19.6L21.6 22.8L27 16.6", w: 2.4 },
]);

export const FINISH = draw("finish", [
  {
    d: "M9.8 6Q19.4 2.6 27.4 6.4Q35.6 10 43.8 6.8L43.4 27.2Q35 30.4 27 26.8Q18.8 23.4 10.2 26.6Z",
    fill: "paper",
  },
  { d: "M9.8 6Q14.4 4.2 18.4 4.6L18.6 15Q14 14.6 10 16.2Z", fill: "ink", w: 1.2 },
  { d: "M27.4 6.4Q31.4 8.2 35.6 8.4L35.4 18.4Q31 18.2 27.2 16.4Z", fill: "ink", w: 1.2 },
  { d: "M18.6 15Q23 15 27.2 16.4L27 26.8Q23 24.8 18.6 24.6Z", fill: "ink", w: 1.2 },
  { d: "M35.4 18.4Q39.6 18.4 43.6 17L43.4 27.2Q39.4 28.6 35.2 28.4Z", fill: "ink", w: 1.2 },
  { d: "M9.6 4L10.4 45", w: 3 },
]);

/** The three counts. */

export const OPEN_NOTES = draw("open-notes", [
  { d: "M24 12.4Q14.6 6.6 4.2 9.6L4.8 38.4Q15 35.4 24 41.4Z", fill: "paper" },
  { d: "M24 12.4Q33.4 6.4 43.8 9.4L43.2 38.2Q33 35.4 24 41.4Z", fill: "accent2" },
  { d: "M10 17.4Q14.4 16.6 18.6 18.6M10.2 24.4Q14.6 23.6 18.6 25.4", tone: "sub", w: 1.8 },
  { d: "M29.6 18.6Q34 16.6 38.4 17.2M29.8 25.4Q32.4 24.2 35 24.2", w: 1.8 },
]);

export const BALANCE = draw("balance", [
  { d: "M24 8L24.2 42", w: 2.8 },
  { d: "M14.6 43.6L33.8 43.2", w: 3 },
  { d: "M8.4 15.2L39.8 14.8", w: 2.6 },
  { d: "M8.6 15.4L4 29.4L14 29.2ZM39.6 15L34.2 29.2L44 29Z", w: 1.8 },
  { d: "M3 29.4L15.4 29.2Q14.4 35.2 9.2 35.4Q4 35.2 3 29.4Z", fill: "danger" },
  { d: "M32.8 29.2L45 29Q44 35 38.8 35.2Q33.8 35 32.8 29.2Z", fill: "success" },
  { d: ring(24, 6.4, 2.6, 2.6, -2, 0.3), fill: "warning", w: 1.8 },
]);

export const GAP_CARD = draw("gap-card", [
  { d: "M5 9.4L42.8 8L43.4 39.4L5.8 40.6Z", fill: "paper" },
  { d: "M12 17.6L35.6 16.8", w: 2.4 },
  { d: "M12.2 32.6L28 32.2", w: 2.4 },
  {
    d: "M12 25.2L15.4 25.1M19.6 25L23 24.9M27.2 24.8L30.6 24.7M34 24.6L36.4 24.5",
    tone: "warning",
    w: 3,
  },
]);

/** Work that has left the building. */
export const SHIPPED = draw("shipped", [
  { d: "M4.4 18.4L25.4 21.8L25.6 44L5.2 39.2Z", fill: "wood" },
  { d: "M25.4 21.8L38.8 15.8L38.4 36.8L25.6 44Z", fill: "wood" },
  { d: "M4.4 18.4L18.6 12.2L38.8 15.8L25.4 21.8Z", fill: "paper" },
  { d: "M12 15L32.4 18.8L32.2 25.4", w: 1.8 },
  { d: "M29.4 9.6Q35 3.4 43.4 4.4M37.6 3L44 4.6L40.4 10", tone: "sub", w: 2 },
]);
