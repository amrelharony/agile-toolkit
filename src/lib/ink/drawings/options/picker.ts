import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { person } from "../people";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* ---- The dice, by their number of sides: the front face is bare, for its number ---- */

const D4 = draw("four-sided-die", [
  { d: "M23.4 4.6L31.4 43.4L44.6 31.4Z", fill: "accent2" },
  { d: "M23.4 4.6L3.8 37.2L31.4 43.4Z", fill: "paper" },
]);
const D6 = draw("six-sided-die", [
  { d: "M4.6 14.8L14 5.6L43.2 5L34 14.6Z", fill: "accent2" },
  { d: "M34 14.6L43.2 5L43.8 33.8L34.4 43.6Z", fill: "accent2" },
  { d: "M4.6 14.8L34 14.6L34.4 43.6L5 44Z", fill: "paper" },
]);
const D8 = draw("eight-sided-die", [
  { d: "M4.6 31.6L24.2 45L43.4 31.4Z", fill: "accent2" },
  { d: "M24 3.4L4.6 31.6L43.4 31.4Z", fill: "paper" },
]);
const D10 = draw("ten-sided-die", [
  { d: "M24 3.4L45 21.8L44.8 27L24.2 45L3.4 27.4L3.2 22Z", fill: "accent2" },
  { d: "M24 3.4L11 28L24 35.2L37.2 27.8Z", fill: "paper" },
  { d: "M11 28L3.4 25M37.2 27.8L44.8 24.8M24 35.2L24.2 45", w: 1.8 },
]);
const D12 = draw("twelve-sided-die", [
  {
    d: "M24 3.2L36.4 7.2L44.2 17.8L44 30.8L36.6 41L24.2 45L11.6 41.2L4 30.6L3.8 17.6L11.4 7.2Z",
    fill: "accent2",
  },
  { d: "M24.2 11.4L37 20.8L32.2 35.8L16 36L11.2 20.8Z", fill: "paper" },
  {
    d: "M24.2 11.4L24 3.2M37 20.8L44.2 17.8M32.2 35.8L36.6 41M16 36L11.6 41.2M11.2 20.8L3.8 17.6",
    w: 1.8,
  },
]);
const D20 = draw("twenty-sided-die", [
  { d: "M24 3L42.8 13.6L43 34.4L24.2 45.2L5.2 34.6L5 13.8Z", fill: "accent2" },
  { d: "M24 10.4L37.4 32.4L10.8 32.6Z", fill: "paper" },
  {
    d: "M24 10.4L24 3M24 10.4L42.8 13.6L37.4 32.4L43 34.4M37.4 32.4L24.2 45.2L10.8 32.6L5.2 34.6M10.8 32.6L5 13.8L24 10.4",
    w: 1.8,
  },
]);

/** Each kind of die, and the middle of its bare face in the drawing's units. */
export const DICE: Readonly<Record<number, InkDrawing>> = {
  4: D4,
  6: D6,
  8: D8,
  10: D10,
  12: D12,
  20: D20,
};
export const DIE_FACE: Readonly<Record<number, readonly [number, number]>> = {
  4: [19.6, 30],
  6: [19.5, 29.3],
  8: [24, 23.6],
  10: [24, 23],
  12: [24.1, 25.4],
  20: [24.1, 26],
};

/* ---- The other quick answers ---- */

