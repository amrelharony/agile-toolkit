import { disc, dot, turn } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** Runbook Scorer: the three answers a runbook is scored on, step by step. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

type Level = 1 | 2 | 3 | 4 | 5;
const r1 = (n: number) => Math.round(n * 10) / 10;

const POT: InkStroke[] = [
  { d: "M15.4 34L32.8 33.8L30.6 44L17.6 44.2Z", fill: "accent2" },
  { d: "M12.8 28.8L35.4 28.6L35.2 34L13 34.2Z", fill: "accent2" },
];

/** A leaf from where it grows, `deg` clockwise from "to the right". */
const leaf = (
  x: number,
  y: number,
  deg: number,
  long: number,
  half: number,
  fill: InkStroke["fill"]
): InkStroke => {
  const t = (deg * Math.PI) / 180;
  const at = (a: number, b: number) =>
    `${r1(x + a * Math.cos(t) - b * Math.sin(t))} ${r1(y + a * Math.sin(t) + b * Math.cos(t))}`;
  const [root, tip] = [at(0, 0), at(long, 0)];
  return { d: `M${root}Q${at(long * 0.4, -half)} ${tip}Q${at(long * 0.45, half)} ${root}Z`, fill };
};

/** Freshness, 1 to 5: a plant somebody last watered long ago, or this month. */
export const FRESH_ART: Record<Level, InkDrawing> = {
  1: draw("fresh-1", [
    { d: "M23.6 28.4Q22.4 14.6 30.6 14.2Q36.4 14.4 37.2 19.6", w: 2.6 },
    leaf(37.2, 19.6, 98, 10, 4.4, "wood"),
    leaf(3.6, 43.4, -14, 10.4, 4.6, "wood"),
    leaf(44.6, 43.8, -160, 9.6, 4.4, "wood"),
    ...POT,
  ]),
  2: draw("fresh-2", [
    { d: "M23.8 28.4Q22.4 13 29.4 9.6", w: 2.6 },
    leaf(29.4, 9.6, 58, 15.6, 7, "warning"),
    leaf(23.6, 17.4, 132, 14, 6.6, "warning"),
    ...POT,
  ]),
  3: draw("fresh-3", [
    { d: "M23.8 28.4Q23 16 25.8 9.4", w: 2.6 },
    leaf(24, 21.4, 2, 16, 7, "moss"),
    leaf(23.8, 18.4, 168, 16, 7, "moss"),
    leaf(25.6, 11, -14, 14, 6.4, "moss"),
    ...POT,
  ]),
  4: draw("fresh-4", [
    { d: "M23.9 28.4Q23.6 18 24.2 10", w: 2.6 },
    leaf(24, 24.4, -22, 17, 7.4, "success"),
    leaf(23.8, 21.6, -154, 17, 7.4, "success"),
    leaf(24, 13.4, -74, 10.4, 6.4, "success"),
    ...POT,
  ]),
  5: draw("fresh-5", [
    { d: "M23.9 28.4Q23.6 18 24.1 10", w: 2.6 },
    leaf(24, 26, -12, 19.4, 7.4, "success"),
    leaf(23.8, 25, -167, 19.4, 7.4, "success"),
    leaf(24, 17.4, -40, 17, 7.4, "success"),
    leaf(23.8, 16.6, -139, 17, 7.4, "success"),
    leaf(24, 13.6, -90, 10.4, 6.6, "success"),
    ...POT,
  ]),
};

const PAGE: InkStroke[] = [
  { d: "M8.4 5L31.4 4.8L39.4 12.8L39.2 43.6L8.6 43.8Z", fill: "paper" },
  { d: "M31.4 4.8L31.6 13L39.4 12.8", w: 2 },
  { d: "M14 11.6L25 11.4", w: 3 },
];
/** One written step of the runbook: its number and its line. */
const step = (row: number): InkStroke[] => {
  const y = 19 + row * 6.4;
  return [
    { d: dot(14.8, y), tone: "accent", w: 3.6 },
    { d: `M20 ${r1(y + 0.2)}L${row % 2 ? 31 : 33.6} ${r1(y)}`, w: 2.2 },
  ];
};
const written = (level: Level, more: InkStroke[] = []) =>
  draw(`complete-${level}`, [
    ...PAGE,
    ...Array.from({ length: level - 1 }, (_, i) => step(i)).flat(),
    ...more,
  ]);

