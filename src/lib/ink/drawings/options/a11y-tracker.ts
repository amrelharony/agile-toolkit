import { disc, dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/**
 * What an issue gets in the way of: the four principles that WCAG numbers its
 * criteria by. Below them, what the figures at the top count.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** 1, Perceivable: an eye. */
const EYE = draw("perceivable", [
  {
    d: "M4.4 27Q13 14.6 24.2 14.4Q35.4 14.4 43.8 26.6Q35 38.6 24 38.8Q12.6 38.6 4.4 27Z",
    fill: "paper",
  },
  { d: ring(24, 26.6, 8.6, 8.4, -2.2, 0.3), fill: "info", w: 2.4 },
  { d: dot(24, 26.6), w: 6.4 },
  { d: "M11.8 14.6L8.4 9.4M24 10.4L24 4.4M36 14.4L39.6 9.2", w: 2.6 },
]);

/** 2, Operable: the Tab key. */
const TAB_KEY = draw("operable", [
  {
    d: "M10.8 5.2L37.4 5Q40.8 5.2 41.2 8.6L44 37Q44 42.6 39 42.8L9.2 43Q4 42.8 4.2 37.4L7 8.8Q7.4 5.4 10.8 5.2Z",
    fill: "accent",
  },
  {
    d: "M13.6 9.4L34.6 9.2Q36.6 9.4 36.8 11.2L37.8 30.4Q37.6 33.2 35 33.4L13 33.6Q10.4 33.4 10.4 30.6L11.4 11.4Q11.6 9.6 13.6 9.4Z",
    fill: "paper",
    w: 2,
  },
  { d: "M14.8 21.4L28.4 21.2M23.6 15.8L28.8 21.2L23.8 26.6M32.6 15.2L32.8 27.4", w: 2.8 },
]);

/** 3, Understandable: an open book. */
const BOOK = draw("understandable", [
  {
    d: "M3.8 13.4L3.6 41.6Q14.4 39.2 24 44Q33.8 39.2 44.4 41.4L44.2 13.2",
    fill: "accent2",
    w: 2.6,
  },
  { d: "M24 11.8Q16.6 6 6.8 7.4L6.6 36.2Q16.4 34.8 24 40.2Z", fill: "paper" },
  { d: "M24 11.8Q31.6 6 41.4 7.2L41.6 36Q31.8 34.8 24 40.2Z", fill: "paper" },
  {
    d: "M10.8 14.2Q15.6 14 19.8 16.4M10.8 20.4Q15.6 20.2 19.8 22.6M10.8 26.6Q15.6 26.4 19.8 28.8",
    w: 1.8,
  },
  {
    d: "M28.4 16.4Q32.6 14 37.4 14M28.4 22.6Q32.6 20.2 37.4 20.2M28.4 28.8Q32.6 26.4 37.4 26.4",
    w: 1.8,
  },
]);

/** 4, Robust: a plug that has to fit whatever socket comes. */
const PLUG = draw("robust", [
  { d: "M24.2 34.4Q24.4 41.4 30.4 41.2Q37.4 40.4 38.6 44.4", w: 3.2 },
  { d: "M16.6 4.4L16.8 14.4M31.6 4.2L31.6 14.4", w: 4.6 },
  {
    d: "M9.2 14.8L38.8 14.6Q40.4 14.8 40.2 16.4L39.6 22.6Q38 34 24.2 34.4Q10.4 34 9 22.8L7.8 16.6Q7.8 15 9.2 14.8Z",
    fill: "accent3",
  },
  { d: "M15.8 22.4Q17.2 27.4 22.4 28.6", w: 1.8 },
]);

/** No criterion of WCAG 2.2 is named, so there is no principle to show. */
const UNFILED = draw("no-criterion", [
  { d: "M30.4 30.6L42 42.6", w: 5.4 },
  { d: ring(20.4, 20.2, 14.4, 14.2, -2.2, 0.3), fill: "paper", w: 2.8 },
  { d: "M15.8 16.4Q16.2 11.6 20.6 11.6Q25.2 12 24.8 16.2Q24 19.2 20.6 20.8L20.4 23.4", w: 2.6 },
  { d: dot(20.4, 28), w: 3.2 },
]);

const PRINCIPLES: Record<string, InkDrawing> = { 1: EYE, 2: TAB_KEY, 3: BOOK, 4: PLUG };

/** The picture for a criterion's number, "1.4.3"; null when it names none. */
export const principleArt = (id: string | null | undefined): InkDrawing =>
  (id && PRINCIPLES[id[0]]) || UNFILED;

export { EYE, TAB_KEY, BOOK, PLUG, UNFILED };

/* The figures, each as it looks with none to count, then with some. */

const WINDOW: InkStroke[] = [
  { d: "M4.4 7.4L41.6 7L42 37.2L4.8 37.8Z", fill: "paper", w: 2.8 },
  { d: "M4.6 7.4L41.6 7L41.8 14.6L4.6 14.8Z", fill: "accent", w: 2.2 },
  { d: "M11 21.6L27.6 21.4M11.2 28L20.4 27.8", w: 2.2 },
];
/** A page, and one with something wrong on it. No tick: none open isn't a pass. */
export const OPEN_ISSUES = [
  draw("page", WINDOW),
  draw("page-issue", [
    ...WINDOW,
    { d: ring(35, 34.6, 9.4, 9.2, -2.2, 0.3), fillD: disc(35, 34.6, 9.4), fill: "warning", w: 2.6 },
    { d: `M35 29.4L34.8 35${dot(34.8, 39.4)}`, w: 3.2 },
  ]),
] as const;

/** The four severities as the tags show them; the upper two are the ones counted. */
const BARS = [
  "M4.4 34.6L11.6 34.4L11.8 43L4.6 43.2Z",
  "M15 26.4L22.2 26.2L22.4 43L15.2 43Z",
  "M25.6 16.4L32.8 16.2L33 42.8L25.8 43Z",
  "M36.2 5L43.4 4.8L43.6 42.8L36.4 43Z",
];
export const WORST_TWO = [
  draw(
    "none-worst",
    BARS.map((d) => ({ d, fill: "paper", w: 2.4 }))
  ),
  draw(
    "worst-two",
    BARS.map((d, i) => ({ d, fill: i < 2 ? "paper" : "danger", w: 2.4 }))
  ),
] as const;

/** The two levels that count, as they are stamped on the cards. */
const LEVELS = (paint: "paper" | "danger"): InkStroke[] => [
  { d: "M4.2 5L24.6 4.6L25 25L4.6 25.4Z", fill: paint, w: 2.6 },
  { d: "M9.4 20.6L14.6 9.4L19.8 20.4M11.4 16.8L17.8 16.6", w: 2.4 },
  { d: "M15.4 21L43.6 20.6L44 43.2L15.8 43.6Z", fill: paint, w: 2.6 },
  {
    d: "M18.8 38.6L24 26.6L29 38.4M20.8 34.6L27 34.4M30.8 38.4L35.8 26.4L41 38.2M32.6 34.4L39 34.2",
    w: 2.4,
  },
];
export const MISSED_LEVELS = [
  draw("levels", LEVELS("paper")),
  draw("levels-missed", LEVELS("danger")),
] as const;

/** A clock with half its round painted. */
const HALF = (paint: "paper" | "success") =>
  draw(paint === "paper" ? "half-time-none" : "half-time", [
    { d: ring(24, 25, 18.6, 18.4, -2.2, 0.3), fillD: disc(24, 25, 18.6), fill: "paper", w: 2.8 },
    { d: "M24 7L24.2 43", fillD: "M24 6.6A18.4 18.4 0 0 1 24 43.4Z", fill: paint, w: 2 },
    { d: "M24.2 25.2L33.4 19.4", w: 3 },
    { d: "M20 3.8L28 3.6", w: 3 },
  ]);
export const HALF_FIXED = [HALF("paper"), HALF("success")] as const;
