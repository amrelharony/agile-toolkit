import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/**
 * Improving something: the two ways to go about it, what stands on a kata's
 * stairs, and the questions of its coaching talk.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** One big sheet, everything on it. */
export const A3_SHEET = draw("a3-sheet", [
  { d: "M3.4 7.8L44.4 7L44.8 40.6L3.8 41.4Z", fill: "paper" },
  { d: "M3.4 7.8L44.4 7L44.5 13.4L3.5 14.2Z", fill: "plum" },
  { d: "M24 13.8L24.3 41M3.6 22.8L24 22.4M3.7 31.8L24.2 31.4M24.1 26.6L44.6 26.2", w: 1.9 },
  { d: "M8 18.6L18.6 18.4M8 27.4L16.4 27.2M8 36.6L19 36.4M28.4 18.2L39.4 18", tone: "sub", w: 1.7 },
  { d: "M28.6 36.6L32.6 33L35.6 34.6L40.4 30.4", tone: "accent", w: 2.2 },
  { d: "M28.4 22.2L36 22", tone: "sub", w: 1.7 },
]);

/** Up the stairs a step at a time, with a light on the next one. */
export const KATA_STAIRS = draw("kata-stairs", [
  {
    d: "M3.4 43.8L3.6 36.4L13.8 36.2L14 29.4L24.2 29.2L24.4 22.2L34.6 22L34.8 14.8L44.8 14.6L44.6 43.4Z",
    fill: "plum",
  },
  { d: "M40 14.4L39.8 3.4", w: 2.4 },
  { d: "M39.8 4Q35.4 5.4 30.8 7.2Q35.4 9.4 39.9 10.8Z", fill: "success", w: 2 },
  { d: ring(8.8, 21.4, 3.2, 3.2, -2, 0.3), fill: "paper", w: 2 },
  { d: "M8.8 25L9.2 31.4L6.6 36.2M9.2 31.4L12 36M8.8 27.6L15.6 25", w: 2.4 },
  { d: "M16.8 21.6L21.4 21.4L21 27.2L17.2 27.4Z", fill: "warning", w: 1.8 },
]);

/** On the way up. */
export const CLIMBER = draw("climber", [
  { d: ring(25, 8.6, 5.4, 5.4, -2.2, 0.3), fill: "wood" },
  { d: "M18.6 17.4Q24.4 13.8 29.6 17L30.4 30.4L18.4 30.8Z", fill: "accent2" },
  { d: "M20.8 30.6L17.6 37.4L9.6 43.4M27.4 30.4L32.8 36.2L30.8 44", w: 3.2 },
  { d: "M29.4 19.4L35.4 24.6L41 21.4M19 19.6L13 26.6L14.6 31.6", w: 2.8 },
]);

/** Still in the way. */
export const STONE = draw("stone", [
  {
    d: "M5.4 42.4Q2.8 33.6 8.2 26.4Q10.8 15.4 21.4 13.6Q32.8 11.4 38.4 21.6Q45.6 29.8 43.4 42Z",
    fill: "sub",
  },
  { d: "M14.6 27.2Q17.2 21.4 23 20.2M28.4 34.4L34 32.6L36.4 27.4", w: 1.9 },
]);

/** The one being worked on: a pick in it. */
export const STONE_WORKED = draw("stone-worked", [
  {
    d: "M3.6 43.2Q1.8 35.8 6.6 30Q9.4 21.4 18.4 20.4Q28 19.2 32.6 27.4Q38.4 33.6 36.8 42.8Z",
    fill: "warning",
  },
  { d: "M19.4 29.4L22.4 33.4L19.8 37L23 42.4", w: 2 },
  { d: "M22 26.4L39.4 9", tone: "wood", w: 4 },
  {
    d: "M27.6 6.4Q37.6 3.4 42 7.2Q45.6 11.8 42.4 21.4Q40.4 14.4 37.4 11Q34 8 27.6 6.4Z",
    fill: "paper",
    w: 2,
  },
]);

/** Out of the way: in two, and the way between them clear. */
export const STONE_CLEARED = draw("stone-cleared", [
  { d: "M3 43.4Q2.8 34 8.6 31.4Q14.4 31.6 14.2 37L12.6 43.2Z", fill: "sub" },
  { d: "M35.4 43.2L34 37.4Q34.2 30.6 40 31Q45.6 34.4 45 43Z", fill: "sub" },
  { d: "M14.4 18.6Q18.2 21 21.4 26Q25.4 15.4 34.6 7.6", tone: "success", w: 4.2 },
  { d: "M19.4 43.8Q24 42.6 29.4 43.6", tone: "sub", w: 1.7 },
]);

/** The challenge: far off, and high. */
export const PEAK = draw("peak", [
  { d: "M3 43.8L18.6 17.4L25 25.6L32 12.8L45.2 43.4Z", fill: "accent2" },
  { d: "M27 21.8L32 12.8L36.2 22.6L32.8 20.8L30.4 24Z", fill: "paper", w: 1.9 },
  { d: "M32 12.6L31.8 3.6", w: 2.2 },
  { d: "M31.8 4Q36 5.4 40.4 6.4Q36 8.4 32 9.6Z", fill: "accent3", w: 1.8 },
]);

