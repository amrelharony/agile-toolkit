import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** How a team checks in: each face under its name, or faces nobody can be told by. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** A name badge on its cord, with the wearer's face and name on it. */
export const NAME_BADGE = draw("name-badge", [
  { d: "M13.4 3.4L22.4 13.4M34.8 3.2L25.8 13.2", tone: "accent2", w: 3 },
  { d: "M7.4 14.4Q24 12.8 40.6 14.2L41.2 43.4Q24 44.8 7 43.8Z", fill: "accent2" },
  { d: "M11 21.4L37 21.2L37.2 40L11.2 40.4Z", fill: "paper", w: 1.9 },
  { d: "M20.6 10.6L27.6 10.4L27.8 17L20.8 17.2Z", fill: "paper", w: 1.9 },
  { d: ring(19.4, 30.6, 6, 6, -2.2, 0.3), fill: "warning", w: 2 },
  { d: `${dot(17.4, 29.2)}${dot(21.4, 29.2)}`, w: 2.4 },
  { d: "M16.4 32Q19.4 35.4 22.4 31.8", w: 1.8 },
  { d: "M29 27.6L34 27.4M29 32L34.2 31.8", w: 2.2 },
]);

/** A slip with a blank face on it, going into the box. */
export const BLANK_SLIP = draw("blank-slip", [
  { d: "M14 26L13.6 3.8L34.2 3.6L34.6 26", fill: "paper" },
  { d: ring(24, 13.4, 6.6, 6.6, -2.2, 0.3), fill: "warning", w: 2 },
  { d: "M6.8 27.4L41.4 27L40.2 43.6L8 44Z", fill: "accent2" },
  {
    d: "M4 21.6L11 21.4M37.4 21.2L44.2 21L44.4 27.4L4.2 27.8L4 21.6",
    fill: "accent2",
    fillD: "M4 21.6L44.2 21L44.4 27.4L4.2 27.8Z",
  },
  { d: "M10.6 24.4L37.8 24.2", w: 2.6 },
  { d: "M19.4 35.6L28.8 35.4", tone: "sub", w: 2 },
]);
