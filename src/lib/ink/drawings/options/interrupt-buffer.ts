import { dot, ring, turn } from "../../pen";
import { r1 } from "../../rng";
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

/** Bug Triage's beetle, from above, its middle at (x, y). */
function beetle(x: number, y: number, deg: number, fill: InkTone, size = 1): InkStroke[] {
  const at = (d: string) =>
    turn(d, deg, 0, 0).replace(
      /(-?[\d.]+) (-?[\d.]+)/g,
      (_, a: string, b: string) => `${r1(Number(a) * size + x)} ${r1(Number(b) * size + y)}`
    );
  return [
    {
      d: at(
        "M-6 -2.4L-10 -4.8L-11 -8.6M-6.6 2L-11.6 2.4L-13 5.4M-5.4 6.4L-9.2 9.4L-9 12.8M6 -2.4L10 -4.8L11 -8.6M6.6 2L11.6 2.4L13 5.4M5.4 6.4L9.2 9.4L9 12.8"
      ),
    },
    { d: at("M-1.4 -8.4Q-4.8 -10 -2.8 -13.6M1.4 -8.4Q4.8 -10 2.8 -13.6") },
    { d: at("M-4 -4Q-4 -9 0 -9Q4 -9 4 -4Z"), fill },
    { d: at("M-5.6 -4Q0 -5.6 5.6 -4Q8 2 5.6 7Q3 11 0 11Q-3 11 -5.6 7Q-8 2 -5.6 -4Z"), fill },
    { d: at("M0 -4.6L0 10.6"), w: 2 },
  ];
}

/** What came in. */

export const BUG = draw("interrupt-bug", beetle(24, 25, 14, "moss", 1.42));

export const SUPPORT = draw("interrupt-support", [
  {
    d: "M6.6 27Q5.6 4.4 24 4.2Q42.4 4.4 41.4 27L36.6 27Q37.2 9.6 24 9.4Q10.8 9.6 11.4 27Z",
    fill: "paper",
  },
  {
    d: "M4.6 25.4Q4.8 23 7.2 23L12 23.2Q14.2 23.4 14.2 25.6L14 36Q13.8 38.4 11.6 38.4L6.8 38.2Q4.4 38 4.4 35.6Z",
    fill: "info",
  },
  {
    d: "M43.4 25.4Q43.2 23 40.8 23L36 23.2Q33.8 23.4 33.8 25.6L34 36Q34.2 38.4 36.4 38.4L41.2 38.2Q43.6 38 43.6 35.6Z",
    fill: "info",
  },
  { d: "M9.4 38.6Q10.4 43.6 19.6 42.6", w: 2.4 },
  {
    d: "M19.4 41.4Q19.4 38.6 23 38.6L27 38.8Q30 39 29.8 41.8Q29.4 44.6 26.4 44.6L22.4 44.4Q19.4 44.2 19.4 41.4Z",
    fill: "ink",
  },
]);

/** An open hand, its palm to the reader. */
const PALM =
  "M16.4 29.6Q12.2 26.4 11.2 22.8Q11.4 20.4 13.8 21.2Q15.8 22.4 17.2 24.6L17 14.4Q17.2 11.8 19.2 11.8Q21.2 11.8 21.2 14.2L21.4 11Q21.6 8.6 23.6 8.6Q25.8 8.6 25.8 11L26 13.2Q26.4 11.2 28.2 11.4Q30.2 11.6 30.2 13.8L30.2 17Q30.8 15.2 32.4 15.6Q34 16 34 18.2L33.6 28.8Q32.8 37.2 25.4 37.8Q19.6 37.4 16.4 29.6Z";
const FINGERS = "M21.2 14.4L21.2 22.4M25.8 11.4L25.8 22M30.2 14.2L30 22.6";

/** The hand again, 1.2 times its size and higher up. */
const up = (d: string) =>
  d.replace(
    /(-?[\d.]+) (-?[\d.]+)/g,
    (_, a: string, b: string) => `${r1(Number(a) * 1.2 - 3.6)} ${r1(Number(b) * 1.2 - 6.6)}`
  );

export const REQUEST = draw("interrupt-request", [
  { d: "M15.8 32L34 31.6L35.4 44.6L14.4 44.8Z", fill: "accent" },
  { d: up(PALM), fill: "wood" },
  { d: up(FINGERS), w: 1.8 },
  { d: "M14.2 35.8L35.4 35.4L35.8 40.2L13.8 40.6Z", fill: "paper" },
  { d: "M6.6 7.4Q3.8 11 3.8 15.4M41.4 9.4Q44.2 13 44.2 17.4", tone: "sub", w: 2.2 },
]);

export const INCIDENT = draw("interrupt-incident", [
  {
    d: "M24.6 3.6Q26.4 11 33 16.4Q40.4 23 39.6 31.4Q37.6 43.6 24.4 44.4Q10.6 43.6 8.6 31.6Q8.4 24 14.4 18.4Q15.6 23.4 19 24.4Q17.4 13.4 24.6 3.6Z",
    fill: "danger",
  },
  {
    d: "M24.6 25Q25.6 29.4 29.4 32Q31.8 36.8 27.6 40.4Q24.4 42.2 20.4 40.4Q16.4 37 18.6 32.8Q22.8 30 24.6 25Z",
    fill: "warning",
    w: 1.8,
  },
]);

