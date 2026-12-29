import { ring } from "../../pen";
import {
  OPTION_PEN,
  OPTION_VIEWBOX,
  type InkDrawing,
  type InkStroke,
  type InkTone,
} from "../../types";

/**
 * The parking lot: a car from above for every point still parked, and where a
 * point can go once the meeting comes back to it.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const cars = new Map<InkTone, InkDrawing>();

/** A parked car from above, its nose to the right, in anybody's paint ("paper": nobody's). */
export function carIn(paint: InkTone): InkDrawing {
  const parked = cars.get(paint) ?? car(paint);
  cars.set(paint, parked);
  return parked;
}

const car = (paint: InkTone) =>
  draw(`parked-car-${paint}`, [
    { d: "M10.6 12.2L17 11.8M31 11.6L37.4 11.8M10.8 36L17.2 36.4M31.2 36.4L37.6 36", w: 4 },
    {
      d: "M9.6 13.2Q4.4 13.8 4 19.4Q3.4 24 4 28.8Q4.6 34.4 9.8 35L34.6 35.2Q41.8 34.8 43.8 29.6Q45.2 24 43.8 18.6Q41.6 13.4 34.4 13Z",
      fill: paint,
    },
    {
      d: "M28.4 16.4Q33.8 17.4 34.6 24Q33.8 30.8 28.4 31.8L24.8 29.4Q25.8 24 24.8 18.8Z",
      fill: "paper",
      w: 2,
    },
    { d: "M12.6 17L15.4 19.2Q14.4 24 15.4 28.8L12.6 31.2Q9 24 12.6 17Z", fill: "paper", w: 2 },
    { d: "M26.4 12.8L25.2 9.4M26.4 35.4L25.4 38.8", w: 2.4 },
    {
      d: "M39.4 15.2L42.6 18.2L42.4 20.6L39.2 17.8ZM42.4 27.6L42.6 30L39.4 33L39.2 30.4Z",
      fill: "warning",
      w: 1.5,
    },
  ]);

export const CAR = carIn("accent");

/** Two balloons, one answering the other: the point was talked over. */
export const TALKED_OVER = draw("talked-over", [
  {
    d: "M7.2 4.6L29 4Q32.6 4 32.6 7.6L32.8 19.2Q32.8 22.8 29.2 22.8L16.6 23.2L10.4 29L10.6 23.2L7.4 23.2Q3.8 23.2 3.8 19.6L3.6 8.2Q3.6 4.6 7.2 4.6Z",
    fill: "info",
  },
  {
    d: "M20.4 21.4L40.6 20.8Q44.4 20.8 44.4 24.6L44.6 34Q44.6 37.6 41 37.8L38.6 37.8L39 43.6L32 38L20.8 38.2Q17 38.2 17 34.6L16.8 25Q16.8 21.4 20.4 21.4Z",
    fill: "paper",
  },
  { d: "M9.4 10.8L26.8 10.4M9.6 16.4L20 16.2", w: 1.8 },
  { d: "M23.4 27.8L38 27.4M23.6 32.4L33 32.2", w: 1.8 },
]);

/** Story cards on a pile: the backlog. */
export const BACKLOG_PILE = draw("backlog-pile", [
  { d: "M9.4 18.6L41.4 21L39.6 42.6L7.6 40.2Z", fill: "paper" },
  { d: "M6.2 13.2L38.6 12.4L39.4 35L7 35.8Z", fill: "paper" },
  { d: "M9 6.6L41.6 4.8L42.8 28.4L10.2 30.2Z", fill: "accent" },
  { d: "M15.2 13L34 12M15.6 18.6L36.6 17.4M16 24L27.4 23.4", w: 1.9 },
]);

/** A spanner turning a nut: something to change, from the retro. */
export const SPANNER = draw("retro-spanner", [
  {
    d: "M42.8 10.6Q45.4 17.4 40.2 22Q35.8 25.4 30.4 23.4L13.4 42.4Q9.6 45.2 6.2 42Q3 38.4 6 34.8L24.8 18Q23 12.4 26.6 8.2Q31 3.4 37.6 5.6L31.4 11.8L32.2 16.4L36.8 17Z",
    fill: "accent2",
  },
  { d: ring(10, 38.4, 1.9, 1.9, -2, 0.3), w: 1.7 },
  { d: "M34.4 32.2L40.6 31.6L44 36.8L41.2 42.6L35 43.2L31.6 38Z", fill: "warning" },
  { d: ring(37.8, 37.4, 2.4, 2.4, -2, 0.3), fill: "paper", w: 1.7 },
]);

/** A bin with a ball of paper on its way in: no longer needed. */
export const BIN = draw("dropped-bin", [
  { d: "M10 20.6L38 20L35 41.4Q34.6 44 32 44L16 44.4Q13.4 44.4 13 41.8Z", fill: "sub" },
  { d: "M7 20.8L41 20", w: 3.4 },
  { d: "M19 27L20.2 38.4M24 26.8L24 38.4M29.2 26.8L28 38.2", w: 1.9 },
  { d: "M20.4 7.4L26.2 3.8L32 6.4L32.6 12.2L26.4 15L20.6 12.6Z", fill: "paper", w: 2 },
  { d: "M24 8.2L27.4 10.4L26 13", w: 1.5 },
]);

/** Two bays, both taken: every point parked. */
export const PARKED_ROW = draw("parked-row", [
  { d: "M3.8 4.4L4.2 43.6M24 4.2L24.2 43.6M44.2 4.4L43.8 43.4", w: 2.4 },
  {
    d: "M8 13Q8.2 7.4 14 7.2Q19.8 7.4 20 13L20.2 35Q19.8 40.6 14.2 40.8Q8.4 40.6 8 35Z",
    fill: "accent",
    w: 2.1,
  },
  { d: "M10.4 18.8Q14 15.8 17.8 18.6L17 22.6L11.2 22.8Z", fill: "paper", w: 1.6 },
  { d: "M11 33L17.2 32.8", w: 1.9 },
  {
    d: "M28.2 13Q28.4 7.4 34.2 7.2Q40 7.4 40.2 13L40 35Q39.8 40.6 34 40.8Q28.4 40.6 28 35Z",
    fill: "warning",
    w: 2.1,
  },
  { d: "M30.6 18.8Q34.2 15.8 38 18.6L37.2 22.6L31.4 22.8Z", fill: "paper", w: 1.6 },
  { d: "M31 33L37.2 32.8", w: 1.9 },
]);

/** The barrier is up and a car drives out: each point leaves the lot decided. */
export const DRIVING_OUT = draw("driving-out", [
  { d: "M8.6 17.4L33.6 3.4L36 7.8L11 22Z", fill: "danger", w: 2 },
  { d: "M4.4 43.6L4.6 20Q4.8 17 7.8 17Q10.8 17 11 20L11.4 43.4Z", fill: "sub", w: 2 },
  {
    d: "M15.4 37.8L15.6 30.4Q15.8 28 18.4 27.6L22 21.6Q22.8 20.2 24.6 20.2L33.4 20Q35.2 20 36.2 21.4L39.6 27.2Q44.6 28 44.8 31.6L44.8 37.6Z",
    fill: "accent",
  },
  { d: "M29.6 20.4L29.8 27.8M20 27.8L38.6 27.4", w: 1.8 },
  { d: ring(22.4, 38.6, 4, 4, -2, 0.3), fill: "paper" },
  { d: ring(37.4, 38.4, 4, 4, -2, 0.3), fill: "paper" },
]);
