import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const head = (x: number, y: number, r: number): string => `${ring(x, y, r, r, 0, 0)}Z`;

/** The figures over the plan; the hours are the jug itself, and the availability a dial. */

export const TEAM = draw("capacity-team", [
  { d: head(12, 16.6, 5.4), fill: "wood" },
  { d: "M3.4 41.6Q3.6 25.8 12.2 25.4Q20.6 25.8 21 41.4Z", fill: "wood" },
  { d: head(36.2, 16.4, 5.4), fill: "plum" },
  { d: "M27.2 41.4Q27.8 25.6 36.2 25.2Q44.6 25.6 44.8 41.2Z", fill: "plum" },
  { d: "M13.6 43.8Q14 24.2 24.2 23.8Q34.4 24.2 34.8 43.6Z", fill: "info" },
  { d: head(24.2, 12.4, 7), fill: "info" },
]);

/** A leaf of the calendar with the last days crossed out. */
export const DAYS_OFF = draw("capacity-days-off", [
  { d: "M5 9.6L43 9L43.4 43L5.4 43.6Z", fill: "paper" },
  { d: "M5 9.6L43 9L43.2 18.2L5.2 18.8Z", fill: "danger" },
  { d: "M14.6 4.8L14.8 12.6M33.2 4.4L33.4 12.4", w: 2.8 },
  { d: "M17.8 18.8L18.2 43.2M30.4 18.6L30.8 43M5.4 30.8L43.2 30.4", tone: "sub", w: 1.6 },
  { d: "M20.8 34L27.8 40.2M28 33.6L21 40.4M33.6 33.6L40.4 39.8M40.6 33.4L33.8 40", w: 2.6 },
  { d: "M33.4 21.6L40.2 27.6M40.4 21.4L33.6 27.8", w: 2.6 },
]);
