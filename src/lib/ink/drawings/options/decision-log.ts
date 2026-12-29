import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The decision log: its three forms, what the stamp on a record says, and what each role does. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* The three forms. */

/** ADR: a decision written down, with its reasons. No tick: a rejected one has this picture too. */
export const WRITTEN_RECORD = draw("written-record", [
  { d: "M5.4 4.4L25.6 4L33.4 11.8L33 43.4L5 43.8Z", fill: "paper" },
  { d: "M25.6 4.2L26 11.6L33.2 11.8", w: 2 },
  { d: "M10.4 11.4L19.4 11.2", w: 2.6 },
  { d: "M10.4 18.4L25 18M10.4 25L20.4 24.8", tone: "sub", w: 1.8 },
  { d: "M10 38.6Q13 35.4 15 37.6Q16.4 39.6 19.6 38.4", w: 2 },
  { d: "M24.4 29.4L37.4 14.6L42.8 19.2L29.6 33.8Z", fill: "accent" },
  { d: "M24.4 29.4L20.6 38.2L29.6 33.8Z", fill: "paper", w: 2 },
  { d: "M34.4 18L39.8 22.6", w: 1.8 },
]);

/** One of the small heads round a table: a face and its shoulders, `r` to the head. */
const head = (x: number, y: number, r: number) => ({
  face: ring(x, y, r, r, -2.2, 0.3),
  body: `M${x - r * 1.5} ${y + r * 2.8}Q${x - r * 1.4} ${y + r * 1.3} ${x} ${y + r * 1.3}Q${x + r * 1.4} ${y + r * 1.3} ${x + r * 1.5} ${y + r * 2.8}Z`,
});

const FOUR = [head(8.4, 8, 3.2), head(39.6, 8, 3.2), head(8.4, 35, 3.2), head(39.6, 35, 3.2)];

/** DACI: four roles round one wheel. */
export const WHEEL_AND_FOUR = draw("wheel-and-four", [
  { d: ring(24, 24, 11.6, 11.4, -2.3, 0.3), fill: "accent" },
  { d: ring(24, 24, 7.4, 7.2, -2, 0.3), fill: "paper", w: 2 },
  { d: "M17 24.2L31 23.8M24 24.4L24.2 31", w: 2.8 },
  { d: ring(24, 24, 2.6, 2.6, -2, 0.3), fill: "warning", w: 2 },
  { d: FOUR.map((h) => h.body).join(""), fill: "warning", w: 1.9 },
  { d: FOUR.map((h) => h.face).join(""), fill: "paper", w: 1.9 },
]);

const FIVE = [6.2, 15.1, 24, 32.9, 41.8].map((x) => head(x, 37, 2.4));

/** RAPID: five roles, one gavel. */
export const GAVEL_AND_FIVE = draw("gavel-and-five", [
  { d: "M18.6 18.4L21.6 15.8L33.6 27.4L30.8 30.2Z", fill: "wood" },
  { d: "M27 11L20.4 3.6L6 15.6L12.4 23.2Z", fill: "wood" },
  { d: "M18 5.8L24.4 13.2M8.6 13.6L15 21.2", w: 2 },
  { d: "M32.2 7.6L36.4 4.8M34.6 13L40 12", tone: "sub", w: 1.8 },
  { d: FIVE.map((h) => h.body).join(""), fill: "warning", w: 1.6 },
  { d: FIVE.map((h) => h.face).join(""), fill: "paper", w: 1.6 },
]);

/* What is stamped on a record: the same sheet each time, and its mark. */

const SHEET: InkStroke[] = [
  { d: "M5.4 4.4L23.4 4L30.6 11.2L30.2 40.4L5 40.8Z", fill: "paper" },
  { d: "M23.4 4.2L23.8 11L30.4 11.2", w: 2 },
  { d: "M10 11L18.4 10.8M10 17.6L20.6 17.4M10 24L17 23.8", tone: "sub", w: 1.8 },
];

