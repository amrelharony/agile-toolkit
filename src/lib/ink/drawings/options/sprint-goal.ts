import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The four steps to a sprint goal, each as the thing it writes. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** The business objective: what the sprint is aimed at. */
export const OBJECTIVE = draw("objective", [
  { d: "M14.6 35.4L9.4 44.4M29.8 35.8L34.6 44.2", w: 2.6 },
  { d: ring(22, 22.6, 17.6, 17.4, -2.2, 0.3), fill: "danger" },
  { d: ring(22, 22.6, 11.4, 11.2, -1.4, 0.3), fill: "paper", w: 1.9 },
  { d: ring(22, 22.6, 5.2, 5.2, -2.6, 0.3), fill: "danger", w: 1.9 },
  { d: "M22.4 22.2L41.4 7.4", w: 2.6 },
  { d: "M37.2 10.8L37.6 4.2L42.2 3.4L42 7L45.2 7.6L43.6 12Z", fill: "accent", w: 1.9 },
]);

/** The sprint goal: one flag for the team to walk to. */
export const GOAL = draw("goal", [
  { d: "M10.6 44L11.4 4.4", w: 2.8 },
  {
    d: "M11.6 6.4Q19.4 2.8 27.2 6Q34.8 9 44 5.6L39.6 16.4L44.2 27Q35 30.2 27.2 27.2Q19.2 24.2 11 27.6Z",
    fill: "accent",
  },
  { d: "M17.6 13.6Q23.4 11.8 31.4 14.6M17.4 20Q22 18.4 27.6 20.2", w: 1.9 },
  { d: "M3.4 44.2Q14 42.4 26.4 44", tone: "sub", w: 1.6 },
]);

/** The acceptance criteria: a list to tick off at the review. */
export const CRITERIA = draw("criteria", [
  { d: "M8.4 4.8L39.8 4L41 43.4L7.4 44.2Z", fill: "paper" },
  {
    d: "M12.6 11.4L18.8 11.2L19 17.2L12.8 17.4ZM12.8 21.6L19 21.4L19.2 27.4L13 27.6Z",
    fill: "success",
    w: 1.7,
  },
  { d: "M13 31.8L19.2 31.6L19.4 37.6L13.2 37.8Z", w: 1.7 },
  { d: "M13.8 13.4L16 16.2L21.8 8.6M14 23.6L16.2 26.4L22 18.8", w: 2.6 },
  { d: "M25.4 14.4L35.4 14.2M25.6 24.6L35.8 24.4M25.8 34.8L32.8 34.6", w: 2 },
]);

/** The key results: how far each measure has come. */
export const RESULTS = draw("results", [
  { d: "M17.4 3.8L30.6 3.6L31.2 44L17 44.2Z", fill: "paper" },
  { d: "M17.3 23.4L30.9 23L31.2 44L17 44.2Z", fill: "accent", w: 1.9 },
  { d: "M17.4 9.8L21.8 9.7M17.4 16.4L24 16.3M17.2 30.2L23.8 30.1M17.2 37L21.6 36.9", w: 1.8 },
  { d: "M45 17.4L34.8 23.2L45 28.8Z", fill: "warning", w: 2 },
  { d: "M5.4 41.4L5.6 26M2.8 29.6L5.6 25.4L9 29.4", tone: "sub", w: 1.8 },
]);
