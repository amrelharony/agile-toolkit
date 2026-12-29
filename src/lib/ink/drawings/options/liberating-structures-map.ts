import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** The three colours an idea can take: the star is what is bold about it. */
export const COLOUR_ART = {
  /** Familiar and easy: tick it off. */
  now: draw("now", [
    { d: "M6 9.6L36.6 8.6L37.6 40.6L6.8 41.6Z", fill: "info", w: 3 },
    { d: "M13 24.6Q18.4 27.4 21.4 33.4Q28 16 43.6 5.4", w: 4.6 },
  ]),
  /** Bold, and out of reach: the star is behind a cloud. */
  how: draw("how", [
    {
      d: "M30.6 3.6L34.2 11.8L43.4 13L36.6 19L38.6 28L30.6 23.4L22.6 27.8L24.6 18.8L17.8 12.8L27 11.8Z",
      fill: "warning",
      w: 2.8,
    },
    {
      d: "M13.4 42.4Q4 42 4 34.4Q4.4 28 10.8 27.4Q12.4 20.4 19.8 20.6Q26 21 27.8 26.4Q34.8 24.6 37 30.6Q43.4 31.2 43.2 37Q42.6 42.2 36 42.4Z",
      fill: "paper",
      w: 3,
    },
  ]),
  /** Bold and doable: the star itself. */
  wow: draw("wow", [
    {
      d: "M24 5.6L29.8 17.4L42.8 19.2L33.4 28.4L35.8 41.4L24 35.4L12.4 41.6L14.6 28.6L5.2 19.4L18.2 17.4Z",
      fill: "success",
      w: 3,
    },
    { d: "M6.4 7.4L10.8 11.4M41.6 7.2L37.4 11.2M24 45L24 41.6", tone: "sub", w: 2.2 },
  ]),
} as const;
