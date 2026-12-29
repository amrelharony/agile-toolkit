import { dot } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { person } from "../people";

/** What an interview log is made of: the notebook, the people, what they said. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** An open notebook with a pencil on it. */
export const NOTEBOOK = draw("interviews-notebook", [
  {
    d: "M3.6 12.6Q14 8 23.6 12.8Q33.6 7.8 44.4 12.2L44 40.4Q33.4 36.4 24 41Q14.2 36.6 4 40.6Z",
    fill: "paper",
  },
  { d: "M23.8 12.8L24 41", w: 2 },
  {
    d: "M8.6 18.4Q13.6 16.8 18.8 18.6M8.6 24.4Q13.6 22.8 18.8 24.6M8.6 30.4Q12 29 15.4 30",
    tone: "sub",
    w: 1.8,
  },
  { d: "M41.4 5.2L45 8.8L33.2 24.6L28.4 26.4L29 21.4Z", fill: "accent" },
  { d: "M29 21.4L33.2 24.6", w: 1.6 },
]);

/** The two who sit across from each other: who asks, and who answers. */
export const TAKING_PART = draw("interviews-taking-part", [
  ...person(13, 23.4, 1.36, "accent2"),
  ...person(35, 23.4, 1.36, "accent3"),
  { d: "M4 44.4Q24 45.4 44 44", tone: "sub", w: 1.6 },
  {
    d: "M19.6 4.8L28.8 4.4Q31 4.6 31 6.8L30.8 11Q30.6 13.2 28.4 13.2L25 13.2L21.4 16.6L21.4 13.4Q18 13.4 18 11L17.8 7Q17.8 5 19.6 4.8Z",
    fill: "accent",
    w: 2,
  },
]);

/** What was said, one balloon over the other. */
export const SAID = draw("interviews-said", [
  {
    d: "M18.4 5L40.6 4.6Q44.4 4.8 44.4 8.4L44 20.4Q43.8 23.8 40.2 23.8L38.6 23.8L38.8 29.4L32.4 23.8L18.6 24Q15 24 15 20.6L14.8 8.6Q14.8 5.2 18.4 5Z",
    fill: "accent3",
  },
  {
    d: "M7.2 17.8L30 17.2Q33.6 17.4 33.6 21L33.4 33Q33.2 36.6 29.6 36.6L16.8 36.8L9.8 43.4L10 36.8L7.4 36.8Q3.8 36.6 3.8 33.2L3.6 21.4Q3.6 18 7.2 17.8Z",
    fill: "paper",
  },
  { d: "M9.4 24L27.8 23.6M9.4 30.2L21.4 30", tone: "sub", w: 2 },
]);

/** A pile of slips, the top one being drawn out. */
export const PICK_A_SLIP = draw("interviews-pick-a-slip", [
  { d: "M7 36.6L38.8 36L39.2 43.8L7.2 44.2Z", fill: "wood", w: 2 },
  { d: "M5.6 28.6L37.4 28.2L37.8 37.4L6 37.8Z", fill: "paper", w: 2 },
  { d: "M10.6 7.6L41.2 3.8L43.8 22.4L13.2 26.2Z", fill: "accent" },
  { d: "M27 12.4L37 11.2M27.8 17.8L34.6 17", w: 2 },
  { d: dot(19.6, 12.6), w: 5.4 },
  { d: "M16 21Q16.6 16.8 20.4 16.4Q24 16.4 24.8 20", w: 2.4 },
  { d: "M5.4 14.4L3.6 12.6M6.2 20.4L3.8 20.6M44.4 27.4L43 30", tone: "sub", w: 1.8 },
]);
