import { dot, ring } from "../../pen";
import {
  OPTION_PEN,
  OPTION_VIEWBOX,
  type InkDrawing,
  type InkStroke,
  type InkTone,
} from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/*
 * The five patterns: a team is a ring in its own paint with its people in it.
 * Whoever comes from elsewhere still wears the paint they came with.
 */

const team = (x: number, y: number, r: number, fill: InkTone): InkStroke => ({
  d: ring(x, y, r, r * 0.98, -2.1, 0.24),
  fill,
  w: 2.1,
});

/** The people who were there already. */
const people = (...at: [number, number][]): InkStroke => ({
  d: at.map(([x, y]) => dot(x, y)).join(""),
  w: 5.6,
});

/** Somebody on the move. */
const mover = (x: number, y: number, fill: InkTone): InkStroke => ({
  d: ring(x, y, 3.3, 3.3, -2.2, 0.3),
  fill,
  w: 1.7,
});

/** Someone steps into a team that was there already. */
const ONE_BY_ONE = draw("one-by-one", [
  team(30, 24, 15, "accent2"),
  people([29.8, 14.4], [38.8, 20], [37, 31], [27.6, 34]),
  mover(6.8, 24, "wood"),
  { d: "M13 24.2L27.4 23.8M22.6 19.2L27.8 23.8L22.8 28.6", w: 2.3 },
]);

/** One team, too full, pulling apart into two. */
const GROW_AND_SPLIT = draw("grow-and-split", [
  {
    d: "M24 24.4Q19.6 14.2 12 15Q3.2 16.8 3.2 28.4Q3.6 41 12.6 42Q20 42.2 24 32.8Q28.4 42.4 36 41.8Q44.8 40.4 44.8 28Q44.2 16 35.6 15Q28.2 14.4 24 24.4Z",
    fill: "accent2",
    w: 2.1,
  },
  people([12.2, 21.8], [9.4, 31], [16.8, 33], [35.6, 21.6], [31.2, 32.8], [38.6, 30.8]),
  {
    d: "M20.4 7.4L9.4 7.8M13.4 3.6L9 7.8L13.4 11.8M27.6 7.4L38.6 7.8M34.6 3.6L39 7.8L34.6 11.8",
    w: 2.1,
  },
]);

/** A few of them in a ring of their own; their places in the team stay open. */
const ISOLATION = draw("isolation", [
  team(15.6, 32, 12.4, "accent2"),
  people([9.8, 27.6], [10.6, 36.8], [19, 38]),
  { d: `${ring(17.6, 25.6, 2.6, 2.6, 0, 0)}${ring(22.8, 32.2, 2.6, 2.6, 0, 0)}`, w: 1.3 },
  { d: `${dot(26.4, 20.8)}${dot(29.8, 17.6)}`, w: 2 },
  team(37.4, 11, 7.8, "accent3"),
  people([34.6, 12.6], [40.2, 9.4]),
]);

/** Two teams flowing into one. */
const MERGE = draw("merging", [
  {
    d: "M24 17.6Q20.4 14.8 16 14.8Q3.6 16 3.4 28.6Q4 41.6 16.4 42Q20.6 42 24 39.6",
    fillD: "M24 17.6Q20.4 14.8 16 14.8Q3.6 16 3.4 28.6Q4 41.6 16.4 42Q20.6 42 24 39.6L30 28Z",
    fill: "accent2",
    w: 2.1,
  },
  {
    d: "M24 17.6Q27.4 14.8 31.8 14.8Q44 15.4 44.6 28.2Q44.4 40.8 32 41.8Q27.6 42 24 39.6",
    fillD:
      "M24 17.6Q27.4 14.8 31.8 14.8Q44 15.4 44.6 28.2Q44.4 40.8 32 41.8Q27.6 42 24 39.6Q30.4 34.6 24.6 28.6Q18.6 23 24 17.6Z",
    fill: "wood",
    w: 2.1,
  },
  people([12.4, 22.4], [10.6, 32.4], [19.8, 33.4], [28.4, 23.4], [36.8, 22.8], [36, 33.2]),
  {
    d: "M7.4 7.4L18.4 7.8M14.4 3.6L18.8 7.8L14.4 11.8M40.6 7.4L29.6 7.8M33.6 3.6L29.2 7.8L33.6 11.8",
    w: 2.1,
  },
]);

/** Two people changing places. */
const SWITCH = draw("switching", [
  team(12.8, 24, 9.8, "accent2"),
  team(35.2, 24, 9.8, "wood"),
  people([9.2, 20.6], [10.4, 29], [38.8, 20.6], [37.6, 29]),
  mover(17, 24.6, "wood"),
  mover(31, 24.6, "accent2"),
  {
    d: "M14 9.8Q23.6 0.8 33 8.6M32.8 3.4L33.6 9.2L27.8 9.6M34 38.2Q24.4 47.2 15 39.4M15.2 44.6L14.4 38.8L20.2 38.4",
    w: 2.1,
  },
]);

/** Each pattern's picture, by the pattern. */
export const PATTERN_ART = {
  "one-by-one": ONE_BY_ONE,
  "grow-and-split": GROW_AND_SPLIT,
  isolation: ISOLATION,
  merge: MERGE,
  switch: SWITCH,
} as const satisfies Record<string, InkDrawing>;
