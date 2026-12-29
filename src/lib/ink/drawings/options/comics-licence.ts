import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** Who the comic's licence speaks to, one drawing a term. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** One reader with the comic on a phone. */
const INDIVIDUALS = draw("licence-individuals", [
  {
    d: "M3.8 44Q4.4 31.4 17 31Q26.4 31 29.6 38",
    fillD: "M3.8 44Q4.4 31.4 17 31Q26.4 31 29.6 38L30 44Z",
    fill: "accent2",
  },
  { d: ring(16.6, 18.6, 9.4, 10, -2, 0.25), fill: "paper" },
  { d: `${dot(15.6, 18)}${dot(21.6, 18.2)}`, w: 3 },
  { d: "M14.6 22.8Q17.8 25.6 21 22.8", w: 2.2 },
  { d: "M31.4 15.4L42.4 14.6L44 37.8L32.8 38.6Z", fill: "paper" },
  { d: "M34 19L40 18.6L40.6 26.2L34.6 26.6Z", fill: "accent3", w: 2 },
  { d: "M35 31L40.8 30.6", w: 2 },
  { d: "M28.4 44.2Q28.8 36.4 35 34.8", w: 2.6 },
]);

/** An office block, a slide lit up in one of its windows. */
const COMPANIES = draw("licence-companies", [
  {
    d: "M8.4 43.6L8 5.4L36.4 4.4L37.4 43.2",
    fillD: "M8.4 43.6L8 5.4L36.4 4.4L37.4 43.2Z",
    fill: "paper",
  },
  { d: "M13.4 11L31 10.4L31.4 22.4L13.8 23Z", fill: "accent" },
  { d: "M17.4 19.4L20.6 15.8L23.4 18L27.4 13.8", w: 2.2 },
  {
    d: "M13.2 27.6L18.8 27.4L19 33.8L13.4 34ZM26 27.2L31.8 27L32 33.4L26.2 33.6Z",
    fill: "accent3",
    w: 2,
  },
  { d: "M20.2 43.4L20 36.4L25.4 36.2L25.8 43.4", w: 2.2 },
  { d: "M3.6 43.8L44.4 43", w: 3 },
]);

/** Scissors, struck out: the comic stays whole. */
const EVERYONE = draw("licence-everyone", [
  { d: ring(11.6, 36, 6, 5.8, -1.2, 0.25), fill: "accent3" },
  { d: ring(30.4, 38, 6, 5.8, -2.4, 0.25), fill: "accent3" },
  { d: "M14.4 31.2L29.4 3.8Q35 8.6 32 15L19 33.4Z", fill: "paper", w: 2 },
  { d: "M29 32.4L12.6 5.2Q7.6 10.2 11 16.4L24.6 34.4Z", fill: "paper", w: 2 },
  { d: dot(21.6, 25.4), w: 4 },
  { d: "M44 13.4L4.4 28.6", tone: "danger", w: 4 },
]);

export const TERM_ART = {
  Individuals: INDIVIDUALS,
  Companies: COMPANIES,
  Everyone: EVERYONE,
};
