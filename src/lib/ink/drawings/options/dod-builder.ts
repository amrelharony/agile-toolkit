import { disc, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** What each group of criteria is about, for its place on the clipboard. */
export const CATEGORY_ART = {
  /** Code: a screen with a pair of braces on it. */
  code: draw("dod-code", [
    { d: "M20 34.8L18.6 41.6L29.6 41.4L28 34.6Z", fill: "paper", w: 1.8 },
    {
      d: "M4.6 6.4L43 5.6Q44.2 5.8 44.2 7L44 33.6Q44 34.8 42.8 34.8L5.2 35.2Q4 35 4 33.8L3.6 7.6Q3.6 6.4 4.6 6.4Z",
      fill: "accent",
    },
    { d: "M13.4 42.6L34.8 42.2", w: 2.8 },
    {
      d: "M17.4 11.8Q13.2 11.6 13.8 15.8Q14.6 19.8 10.8 20.4Q14.6 21 14 25Q13.4 29.2 17.6 29",
      w: 2.8,
    },
    {
      d: "M30.6 11.6Q34.8 11.4 34.2 15.6Q33.4 19.6 37.2 20.2Q33.4 20.8 34 24.8Q34.6 29 30.4 28.8",
      w: 2.8,
    },
    { d: "M26.6 14.2L21.6 26.8", w: 2.4 },
  ]),
  /** Testing: a flask with something going on in it. */
  testing: draw("dod-testing", [
    {
      d: "M18.8 6L18.6 18.6L6 39Q4.6 43.8 9.4 44.2L38.4 44Q43.4 43.4 41.8 38.6L29.4 18.4L29.2 5.8Z",
      fill: "paper",
    },
    {
      d: "M12.6 28.4Q18.2 25.8 24 28.2Q30 30.4 35.6 28L41.8 38.6Q43.4 43.4 38.4 44L9.4 44.2Q4.6 43.8 6 39Z",
      fill: "accent2",
    },
    { d: "M15.2 5.8L32.8 5.4", w: 3.2 },
    {
      d: `${ring(18.4, 36.4, 2.7, 2.7, -2, 0.3)}${ring(28.6, 34.8, 2, 2, -2, 0.3)}${ring(23.6, 21.6, 1.7, 1.7, -2, 0.3)}`,
      w: 1.8,
    },
    { d: "M33.6 38.4Q34.8 39.2 35.4 40.4", w: 1.6 },
  ]),
  /** Docs: a book lying open. */
  docs: draw("dod-docs", [
    { d: "M3.4 13.4L44.6 12.8L44.8 41.2L27 41.6L24 43.8L21 41.8L3.6 42Z", fill: "danger" },
    { d: "M24 12Q16.6 6 6.8 7.2L7 36.6Q16.8 35.2 24 40.4Z", fill: "paper" },
    { d: "M24 12Q31.6 5.8 41.2 6.8L41.4 36.2Q31.4 35 24 40.4Z", fill: "paper" },
    {
      d: "M11.2 14.6Q15.8 14.6 19.8 16.8M11.2 20.8Q15.8 20.8 19.8 23M11.4 27Q15.8 27 19.8 29.2",
      tone: "sub",
      w: 1.8,
    },
    {
      d: "M28.4 16.6Q32.4 14.4 37 14.2M28.4 22.8Q32.4 20.6 37 20.4M28.4 29Q31.2 27.4 34 26.8",
      tone: "sub",
      w: 1.8,
    },
  ]),
  /** Performance: a speedometer with its needle well up. */
  performance: draw("dod-performance", [
    {
      d: "M4.4 37.6Q2.6 9.2 24 8.8Q45.4 9.2 43.6 37.4Q43.4 38.8 42 38.8L6 39Q4.6 39 4.4 37.6Z",
      fill: "paper",
    },
    { d: "M31.4 11Q44.2 15.6 43.7 35.2L34.4 35.2Q34.8 23.4 27.4 19.4Z", fill: "success", w: 1.8 },
    { d: "M9 31.6L12.6 32M11.4 21.8L14.6 23.8M18.6 14.6L20.2 18", w: 2 },
    { d: "M23.6 34.8L35.2 19.2", w: 3.4 },
    { d: disc(23.6, 34.6, 2.6), w: 2.8 },
  ]),
  /** Security: a padlock, shut. */
  security: draw("dod-security", [
    {
      d: "M13.6 21.6L13.4 15.2Q14 4.8 24 4.6Q34 4.8 34.6 15L34.4 21.4L29.4 21.4L29.4 15.4Q28.8 9.8 24 9.6Q19.2 9.8 18.6 15.4L18.6 21.6Z",
      fill: "paper",
    },
    {
      d: "M9.2 21.6L38.8 21.2Q40.8 21.4 40.8 23.4L40.4 42Q40.2 43.8 38.4 44L9.6 44.2Q7.8 44 7.6 42.2L7.2 23.6Q7.2 21.8 9.2 21.6Z",
      fill: "warning",
    },
    { d: "M24 33L24 37.6", w: 3 },
    { d: disc(24, 30.6, 2.4), w: 2.8 },
  ]),
  /** Other: a tray for everything else. */
  other: draw("dod-other", [
    { d: "M9.4 28.8L11.6 6.4L33.8 8.4L32.4 28.8Z", fill: "paper" },
    { d: "M14.2 28.8L15.8 12.2L39 11.8L39.4 28.6Z", fill: "paper" },
    { d: "M20.4 17.8L34 17.6M20.2 22.8L30 22.6", tone: "sub", w: 1.8 },
    {
      d: "M3.8 27.4L13.4 27.2L17 33L31 32.8L34.4 27L44.2 26.8L43.4 42Q43.2 43.4 41.8 43.6L6.2 43.8Q4.8 43.6 4.6 42.4Z",
      fill: "wood",
    },
  ]),
} as const;

/** The four figures on top of the page. */

/** The team's criteria: a clipboard with its list. */
export const CLIPBOARD = draw("dod-clipboard", [
  { d: "M8 8.4L39.8 7.6L40.6 43.8L7.6 44.4Z", fill: "wood" },
  { d: "M12.2 12.6L35.8 12L36.4 39.8L11.8 40.4Z", fill: "paper", w: 1.8 },
  {
    d: "M17.4 9.6Q17 6.6 20.4 6.4Q21 3.6 24 3.6Q27 3.6 27.6 6.2Q31 6.4 30.6 9.4L30.8 13L17.4 13.4Z",
    fill: "accent2",
  },
  { d: "M15.6 20.4L17.8 22.8L21.4 17.8M15.6 28.4L17.8 30.8L21.4 25.8", w: 2.4 },
  { d: "M25 21L32.2 20.8M25 29L32 28.8M25 36L30 35.8", tone: "sub", w: 1.8 },
  { d: "M15.8 34L20 33.8L20.2 37.6L16 37.8Z", w: 1.6 },
]);

/** A done story with the stamp on it. */
export const STAMPED_STORY = draw("dod-stamped-story", [
  { d: "M4.4 8.6L43.2 7.8L43.8 39.8L4 40.6Z", fill: "paper" },
  { d: "M9.4 15.4L20 15M9.6 22L15.6 21.8M9.6 28.6L14 28.4", tone: "sub", w: 1.9 },
  { d: ring(29.6, 25.4, 10.8, 10.4, -2.3, 0.35), tone: "success", w: 2.8 },
  { d: "M24 25.8L28.2 30.2L36 20.4", tone: "success", w: 3.6 },
]);

/** The seal, before every done story meets the DoD: a ribbon and no wax yet. */
const RIBBONS =
  "M15.4 29L10.6 43.6L17.6 40.6L21.8 44.8L25 32.6M32.4 28.8L37.6 43.2L30.6 40.4L26.4 44.8L23.4 32.4";
const WAX =
  "M24 4.2Q28.2 2.8 30.4 6.4Q34.8 6 36.2 10.2Q40.4 11.8 39.8 16.2Q42.8 19.6 40 23.2Q40.4 27.8 36.2 29.4Q34.4 33.6 30 33.2Q26.8 36.4 23.2 33.8Q18.6 35.2 16.4 31.4Q12 31.2 10.8 26.8Q6.8 24.6 8 20.2Q5.8 16.2 9.2 13Q9.6 8.6 14 7.8Q16.6 3.8 21 5.2Q22.4 4.2 24 4.2Z";
export const SEAL_STAMPED = draw("dod-seal-stamped", [
  { d: RIBBONS, fill: "accent2", w: 2 },
  { d: WAX, fill: "danger" },
  { d: ring(24, 19, 10.6, 10.4, -2.2, 0.3), w: 1.7 },
  { d: "M18.4 19.4L22.6 23.8L30.2 14", w: 3.4 },
]);
export const SEAL_BLANK = draw("dod-seal-blank", [
  { d: RIBBONS, w: 1.7, tone: "sub" },
  { d: WAX, fill: "paper", w: 1.9, tone: "sub" },
  { d: ring(24, 19, 10.6, 10.4, -2.2, 0.3), w: 1.5, tone: "sub" },
]);

/** The sprints behind the trend: a leaf for each, one over the other. */
export const SPRINT_LEAVES = draw("dod-sprint-leaves", [
  { d: "M16.6 4.8L43.6 4.2L44 31.4L17 32Z", fill: "paper", w: 1.9 },
  { d: "M10.6 10.6L37.6 10L38 37.4L11 38Z", fill: "paper", w: 1.9 },
  { d: "M4.4 16.6L31.4 16L31.8 43.6L4.8 44.2Z", fill: "paper" },
  { d: "M4.4 16.6L31.4 16L31.5 23L4.5 23.6Z", fill: "danger", w: 1.8 },
  { d: "M11 13.6L11 19M25 13.4L25 18.8", w: 2.4 },
  { d: "M12 33.8L16.6 38.4L24.6 28.8", w: 3 },
]);
