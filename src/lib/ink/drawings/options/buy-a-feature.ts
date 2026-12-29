import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** Buy-a-Feature: the four product games, and where the play money is. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Buy a feature: something with a price on it, and the money for it. */
const TAG = draw("game-buy", [
  { d: "M4 20.4L13.4 9.4L43 7.6L44.2 28.6L14.6 31.4Z", fill: "accent2" },
  { d: ring(12.8, 20.2, 2.5, 2.5, -2.2, 0.3), fill: "paper", w: 1.8 },
  { d: "M12.4 19.8Q6.6 15.4 6.4 4.2", w: 1.8 },
  { d: "M21 16.2L37.6 14.8M21.4 22.6L28 22", w: 2.6 },
  { d: ring(33.6, 35, 9.4, 9.4, -2.2, 0.3), fill: "warning" },
  { d: ring(33.6, 35, 5, 5, -1, 0.3), w: 1.8 },
]);

/** The feature tree. */
const TREE = draw("game-tree", [
  { d: "M20.4 44Q22.4 34 21 25L27.4 25Q26.2 34 28.8 43.8Z", fill: "wood" },
  {
    d: "M10.4 28Q3.6 26 4.8 18.6Q6.2 12.6 12.2 12.4Q14.4 4.2 23.8 4Q33.6 3.8 36 11.8Q43.4 12.6 43.4 20Q43 27.6 35.4 28.4Q24 31 10.4 28Z",
    fill: "moss",
  },
  {
    d: `${dot(14.6, 20.2)}${dot(24.4, 12.4)}${dot(33.6, 20.6)}${dot(23.4, 22.4)}`,
    tone: "danger",
    w: 4.4,
  },
  { d: "M7 44.2L15.4 44M33.6 43.8L41.4 43.6", tone: "sub", w: 1.6 },
]);

/** Design the box: the box the product would sell in. */
const BOX = draw("game-box", [
  { d: "M4.8 14.4L20.6 7.2L43.2 10.6L28 17.4Z", fill: "paper" },
  { d: "M28 17.4L43.2 10.6L43 36.2L28.4 44Z", fill: "wood" },
  { d: "M4.8 14.4L28 17.4L28.4 44L5.4 39.8Z", fill: "warning" },
  { d: "M9.8 21.8L23 23.6", w: 3 },
  { d: ring(16.4, 32.4, 4.6, 4.6, -2.2, 0.3), fill: "danger", w: 1.9 },
]);

/** Future look-back: a page to come, and the way back from it. */
const FUTURE = draw("game-future", [
  { d: "M5.6 9.8L36.4 8L38 35.6L7.2 37.4Z", fill: "paper" },
  { d: "M5.6 9.8L36.4 8L36.8 15.4L6 17.2Z", fill: "danger" },
  { d: "M13.2 5.6L13.6 12.6M28.6 4.8L29 11.8", w: 2.6 },
  {
    d: "M12.6 23.2L16.4 23M20.4 22.8L24.2 22.6M28.4 22.4L32 22.2M12.8 29.4L16.6 29.2",
    tone: "sub",
    w: 2.4,
  },
  {
    d: "M43.4 23.6Q44.6 41.6 28.6 42Q19.6 42 14.6 37M13.8 44.4L13.2 35.6L22 36.4",
    tone: "accent",
    w: 2.8,
  },
]);

/** By the game's own tab. */
export const GAME_ART = { buy: TAG, tree: TREE, box: BOX, future: FUTURE } as const;

/** Every player's money together. */
export const POOL_PURSE = draw("pool-purse", [
  { d: "M16 13L11.4 4.6L19.6 7.2L24 3.8L28.6 7L36.4 4.4L32.2 12.6Z", fill: "wood" },
  {
    d: "M15.4 16.8Q4.6 24.6 5 34.2Q5.8 43.6 24 43.8Q42.4 43.6 43 34Q43 24.4 32.6 16.4Z",
    fill: "wood",
  },
  { d: "M13.8 12.8L34.2 12L34.4 16.6L14 17.4Z", fill: "danger" },
  { d: ring(24, 30.6, 7, 7, -2.2, 0.3), fill: "warning" },
  { d: ring(24, 30.6, 3.4, 3.4, -1, 0.3), w: 1.6 },
]);

/** What was paid. */
export const SPENT_RECEIPT = draw("spent-receipt", [
  {
    d: "M9.4 4.6L38 4.2L38.6 41.6L33.8 38.2L29 42.4L24.2 38.6L19.4 42.8L14.6 38.8L9.8 42.4Z",
    fill: "paper",
  },
  { d: "M15 12.4L32.8 12M15.2 18.8L26.6 18.6M15.2 25L29.6 24.8", tone: "sub", w: 1.9 },
  { d: "M23.4 32L33.2 31.6", tone: "danger", w: 3.6 },
]);

