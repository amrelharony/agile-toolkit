import { disc, dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { person } from "../people";

/** Team Mixer's choices: what the mix makes, how it is cut, what is spread, and the two rules. */
const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Groups: two huddles, apart from each other. */
export const MODE_GROUPS = draw("mode-groups", [
  ...person(13.4, 6.4, 0.82, "accent2", 1.9),
  ...person(20, 12.6, 0.86, "accent2", 1.9),
  ...person(7.4, 12.8, 0.86, "accent2", 1.9),
  ...person(34.4, 23, 0.82, "accent3", 1.9),
  ...person(41, 29.4, 0.86, "accent3", 1.9),
  ...person(28.2, 29.6, 0.86, "accent3", 1.9),
]);

/** Pairs: two people shoulder to shoulder. */
export const MODE_PAIRS = draw("mode-pairs", [
  ...person(33.4, 17, 1.5, "accent3"),
  ...person(14.8, 18.6, 1.5, "accent2"),
  { d: "M3.4 44.4Q24 45.4 45 43.8", tone: "sub", w: 1.6 },
]);

/** World Café: a small round table with a checked cloth, a cup steaming on it. */
export const MODE_CAFE = draw("mode-cafe", [
  { d: "M24 32L24.2 43M14.8 44.2L33.6 43.8", w: 2.8 },
  {
    d: "M5.4 23.6Q24 28.6 42.8 23.2L45 34.4Q35 31.4 33.6 36.6Q24 32.4 14.6 36.8Q12.6 31.6 3 34.8Z",
    fill: "paper",
  },
  {
    d: "M12.6 25.4L11.4 33L17.6 34.6L18.2 26.4ZM24 26.6L24.1 34L30.4 35L29.8 26.2ZM36 25L37 32.6L41 33L40 24Z",
    fill: "danger",
    w: 1,
  },
  { d: ring(24, 23, 19, 4.8, -2.4, 0.2), fill: "paper" },
  { d: "M17.4 13L29.4 12.6Q29.4 21.4 23.6 21.6Q17.6 21.6 17.4 13Z", fill: "warning", w: 2 },
  { d: "M29.4 14.4Q34 14.4 32.8 17.4Q31.4 19.4 28.6 18.8", w: 1.8 },
  { d: "M21 9.4Q19 6.8 21.2 4.2M26 9Q24 6.4 26.2 3.6", tone: "sub", w: 1.7 },
]);

/** Group size: one ring, and how many are in it. */
export const SPLIT_SIZE = draw("split-size", [
  { d: ring(24, 24.2, 20, 19.6, -2.2, 0.25), fill: "accent2", w: 2.4 },
  ...person(24, 11.8, 0.9, "warning", 1.9),
  ...person(32.6, 20.4, 0.95, "warning", 1.9),
  ...person(15.4, 20.6, 0.95, "warning", 1.9),
]);

/** Number of groups: the rings themselves, counted. */
export const SPLIT_COUNT = draw("split-count", [
  { d: ring(13.2, 13.4, 9.6, 9.4, -2.2, 0.3), fill: "accent2" },
  { d: ring(35.2, 13, 9.6, 9.4, -1.8, 0.3), fill: "wood" },
  { d: ring(13, 35.2, 9.6, 9.4, -2.6, 0.3), fill: "plum" },
  { d: ring(35.2, 35, 9.6, 9.4, -2, 0.3), fill: "accent3" },
  ...person(13.2, 10.2, 0.72, "paper", 1.8),
  ...person(35.2, 9.8, 0.72, "paper", 1.8),
  ...person(13, 32, 0.72, "paper", 1.8),
  ...person(35.2, 31.8, 0.72, "paper", 1.8),
]);

/** An odd number, as a group of three: a third one behind the pair. */
export const ODD_TRIO = draw("odd-trio", [
  ...person(24, 10, 1.3, "warning"),
  ...person(35, 21.6, 1.35, "accent3"),
  ...person(13, 21.8, 1.35, "accent2"),
  { d: "M3.4 44.4Q24 45.4 45 43.8", tone: "sub", w: 1.6 },
]);

/** An odd number, one of them on the bench this round. */
export const ODD_BENCH = draw("odd-bench", [
  { d: "M4.6 20.6L43.4 20L43.2 26L4.8 26.4Z", fill: "wood", w: 2 },
  ...person(15.6, 13.4, 1.25, "warning"),
  { d: "M3.4 31.6L44.6 31L44.4 36L3.6 36.6Z", fill: "wood" },
  { d: "M9 36.6L8.6 44M39 36L39.4 43.6", w: 2.8 },
  { d: "M3.4 44.8Q24 45.8 45 44.4", tone: "sub", w: 1.6 },
]);

/** Just random: two dice, thrown. */
export const BALANCE_NONE = draw("balance-none", [
  { d: "M22.4 6.4L40.8 3.6L44.4 21.6L26 24.8Z", fill: "accent2" },
  { d: `${dot(29, 11)}${dot(35.6, 9.8)}${dot(31, 19.4)}${dot(37.6, 18.2)}`, w: 3.4 },
  { d: "M5 22.6L23.4 19.6L27 38.4L8.4 41.6Z", fill: "paper" },
  { d: `${dot(11, 27)}${dot(16, 30.6)}${dot(21, 34.2)}`, w: 3.8 },
  { d: "M32 31.4Q37.4 33.6 36.6 40.4M39.6 28.6Q45 31.4 44.4 36.8", tone: "sub", w: 1.7 },
]);

/** By role: the hats people wear, a hard hat and a chef's. */
export const BALANCE_ROLE = draw("balance-role", [
  {
    d: "M27 20.4L26.4 13.4Q20.6 10.4 24 6.4Q27 3.6 30.4 6Q34.6 1.4 38.6 5.6Q43.4 4.6 44 9Q44 12.6 40.6 13.4L40.4 20Z",
    fill: "paper",
  },
  { d: "M27.2 16.6Q34 18 40.4 16.2", tone: "sub", w: 1.7 },
  { d: "M8 37.2Q7.6 22.6 20 22.2Q32.4 22.4 32.4 36.6Z", fill: "warning" },
  { d: "M15.8 23.4L16.6 32.4M24.2 23L23.8 32.2", w: 2 },
  {
    d: "M3.6 37.4Q20 34.6 37.4 36.6Q38.6 41.4 35 41.6L5.6 42.2Q2.8 41.6 3.6 37.4Z",
    fill: "warning",
  },
]);

/** By skill: a toolbox, a saw and a brush standing in it. */
export const BALANCE_SKILL = draw("balance-skill", [
  { d: "M13.6 24.4L8.4 8.4L16 5L22 22.6Z", fill: "paper", w: 2 },
  { d: "M31 24L34.4 12.6L38.4 13.8L35 25Z", fill: "wood", w: 2 },
  { d: "M33 12.8L35.4 3.8L41.4 5.6L39.8 14.8Z", fill: "accent2", w: 2 },
  { d: "M17.6 24L17.8 17.4L30.4 17.2L30.6 23.8", w: 2.6 },
  { d: "M4 24L44.4 23.4L43.2 43L5 43.6Z", fill: "danger" },
  { d: "M4.4 30.6L44 30", w: 2 },
  { d: "M20.4 27.6L28.2 27.4L28.4 34.2L20.6 34.4Z", fill: "warning", w: 2 },
]);

/** Keep apart: a wall between two people. */
export const RULE_APART = draw("rule-apart", [
  ...person(9.6, 21.4, 1.05, "accent2", 2),
  ...person(38.6, 21.2, 1.05, "accent3", 2),
  { d: "M16.8 8.4L31.4 8L31.8 43.4L16.6 43.8Z", fill: "wood" },
  { d: "M16.8 17.4L31.4 17M16.8 26.4L31.6 26M16.8 35.2L31.6 34.8", w: 1.7 },
  {
    d: "M24.2 8.4L24.2 17M20.6 17.4L20.6 26M28 17.2L28 26M24.2 26.4L24.2 35M20.6 35.2L20.6 43.4M28 35L28 43.2",
    w: 1.7,
  },
  { d: "M2.8 44.6Q24 45.6 45.4 44.2", tone: "sub", w: 1.6 },
]);

/** Keep together: two people in one loop of rope. */
export const RULE_TOGETHER = draw("rule-together", [
  ...person(32.4, 13, 1.45, "accent3"),
  ...person(15.6, 14.4, 1.45, "accent2"),
  { d: "M5 28.4Q24 34.4 43 27.6L43.2 32.2Q24 39 4.8 33Z", fill: "warning", w: 2 },
  { d: "M10 30.2L12.4 34M17 31.8L19.2 35.6M30 31.4L32 35.2M36.6 30L38.8 33.4", w: 1.7 },
  { d: ring(24, 34, 3.2, 3.4, -2, 0.3), fill: "warning", fillD: disc(24, 34, 3.2, 3.4), w: 2 },
  { d: "M22.8 37.2L19.4 44M25.4 37.2L29 43.6", w: 2.6 },
]);
