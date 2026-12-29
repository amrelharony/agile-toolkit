import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { FLAG_PLANTED } from "./signs";

/** A coaching agreement: a picture for each of its sections, and the seal on a signed one. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** The picture of each section, by its id in lib/coaching/agreement.ts. */
export const AGREEMENT_SECTION_ART: Readonly<Record<string, InkDrawing>> = {
  /** What it is for. */
  purpose: draw("agreement-purpose", [
    {
      d: "M24 42.8Q6 31.4 4.4 18.6Q4.4 7.2 14 6.8Q20.8 7 24 13.8Q27.6 6.8 34.4 6.6Q43.8 7.2 43.6 18.4Q42 31.2 24 42.8Z",
      fill: "danger",
    },
    { d: "M11 17.4Q11.8 13.2 15.8 12.8", tone: "paper", w: 2.8 },
  ]),
  goals: FLAG_PLANTED,
  /** How often, and for how long. */
  how: draw("agreement-rhythm", [
    { d: "M4 9.8L38.4 9.2L38.8 38.6L4.4 39.2Z", fill: "paper" },
    { d: "M4 9.8L38.4 9.2L38.5 17.6L4.1 18.2Z", fill: "accent2", w: 2.2 },
    { d: "M13 4.8L13.2 12.6M29.6 4.4L29.8 12.2", w: 3.2 },
    { d: `${dot(11.6, 25)}${dot(19.6, 24.8)}${dot(11.8, 32.4)}`, tone: "sub", w: 3.8 },
    { d: ring(33.4, 33, 11, 10.8, -2.2, 0.3), fill: "warning", w: 2.6 },
    { d: "M33.2 26.6L33.4 33.4L38.2 35.6", w: 2.6 },
  ]),
  /** Two parts that fit. */
  roles: draw("agreement-parts", [
    {
      d: "M4 12.2L22.4 11.8L22.6 19.4Q28.8 16.2 29.2 24.2Q28.8 31.8 22.6 28.8L22.8 37.6L4.4 38Z",
      fill: "accent2",
    },
    {
      d: "M25.6 11.8L44 11.4L44.4 37.2L26 37.6L25.8 32.6Q32.8 33 32.6 24.2Q32.2 15.8 25.8 15.8Z",
      fill: "plum",
    },
  ]),
  privacy: draw("agreement-padlock", [
    { d: "M14.4 21.6L14.2 14.6Q15 5 24 4.8Q33.2 5 33.8 14.4L33.8 21.4", w: 3.6 },
    { d: "M7.8 21.6L40 21L40.6 43.2L8.2 43.8Z", fill: "warning", w: 3 },
    { d: "M24 29.4L24.2 36", w: 4 },
  ]),
  checks: draw("agreement-ruler", [
    { d: "M4.6 32.4L32 4.8L42.6 15.2L15.2 43Z", fill: "warning" },
    { d: "M11.6 25.4L15.6 29.2M17.4 19.6L23.4 25.4M23.2 13.8L27.2 17.6M29 8L35 13.8", w: 2.2 },
    { d: "M29.8 35.6L35 41L45 27.4", tone: "success", w: 4 },
  ]),
  /** The flag at the finish. */
  ending: draw("agreement-finish", [
    { d: "M8.4 44.6L8 3.6", w: 3.4 },
    {
      d: "M8.4 6Q18.6 2.4 26.8 6.4Q35 9.4 43.4 6.2L43.8 28.4Q35 31.8 26.8 28.4Q18.6 25 8.6 28.4Z",
      fill: "paper",
    },
    {
      d: "M9 6.6Q14 4.8 19.4 5L19.6 15.4Q14 15 9.2 16.6ZM30.6 8.2Q37 9.4 43 7L43.2 17.4Q37 19.8 30.8 18.6ZM19.6 15.6Q25.6 16.2 30.6 18.6L30.8 29.2Q25.4 26.6 19.8 26.2Z",
      fill: "ink",
      w: 1.4,
    },
  ]),
};

/** Wax on a ribbon, once everybody has agreed. */
export const AGREED_SEAL = draw("agreement-seal", [
  {
    d: "M15.4 29L10.6 43.6L17.6 40.6L21.8 44.8L25 32.6M32.4 28.8L37.6 43.2L30.6 40.4L26.4 44.8L23.4 32.4",
    fill: "accent2",
    w: 2,
  },
  {
    d: "M24 4.2Q28.2 2.8 30.4 6.4Q34.8 6 36.2 10.2Q40.4 11.8 39.8 16.2Q42.8 19.6 40 23.2Q40.4 27.8 36.2 29.4Q34.4 33.6 30 33.2Q26.8 36.4 23.2 33.8Q18.6 35.2 16.4 31.4Q12 31.2 10.8 26.8Q6.8 24.6 8 20.2Q5.8 16.2 9.2 13Q9.6 8.6 14 7.8Q16.6 3.8 21 5.2Q22.4 4.2 24 4.2Z",
    fill: "danger",
  },
  { d: ring(24, 19, 10.6, 10.4, -2.2, 0.3), w: 1.7 },
  { d: "M18.4 19.4L22.6 23.8L30.2 14", w: 3.4 },
]);
