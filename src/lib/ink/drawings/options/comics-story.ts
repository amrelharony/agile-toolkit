import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** What stands beside a story's words: its field note, its exercise and its questions. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Three minutes: everybody writes alone. */
export const WRITE_ALONE = draw("write-alone", [
  { d: "M6.4 5.4L33.4 4.4L35 42.6L7.6 43.6Z", fill: "paper" },
  { d: "M12.6 12.8L27.2 12.2M12.8 19.8L23.6 19.4M13.2 26.8L18.4 26.6", tone: "sub", w: 2 },
  { d: "M38.2 11.2L44 16.6L28 34L22.2 28.6Z", fill: "accent3" },
  { d: "M22.2 28.6L19.4 37.2L28 34Z", fill: "paper", w: 2.2 },
  { d: "M35 14.6L40.8 20", w: 2 },
]);

/** Seven minutes: what one saw against what another did. */
export const COMPARE_NOTES = draw("compare-notes", [
  {
    d: "M8.6 4.8L28.4 4.2Q32.8 4.4 32.8 8.8L32.6 17.4Q32.6 21.8 28.2 21.8L15.8 22.2L8.6 28.8L9 22Q4.2 21.6 4.2 17.2L4 9.2Q4 4.8 8.6 4.8Z",
    fill: "paper",
  },
  { d: "M10.4 10.6L26.2 10.2M10.6 15.8L20.4 15.6", tone: "sub", w: 2 },
  {
    d: "M20.4 25.4L39.8 24.8Q44.2 24.8 44.2 29.2L44 35.2Q44 39.4 40 39.6L39.6 44.8L32.8 39.8L20.6 40Q16.2 40 16.2 35.8L16 29.8Q16 25.4 20.4 25.4Z",
    fill: "accent",
  },
  { d: "M22.4 32.6L37.8 32.2", w: 2.2 },
]);

/** Five minutes: one change, with a day to look at it again. */
export const AGREE_CHANGE = draw("agree-change", [
  { d: "M4.6 12.8L35.4 11.8L36.4 42.8L5.4 43.6Z", fill: "paper" },
  { d: "M4.6 12.8L35.4 11.8L35.6 20L4.8 20.8Z", fill: "accent2", w: 2.2 },
  { d: "M12.4 8.8L12.6 15.4", w: 2.6 },
  {
    d: `${dot(12, 27.6)}${dot(19.4, 27.4)}${dot(12.2, 35.8)}${dot(19.6, 35.6)}`,
    tone: "sub",
    w: 3.4,
  },
  { d: "M27.6 4.4Q35 1.8 44 6.4L39 11.8L44.2 17.6Q34.6 15 27.8 17.8Z", fill: "danger" },
  { d: "M27.4 3.8L28 36.8", w: 2.8 },
]);

const HEAD: InkStroke[] = [
  {
    d: "M4.4 44.2Q5 32.2 18.4 32Q31.4 32.2 32.4 44",
    fillD: "M4.4 44.2Q5 32.2 18.4 32Q31.4 32.2 32.4 44Z",
    fill: "accent2",
  },
];

/** Somebody who knows this one: nods, with a spark. */
export const SEEN_IT = draw("seen-it", [
  ...HEAD,
  { d: ring(18.4, 19.8, 9.8, 10.2, -2, 0.25), fill: "paper" },
  { d: `${dot(15.4, 18.8)}${dot(22, 18.6)}`, w: 3 },
  { d: "M14.4 23.4Q18.4 27 22.8 23", w: 2.2 },
  { d: "M31.6 14.2L38.2 9.4M33 22L41.4 21.6M27.4 7.6L30.2 3.6", tone: "accent", w: 3.4 },
]);

/** Somebody it hasn't happened to: an empty balloon overhead. */
export const NOT_SEEN = draw("not-seen", [
  ...HEAD,
  { d: ring(18.4, 23.4, 8.4, 8.8, -2, 0.25), fill: "paper" },
  { d: `${dot(15.8, 23)}${dot(21.4, 22.8)}`, w: 3 },
  { d: "M16.2 27.8L20.8 27.6", w: 1.8 },
  {
    d: "M27.4 3.8L39.6 3.4Q44.4 3.6 44.4 7.8L44.2 13Q44.2 17 39.8 17L33.6 17.2L28 22.4L28.4 16.8Q23.6 16.6 23.6 12.6L23.4 8Q23.4 3.8 27.4 3.8Z",
    fill: "paper",
    w: 2.4,
  },
]);

/** The book, open where the story is printed. */
export const BOOK_PAGE = draw("book-page", [
  {
    d: "M4.4 12.4L4.6 40.4Q15 36.8 24 41.6Q33 36.6 43.6 39.8L43.4 11.8",
    fillD: "M4.4 12.4L4.6 40.4Q15 36.8 24 41.6Q33 36.6 43.6 39.8L43.4 11.8Z",
    fill: "accent2",
  },
  { d: "M24 13.2Q16.4 7.2 7.6 9L7.8 36Q16.6 34 24 38.4Z", fill: "paper" },
  { d: "M24 13.2Q31.4 6.8 40.4 8.4L40.6 35.4Q31.6 33.6 24 38.4Z", fill: "paper" },
  { d: "M12 16.6Q16 15.8 19.6 17.4M12.2 23.2Q16 22.4 19.6 24", tone: "sub", w: 2 },
  { d: "M31.2 9.8L37 8.6L37.2 23.6L34.2 20.6L31.4 24.6Z", fill: "danger", w: 2.2 },
]);

/** The pencil the field note is written with, and the line it has just left. */
export const FIELD_PENCIL = draw("field-pencil", [
  { d: "M34.6 4.6L43.6 11.4L20.6 38L12.4 31.6Z", fill: "accent3" },
  { d: "M12.4 31.6L8.8 42.4L20.6 38Z", fill: "paper", w: 2.4 },
  { d: "M30.2 9.8L39 16.6", w: 2.2 },
  { d: "M20.6 43.4Q25 39.6 28 42.6T35 42.4T43.4 41.6", tone: "accent", w: 2.6 },
]);
