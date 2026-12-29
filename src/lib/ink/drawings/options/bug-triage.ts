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

/**
 * A beetle from above, about 24 units long with its jaws at the top, times
 * `size`: turned by `deg` about its middle, which lies at (x, y).
 */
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
      w: 2,
    },
    { d: at("M-1.4 -8.4Q-4.8 -10 -2.8 -13.6M1.4 -8.4Q4.8 -10 2.8 -13.6"), w: 2.2 },
    { d: at("M-4 -4Q-4 -9 0 -9Q4 -9 4 -4Z"), fill },
    { d: at("M-5.6 -4Q0 -5.6 5.6 -4Q8 2 5.6 7Q3 11 0 11Q-3 11 -5.6 7Q-8 2 -5.6 -4Z"), fill },
    { d: at("M0 -4.6L0 10.6"), w: 1.8 },
  ];
}

/** How bad: only pretty, a nuisance, eating the work, and out through the screen. */

export const COSMETIC = draw("bug-cosmetic", [
  { d: "M22.6 26Q11.6 26.4 10.4 33.2Q10.6 40.2 16.8 40.2Q22.4 39 23.4 29Z", fill: "warning" },
  { d: "M25.4 26Q36.4 26.4 37.6 33Q37.6 40 31.4 40.2Q25.8 39 24.6 29Z", fill: "warning" },
  { d: "M22.8 22Q17.4 7.6 8 8Q2.8 9.6 4.6 17Q8 26 22.6 26.2Z", fill: "plum" },
  { d: "M25.2 22Q30.6 7.6 40 7.8Q45.2 9.6 43.4 17Q40 26 25.4 26.2Z", fill: "plum" },
  { d: `${dot(12.4, 15.6)}${dot(35.4, 15.6)}`, tone: "paper", w: 4.6 },
  { d: "M23.6 17.4Q22.4 11.4 18.4 9.6M24.4 17.4Q25.6 11.4 29.6 9.6", w: 1.8 },
  { d: "M24 18.6L24 36.4", w: 4.4 },
]);

export const MINOR = draw("bug-minor", [
  { d: "M18.4 20.6L12.2 16.4M29.6 20.6L35.8 16.4M20 38L15.4 43.4M28 38L32.6 43.4", w: 1.8 },
  { d: "M21.6 21.4Q6.4 18 4 29.6Q5.4 38.4 13.6 35Q20.6 31 23 25Z", fill: "info" },
  { d: "M26.4 21.4Q41.6 18 44 29.6Q42.6 38.4 34.4 35Q27.4 31 25 25Z", fill: "info" },
  {
    d: "M24 23.4Q30.4 24.4 30 32.6Q28.4 41 24 41.6Q19.6 41 18 32.6Q17.6 24.4 24 23.4Z",
    fill: "moss",
  },
  { d: "M18.4 31Q24 33.4 29.6 31M19.8 36.6Q24 38.4 28.2 36.6", w: 1.6 },
  {
    d: "M17.6 20.4Q18.4 25.4 24 25.4Q29.6 25.4 30.4 20.4Q30 16 24 16Q18 16 17.6 20.4Z",
    fill: "moss",
  },
  { d: ring(19.8, 13.8, 4.2, 4.2, -2.2, 0.3), fill: "danger" },
  { d: ring(28.2, 13.8, 4.2, 4.2, -1.8, 0.3), fill: "danger" },
  { d: "M5 13.6Q4.4 7.6 10.4 5.4M43 13.6Q43.6 7.6 37.6 5.4", tone: "sub", w: 1.6 },
]);

export const MAJOR = draw("bug-major", [
  {
    d: "M5 5.6L37 4.6L37.4 17.4Q33 15.4 30.6 19Q30 22.4 25 21.8Q21.4 22.4 22 27Q22.4 30.4 18 31Q14 32 15.8 38.8L5.6 39.6Z",
    fill: "paper",
  },
  { d: "M10.6 12L30.4 11.4M10.8 18L23.4 17.6M10.8 24L16.8 23.8", tone: "sub", w: 1.8 },
  ...beetle(30.8, 31.4, -42, "warning"),
]);

export const CRITICAL = draw("bug-critical", [
  { d: "M20 38.6L18.6 44M28 38.6L29.6 43.8M12.4 44.8L35.8 44.4" },
  { d: "M3.4 4L44.4 3.4L44.8 38.2L3.8 38.8Z", fill: "accent2" },
  {
    d: "M12.6 9.4L20.6 11L25.4 6.4L30 10.6L38.4 9.6L36.6 17L41.4 22.4L36 27L36.6 34.4L28 32.8L22.4 36.4L18.4 32.6L9.4 33.4L11.8 25.4L7 19.8L13.2 16.4Z",
    fill: "paper",
    w: 1.5,
  },
  { d: "M12.6 9.4L8.4 4.6M38.4 9.6L41.6 4.4M36.6 34.4L40.4 37.8M9.4 33.4L6 37.8", w: 1.4 },
  ...beetle(24, 21.6, 6, "danger", 1.04),
]);

/** How soon: under the swatter, on the next page, on the shelf, shut in a drawer. */

const swat = (d: string) => turn(d, -42, 17, 15);

export const NOW = draw("fix-now", [
  { d: swat("M17 25.4L17 50"), w: 3.6 },
  {
    d: swat(
      "M6.6 7Q6.6 4.4 9.2 4.4L24.8 4.4Q27.4 4.4 27.4 7L27.4 23Q27.4 25.6 24.8 25.6L9.2 25.6Q6.6 25.6 6.6 23Z"
    ),
    fill: "danger",
  },
  {
    d: swat(
      "M11.8 5L11.8 25M17 5L17 25M22.2 5L22.2 25M7.4 10L26.8 10M7.4 15L26.8 15M7.4 20L26.8 20"
    ),
    w: 1.2,
  },
  ...beetle(11.6, 38.4, -118, "moss", 0.5).map((s) => ({ ...s, w: 1.6 })),
]);

