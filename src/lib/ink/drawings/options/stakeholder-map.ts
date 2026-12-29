import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { person } from "../people";

/** The figures over the map, and what to do with it: people, a day gone by, a pin to press. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Everybody with a say in it. */
export const EVERYBODY = draw("stakeholders-everybody", [
  ...person(11.6, 21, 1.02, "accent3"),
  ...person(36.6, 20.6, 1.02, "info"),
  ...person(24, 20.4, 1.46, "accent"),
  { d: "M4 44Q24 45.4 44 43.8", tone: "sub", w: 1.6 },
]);

/** A calendar whose ringed day has gone by. */
export const DAY_GONE_BY = draw("stakeholders-day-gone-by", [
  { d: "M5.4 9.4L42.4 8.6L43 42.4L6 43.4Z", fill: "paper" },
  { d: "M5.4 9.4L42.4 8.6L42.6 17.8L5.6 18.6Z", fill: "warning" },
  { d: "M14.6 4.4L14.8 12.4M33.4 4L33.6 12", w: 2.8 },
  {
    d: `${dot(13.4, 25)}${dot(34.6, 24.6)}${dot(13.6, 35.4)}${dot(35, 35)}`,
    tone: "sub",
    w: 3.4,
  },
  { d: ring(24.2, 30.2, 7.4, 7.2, -2.1, 0.5), tone: "danger", w: 2.6 },
  { d: "M24.2 26.4L24.2 31.2", w: 2.8 },
  { d: dot(24.1, 34), w: 3 },
]);

/** A finger on one of the map's pins. */
export const PRESS_A_PIN = draw("stakeholders-press-a-pin", [
  { d: "M4.4 4.4L4 43.8M3.8 43.6L44.4 43.2", tone: "sub", w: 2 },
  { d: ring(35.4, 13.4, 3.6, 3.6, -2, 0.3), fill: "accent3", w: 2 },
  { d: ring(12.6, 32.6, 3.6, 3.6, -2.4, 0.3), fill: "info", w: 2 },
  { d: ring(19.4, 14, 6.6, 6.6, -2.2, 0.3), fill: "accent" },
  { d: "M9.4 10.6L7.4 9.2M13 5.6L12 3.4M25 4.8L26.4 2.8", tone: "sub", w: 1.8 },
  {
    d: "M18.6 17.6Q20.6 14 23.4 16.6L28 24.4Q29.6 21.8 32 23.6Q34.2 22.2 36 24.6Q38.8 24 40 27L42.4 33.2Q43 37.4 39.4 40.2L30.6 43.8L21.4 35.2Q19.8 32.4 23 31.8L26 32.4Z",
    fill: "paper",
  },
  { d: "M28 24.4L30.2 28.6M32 23.6L34 28M36 24.6L37.6 28.4", w: 1.8 },
]);
