import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* What a tester jots down. Each has an outline of its own: they also stand 28 px small. */

export const NOTE_SLIP = draw("note-slip", [
  { d: "M6.4 5.4L32.4 4.6L33 42.8L5.8 43.4Z", fill: "paper" },
  { d: "M11.4 13L26.8 12.6M11.4 20.6L25.4 20.2M11.4 28.2L18.4 28", tone: "sub", w: 2.2 },
  { d: "M38 11.6L44 16.2L30.8 34L24.8 29.4Z", fill: "warning", w: 2.4 },
  { d: "M24.8 29.4L30.8 34L22.4 38.4Z", fill: "paper", w: 2.2 },
]);

export const BEETLE = draw("beetle", [
  {
    d: "M14 19L6.4 14.4M12.6 27L4.4 27.6M14.4 35L7.8 41M34 19L41.6 14.4M35.4 27L43.6 27.6M33.6 35L40.2 41M20.6 10.4L16.2 4M27.4 10.4L31.8 4",
    w: 2.6,
  },
  { d: "M16.8 17Q16.8 8.6 24 8.6Q31.2 8.6 31.2 17Z", fill: "danger" },
  {
    d: "M14 17Q24 14.4 34 17Q38.4 27 34 35.6Q29 42.4 24 42.4Q19 42.4 14 35.6Q9.6 27 14 17Z",
    fill: "danger",
  },
  { d: "M24 16L24 41.6", w: 2.2 },
  { d: `${dot(18.4, 25)}${dot(29.8, 25)}${dot(19.4, 33)}${dot(28.8, 33)}`, w: 3.4 },
]);

export const ASKED = draw("asked", [
  {
    d: "M4.6 8.6Q4.8 5 8.8 4.8L39.2 4.4Q43.2 4.6 43.4 8.4L43.6 29.4Q43.4 33 39.4 33.2L24.4 33.6L13.4 44L14 33.8L8.8 33.8Q5 33.4 4.8 29.4Z",
    fill: "info",
  },
  { d: "M18 14.6Q18.2 9.6 24 9.6Q30 9.8 29.8 14.6Q29.2 18.2 25.6 19.8Q24.2 20.6 24.2 23", w: 3.8 },
  { d: dot(24.2, 28.4), w: 4.6 },
]);

/** An idea to try next: it has only just come up. */
export const SPROUT = draw("sprout", [
  { d: "M24 34.6Q23.2 24 24.4 16", w: 2.8 },
  { d: "M23.8 25Q9.6 26.4 5.6 12.6Q20.4 10.4 23.8 25Z", fill: "success" },
  { d: "M24.4 18Q25.2 4.8 42.4 4.4Q42.4 19.8 24.4 18Z", fill: "success" },
  { d: "M5.6 43.6Q8 33.6 24 33.4Q40.4 33.6 42.8 43.2Z", fill: "wood" },
]);

/* How much of the charter was covered: the map of it, painted where they have been. */

const X = [4, 17.4, 30.6, 44];
const TOP = [9, 5, 9, 5];
/** One of the map's six fields: column 0 to 2, row 0 at the top. */
const field = (col: number, row: number) => {
  const y = (i: number) => (TOP[i] + row * 17).toFixed(1).replace(/\.0$/, "");
  const y2 = (i: number) => (TOP[i] + (row + 1) * 17).toFixed(1).replace(/\.0$/, "");
  return `M${X[col]} ${y(col)}L${X[col + 1]} ${y(col + 1)}L${X[col + 1]} ${y2(col + 1)}L${X[col]} ${y2(col)}Z`;
};
/** The way through it ends at the lower right: a chosen tile's tick stands on the upper one. */
const FIELDS: readonly [number, number][] = [
  [0, 0],
  [0, 1],
  [1, 0],
  [1, 1],
  [2, 0],
  [2, 1],
];
/** Two steps in the middle of a field: where they have been shows without the paint too. */
const steps = (col: number, row: number) => {
  const x = (X[col] + X[col + 1]) / 2;
  const y = (TOP[col] + TOP[col + 1]) / 2 + (row + 0.5) * 17;
  return dot(Math.round((x - 2) * 10) / 10, y + 2) + dot(Math.round((x + 2) * 10) / 10, y - 2);
};
const GOAL: InkStroke = { d: "M34.6 28.4L40.2 34.4M40.4 28L34.4 34.8", tone: "danger", w: 3.4 };
/** All of it: the flag stands on the last field. */
const REACHED: InkStroke[] = [
  { d: "M35 37.6L34.8 26.6", w: 2.2 },
  { d: "M35 26.8L42 28.6L35.2 31.8Z", fill: "danger", w: 1.8 },
];
const map = (name: string, been: number): InkDrawing =>
  draw(name, [
    { d: "M4 9L17.4 5L30.6 9L44 5L44 39L30.6 43L17.4 39L4 43Z", fill: "paper" },
    {
      d: FIELDS.slice(0, been)
        .map(([c, r]) => field(c, r))
        .join(""),
      fill: "moss",
      w: 1.8,
    },
    { d: "M17.4 5L17.4 39M30.6 9L30.6 43", w: 1.8 },
    {
      d: FIELDS.slice(0, Math.min(been, 5))
        .map(([c, r]) => steps(c, r))
        .join(""),
      w: 3,
    },
    ...(been === FIELDS.length ? REACHED : [GOAL]),
  ]);

export const MAP_LITTLE = map("map-little", 1);
export const MAP_SOME = map("map-some", 3);
export const MAP_MOST = map("map-most", 5);
export const MAP_ALL = map("map-all", 6);

/* Where the time went, beside the beetle for the bugs. */

export const MAGNIFIER = draw("magnifier", [
  { d: "M28.6 32.2L32.2 28.6L44 40.2L40.2 44Z", fill: "wood", w: 2.6 },
  { d: ring(19.4, 19.4, 14.6, 14.6, -2.2, 0.3), fill: "accent2", w: 3.4 },
  { d: "M10.8 18.4Q12 11.6 18.4 10.4", tone: "paper", w: 3 },
]);

export const SPANNER = draw("spanner", [
  {
    d: "M38.8 4.6L33.6 10L34.4 14L38.4 14.8L43.8 9.4Q45 14.6 41 18.4Q37.4 21.6 32.4 20.2L15.4 37.6Q16.4 41.6 13 43.4Q9 45 5.8 42Q3.4 38.8 4.8 35Q6.8 31.8 10.6 32.8L27.8 15.4Q26.4 10.6 29.8 7Q33.6 3.6 38.8 4.6Z",
    fill: "accent3",
  },
  { d: ring(9.8, 38.2, 2, 2, -2.2, 0.3), w: 2 },
]);