/** Heads: the side with somebody on it. */
export const HEADS = draw("coin-heads", [
  { d: ring(24, 24, 20.6, 20.4, -2.2, 0.24), fill: "warning" },
  { d: ring(24, 24, 16.2, 16, -1.4, 0.2), w: 1.6 },
  {
    d: "M20 36.4Q20.8 33.6 19.8 32L15.8 31.6L16 28.4L13 26.6L16.2 21.4Q15.6 12.6 24.4 12.2Q33.8 12.8 32.8 22Q32 27 29.8 30.4Q30 34 32 36.2",
    fill: "paper",
    w: 2,
  },
  {
    d: "M16.4 18.6Q16.6 11.4 24.4 11.4Q34.4 12 33.4 22Q32.8 27.4 30.2 30.6Q26.4 26.4 27.4 20.8Q21.4 21.4 16.4 18.6Z",
    fill: "wood",
    w: 1.9,
  },
  { d: dot(19.8, 24.2), w: 2.6 },
]);
/** Tails: the side with its worth. */
export const TAILS = draw("coin-tails", [
  { d: ring(24, 24, 20.6, 20.4, -2.2, 0.24), fill: "warning" },
  { d: ring(24, 24, 16.2, 16, -1.4, 0.2), w: 1.6 },
  { d: "M19.4 18.6L25.2 14.4L25 33.4M19.6 33.8L30.6 33.4", w: 3.6 },
  { d: "M12.6 20.4Q10.6 25 13.6 29.6M35.6 20.4Q37.6 25 34.6 29.6", tone: "sub", w: 1.8 },
]);
export const WHEEL = draw("wheel", [
  { d: "M18.4 36L14.4 45M29.8 36L34 45", w: 2.4 },
  { d: ring(24, 24.4, 16.6, 16.4, -2.2, 0.24), fill: "paper" },
  { d: "M24 24.4L24 8.2Q33.4 8.8 38 16Z", fill: "accent", w: 1.9 },
  { d: "M24 24.4L38.4 32.4Q33.4 40.4 24 40.8Z", fill: "accent2", w: 1.9 },
  { d: "M24 24.4L9.8 32.2Q5.6 24.4 9.8 16.4Z", fill: "plum", w: 1.9 },
  { d: "M20 3.6L28.2 3.4L24.2 12.6Z", fill: "danger", w: 1.9 },
]);
export const TICKET = draw("numbered-ticket", [
  { d: "M3.8 13.4L44 12.2L44.4 34.4L4.2 35.6Z", fill: "paper" },
  { d: "M3.8 13.4L14.2 13L14.6 35.4L4.2 35.6Z", fill: "accent2" },
  { d: "M20.8 26.8L38.4 26.2M20.6 20.8L38.2 20.2M27 15.8L24.8 31.4M33.8 15.4L31.6 31.2", w: 2.2 },
]);

/* ---- The three roles every team starts with, and one for any other ---- */

const FACILITATOR = draw("at-the-flipchart", [
  { d: "M24.8 30L21.4 45M39.4 29.6L43.4 45", w: 2.2 },
  { d: "M20.4 5.2L44.2 4.4L44.8 30L21 30.6Z", fill: "paper" },
  { d: "M26.6 12L38.8 11.6M26.8 18L36 17.6", tone: "accent2", w: 2.6 },
  { d: "M14.6 32Q19.6 29.6 24.2 24.2", w: 3 },
  ...person(10.6, 20.6, 1.05, "warning"),
]);
const SCRIBE = draw("pen-and-pad", [
  { d: "M6.4 8.6L34.6 7.6L35.6 43L7.4 44Z", fill: "paper" },
  { d: "M6.4 8.6L34.6 7.6L34.8 14.8L6.6 15.8Z", fill: "accent2" },
  { d: "M13.4 4.4L13.6 11M20.6 4.2L20.8 10.8M27.8 4L28 10.4", w: 2 },
  { d: "M12.6 22.4L28.6 21.8M12.8 29L22.4 28.6M13 35.6L18.6 35.4", w: 2.2 },
  { d: "M22.6 37.6L23.6 31L38.6 15.4L44 20.6L29 36.2Z", fill: "warning" },
]);
const TIMEKEEPER = draw("stopwatch", [
  { d: "M20.2 3.8L28 3.6L28.2 8.4L20.4 8.6ZM24.2 8.6L24.2 12", fill: "warning", w: 2 },
  { d: "M35.8 9.4L40.4 13.6L37.6 16.6", w: 2.4 },
  { d: ring(24.2, 28.4, 17, 16.6, -2.2, 0.24), fill: "paper" },
  { d: "M24.2 28.4L24 16.4Q34.6 17.2 35.6 28Z", fill: "accent", w: 1.9 },
  { d: "M24.2 40.6L24.2 42.2M10.8 28.6L12.4 28.6", w: 2 },
]);
const NAME_TAG = draw("name-tag", [
  { d: "M15.4 3.6L23 16.6M33 3.4L25.6 16.6", tone: "accent2", w: 2.6 },
  { d: "M8.8 16L39.4 15.2L40 43L9.4 43.8Z", fill: "paper" },
  { d: "M21 19.2L28 19", w: 2 },
  { d: "M14.8 38.2L34.2 37.6", w: 2.4 },
  { d: "M17.8 34.2Q18 28.8 24.4 28.8Q30.6 28.8 31 34Z", fill: "accent", w: 1.9 },
  { d: ring(24.4, 25.6, 3.2, 3.2, -2.2, 0.3), fill: "paper", w: 1.9 },
]);

/** The picture of a role: its own for the three a team starts with, a name tag for one it added. */
export const roleArt = (roleId: string): InkDrawing =>
  ROLES[roleId as keyof typeof ROLES] ?? NAME_TAG;

export const ROLES = {
  "role-facilitator": FACILITATOR,
  "role-scribe": SCRIBE,
  "role-timekeeper": TIMEKEEPER,
  other: NAME_TAG,
} as const;
