import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The five kinds of wall, each as what people put on it. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Short answers: notes stuck on a wall. */
const ANSWERS = draw("wall-answers", [
  { d: "M21.4 5.4L43.6 7.6L41.8 28.4L19.8 26.6Z", fill: "info" },
  { d: "M27 12.4L37.6 13.4M28.8 17.6L35 18.2", tone: "sub", w: 1.8 },
  { d: "M4.6 18.4L27.4 16L29.8 39.4L7 41.8Z", fill: "warning" },
  { d: "M10.8 27.6L23 26.2M11.4 33.4L20.4 32.4", w: 2 },
  { d: dot(16.4, 19.6), tone: "danger", w: 5.4 },
]);

/** Questions, and the wish for one that lifts it. */
const QUESTIONS = draw("wall-questions", [
  {
    d: "M4.4 8Q4.4 5 7.4 4.8L31 4.2Q34 4.2 34 7.2L34.2 25.4Q34.2 28.4 31.2 28.4L17.6 28.6L9.6 36L10.2 28.8L7.6 28.8Q4.6 28.8 4.6 25.8Z",
    fill: "info",
  },
  {
    d: "M14.4 13.4Q14.8 9.2 19.2 9.2Q24 9.4 23.6 13.6Q23.2 16.2 19.6 17.4L19.4 19.8",
    w: 2.8,
  },
  { d: dot(19.3, 24.2), w: 3.6 },
  {
    d: "M36.4 21.6L45 31.6L40.4 31.8L40.6 43.8L32.8 44L32.6 32L28 32.2Z",
    fill: "warning",
  },
]);

/** An open hand on its sleeve, `k` times its size, its wrist at (x, y). */
const hand = (x: number, y: number, k: number): { palm: string; sleeve: string } => {
  const at = (d: string) =>
    d.replace(/(-?[\d.]+)[\s,]+(-?[\d.]+)/g, (_, a: string, b: string) =>
      [x + Number(a) * k, y + Number(b) * k].map((v) => Math.round(v * 10) / 10).join(" ")
    );
  return {
    palm: at(
      "M-5.4 0Q-6 -4.6 -8.6 -7.8L-14 -14.6Q-15 -17.6 -12.2 -17.8Q-10 -17.4 -8 -14.8L-7.4 -14.4L-9.6 -28.2Q-8.4 -31.6 -5.6 -29.6L-3.2 -18.6L-3 -32.2Q-0.6 -35.2 1.8 -32.2L2.2 -18.6L5 -30Q7.8 -32 9.2 -28.8L7.4 -17L11 -24.4Q14 -25.8 14.6 -22.4L10.6 -9.8Q8 -4 7.6 0"
    ),
    sleeve: at("M-7.4 -0.4L9.4 -0.6L10.8 12L-8.8 12Z"),
  };
};
const [FIRST, LEFT, RIGHT] = [hand(24, 35, 0.92), hand(9.6, 39, 0.46), hand(39.6, 38, 0.46)];

/** Raised hands: a queue, one of them first. */
const HANDS = draw("wall-hands", [
  { d: LEFT.palm, fill: "paper", w: 1.8 },
  { d: LEFT.sleeve, fill: "info", w: 1.8 },
  { d: RIGHT.palm, fill: "paper", w: 1.8 },
  { d: RIGHT.sleeve, fill: "plum", w: 1.8 },
  { d: FIRST.palm, fill: "warning" },
  { d: FIRST.sleeve.replace(/46\b/g, "45"), fill: "accent" },
]);

/** Brainwriting: one sheet, written on by one after the other. */
const BRAINWRITING = draw("wall-brainwriting", [
  { d: "M5 6L33.4 5.2L34.2 41.4L5.8 42.2Z", fill: "paper" },
  { d: "M10.4 12.8L27.6 12.2M10.6 18.4L22.6 18", tone: "accent2", w: 2.6 },
  { d: "M10.8 26.6L27.8 26M11 32.2L17.6 32", tone: "danger", w: 2.6 },
  { d: "M23.4 17.8L26.6 13.6L40.8 3.8L44.2 8.4L30 18.2Z", fill: "accent2" },
  { d: "M26.6 13.6L30 18.2", w: 1.8 },
  { d: "M18.8 32L23.8 30.2L38.6 38.8L35.8 43.8L21 35.2Z", fill: "danger" },
  { d: "M23.8 30.2L21 35.2", w: 1.8 },
]);

/** 25/10: one bold idea on a card, and its scores. */
const CROWD = draw("wall-crowd", [
  { d: "M9.4 5L44.4 6.8L43 30.8L8 29Z", fill: "info" },
  { d: "M3.8 14L41.4 12.6L42.4 40.4L4.8 41.8Z", fill: "paper" },
  { d: "M9.4 21L30.4 20.2", w: 3.4 },
  {
    d: [0, 1, 2, 3].map((i) => ring(10.4 + i * 6.6, 32 - i * 0.25, 2.5, 2.5, -2.2, 0.3)).join(""),
    fill: "warning",
    w: 1.9,
  },
  { d: ring(36.8, 31, 2.5, 2.5, -2.2, 0.3), w: 1.9 },
]);

/** By the kind's own id (lib/audience-wall/model). */
export const WALL_KIND_ART = {
  answers: ANSWERS,
  questions: QUESTIONS,
  hands: HANDS,
  brainwriting: BRAINWRITING,
  crowd: CROWD,
} as const;