/** What came of the last try. */
export const LOOKED_BACK = draw("looked-back", [
  {
    d: "M18.4 5L29.6 4.8M20.4 5.2L20.6 17.4L8.4 38.4Q6.8 43 11.4 43.6L36.8 43.4Q41.4 42.8 39.6 38.2L27.8 17.2L27.8 5",
    fill: "paper",
  },
  {
    d: "M14.4 29.4Q20 26.8 25 29.2Q30 31.4 34.8 29L39.6 38.2Q41.4 42.8 36.8 43.4L11.4 43.6Q6.8 43 8.4 38.4Z",
    fill: "accent",
    w: 2,
  },
  { d: `${dot(18.6, 36)}${dot(27.4, 37.4)}${dot(23.2, 22.6)}`, w: 3 },
]);

/** What the number says. */
export const TODAYS_NUMBER = draw("todays-number", [
  { d: "M4.4 36.8Q3.8 16.4 24 15.2Q44.2 16.2 43.8 36.4Z", fill: "paper" },
  {
    d: "M10.4 34.2L13.4 33.4M15 22.6L17.2 25M24 19.4L24 22.6M33 22.4L30.8 24.8M37.6 34L34.6 33.2",
    w: 2,
  },
  { d: "M24.2 34.4L32 24.4", tone: "danger", w: 3 },
  { d: ring(24, 34.6, 2.6, 2.6, -2, 0.3), fill: "warning", w: 1.9 },
]);

/** What the team is aiming for. */
export const AIM = draw("aim", [
  { d: ring(22, 26, 18.4, 18.2, -2.2, 0.3), fill: "accent3" },
  { d: ring(22, 26, 11.6, 11.4, -1.6, 0.3), fill: "paper", w: 2 },
  { d: ring(22, 26, 5, 5, -2.4, 0.3), fill: "accent3", w: 1.9 },
  { d: "M22 26L37.6 10.4", w: 2.6 },
  { d: "M36.4 11.6L36.6 5.6L41.6 3.4L41.8 6.8L45 7.2L42.4 11.8Z", fill: "success", w: 1.8 },
]);

/** The smallest thing to try. */
export const NEXT_TRY = draw("next-try", [
  { d: "M9.4 43.6L38.6 43.2L38.4 35.4L28.8 35.6L28.6 28L19 28.2L19.2 35.8L9.2 36Z", fill: "paper" },
  { d: "M24 27.6Q23.4 21.4 24.2 17.4", w: 2.8 },
  { d: "M24 18.6Q13.4 18.8 11.4 8.4Q22.4 7.6 24 18.6Z", fill: "moss" },
  { d: "M24.2 16.2Q24.8 5.8 35.6 4.4Q36.4 14.8 24.2 16.2Z", fill: "moss" },
]);

/** The day to look again, together. */
export const NEXT_LOOK = draw("next-look", [
  { d: "M5 9.4L43 8.8L43.4 42.8L5.4 43.4Z", fill: "paper" },
  { d: "M5 9.4L43 8.8L43.1 18L5.1 18.6Z", fill: "danger" },
  { d: "M14.6 4.4L14.8 12.6M33.2 4L33.4 12.2", w: 2.8 },
  { d: "M10.8 30.6Q24 19.4 37.4 30.2Q24.2 41 10.8 30.6Z", fill: "info", w: 2 },
  { d: ring(24, 30.2, 3.2, 3.2, -2, 0.3), fill: "ink", w: 1.8 },
]);

/** A picture for each of the talk's questions, by the step's own id. */
export const COACH_ART = {
  since: LOOKED_BACK,
  number: TODAYS_NUMBER,
  aim: AIM,
  obstacle: STONE_WORKED,
  "next-try": NEXT_TRY,
  "next-look": NEXT_LOOK,
} as const;

/** Each of the A3's seven boxes, where it lies on the sheet: 1 to 4 down the left, 5 to 7 down the right. */
const PLACES: readonly [number, number, number, number][] = [
  [4, 11, 24, 18.6],
  [4, 18.6, 24, 26.2],
  [4, 26.2, 24, 33.8],
  [4, 33.8, 24, 41.4],
  [24, 11, 44, 25],
  [24, 25, 44, 33.8],
  [24, 33.8, 44, 41.4],
];

/** The sheet with one box of it painted: which part of the A3 a card is. */
export const A3_PLACES: readonly InkDrawing[] = PLACES.map(([x1, y1, x2, y2], i) =>
  draw(`a3-place-${i + 1}`, [
    { d: "M3.8 6.2L44.2 5.8L44.4 41.2L3.9 41.6Z", fill: "paper", w: 2.4 },
    { d: "M4 11.2L44.2 10.8M24 11L24.2 41.4", tone: "sub", w: 1.5 },
    {
      d: "M4 18.8L24 18.6M4 26.4L24 26.2M4 34L24 33.8M24.2 25L44.2 24.8M24.2 34L44.2 33.8",
      tone: "sub",
      w: 1.3,
    },
    {
      d: `M${x1} ${y1}L${x2} ${y1 - 0.3}L${x2 + 0.2} ${y2}L${x1} ${y2 + 0.2}Z`,
      fill: "plum",
      w: 2.2,
    },
    // Something in it, for where there is no paint.
    { d: `M${x1 + 5} ${(y1 + y2) / 2}L${x2 - 5} ${(y1 + y2) / 2 - 0.2}`, w: 2.4 },
  ])
);
