import { dot } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { person } from "../people";

/** How a skill is held: by enough people, by one alone, by nobody, or not known yet. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const FLOOR: InkStroke = { d: "M4 45Q24 46.2 44 44.8", tone: "sub", w: 1.6 };

/** Two people carry the plank: one can go on holiday. */
export const CARRIED_BY_TWO = draw("skills-carried-by-two", [
  { d: "M17.4 4.4L30.8 4L31.2 14.4L17.2 14.8Z", fill: "wood", w: 2 },
  { d: "M6 34.8Q4.6 26.6 6.4 19.6M18.8 34.6Q20 26.6 18.4 19.4", w: 2.4 },
  { d: "M29.4 34.6Q28.2 26.6 29.8 19.4M42.2 34.6Q43.6 26.6 41.8 19.4", w: 2.4 },
  { d: "M3.4 14.8L44.8 14.2L44.6 19L3.6 19.6Z", fill: "success" },
  ...person(12.4, 28.4, 1, "accent"),
  ...person(35.8, 28.2, 1, "accent2"),
  FLOOR,
]);

/** One person holds it up alone, and it is slipping. */
export const HELD_BY_ONE = draw("skills-held-by-one", [
  { d: "M27.4 3.4L40 6.2L37.8 15.6L25.2 12.8Z", fill: "wood", w: 2 },
  { d: "M15.8 34.6Q12.8 24.6 14.4 14.8M32.4 34.4Q36.4 26.6 34.2 19.4", w: 2.6 },
  { d: "M3.6 7.4L45 16.6L44 21.4L2.8 12.4Z", fill: "warning" },
  ...person(24, 26.8, 1.18, "accent"),
  { d: "M7 21.4Q5 24.8 7.2 28M42 27.2Q43.8 30.2 41.8 33.4", tone: "sub", w: 1.8 },
  FLOOR,
]);

/** A chair with nobody on it. */
export const EMPTY_CHAIR = draw("skills-empty-chair", [
  { d: "M14.6 33L13.4 24.8M33.8 32.6L34.6 24.4", w: 2.6 },
  { d: "M13.4 4.8L34.4 4.4L33.8 21.6L14.2 22Z", fill: "danger" },
  { d: "M9.4 26.4L38.6 25.8L40.4 33L7.8 33.6Z", fill: "danger" },
  { d: "M11.2 33.8L9.8 44.6M36.8 33.4L38.6 44.4", w: 2.8 },
  FLOOR,
]);

const DASHES = Array.from({ length: 9 }, (_, i) => {
  const at = (a: number) =>
    `${(24 + Math.cos(a) * 18.4).toFixed(1)} ${(24 + Math.sin(a) * 18.2).toFixed(1)}`;
  const from = (i * 2 * Math.PI) / 9 - 1.5;
  return `M${at(from)}A18.4 18.2 0 0 1 ${at(from + 0.42)}`;
}).join("");

/** A dashed circle, as the grid draws a cell nobody has rated. */
export const NOT_KNOWN_YET = draw("skills-not-known-yet", [
  { d: DASHES, w: 2.6 },
  { d: "M18.4 19Q18.6 13.2 24.2 13.4Q30 13.8 29.6 19Q29.2 22.6 24.4 25.2L24.2 29", w: 3 },
  { d: dot(24, 34.6), w: 3.8 },
]);

/** An open door: the help comes from outside the team. */
export const FROM_OUTSIDE = draw("skills-from-outside", [
  { d: "M10 44.2L10.2 4.4L38.6 4L39 44Z", fill: "warning", w: 2.6 },
  { d: "M10.4 4.6L25.4 9.4L25.6 45.2L10.2 44.2Z", fill: "wood" },
  { d: dot(21.2, 27.4), w: 3.6 },
  { d: "M4 44.6L10 44.4M39 44.2L45 44", w: 2.4 },
]);