export const OTHER = draw("interrupt-other", [
  {
    d: "M11 7.4L38.4 4L42.4 35.6L37.4 39.2L32.6 36.6L28.2 41L23 38.4L18.6 43L14.6 40.4Z",
    fill: "paper",
  },
  { d: `${dot(19.4, 23.6)}${dot(26.6, 22.7)}${dot(33.8, 21.8)}`, w: 4 },
]);

/** It couldn't wait. */
export const BELL = draw("alarm-bell", [
  { d: "M20.4 9.6Q20.2 5 24 5Q27.8 5 27.6 9.4", w: 2.6 },
  {
    d: "M8.6 36.6Q13.8 31.4 13.6 21.4Q14.2 9.2 24 9Q33.8 9.2 34.4 21.4Q34.2 31.4 39.4 36.6Z",
    fill: "danger",
  },
  { d: "M18.8 37Q19.4 43.4 24 43.6Q28.6 43.4 29.2 37Z", fill: "warning" },
  { d: "M18.4 28.6Q18.2 17.6 22 14.6", w: 1.8 },
  { d: "M7.6 9.4Q4 14.4 3.8 20.4M40.4 9.4Q44 14.4 44.2 20.4", w: 2.6 },
]);

/** What to do once the buffer is spent, in order. */

export const STOP = draw("step-stop", [
  { d: "M16.2 4.2L31.8 4L43.8 15.4L44 32L32.4 43.8L16 44L4.2 32.4L4 16Z", fill: "danger" },
  { d: PALM, fill: "paper", w: 1.8 },
  { d: FINGERS, w: 1.6 },
]);

export const INFORM = draw("step-inform", [
  { d: "M3.4 44.6Q3.8 34.2 12.6 33.8Q21.4 34.2 22 44.6Z", fill: "accent" },
  { d: ring(12.6, 26, 5.6, 6, -2.2, 0.3), fill: "wood" },
  { d: "M26 44.6Q26.6 34.4 35.2 34Q44 34.4 44.6 44.6Z", fill: "plum" },
  { d: ring(35.2, 26.4, 5.6, 6, -2.2, 0.3), fill: "wood" },
  {
    d: "M12.4 4.6L36 4Q41.4 4 41.6 8.6L41.4 13.2Q41.2 17.4 36.4 17.4L22.6 17.6L17 21.4L17.4 17.6L12.6 17.6Q7.2 17.4 7 13.4L7 8.8Q7.2 4.8 12.4 4.6Z",
    fill: "paper",
  },
  { d: "M22.5 6.8L26 6.8L25.3 11.8L23.2 11.8Z", fill: "danger", w: 1.6 },
  { d: dot(24.1, 14.7), w: 2.8 },
]);

export const CHANGE = draw("step-change", [
  {
    d: "M21.4 4.6Q24 2.6 26.6 4.6L43.4 21.4Q45.2 24 43.4 26.6L26.6 43.4Q24 45.2 21.4 43.4L4.6 26.6Q2.8 24 4.6 21.4Z",
    fill: "warning",
  },
  { d: "M23.6 30.6Q22.6 24.6 15.4 18.6", tone: "sub", w: 2.4 },
  { d: "M24 36.6L24 31.4Q24.2 24 32.4 17.4", w: 3.8 },
  { d: "M25.6 16L34 15.6L33 23.8", w: 3.4 },
]);

/** One of the four red bands of the lifebuoy, `deg` from the top. */
const band = (deg: number) =>
  turn("M20.4 16.4L16.6 5.8Q24 3 31.4 5.8L27.6 16.4Q24 15 20.4 16.4Z", deg, 24, 24.2);

export const HELP = draw("step-help", [
  { d: ring(24, 24.2, 19.8, 19.8, -2.2, 0.2), fill: "paper" },
  { d: band(45), fill: "danger" },
  { d: band(135), fill: "danger" },
  { d: band(225), fill: "danger" },
  { d: band(315), fill: "danger" },
  { d: ring(24, 24.2, 8.4, 8.4, -1.2, 0.2), fill: "paper" },
]);

export const REPLAN = draw("step-replan", [
  { d: "M4.4 4.8L31.4 4L31.8 28L4.8 28.6Z", fill: "paper" },
  { d: "M9.6 11L26 10.6M9.8 17.2L26.2 16.8", tone: "sub", w: 2 },
  { d: "M5.4 33L32.4 32.2L32.8 44L5.8 44.8Z", fill: "accent2" },
  { d: "M10.8 39.4L17.4 39.2", tone: "sub", w: 2 },
  { d: "M15.2 37.4L37 25.8", w: 2.6 },
  { d: "M14.8 24.4L37.2 35.4", w: 2.6 },
  { d: ring(40.2, 23.4, 3.6, 3.6, -2.2, 0.3), fill: "danger" },
  { d: ring(40.4, 37.4, 3.6, 3.6, -2.2, 0.3), fill: "danger" },
]);

export const RETRO = draw("step-retro", [
  { d: "M30.4 30.8L42 42.6", w: 5 },
  { d: ring(20, 19.8, 15.6, 15.6, -2.2, 0.3), fill: "paper" },
  {
    d: "M8.4 15.4L20.2 15.2Q27 15.4 26.8 22L21.6 22Q21.8 20 19.6 20L8.6 20.2Z",
    fill: "sub",
    w: 1.8,
  },
  { d: "M15.8 15L15.8 10.6M11.6 10.4L20 10.2", w: 2.4 },
  { d: "M24.2 24.6Q27.6 28.8 24.2 30.6Q20.8 28.8 24.2 24.6Z", fill: "accent", w: 1.8 },
]);
