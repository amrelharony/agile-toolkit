import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The five things SPACE asks about, each as one object. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Satisfaction: a heart. */
const HEART = draw("space-heart", [
  {
    d: "M24 42.6Q5.4 29.6 4.6 17.4Q4.6 6.8 13.8 6.6Q21 6.8 24.2 14.4Q27.6 6.6 35 6.8Q43.6 7.4 43.4 17.6Q42.4 29.8 24 42.6Z",
    fill: "danger",
  },
  { d: "M11.2 18.8Q11 13.4 15.4 12.4", tone: "paper", w: 2.4 },
]);

/** Performance: what was aimed at was hit. */
const TARGET_HIT = draw("space-target-hit", [
  { d: ring(21, 27, 16.6, 16.8, -2.2, 0.3), fill: "info" },
  { d: ring(21, 27, 10.2, 10.4, -1.8, 0.3), fill: "paper", w: 2 },
  { d: ring(21, 27, 4, 4.1, -2, 0.3), fill: "danger", w: 2 },
  { d: "M21.2 26.8L38.4 9.2", w: 2.8 },
  { d: "M36.4 11.2L36.8 5.2L42.4 2.8L42.8 6.6L46 7.2L43 12.2Z", fill: "warning", w: 2 },
]);

/** One shoe's print, its heel apart from its sole. */
const print = (x: number, y: number, fill: InkStroke["fill"]): InkStroke[] => [
  {
    d: `M${x} ${y + 13}Q${x - 1.6} ${y + 5} ${x + 1.2} ${y + 1.4}Q${x + 5} ${y - 2} ${x + 8.8} ${y + 1.6}Q${x + 11.4} ${y + 6} ${x + 9.4} ${y + 13}Z`,
    fill,
  },
  {
    d: `M${x + 0.4} ${y + 17}L${x + 9} ${y + 17}Q${x + 9.6} ${y + 23.6} ${x + 4.8} ${y + 23.8}Q${x} ${y + 23.4} ${x + 0.4} ${y + 17}Z`,
    fill,
    w: 2,
  },
];

/** Activity: steps taken, left and right. */
const FOOTSTEPS = draw("space-footsteps", [
  ...print(8.4, 20.4, "wood"),
  ...print(28.4, 5.2, "wood"),
]);

/** Communication: one speaks, and the other answers. */
const TWO_BALLOONS = draw("space-two-balloons", [
  {
    d: "M7.4 4.8L28.6 4.4Q32.2 4.6 32.2 8.2L32 19.6Q31.8 22.8 28.4 23L16.4 23.2L9.6 29.6L10 23.2L7.4 23Q4.2 22.8 4.2 19.4L4.2 8.2Q4.2 5 7.4 4.8Z",
    fill: "accent2",
  },
  { d: "M10.6 11.2L25.6 10.8M10.6 16.8L20.4 16.6", w: 2 },
  {
    d: "M20.4 21.4L41 21Q44.2 21.2 44.2 24.6L44 34.8Q43.8 38 40.6 38.2L38.6 38.2L39.2 44.6L32 38.4L20.6 38.6Q17.4 38.4 17.4 35.2L17.4 24.6Q17.4 21.6 20.4 21.4Z",
    fill: "paper",
  },
  { d: "M23.4 27.4L38.2 27.2M23.4 32.6L33 32.4", w: 2 },
]);

/** Efficiency: how long it takes to get through. */
const STOPWATCH = draw("space-stopwatch", [
  { d: "M20.4 4.4L27.8 4.2M24 4.4L24.1 10.2", w: 3 },
  { d: "M37.4 11.4L41 15", w: 3 },
  { d: ring(24, 27.4, 16.8, 16.6, -2.2, 0.3), fill: "accent" },
  { d: ring(24, 27.4, 11.8, 11.6, -1.8, 0.3), fill: "paper", w: 1.9 },
  { d: "M24 27.6L30.4 20.8", w: 2.6 },
  { d: "M24 18.4L24 19.8M33 27.4L31.8 27.4M24 36.4L24 35M15 27.4L16.2 27.4", tone: "sub", w: 1.8 },
]);

export const SPACE_PICTURES = {
  satisfaction: HEART,
  performance: TARGET_HIT,
  activity: FOOTSTEPS,
  communication: TWO_BALLOONS,
  efficiency: STOPWATCH,
} as const;
