import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Velocity: how many finished cards the team carries out of a sprint. */
export const SPRINT_LOAD = draw("sprint-load", [
  { d: "M13.6 21.4L14.6 5.6L25.6 6.4L24.6 21.6Z", fill: "paper" },
  { d: "M17.6 11.2L22 11.5M17.4 15L21.6 15.3", tone: "sub", w: 1.6 },
  { d: "M26 21.4L23.4 8.8L33.8 6.6L36.4 21.2Z", fill: "warning" },
  { d: "M7.4 20.4L45.6 17.2", w: 2.8 },
  { d: "M7.2 20.6L38 18.8L31.4 34.4L15.8 34.6Z", fill: "success" },
  { d: "M29.4 34.4L34.4 43.4M34.4 43.4L37.6 43.2", w: 2.6 },
  { d: ring(14.4, 38.4, 6.4, 6.2, -2.2, 0.3), fill: "wood" },
  { d: dot(14.4, 38.4), w: 3 },
  { d: "M20.6 45L45 44.4", tone: "sub", w: 1.6 },
]);

/**
 * What one person does in one day: somebody at their desk with a pile of
 * finished cards, the sun over it. For the points per person-day.
 */
export const PERSON_DAY = draw("person-day", [
  { d: ring(36, 11.4, 5, 5, -2.2, 0.3), fill: "warning" },
  { d: "M36 3.6L36.1 2.6M43.6 11.2L45 11.1M41.6 5.8L42.6 4.8M41.8 16.8L42.8 17.8", w: 1.9 },
  { d: ring(15.4, 13.4, 6.8, 7, -2.2, 0.3), fill: "wood" },
  { d: "M3.6 36.2Q3.8 23.4 15.2 23Q26.8 23.4 27.4 36Z", fill: "accent2" },
  { d: "M30.4 32L43.4 31.4L43.8 36.2L30.6 36.4Z", fill: "paper", w: 1.9 },
  { d: "M29.4 27.2L42.2 27L42.4 31.6L29.6 32Z", fill: "success", w: 1.9 },
  { d: "M31 22.8L43.6 22.2L43.8 26.8L31.2 27.2Z", fill: "paper", w: 1.9 },
  { d: "M2.8 36.8Q24 35.6 45.2 36.6", w: 2.8 },
  { d: "M8.4 37.4L8 45M39.8 37.2L40.2 44.8", w: 2.6 },
]);
