import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/**
 * Human review of a model's answers: a card for each rating, from a scribble to
 * a clean page, and the reviewer beside the model, of one mind or not.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const CARD =
  "M9.8 4.6L38.4 4.2Q40.6 4.4 40.8 6.4L41.2 41.4Q41 43.6 38.8 43.8L9.6 44Q7.4 43.8 7.2 41.6L7.4 6.8Q7.6 4.8 9.8 4.6Z";
const card = (fill: InkStroke["fill"]): InkStroke => ({ d: CARD, fill });

/** Not rated yet. */
export const UNRATED = draw("answer-unrated", [
  { d: CARD, tone: "sub", fill: "paper", w: 2 },
  {
    d: "M17.4 18.4Q18.2 12.2 24.4 12.4Q30.8 13 30.4 18.6Q29.6 22.4 26 23.8Q24 25 24.2 28.4",
    tone: "sub",
    w: 3,
  },
  { d: dot(24.4, 34.4), tone: "sub", w: 4 },
]);

/** One to five, from a tangle to a clean answer. */
export const RATING_ART: readonly InkDrawing[] = [
  draw("answer-1", [
    card("danger"),
    {
      d: "M12.4 15Q15 7.6 19.6 13T27 11.4T35.4 15.6T24.4 20.4T13.4 22.6T27.6 25.4T35.6 27.4T20.6 30.6T13 34.6T26.4 36T35.4 33.6",
      w: 2.8,
    },
    { d: "M15 34.6Q17 18.6 33.8 10.6M33.4 37Q28.4 21.6 14 17.6", w: 1.9 },
  ]),
  draw("answer-2", [
    card("danger"),
    {
      d: "M12.6 15.6Q14.8 8.6 18.4 13.8T24.6 13.4T30.6 13.2T35.6 16.6T26.4 21.2T14.4 21.4T25 25.4T34.6 23.4",
      w: 2.6,
    },
    { d: "M12.8 31.8Q16 29.2 19.4 31.6T26 31.4T32.6 31.2", w: 2.4 },
    { d: "M12.8 38L23 37.8", w: 2.4 },
  ]),
  draw("answer-3", [
    card("warning"),
    { d: "M12.8 13L35 12.6M12.8 30.4L35.2 30M12.8 37.4L26 37.2", w: 2.5 },
    { d: "M13.4 21.6Q15.4 16.6 18.2 20.8T23.4 20.6T28.6 20.4T34 20.4L30 23.8L19 23.6", w: 2.5 },
  ]),
  draw("answer-4", [
    card("success"),
    { d: "M12.8 13L35 12.6M12.8 21.2L35.2 20.8M12.8 29.6L24.4 29.4M12.8 37.6L29 37.4", w: 2.5 },
    { d: "M27.2 30Q28.4 26.8 30 29.4T32.6 29.2T35.4 28.8", w: 2.2 },
  ]),
  draw("answer-5", [
    card("success"),
    { d: "M12.8 21.4L35.2 21M12.8 29.6L35 29.2M12.8 37.6L29 37.4", w: 2.5 },
    { d: "M12.8 13L22.6 12.8", w: 2.5 },
    {
      d: "M34 2.6L36.4 8.4L42.6 8.8L37.8 12.8L39.4 18.8L34 15.6L28.8 19L30.2 12.8L25.4 9L31.6 8.4Z",
      fill: "warning",
      w: 1.9,
    },
  ]),
];

/** The reviews themselves: a pile of slips. */
export const SLIPS = draw("review-slips", [
  { d: "M12.4 9.6L41.6 5L45.4 32.4L16 36.8Z", fill: "paper", w: 2 },
  { d: "M8.4 11.8L38.4 9.4L41 37.6L10.6 40.2Z", fill: "paper", w: 2 },
  { d: "M4.4 14.4L34.4 14L34.8 43L4.8 43.4Z", fill: "accent2" },
  { d: "M9.6 21.4L22 21.2M9.6 28L18.6 27.8", w: 2.2 },
  { d: "M16.6 35.2Q19 35.6 21 38.8Q23.6 31.4 30 26", w: 3 },
]);

const PERSON: InkStroke[] = [
  { d: "M2.2 41.6Q2.4 31.6 10 31.2Q17.6 31.6 17.8 41.4Z", fill: "accent" },
  { d: ring(9.4, 21.4, 6, 7, -2.2, 0.3), fill: "paper" },
];
const MODEL: InkStroke[] = [
  { d: "M30.2 41.6L30.8 34.6Q31 32.4 33 32.2L43 32Q45 32.2 45.2 34.4L45.8 41.4Z", fill: "accent2" },
  {
    d: "M31.6 15.4L44.4 15.2Q45.8 15.4 45.8 16.8L45.6 27.4L30.4 27.6L30.2 16.8Q30.2 15.6 31.6 15.4Z",
    fill: "paper",
  },
  { d: "M38 14.6L38 9.4", w: 2 },
  { d: `${dot(38, 8.4)}${dot(35, 21)}${dot(41.4, 20.8)}`, w: 3 },
];

/** The reviewer and the model say the same. */
export const AGREED = draw("review-agreed", [
  ...PERSON,
  ...MODEL,
  { d: "M20.8 20.2L27 20M20.8 25.6L27 25.4", w: 2.6 },
]);

/** They don't. */
export const DISAGREED = draw("review-disagreed", [
  ...PERSON,
  ...MODEL,
  { d: "M20.8 20.2L27 20M20.8 25.6L27 25.4M26.8 14.4L21 31.2", w: 2.6 },
]);