/** Six short strokes of a circle: a ring that isn't closed yet. */
const dashes = (cx: number, cy: number, r: number, n: number, gap: number) =>
  Array.from({ length: n }, (_, i) => {
    const at = (a: number) =>
      `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
    const from = (i / n) * Math.PI * 2 - 1.4;
    return `M${at(from)}A${r} ${r} 0 0 1 ${at(from + (Math.PI * 2) / n - gap)}`;
  }).join("");

/** Proposed: the place for the stamp is still empty. */
export const STAMP_AWAITED = draw("stamp-awaited", [
  ...SHEET,
  { d: `${ring(31.6, 32.4, 12.4, 12.2, -2.2, 0)}Z`, tone: "paper", fill: "paper", w: 1 },
  { d: dashes(31.6, 32.4, 11.4, 7, 0.36), tone: "info", w: 2.4 },
  { d: `${dot(26.4, 32.6)}${dot(31.6, 32.4)}${dot(36.8, 32.2)}`, tone: "info", w: 4 },
]);

/** Accepted: ringed twice and ticked. */
export const STAMP_ACCEPTED = draw("stamp-accepted", [
  ...SHEET,
  { d: ring(31.6, 32.4, 12.2, 12, -2.2, 0.3), fill: "success" },
  { d: ring(31.6, 32.4, 9, 8.8, -1.8, 0.3), w: 1.6 },
  { d: "M26.4 33Q29 34.8 30.6 37.8Q33 31 37.6 27.6", w: 3.2 },
]);

/** Rejected: boxed and crossed out. */
export const STAMP_REJECTED = draw("stamp-rejected", [
  ...SHEET,
  { d: "M20.6 23.6L42 20.6L44.6 41.4L23 44.4Z", fill: "danger" },
  { d: "M27 27.4Q32 32 38.4 38M38 26.6Q33 32 27.4 38.6", w: 3.2 },
]);

/** Deprecated: worn off, not to be used any more. */
export const STAMP_FADED = draw("stamp-faded", [
  ...SHEET,
  { d: `${ring(31.6, 32.4, 12.4, 12.2, -2.2, 0)}Z`, tone: "paper", fill: "paper", w: 1 },
  { d: dashes(31.6, 32.4, 11.4, 4, 0.8), tone: "sub", w: 2.2 },
  { d: "M26.6 32.8L36.6 32", tone: "sub", w: 3 },
]);

/** Superseded: a newer sheet lies over the old one. */
export const NEWER_SHEET_OVER = draw("newer-sheet-over", [
  { d: "M4.4 4.4L22.4 4L23 33.6L4 34Z", fill: "sub" },
  { d: "M8.6 10.6L17.6 10.4M8.6 16.6L12.6 16.4", tone: "sub", w: 1.8 },
  { d: "M17.4 13.4L36 13L43.4 20.4L43 44.2L17 44.6Z", fill: "accent2" },
  { d: "M36 13.2L36.4 20.2L43.2 20.4", w: 2 },
  { d: "M22.4 21.2L30.4 21M22.4 27.8L37 27.6M22.4 34.2L37.4 34", w: 1.8 },
  { d: "M28.6 7.4Q35 5 39.4 8.6M40.6 3.6L40 9.4L34.6 9.2", w: 2.2 },
]);

/* What each role does. */

/** DACI's Driver runs the process. */
export const STEERING_WHEEL = draw("steering-wheel", [
  { d: ring(24, 24, 19.6, 19.4, -2.3, 0.3), fill: "accent" },
  { d: ring(24, 24, 13.4, 13.2, -2, 0.3), fill: "paper" },
  {
    d: "M11 21.6Q24 17.4 37 21.4L36.6 26.6Q30.6 26.6 28.6 31L27.2 37L20.8 37L19.4 31Q17.4 26.8 11.4 26.8Z",
    fill: "sub",
  },
  { d: ring(24, 24.4, 4, 4, -2, 0.3), fill: "warning", w: 2 },
]);

/** The one who approves: the stamp is in their hand. */
export const RUBBER_STAMP = draw("rubber-stamp", [
  { d: "M20.4 14.4Q22.4 21.4 16.8 26.8L31.2 26.4Q25.6 21 27.8 14.2Z", fill: "wood" },
  { d: ring(24.2, 9.8, 7.4, 6.2, -2.3, 0.3), fill: "wood" },
  { d: "M8.4 26.8L39.6 26.2L40.2 34.6L8 35Z", fill: "danger" },
  { d: "M8.4 41.4Q24 43 39.8 41", tone: "success", w: 3.4 },
  { d: "M21 8Q22.4 6.4 24.6 6.4", w: 1.6 },
]);

/** Has the last word in RAPID. */
export const GAVEL_COMES_DOWN = draw("gavel-comes-down", [
  { d: "M22.4 21.8L26.2 18.4L44.4 36.4L40.8 40Z", fill: "wood" },
  { d: "M33.4 12.6L24.8 3.4L6.4 18.8L14.8 28.6Z", fill: "wood" },
  { d: "M21.8 6L30.2 15.4M9.6 16.2L18 25.8", w: 2.2 },
  { d: "M4.4 38.4L27 38L27.4 43.8L4 44.2Z", fill: "accent2" },
  { d: "M4.6 30.4L7 33M12.6 32.4L12.8 34.8", tone: "sub", w: 1.8 },
]);

/** Consulted: what they know goes in, and they have no vote. */
export const WORDS_OF_ADVICE = draw("words-of-advice", [
  {
    d: "M6.2 7.8Q24 4.6 41.8 7.8Q44.6 18 41.6 28.8Q32 31.2 22.4 30.6L11.6 42.4L13.6 29.8Q9 29.6 6 28.4Q3.6 18 6.2 7.8Z",
    fill: "accent2",
  },
  { d: "M12.6 14.6L35 14.2M12.6 21.6L28.4 21.4", w: 2.4 },
]);

/** Told once it's decided. */
export const LETTER_FOR_YOU = draw("letter-for-you", [
  { d: "M4.8 10.2L43 9.8L43.4 38L4.4 38.4Z", fill: "accent3" },
  { d: "M5.2 38Q12 30 18.4 25.2M43 37.6Q36 30 29.6 25", w: 1.8 },
  { d: "M4.8 10.4L43 10Q34.6 20.4 24 27.4Q13.4 20.6 4.8 10.4Z", fill: "paper" },
  { d: ring(24, 26, 4.6, 4.4, -2.2, 0.3), fill: "danger", w: 2 },
]);

/** Recommends: this way. */
export const THIS_WAY = draw("this-way", [
  { d: "M21.4 44.4L21.8 4.6L25.8 4.4L25.6 44.2Z", fill: "wood" },
  { d: "M6.6 10L33 9.4L42.8 17.2L33.4 25.4L7 25.6Z", fill: "warning" },
  { d: "M13 17.8L30 17.2M25.4 13.4Q28 15.8 30.6 17.2Q27.8 19 25.8 21.6", w: 2.4 },
  { d: "M9 44.8Q24 43.6 39.4 44.8", tone: "sub", w: 1.7 },
]);

/** Carries it out. */
export const SPANNER_ON_A_NUT = draw("spanner-on-a-nut", [
  {
    d: "M4.6 39.6L21.5 22.4Q18.8 17.5 23.1 12.6Q26.9 9.3 31.8 10.1L25.7 16.8L31.8 22.9L38.4 16.8Q39.2 21.6 35.9 25.5Q31.1 29.8 26.2 27L9.2 43.8Q3.6 45 4.6 39.6Z",
    fill: "accent",
  },
  { d: "M36.9 13.3L34.4 17.2L29.8 16.6L27.9 12.4L30.6 8.6L35 9.2Z", fill: "warning", w: 2 },
  { d: dot(8.6, 39.8), w: 3.4 },
  { d: "M37.4 4.8Q42.4 7 43.6 12.4M40.4 13.2L43.8 12.8L44.4 9.4", tone: "sub", w: 1.8 },
]);
