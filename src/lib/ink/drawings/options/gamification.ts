import { ring } from "../../pen";
import { star } from "../people";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** What somebody's four figures count: beside these, a flame and a flag on its hill (signs.ts). */

/** Tools opened so far. */
export const TOOLBOX = draw("figure-toolbox", [
  { d: "M11.4 20.6L6.8 7.4L10.8 6L15.4 20.4Z", fill: "warning", w: 2 },
  {
    d: "M27.4 20.4L30.2 9.4Q27.6 6.4 30.4 3.6L32 7.4L35 7.2L36 3.8Q38.8 7 35.4 10.2L33 20.6Z",
    fill: "paper",
    w: 2,
  },
  { d: "M17.6 20.4L17.8 13.6Q23 9.6 24.6 13.8L24.8 20.2", w: 2.6 },
  { d: "M3.6 20.4L44.4 19.8L44 42.6L4.2 43.2Z", fill: "accent2" },
  { d: "M3.8 28.6L44.2 28", w: 2 },
  { d: "M19.6 24.8L28.4 24.6L28.6 32.4L19.6 32.6Z", fill: "paper", w: 2 },
]);

/** Paper under a painted shape that stands in front of another: paint alone lets the lines through. */
const under = (d: string): InkStroke => ({ d, fill: "paper", cut: true, w: 1 });

const RIBBON = "M37.8 3.4L26.8 3.4L19.6 19.4L30.4 22.4Z";
const DISC = ring(24, 31, 13.6, 13.6, -2.2, 0.3);

/** Badges earned. */
export const MEDAL = draw("figure-medal", [
  { d: "M10.4 3.6L21.6 3.2L28.6 19.4L18 22.4Z", fill: "accent" },
  under(RIBBON),
  { d: RIBBON, fill: "danger" },
  under(DISC),
  { d: DISC, fill: "warning" },
  { d: star(24, 31.6, 8, 3.6), fill: "paper", w: 1.9 },
]);
