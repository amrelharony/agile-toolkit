import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** Where a step of the growth plan has got to, as one plant in one bed of earth. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** The bed they all grow in, on one line, so the four can stand in a row. */
const BED: InkStroke = {
  d: "M3.6 44.4Q3.4 36.6 10.6 35.4Q24 33.2 37.6 35.4Q44.8 36.6 44.6 44.4Z",
  fill: "wood",
};

const PETALS = [-90, -18, 54, 126, 198].map((deg, i): InkStroke => {
  const a = (deg * Math.PI) / 180;
  return {
    d: ring(24 + Math.cos(a) * 7, 12.4 + Math.sin(a) * 6.8, 4.9, 4.8, -2.2 + i * 0.5, 0.3),
    fill: "accent3",
    w: 2,
  };
});

/** Not begun: the seed drops into its hole, and the earth is still open over it. */
const SEED = draw("growth-seed", [
  {
    d: "M3.6 44.4L3.8 25.4Q9.4 22.8 15.4 24.6Q17.4 36.4 24.2 36.6Q31 36.2 32.8 24.6Q39 22.8 44.4 25.4L44.6 44.4Z",
    fill: "wood",
  },
  {
    d: "M24 13.4Q31.4 20.4 29.6 27.4Q27.8 32.4 23.8 32.4Q19.6 32.2 18.4 27.2Q17.2 20 24 13.4Z",
    fill: "warning",
  },
  { d: "M22.4 20.4Q21 23.4 21.6 26.6", tone: "sub", w: 1.7 },
  { d: "M9.4 32.4L12 32.2M36.4 31.6L39 31.8M10.4 39L13 39.2M35 39.2L37.8 39", tone: "sub", w: 1.8 },
  { d: "M19.4 6.4L19.6 12.4M24 3.6L24.1 9.2M28.6 6.2L28.4 12.2", tone: "sub", w: 1.7 },
]);

/** Under way: two leaves are up. */
const SPROUT = draw("growth-sprout", [
  { d: "M24.2 35Q23.2 27 24.4 18.6", w: 2.8 },
  { d: "M24 27.6Q11.6 28.6 7 16.4Q20.6 14 24 27.6Z", fill: "moss" },
  { d: "M24.4 20Q25.6 6.6 40.8 6.4Q40.2 20.6 24.4 20Z", fill: "moss" },
  BED,
]);

/** Done: it flowers. */
const FLOWER = draw("growth-flower", [
  { d: "M24.2 35Q23.4 28 24.2 19.6", w: 2.8 },
  { d: "M24 33.6Q14.4 33.8 11.4 25.2Q21.6 24 24 33.6Z", fill: "moss", w: 2 },
  { d: "M24.2 30.6Q26.2 21.8 36.4 22.6Q34.4 31.6 24.2 30.6Z", fill: "moss", w: 2 },
  ...PETALS,
  { d: ring(24, 12.4, 4.2, 4.1, -2.2, 0.3), fill: "warning", w: 2 },
  BED,
]);

/** Dropped: one leaf, down on the ground. */
const FALLEN_LEAF = draw("growth-fallen-leaf", [
  { d: "M3.4 41.4Q14 39.6 24.4 41Q35 42.2 44.6 40.8", w: 2.4 },
  {
    d: "M8.6 34.8Q10.4 18.6 26.6 17.4Q36.4 17 41.8 22.8Q36.4 37 21.8 38Q14 38.4 8.6 34.8Z",
    fill: "wood",
  },
  { d: "M5 38.4Q18 29.4 36.6 23.8M17.6 31.2L17 24.4M25.4 27.8L25.2 21.4M22 29.2L28.8 33", w: 1.8 },
  { d: "M11.4 7.2Q17.4 13.4 24.4 9Q29 6.2 32.6 10.6", tone: "sub", w: 1.8 },
]);

/** The step's status, as its plant. */
export const PLAN_PLANTS = {
  todo: SEED,
  doing: SPROUT,
  done: FLOWER,
  dropped: FALLEN_LEAF,
} as const;
