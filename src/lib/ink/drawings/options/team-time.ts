import { disc, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** Team Time's two ways for a meeting to move between its times. */
const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** In turn: three clocks, and the way round from one to the next. */
export const MOVE_TURN = draw("move-turn", [
  { d: "M33.4 10.6Q41 13.4 42 21.4M44.8 18.6L42.2 22.4L38.6 19.4", w: 2 },
  { d: "M29 42.6Q24 45.4 19 43M22.6 39.8L18.4 42.8L21.8 46.4", w: 2 },
  { d: "M6.2 24.4Q6.6 15.4 14 11M9.4 10L14.4 10.8L12.8 15.8", w: 2 },
  { d: ring(24, 10.4, 7.8, 7.8, -2.2, 0.25), fill: "warning" },
  { d: ring(37.4, 34.4, 7.8, 7.8, -1.8, 0.25), fill: "accent2" },
  { d: ring(10.6, 34.4, 7.8, 7.8, -2.4, 0.25), fill: "accent3" },
  { d: "M24 6L24 10.6L27 12.2M37.4 30L37.4 34.6L34.2 34.8M10.6 30L10.6 34.6L12.8 37.6", w: 1.9 },
]);

/** Fairest: a level balance, the same night in both pans. */
const MOON = "M0 -6Q-7 -5 -6.4 1Q-5.4 6.6 1 6.2Q4.6 5.6 5.8 2.4Q1 3 -0.6 -0.4Q-1.6 -3.6 0 -6Z";
const moonAt = (x: number, y: number) =>
  MOON.replace(
    /(-?[\d.]+) (-?[\d.]+)/g,
    (_, a, b) => `${+(+a + x).toFixed(1)} ${+(+b + y).toFixed(1)}`
  );
export const MOVE_FAIR = draw("move-fair", [
  { d: moonAt(10.6, 24.6), fill: "warning", w: 1.9 },
  { d: moonAt(38, 24.4), fill: "warning", w: 1.9 },
  { d: "M2.8 31.6L18.4 31.4Q16.6 37.6 10.4 37.6Q4.4 37.4 2.8 31.6Z", fill: "wood" },
  { d: "M29.8 31.4L45.4 31.2Q43.8 37.4 37.6 37.4Q31.4 37.4 29.8 31.4Z", fill: "wood" },
  { d: "M3.4 31.4L10.4 11.2L17.8 31.2M30.4 31.2L37.8 11L44.8 31", tone: "sub", w: 1.5 },
  { d: "M8 11.2L40.4 10.8", w: 2.8 },
  { d: "M24 7L24.2 43.4M15 44L33.4 43.6", w: 2.8 },
  { d: disc(24, 6.6, 2.6), fill: "danger", w: 1.8 },
]);
