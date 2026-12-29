import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* ── How an open space works, in the order the page says it ───────────────── */

/** Two have sat down, and the chair between them is still free. */
const WHOEVER_COMES = draw("whoever-comes", [
  {
    d: "M5.4 34L4.6 44M15.6 34L16.2 44M19.4 34L18.8 44M29.2 34L29.8 44M32.6 34L32 44M43 34L43.6 44",
    w: 2.4,
  },
  { d: "M19 17.4Q24.2 16.4 29.4 17.2L29.8 33.8L18.8 34Z", fill: "paper" },
  { d: "M23 20.8L23 30.4M26 20.8L26 30.4", w: 1.6 },
  { d: "M3.6 34.4Q2.8 20.6 10.4 20Q18 20.6 17.4 34.2Z", fill: "accent2" },
  { d: "M31 34.2Q30.4 20.6 37.8 20Q45.2 20.6 44.6 34.4Z", fill: "wood" },
  { d: ring(10.4, 12.4, 5.6, 5.8, -2.2, 0.3), fill: "paper" },
  { d: ring(37.8, 12.4, 5.6, 5.8, -2.2, 0.3), fill: "paper" },
]);

/** A road that winds where it likes, with the people on it. */
const OWN_WAY = draw("own-way", [
  {
    d: "M4.4 44Q22 40.6 28.8 35.8Q32.4 32.6 26.4 29.4Q11 22.4 13.4 16Q16 10 31.6 6.4L32.8 9.6Q23.4 13.2 23.2 17.2Q23.6 20.4 33.6 25.2Q45.8 31.2 42.4 37.8Q38.8 43 26.6 44.6Z",
    fill: "wood",
  },
  { d: "M31.4 33.6Q31 24.6 35.4 24.2Q40 24.6 39.6 33.4Z", fill: "accent2", w: 1.9 },
  { d: ring(35.4, 19.8, 3.5, 3.6, -2.2, 0.3), fill: "paper", w: 1.9 },
  { d: "M14.4 17.8Q14 11.4 17.2 11.2Q20.6 11.4 20.4 17.6Z", fill: "accent3", w: 1.7 },
  { d: ring(17.2, 7.8, 2.7, 2.8, -2.2, 0.3), fill: "paper", w: 1.7 },
]);

/** The clock is asleep: it doesn't say when. */
const WHEN_READY = draw("when-ready", [
  { d: "M12.4 37.6L8.6 43.4M30 37.6L33.8 43.4", w: 3 },
  { d: ring(10.8, 12.4, 5.8, 4.2, -2.4, 0.3, -40), fill: "warning" },
  { d: ring(31.6, 12.4, 5.8, 4.2, -0.6, 0.3, 40), fill: "warning" },
  { d: ring(21.2, 26.4, 14.6, 14.6, -2.1, 0.24), fill: "accent2" },
  { d: "M12.6 25.4Q15.8 29 19 25.4M23.4 25.4Q26.6 29 29.8 25.4", w: 2.4 },
  { d: "M19 33.2Q21.2 34.4 23.4 33.2", w: 2 },
  { d: "M21.2 14.4L21.2 16.6M33.2 26.4L31 26.4M9.2 26.4L11.4 26.4", w: 2 },
  { d: "M37 4.6L44 4.2L37.4 12L44.6 11.6M38.6 18.4L43 18.2L38.8 23L43.4 22.8", w: 2.1 },
]);

/** Sand still in the glass, and the tick already there. */
const WHEN_DONE = draw("when-done", [
  {
    d: "M9.4 7.4Q8.8 18.4 18.4 24Q8.8 29.6 9.4 40.8L30.8 40.6Q31.2 29.6 21.8 24Q31.2 18.4 30.6 7.2Z",
    fill: "paper",
  },
  {
    d: "M11.6 14.6Q20 16.6 28.8 14.4Q26.4 20.2 20.2 23.2Q13.8 20.4 11.6 14.6Z",
    fill: "wood",
    w: 1.7,
  },
  { d: "M11.4 40.4Q13 34.6 20.2 33Q27.4 34.4 29 40.4Z", fill: "wood", w: 1.7 },
  { d: "M6 6.2L34 5.8M6 42L25.4 41.8", w: 3.2 },
  { d: ring(35.4, 34.4, 9.2, 9.2, -2.2, 0.3), fill: "success", w: 2.1 },
  { d: "M30.6 34.8Q32.8 36.2 34.2 38.8Q36.6 33 41 30", w: 2.8 },
]);

