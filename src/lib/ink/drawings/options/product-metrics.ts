import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* The page's views: the methods it holds, each by its own picture. */

/** The one number everything is steered by. */
export const NORTH_STAR = draw("north-star", [
  {
    d: "M24 5.4L29.6 17.4L42.8 18.8L33 27.8L35.8 40.8L24.2 34.2L12.6 41L15.2 27.8L5.2 19L18.4 17.4Z",
    fill: "warning",
  },
  {
    d: "M24 5.4L24.2 25.4M42.8 18.8L24.2 25.4M35.8 40.8L24.2 25.4M12.6 41L24.2 25.4M5.2 19L24.2 25.4",
    w: 1.3,
  },
  { d: "M9.4 6.6L12.4 9.6M38.8 6.4L35.8 9.4M44.6 32L41 30.8M3.6 32.2L7.2 31", tone: "sub", w: 1.6 },
]);

export const HEART = draw("heart", [
  {
    d: "M24.2 42.6Q9.6 32.4 5.2 22.6Q2.6 11.8 11.6 8Q19.6 6 24 14.4Q29 5.8 37 8.2Q45.4 12.4 42.8 22.8Q38.4 32.6 24.2 42.6Z",
    fill: "danger",
  },
  { d: "M10.6 20.4Q10 14.6 15 13", tone: "paper", w: 2.4 },
]);

export const FUNNEL = draw("funnel", [
  { d: "M4.6 9.6L43.4 9L30.4 26.4L30 43.4L18.4 39.4L18 26.6Z", fill: "accent" },
  { d: ring(24, 9.4, 19.6, 4.6, -2.4, 0.3), fill: "paper" },
  { d: "M11.8 19Q24 22.6 36.4 18.6M18 26.6Q24.2 28.6 30.4 26.4", w: 1.6 },
]);

/** Every metric there is: a hand of cards, each with its little line. */
export const ALL_METRICS = draw("all-metrics", [
  { d: "M4.6 13.4L22.8 5.4L33.8 31.4L15.8 39.4Z", fill: "accent2" },
  { d: "M16.6 11.4L43 10.4L44.4 42.4L17.6 43.4Z", fill: "paper" },
  { d: "M22 18L33.4 17.6", tone: "sub", w: 1.8 },
  { d: "M22 36.4L27.6 30L32.4 32.6L39.4 23.4", tone: "accent", w: 2.6 },
]);

/* HEART's five: what each of them looks like in somebody who uses the product. */

export const HAPPINESS = draw("happiness", [
  { d: ring(24, 24, 19, 18.8, -2.2, 0.3), fill: "warning" },
  { d: `${dot(17, 18.6)}${dot(30.6, 18.4)}`, w: 4.4 },
  { d: "M12.8 25.6Q24 28.4 35.2 25.2Q33.4 36.6 24 36.8Q14.8 36.6 12.8 25.6Z", fill: "paper" },
]);

/** How often they use it: a finger on the button, again and again. */
export const ENGAGEMENT = draw("engagement", [
  { d: "M9 5.4Q6 12.4 9.4 18.6M32.8 5.2Q36 12.2 32.6 18.4", tone: "sub", w: 1.8 },
  { d: "M14.6 8.2Q13 12.2 14.8 16M27.2 8Q28.8 12 27 15.8", tone: "sub", w: 1.8 },
  {
    d: "M17.8 30.6L17.6 13.4Q18 10 21 10Q24.2 10.2 24.2 13.4L24.4 24.2L37.4 26.8Q41.6 28 41 32.4L38.8 44L20.4 44.2L10.4 33.4Q9.4 29.6 13 28.8Z",
    fill: "accent3",
  },
  { d: "M30.2 25.6L30.2 31.4M35.6 26.6L35.4 32", w: 1.7 },
]);

/** People who start: the seed has come up. */
export const ADOPTION = draw("adoption", [
  { d: "M24 37.6Q23.2 27.4 24.6 17.6", w: 2.6 },
  { d: "M24.4 21Q26.4 9.8 41.6 8.4Q41 21.6 24.4 23.6Z", fill: "moss" },
  { d: "M24 28.4Q21.6 18.2 7.4 17.2Q9 29.2 24 31Z", fill: "moss" },
  { d: "M4.6 43.4Q8 36.4 18.4 36.8Q30 34.6 37.4 37.8Q42.6 39.6 43.8 43.2Z", fill: "wood" },
]);

/** People who come back: the way out and in again at the same door. */
export const RETENTION = draw("retention", [
  { d: "M20.6 42.6L20.4 14.4Q20.6 5.6 30.4 5.4Q40.6 5.6 40.8 14.6L41 42.4Z", fill: "accent2" },
  { d: dot(35.6, 25.6), w: 4 },
  { d: "M20.4 15.8Q5.6 14.6 4.8 24.8Q5 34.6 17.6 34.6" },
  { d: "M12.2 28.8L18 34.6L12.6 40.2" },
  { d: "M14.4 43.6Q30 44.8 45 43.4", tone: "sub", w: 1.6 },
]);

/** The job got done. */
export const TASK_SUCCESS = draw("task-success", [
  { d: "M7 9.4L37 8.4L38.4 40.8L7.8 41.6Z", fill: "paper" },
  { d: "M12.6 23.4Q17.4 27 20.2 33.6Q28.4 15 43.6 5.2", tone: "success", w: 4.6 },
]);

export const HEART_ART = {
  happiness: HAPPINESS,
  engagement: ENGAGEMENT,
  adoption: ADOPTION,
  retention: RETENTION,
  "task-success": TASK_SUCCESS,
} as const;