/** Completeness, 1 to 5: a page with a title, to one with every step on it and a tick. */
export const COMPLETE_ART: Record<Level, InkDrawing> = {
  1: written(1),
  2: written(2),
  3: written(3),
  4: written(4),
  5: written(5, [
    { d: disc(36.4, 36.6, 8.4, 8.4), fill: "success" },
    { d: "M32.4 36.8L35.4 40L40.6 33", w: 2.8 },
  ]),
};

const BEAM: InkStroke = { d: "M4.4 5.4L43.6 5", w: 3.4 };
const BELL = "M4.4 34.4Q8.2 30.6 8.6 22.4Q9.2 12.2 17.6 12Q26 12.2 26.6 22.4Q27 30.6 30.8 34.4Z";
const swung = (d: string, deg: number) => turn(d, deg, 17.6, 6);

/** Tested: the drill bell rings. */
export const BELL_RINGS = draw("bell-rings", [
  BEAM,
  { d: swung("M17.6 5.6L17.6 12", -15), w: 2.6 },
  { d: swung("M14 38.4Q17.6 42.6 21.2 38.2L20.2 34.4L15 34.4Z", -26), fill: "paper" },
  { d: swung(BELL, -15), fill: "warning" },
  { d: "M7 17.4Q4 22 4.4 27.8M11.8 15.4Q10 18.4 9.8 21.8", tone: "sub", w: 2.2 },
  { d: "M41.6 12.6Q45 17.6 44.4 23.6M36 12Q38.4 15 38.8 18.4", tone: "sub", w: 2.2 },
]);

/** Not tested: the bell hangs still, and a spider has moved in. */
export const BELL_IN_WEB = draw("bell-in-web", [
  BEAM,
  { d: "M17.6 5.6L17.6 12", w: 2.6 },
  { d: "M14.4 34.4L15.4 38.6Q17.6 41 19.8 38.6L20.8 34.4Z", fill: "paper" },
  { d: BELL, fill: "warning" },
  { d: "M43 5.4L23.8 14.4M43 5.4L27.2 26.6", tone: "sub", w: 1.7 },
  { d: "M33 5.8Q31.8 8.4 34 9.6Q34.4 12.6 37 13.4Q38.4 15.6 42.8 14.6", tone: "sub", w: 1.7 },
  { d: "M26.4 5.8Q26 10.4 28.8 12.2Q28.6 17.4 32.2 19.8Q35.6 22.8 42.8 21.6", tone: "sub", w: 1.7 },
  { d: "M42.8 5.6L42.4 29.4", tone: "sub", w: 1.7 },
  { d: "M36.6 29.4L39.6 32.4L36 34.6M36.8 39.6L39.8 36.4", w: 1.7 },
  { d: "M44.8 28.8L43.8 32.2M44.8 39.6L43.8 36.6", w: 1.7 },
  { d: disc(41.6, 34.4, 3.2, 3.6), fill: "ink", w: 1.8 },
]);

/** Not answered yet: the place for a picture, and nothing in it. */
export const NOT_SCORED = draw("not-scored", [
  {
    d: "M8.4 13.6L8.6 9Q8.8 8 14 8M21 7.8L27.4 7.8M34.4 8Q39.4 8 39.6 9.4L39.6 14M39.8 21L39.8 27.4M39.6 34.4L39.4 39Q39 40.2 34 40.2M27 40.4L20.6 40.4M13.6 40.2Q8.8 40 8.6 38.8L8.4 34M8.2 27L8.2 20.6",
    tone: "sub",
    w: 2,
  },
]);

/** A runbook: a ring binder on its own feet. */
export const RUNBOOK = draw("runbook", [
  { d: "M14.6 4.6L40.4 4.4L40.2 43.6L14.4 43.8Z", fill: "accent" },
  { d: "M7.6 6.2Q8 4.6 14.6 4.6L14.4 43.8Q8 43.8 7.4 42Z", fill: "accent2" },
  { d: "M20.4 11.6L34.8 11.4L34.6 23.4L20.6 23.6Z", fill: "paper", w: 2 },
  { d: "M24 17.6L31.2 17.4", w: 2.2 },
  { d: "M4.6 14L11.4 13.8M4.6 24.2L11.4 24M4.6 34.4L11.4 34.2", w: 2.8 },
]);