export const NEXT = draw("fix-next", [
  { d: "M6.4 9L41.4 8.2L42 35.6L33.4 43.8L7 44.4Z", fill: "paper" },
  { d: "M6.4 9L41.4 8.2L41.6 17.2L6.6 17.8Z", fill: "accent2" },
  { d: "M42 35.6L33.8 35.8L33.4 43.8Z", fill: "accent2" },
  { d: "M15.2 4.6L15.4 12M32.4 4.2L32.6 11.8", w: 3 },
  { d: "M13 29.4L28.6 29.2M23 23.6L29.4 29.2L23.4 35", w: 2.8 },
]);

export const LATER = draw("fix-later", [
  { d: "M9.4 37.4L15 44.4M38.6 37L33.4 44.2", w: 2.4 },
  { d: "M10.6 13.4L27 13L28.4 18.4L28.2 33L9.6 33.2L9.2 18.6Z", fill: "info" },
  { d: "M9.8 7L27.8 6.6L28 13.2L10 13.6Z", fill: "warning" },
  { d: "M31.4 20.8L42.4 20.4L42.6 32.8L31.6 33Z", fill: "paper" },
  { d: "M14.6 24.6L11.8 22.6M14.4 27.8L11.6 29.4M23 24.4L25.8 22.4M23.2 27.6L26 29.2", w: 1.6 },
  { d: ring(18.8, 26, 4.4, 5, -2.2, 0.3), fill: "moss" },
  { d: "M18.8 21.4L18.8 30.6", w: 1.6 },
  { d: "M3.6 33.4L44.4 32.8L44.6 37.4L3.8 38Z", fill: "wood" },
]);

export const SOMEDAY = draw("fix-someday", [
  { d: "M9 42L8.6 45M39 41.6L39.4 44.8", w: 3 },
  { d: "M5.4 5.4L42.4 4.6L42.8 41.8L5.8 42.4Z", fill: "wood" },
  { d: "M10 10.2L37.8 9.6L38 22L10.2 22.6Z", fill: "paper" },
  { d: "M10.2 26.8L38 26.2L38.2 37.2L10.4 37.8Z", fill: "paper" },
  { d: "M13 17.8Q16.4 20.2 19.8 17.4M20.6 33Q24.4 35.6 28.2 32.6", w: 2.4 },
  {
    d: "M42.4 4.6L25 9.6M42.4 4.6L28.4 17.6M42.4 4.6L38 24.4M42.4 24.8Q39.4 21.8 38 24.4Q35.2 18.8 28.4 17.6Q28.6 12 25 9.6Q25.4 6.4 23.8 5M42.4 15.2Q40.8 13.4 39.8 15.2Q38.4 11.8 34.6 11.8Q34.8 8.6 33.2 7.2Q33.2 5.8 32.4 4.8",
    w: 1.3,
  },
]);

/** The four kinds alone, with a pen for 12 to 20 px: one for each bug in a cell of the grid. */
const mark = (name: string, strokes: InkStroke[]): InkDrawing => ({
  ...draw(name, strokes),
  pen: 3.4,
});

export const CRITICAL_MARK = mark(
  "bug-critical-mark",
  beetle(24, 25, 0, "danger", 1.72).map((s) => ({ ...s, w: 3.4 }))
);

export const MAJOR_MARK = mark("bug-major-mark", [
  {
    d: "M12.6 18L5 13.6M11.4 27.4L3.8 28M13.6 36L7.4 42M35.4 18L43 13.6M36.6 27.4L44.2 28M34.4 36L40.6 42",
    w: 3.2,
  },
  { d: "M15.4 14.4Q15.8 5.6 24 5.4Q32.2 5.6 32.6 14.4Z", fill: "warning" },
  {
    d: "M13.4 14.6Q24 11.4 34.6 14.6Q39 27 34 36Q29.4 43 24 43Q18.6 43 14 36Q9 27 13.4 14.6Z",
    fill: "warning",
  },
  { d: "M24 13.6L24 42.4", w: 3 },
]);

export const MINOR_MARK = mark("bug-minor-mark", [
  { d: "M17.6 21Q5.6 14.4 3.4 26.6Q4.6 37.6 14 33.6Q16.4 32 17.2 29.4Z", fill: "info" },
  { d: "M30.4 21Q42.4 14.4 44.6 26.6Q43.4 37.6 34 33.6Q31.6 32 30.8 29.4Z", fill: "info" },
  { d: "M24 18.4Q31.4 20 31 31.4Q29 43.6 24 44Q19 43.6 17 31.4Q16.6 20 24 18.4Z", fill: "moss" },
  { d: ring(24, 11, 7.4, 6.4, -2.2, 0.3), fill: "danger" },
]);

export const COSMETIC_MARK = mark("bug-cosmetic-mark", [
  { d: "M22.6 26Q9.6 25.6 9 34Q10 43 17 42.4Q23 40.4 23.4 29Z", fill: "warning" },
  { d: "M25.4 26Q38.4 25.6 39 34Q38 43 31 42.4Q25 40.4 24.6 29Z", fill: "warning" },
  { d: "M23 23Q18 5.4 7.4 6Q1.6 8.6 4 17.4Q8 27 22.6 26.6Z", fill: "plum" },
  { d: "M25 23Q30 5.4 40.6 6Q46.4 8.6 44 17.4Q40 27 25.4 26.6Z", fill: "plum" },
  { d: "M24 15L24 38.6", w: 5 },
]);
