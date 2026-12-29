import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/**
 * The four buckets as one house being built: what it can't stand without, what
 * it is poor without, what makes it nice, and what stays on the plan. The house
 * is the same in all of them, and the bucket's own part is the painted one.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const WALLS = "M11 21.6L37 21.4L37.4 41L10.8 41.2Z";
const ROOF = "M4.6 23.2L23.8 6L43.4 22.8Z";
/** The house as the later buckets find it: standing already, so only a line. */
const STANDING: InkStroke[] = [
  { d: WALLS, fill: "paper", tone: "sub", w: 1.7 },
  { d: ROOF, fill: "paper", tone: "sub", w: 1.7 },
];

/** Must: ground, walls and a roof. */
export const HOUSE_STANDS = draw("house-stands", [
  { d: WALLS, fill: "warning" },
  { d: "M19.8 41L20 30.2L28 30L28.2 41", w: 2 },
  { d: ROOF, fill: "danger" },
  { d: "M6.4 41L41.8 40.6L42 45L6.2 45.2Z", fill: "wood" },
]);

/** Should: a door and a window. */
export const HOUSE_DOOR = draw("house-door", [
  ...STANDING,
  { d: "M4 44.8Q24 45.8 44 44.6", tone: "sub", w: 1.6 },
  { d: "M13.4 44.4L13.6 28.4L23 28.2L23.2 44.6Z", fill: "accent" },
  { d: dot(20.2, 37.2), w: 3 },
  { d: "M26 27.4L33.6 27.2L33.8 35.6L26.2 35.8Z", fill: "warning" },
  { d: "M29.8 27.4L30 35.6M26.2 31.6L33.6 31.4", w: 1.6 },
]);

/** Could: flowers in front of it. */
export const HOUSE_FLOWERS = draw("house-flowers", [
  ...STANDING,
  { d: "M4 45Q24 46 44 44.8", tone: "sub", w: 1.6 },
  { d: "M11.4 44.8Q11 39 11.6 34.4M24 45Q24.4 37 23.8 30.6M36.6 44.8Q37 40 36.4 35.4", w: 2 },
  { d: "M11.6 42.4Q6.4 41.8 5.6 37.8Q10.4 38.2 11.4 42.2", fill: "moss", w: 1.6 },
  { d: "M24.2 41.8Q30 41 30.8 36.4Q25.2 37 24.2 41.4", fill: "moss", w: 1.6 },
  { d: "M36.8 43Q42 42.4 43 38.6Q38 39 36.8 42.6", fill: "moss", w: 1.6 },
  { d: ring(11.4, 31, 4.6, 4.4, -2.2, 0.3), fill: "plum" },
  { d: ring(23.8, 26.4, 5.4, 5.2, -2, 0.3), fill: "danger" },
  { d: ring(36.4, 32, 4.6, 4.4, -2.4, 0.3), fill: "warning" },
  { d: `${dot(11.2, 31)}${dot(23.6, 26.4)}${dot(36.2, 32)}`, w: 2.8 },
]);

/** Won't, this time: a pool that stays on the plan. */
export const HOUSE_PLAN = draw("house-plan", [
  { d: "M7.2 7L40.8 6.4L41 37.4Q24 39 7.4 37.8Z", fill: "paper" },
  {
    d: "M13.2 20.8L13.4 14.8M21.6 14.6L21.8 20.6L13.2 20.8M11.2 16L17.4 10.8L23.8 15.8",
    tone: "sub",
    w: 1.6,
  },
  {
    d: "M18.6 23.6Q22 21.6 25.6 21.4M28.8 21.4Q33 21.4 35.6 23.4M37 26Q37.2 29 34.6 30.8M31.6 32.2Q28.4 33 24.8 32.6M21.6 32Q18.4 31.2 17.2 29.2M16.8 26.8Q16.8 25.6 17.4 24.6",
    fill: "info",
    fillD: "M27 21.4Q37 21.4 37.2 27Q37 32.8 27 32.8Q17 32.6 16.8 27Q17 21.6 27 21.4Z",
    w: 1.8,
  },
  {
    d: "M22 26.4Q24 25 26 26.4Q28 27.8 30 26.4M24.4 29.6Q26 28.6 27.6 29.6Q29.4 30.6 31.4 29.4",
    w: 1.4,
  },
  {
    d: "M4.4 38.6Q4.6 35.4 8 35.4L40.6 35Q44 35.4 43.8 39Q43.6 42.8 40.4 42.6L7.8 43Q4.4 42.6 4.4 38.6Z",
    fill: "wood",
  },
  { d: ring(40.4, 38.8, 1.6, 1.8, -2, 0.3), w: 1.6 },
]);