/** Two feet, walking. */
const TWO_FEET = draw("two-feet", [
  { d: ring(17, 26, 5.8, 8.6, -2, 0.3, 18), fill: "wood" },
  { d: ring(12.6, 39.2, 4.6, 4.8, -2, 0.3, 18), fill: "wood" },
  { d: ring(35, 11.8, 5.8, 8.6, -2, 0.3, 18), fill: "wood" },
  { d: ring(30.6, 25, 4.6, 4.8, -2, 0.3, 18), fill: "wood" },
  {
    d: "M13.6 23.2L21.6 25.8M12.6 27.4L20 29.8M31.6 9L39.6 11.6M30.6 13.2L38 15.6",
    w: 1.7,
  },
]);

/** One to a principle, in the order of `OPEN_SPACE_PRINCIPLES`. */
export const PRINCIPLE_ART: readonly InkDrawing[] = [
  WHOEVER_COMES,
  OWN_WAY,
  WHEN_READY,
  WHEN_DONE,
  TWO_FEET,
];

/* ── The event's five parts ───────────────────────────────────────────────── */

const STALL = draw("stall", [
  { d: "M9.6 20L9.8 43M38.4 20L38.2 43", w: 2.8 },
  { d: "M5.4 29.4L42.6 29.2L41.4 36L6.8 36.2Z", fill: "wood" },
  {
    d: "M10.4 5.2L37.6 5L43.4 15.6Q41.4 21.8 36.2 18.4Q31 22.8 24 18.6Q17 22.8 11.8 18.4Q6.6 21.8 4.6 15.8Z",
    fill: "accent3",
  },
  { d: "M19.4 5.4L17.6 18.8M28.6 5.2L30.4 18.8", w: 1.9 },
]);

const WALL_CHART = draw("wall-chart", [
  { d: "M5 7.8L43 7.2L42.6 41.4L5.4 41.8Z", fill: "paper" },
  { d: "M5.2 16.4L42.8 16M17.8 7.8L18 41.4M30.4 7.6L30.2 41.4", w: 1.7 },
  { d: "M8.4 20.4L15 20.2L14.8 26.8L8.6 27Z", fill: "accent2", w: 1.7 },
  { d: "M20.8 31L27.4 30.8L27.2 37.4L21 37.6Z", fill: "accent3", w: 1.7 },
  { d: "M33 20.2L39.8 20L39.6 26.6L33.2 26.8Z", fill: "wood", w: 1.7 },
]);

const DAY_CLOCK = draw("day-clock", [
  { d: ring(24, 24, 18.6, 18.6, -2.1, 0.24), fill: "accent2" },
  { d: "M24 8.6L24 11.6M39.4 24L36.4 24M24 39.4L24 36.4M8.6 24L11.6 24", w: 2.4 },
  { d: "M24 24.6L24.2 14.6M24 24.6L31.4 28.6", w: 3.2 },
]);

const BOOKLET = draw("booklet", [
  { d: "M13.6 9.6L40.6 7L43 38.6L17 41.6Z", fill: "accent2" },
  { d: "M5.8 7L33.4 5.8L35 41L8 43Z", fill: "paper" },
  { d: "M9.4 12.4L15.4 9", w: 2.8 },
  { d: "M13.4 19.4L28.8 18.6M13.8 26L29.2 25.2M14.2 32.6L24.6 32", w: 2.2 },
]);

const KEYS = draw("keys", [
  { d: ring(24, 13.4, 9.8, 9.6, -1.4, 0.2), w: 2.4 },
  {
    d: "M13.4 17.6Q19.6 18.8 18.6 25.2Q17.6 28.4 14.8 29.4L13 40.4L10 43.4L7.2 40L9.4 37L7 34.6L9.6 32L9.2 28.6Q4.6 25.4 6.6 21Q9 17 13.4 17.6Z",
    fill: "warning",
  },
  {
    d: "M34.6 17.6Q28.4 18.8 29.4 25.2Q30.4 28.4 33.2 29.4L35 40.4L38 43.4L40.8 40L38.6 37L41 34.6L38.4 32L38.8 28.6Q43.4 25.4 41.4 21Q39 17 34.6 17.6Z",
    fill: "wood",
  },
  { d: `${dot(12.6, 22.4)}${dot(35.4, 22.4)}`, w: 4 },
]);

/** A part's picture, by its tab. */
export const PART_ART = {
  marketplace: STALL,
  agenda: WALL_CHART,
  day: DAY_CLOCK,
  proceedings: BOOKLET,
  setup: KEYS,
} as const satisfies Record<string, InkDrawing>;
