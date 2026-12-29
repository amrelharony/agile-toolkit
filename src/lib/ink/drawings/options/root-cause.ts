import { dot } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** Root Cause: its three ways to look for a cause, the two ways an arrow can go, and the root itself. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** 5 Whys: stairs going down, a question hanging over them, clear of the corner the tick takes. */
export const WHY_STAIRS = draw("why-stairs", [
  {
    d: "M4.4 11.6L14.8 11.2L15 20.4L24.8 20L25.2 29.4L34.8 29L35 38.2L44.6 37.8L44.4 44L4.6 44.4Z",
    fill: "wood",
  },
  {
    d: "M24.2 9.4Q24.4 3.6 30 3.6Q35.6 3.8 35.4 9.2Q35.2 12.2 32.4 13.8Q30.4 15 30.4 17.4",
    w: 3.2,
  },
  { d: dot(30.4, 22.8), w: 4 },
]);

/** Fishbone: a fish's bones, its head the thing that happened. */
export const FISH_BONES = draw("fish-bones", [
  { d: "M10 24.4Q21 23.4 32.6 24.2", w: 2.8 },
  { d: "M9.4 10.6L15 23.8M17.2 9L22.8 23.6M25 10.4L30 23.8", w: 2.4 },
  { d: "M9.6 38L15 24.6M17.4 39.4L22.8 24.4M25.2 38L30 24.4", w: 2.4 },
  { d: "M10.4 24.4L3.6 16.6Q6.6 24.4 3.8 32.2Z", fill: "danger" },
  { d: "M31 13.8Q41.4 16.6 45 23.6Q42.4 31.8 31.2 35Q35 24.4 31 13.8Z", fill: "danger" },
  { d: dot(38, 21.6), w: 3.4 },
]);

/** Causal loop: two things, each acting on the other. */
export const LOOP_ROUND = draw("loop-round", [
  { d: "M3.8 18.8L17 18.4L17.2 29.4L3.6 29.8Z", fill: "accent" },
  { d: "M31 18.2L44.4 18.6L44.2 29.6L30.8 29.2Z", fill: "accent2" },
  { d: "M10.2 14.8Q12.8 5.2 24 5Q34.6 5.2 37.4 13.6", w: 2.6 },
  { d: "M31.8 10.6L37.6 14.6L40.6 8.4", w: 2.6 },
  { d: "M37.6 33.4Q34.8 43 24 43.2Q13.4 43 10.6 34.6", w: 2.6 },
  { d: "M16.2 37.6L10.4 33.8L7.2 39.8", w: 2.6 },
]);

const UP = (x: number) =>
  `M${x + 4.6} 42.6L${x + 4.8} 23.2L${x} 23.6L${x + 8.6} 6.6L${x + 17.6} 23L${x + 12.6} 23.2L${x + 12.4} 42.8Z`;

/** The two move the same way: more of one, more of the other. */
export const SAME_WAY = draw("same-way", [
  { d: UP(4.6), fill: "accent" },
  { d: UP(26), fill: "accent" },
]);

/** They move opposite ways: more of one, less of the other. */
export const OPPOSITE_WAYS = draw("opposite-ways", [
  { d: UP(4.6), fill: "accent" },
  {
    d: "M30.6 5.4L30.8 24.8L26 24.4L34.8 41.4L43.6 24.6L38.6 24.8L38.4 5.2Z",
    fill: "warning",
  },
]);

/** The cause and what the team will do about it: a weed out of the ground, root and all. */
export const PULLED_WEED = draw("pulled-weed", [
  {
    d: "M3.4 41.4Q10.6 40.4 16.4 41Q19.4 44.6 24.6 44.6Q30 44.6 32.4 41.2Q38.4 40.4 44.8 41",
    w: 2,
  },
  {
    d: "M21 26.6Q15.6 27.4 12.8 32.6M27.6 27Q32.8 28 35.4 33.4M22.4 32Q19 33 17.8 36.8",
    tone: "wood",
    w: 2.2,
  },
  { d: "M20 20.6Q24 18.8 28.4 20.4Q29 30 24.8 40Q20 30 20 20.6Z", fill: "wood" },
  { d: "M23.4 20.6Q13 21.8 5.4 13.4Q17 10.4 23.4 20.6Z", fill: "moss" },
  { d: "M25 20.6Q35.4 21.8 43 13.6Q31.4 10.4 25 20.6Z", fill: "moss" },
  { d: "M24 20.8Q15.6 12.4 24.4 3.4Q32.6 12.6 24 20.8Z", fill: "moss" },
  { d: "M24.2 17.4L24.4 9.4", w: 1.8 },
]);