/** What is still in hand. */
export const LEFT_JAR = draw("left-jar", [
  {
    d: "M12.8 12.8Q8 16 8.2 21L8.6 39.6Q8.8 44 13 44L35.2 44Q39.4 43.8 39.4 39.6L39.8 21Q39.8 16 35.2 12.6Z",
    fill: "paper",
  },
  { d: ring(18, 37.8, 5.8, 3.4, -2.2, 0.3), fill: "warning", w: 1.9 },
  { d: ring(30, 37.4, 5.8, 3.4, -2.2, 0.3), fill: "warning", w: 1.9 },
  { d: ring(24, 31, 5.8, 3.4, -2.2, 0.3), fill: "warning", w: 1.9 },
  { d: "M10.8 5L37 4.6L37.2 12.4L11 12.8Z", fill: "info" },
]);

/** Paid in full. */
export const FUNDED_TICKET = draw("funded-ticket", [
  {
    d: "M4 14.4L43 11L43.8 19.8Q39.4 20.4 39.8 24.8Q40.2 28.8 44.6 28.6L45 37.2L6 40.4L5.4 31.6Q9.8 31 9.4 26.8Q9 22.8 4.6 23.2Z",
    fill: "warning",
  },
  { d: "M16 16.4L16.4 20.2M16.8 24.2L17.2 28M17.6 32L18 35.8", tone: "sub", w: 1.8 },
  { d: "M23.4 26.4L28 32.2L36.6 19", tone: "success", w: 3.8 },
]);

/* ── The rings of a feature tree, each as the part of a tree it is ── */

const GROUND: InkStroke = { d: "M3.6 14.4Q24 12.6 44.4 14.2", w: 2.4 };

const ROOTS = draw("ring-roots", [
  {
    d: "M18.6 4L29.4 3.8L30 14Q33 22 43.6 25.4L42.6 29Q33 27.6 28.4 23.4Q30 33 34.6 41.6L31.2 43.4Q25.8 35.6 23.8 26.4Q21.6 35.6 15.4 43.2L12.2 41Q18.6 32.4 19.8 23Q14.4 27.8 4.8 28.6L4.4 24.8Q14.8 22 18 14Z",
    fill: "wood",
  },
  GROUND,
]);

const TRUNK = draw("ring-trunk", [
  {
    d: "M12.4 4.2Q17.8 9.6 17.4 19.6Q17.2 33.6 9.6 42.8L38.8 42.4Q31 33 31 19.4Q31 9.8 36.2 4L29.4 4.4Q26.4 7.6 24.4 12Q22 7 19 4.2Z",
    fill: "wood",
  },
  { d: "M22.4 20Q23.2 27 21.4 33.8M27 25.4Q27.2 31 28.6 36.4", w: 1.8 },
  { d: "M4 43.4L44 42.8", tone: "sub", w: 1.6 },
]);

const NEAR = draw("ring-near", [
  { d: "M4 37.6Q22 37.4 42.6 26.6L43.6 30.2Q24.6 42.6 4.2 43.8Z", fill: "wood" },
  { d: "M20.4 37Q20.6 30.4 21.8 26.6", w: 2.2 },
  { d: "M22.2 27.6Q9.8 21.4 13.2 5Q30.6 8.8 29.4 23.4Q26.8 27 22.2 27.6Z", fill: "moss" },
  { d: "M21.8 25.4Q20 16.4 16.6 10.6", w: 1.8 },
]);

const LATER = draw("ring-later", [
  { d: "M4 41.4Q22 38.4 40.4 14.6", w: 3 },
  { d: "M23.2 33.6Q14.4 31.8 14.6 20.4Q25 21.2 25.4 30.2Z", fill: "moss" },
  { d: "M31.2 26.8Q32.6 34.8 42.8 34.6Q42.4 24.8 33.8 24Z", fill: "moss" },
  { d: "M39.6 16Q33.6 10.6 38.4 3.8Q45.6 8 42.8 14.8Z", fill: "moss" },
]);

const SOMEDAY = draw("ring-someday", [
  { d: "M8.6 43.6Q19.8 36.4 24.4 25", w: 2.4 },
  { d: "M24.6 25.6Q13.4 19.6 21.4 4.6Q36.4 9.8 32 21.8Q29.4 26.4 24.6 25.6Z", fill: "paper" },
  {
    d: "M20 21.8Q20.6 27.4 25 28.4Q31 28.2 32.6 21Q28 24 25.4 23.4Q22.4 23.8 20 21.8Z",
    fill: "moss",
  },
  { d: "M35.4 4.4L37.4 7.6M41 11L44 11.6", tone: "sub", w: 1.6 },
]);

const OFF = draw("ring-off", [
  {
    d: "M8.6 34.4Q12.4 18.6 31.8 18.4Q38.6 20.4 41.4 26.4Q30.6 40.2 14.8 38.4Q10.6 37.4 8.6 34.4Z",
    fill: "wood",
  },
  { d: "M4.4 37.8Q20 31.6 34.4 24.6", w: 2 },
  { d: "M10.6 5.8Q17 7.4 14.4 12.6M25.8 4.4Q31.8 6.6 29.2 12", tone: "sub", w: 1.6 },
  { d: "M3.6 43.6L44.4 43", w: 2.2 },
]);

/** By the ring's id (TREE_RINGS). */
export const RING_ART = {
  roots: ROOTS,
  trunk: TRUNK,
  near: NEAR,
  later: LATER,
  someday: SOMEDAY,
  off: OFF,
} as const;
