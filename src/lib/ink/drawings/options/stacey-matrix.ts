import { disc, dot } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** Stacey Matrix: the way from here to the flag, by region, and what the ends of its two scales mean. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Where each way starts, and the flag it is after. */
const START: InkStroke = { d: disc(8.4, 39, 4.2, 4.2), fill: "paper" };
const flag = (fill: InkStroke["fill"]): InkStroke[] => [
  { d: "M37 5.4L44.8 9.2L37.2 14Z", fill, w: 2 },
  { d: "M36.8 4L37 22.4", w: 2.6 },
];

/** Simple: straight there. */
export const STRAIGHT_THERE = draw("straight-there", [
  { d: "M12.4 35.4L32.6 20", tone: "success", w: 4 },
  { d: "M24.6 19.4L33.6 19.2L31 28", tone: "success", w: 3.6 },
  START,
  ...flag("success"),
]);

/** Complicated: many turns, and every one of them can be worked out. */
export const MANY_TURNS = draw("many-turns", [
  {
    d: "M12.4 39.2L41.6 39L41.4 29.8L19.8 30L19.6 20.4L32 20.2",
    tone: "info",
    w: 3.6,
  },
  { d: "M27.4 15.2L33 20.2L27.6 25.4", tone: "info", w: 3.2 },
  START,
  ...flag("info"),
]);

/** Complex: a tangle, and somewhere in it a way out. */
export const TANGLED_WAY = draw("tangled-way", [
  {
    d: "M10.8 35.4C15 30 25.6 24 24.4 14.6C23 7.4 12.4 8 11 15.4C9.4 24.6 20.4 28.4 26.4 23.4C31.6 18.4 27 11.4 20.8 14.4C13.6 18.6 16.4 34.6 26 35.4C34 36 34.8 28.4 31.4 26.6",
    tone: "accent3",
    w: 3,
  },
  { d: "M31.4 26.6C28 25 25 29.6 28.6 31.8C33 34 38.6 31 38.4 25.6", tone: "accent3", w: 3 },
  { d: "M34 28.4L38.4 24.4L42.4 28.6", tone: "accent3", w: 2.8 },
  START,
  ...flag("accent3"),
]);

/** Chaotic: every way at once, and no flag. */
export const EVERY_WAY = draw("every-way", [
  { d: "M20 19.4L15.6 14.4L17 12L10 5.4", tone: "danger", w: 3 },
  { d: "M10 11.6L9.4 5L15.8 5.2", tone: "danger", w: 2.6 },
  { d: "M28.4 19.2L31.6 13L34.4 13.4L40.4 6.2", tone: "danger", w: 3 },
  { d: "M34.4 5.6L41 5.4L40.6 12", tone: "danger", w: 2.6 },
  { d: "M29.6 27.4L35.4 28.6L36 31.6L43 34.6", tone: "danger", w: 3 },
  { d: "M41 28.6L43.8 35L37.4 37.4", tone: "danger", w: 2.6 },
  { d: "M22.4 29.6L20 35L22.4 37L19 44", tone: "danger", w: 3 },
  { d: "M14 40.4L18.6 44.6L23.4 41", tone: "danger", w: 2.6 },
  { d: "M18.6 25.4L12.4 25.2L10.6 28L4.6 27", tone: "danger", w: 3 },
  { d: "M8.6 22.4L4 26.8L8 31.4", tone: "danger", w: 2.6 },
  { d: disc(24.2, 24, 4.4, 4.4), fill: "paper" },
]);

/** Two people from the chest up. */
const person = (x: number, fill: InkStroke["fill"]): InkStroke[] => [
  { d: `M${x - 8.4} 44Q${x - 7.6} 34 ${x} 33.8Q${x + 7.8} 34 ${x + 8.4} 44Z`, fill },
  { d: disc(x, 28.4, 4.8, 5), fill: "paper" },
];

/** No agreement: each has something else in mind. */
export const APART = draw("apart", [
  ...person(12.2, "accent2"),
  ...person(35.8, "warning"),
  { d: "M6.4 6.4L17.4 6.2L17.6 17L6.6 17.2Z", fill: "accent2" },
  { d: "M35.8 5L43 17.2L28.8 17.4Z", fill: "warning" },
  { d: "M25.6 20.6L21.8 26.4L26.2 27.4L22.6 33.6", tone: "danger", w: 2.8 },
]);

/** Full agreement: the same thing in both heads. */
export const AGREED = draw("agreed", [
  ...person(12.2, "accent2"),
  ...person(35.8, "warning"),
  { d: disc(24, 12.4, 9, 8.8), fill: "success" },
  { d: "M19.6 12.4L22.8 15.8L28.6 8.6", w: 3 },
]);

const road = (top: number, half: number): InkStroke[] => [
  { d: `M9 44L${24 - half} ${top}L${24 + half} ${top}L39 44Z`, fill: "accent2" },
  { d: "M24 41.4L24 37M24 33L24 30.2", tone: "paper", w: 2.6 },
];

/** No certainty: the road goes into fog. */
export const INTO_FOG = draw("into-fog", [
  ...road(20, 3.8),
  {
    d: "M8 27.6Q2.8 26.8 4 21.4Q5.2 17.2 10 17.6Q10.6 8.4 19.4 7.6Q27 6.6 30 12.6Q38.4 11 39.8 18.2Q45.4 19.4 44 24.2Q42.8 27.6 38 27.6Z",
    fill: "paper",
  },
  { d: "M20.6 14.4Q21 11.2 24.2 11.4Q27.4 11.8 27 14.8Q26.4 17 24 18.4", w: 2.4 },
  { d: dot(23.8, 22.8), w: 3.2 },
]);

/** Full certainty: the road in plain sight, all the way to the flag. */
export const CLEAR_ROAD = draw("clear-road", [
  { d: "M4 24.4Q13 17.6 24 19.8Q35 17.4 44 23.6L44 30L4 30Z", fill: "moss" },
  ...road(19.8, 2.4),
  { d: "M24.2 4.4L35 8L24.4 12Z", fill: "success", w: 2 },
  { d: "M24 3.8L24.2 20", w: 2.6 },
]);
