import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { BARRIER, FLAG_PLANTED, GATE_DOWN, GATE_UP } from "@/lib/ink/drawings/options/signs";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* The seven formats, each as the page it makes. */

const VISION_BOARD = draw("vision-board", [
  { d: "M4.6 5.2L43.6 4.6L44 43.2L4.2 43.6Z", fill: "paper" },
  { d: "M4.5 22.4L43.8 22L44 43.2L4.2 43.6Z", fill: "accent2" },
  { d: "M16.6 22.2Q17 13.8 24 13.6Q31.2 13.8 31.6 22Z", fill: "warning" },
  { d: "M24 10.4L24 8.4M15.8 13.2L14.2 11.6M32.4 13L34 11.4", w: 1.8 },
  { d: "M14.4 22.4L14.2 43.4M24.2 22.2L24 43.4M34 22.2L34 43.2", w: 2 },
]);

const VALUE_PROPOSITION = draw("value-proposition", [
  { d: ring(13.4, 24.2, 10.8, 11, -2.2, 0.3), fill: "accent2" },
  { d: "M13.4 24.2L2.8 24.4M13.4 24.2L20.6 15.8M13.4 24.2L20.8 32.4", w: 1.8 },
  { d: "M27.4 13.6L45.6 13.2L45.8 35L27.6 35.4Z", fill: "warning" },
  { d: "M27.4 13.6L37 24.2L27.6 35.4M37 24.2L45.7 24", w: 1.8 },
]);

const IDEA_INBOX = draw("idea-inbox", [
  { d: "M4.4 27.6L10.4 17.6L38 17L43.8 27Z", fill: "wood" },
  { d: "M12.6 28L13.2 5.4L34.8 4.6L35.4 27.4Z", fill: "paper" },
  { d: ring(24, 13, 5, 5.2, -2, 0.3), fill: "warning", w: 2 },
  { d: "M22.2 18.6L22.4 21.4L25.8 21.2L25.8 18.4", w: 1.8 },
  {
    d: "M4.4 27.6L15 27.4Q16.4 33.6 24 33.6Q31.8 33.4 33.2 27.2L43.8 27L43.4 42.8L4.8 43.4Z",
    fill: "wood",
  },
]);

const LEAN_UX = draw("lean-ux", [
  { d: "M4 5L39.6 4.4L40 36L4.2 36.6Z", fill: "paper" },
  { d: "M15.6 5L27.6 4.6L27.4 36.2L15.4 36.4Z", fill: "accent2" },
  { d: "M4.1 20.6L15.4 20.4M27.4 17L39.8 16.8", w: 2 },
  {
    d: "M31.6 20.4L38.4 20.2L38.4 28.4L45.6 41.6Q46 44.6 43.4 44.6L26.4 44.8Q23.8 44.6 24.6 41.8L31.8 28.6Z",
    fill: "paper",
  },
  {
    d: "M28 35.4L42.2 35L45.6 41.6Q46 44.6 43.4 44.6L26.4 44.8Q23.8 44.6 24.6 41.8Z",
    fill: "info",
  },
  { d: "M29.8 20.4L40.2 20.2", w: 2.8 },
]);

const NEWSPAPER = draw("newspaper", [
  {
    d: "M8.8 5.8L43.8 5L44.2 40.4Q44 43.6 41 43.6L9.6 44Q4.8 43.6 4.6 38.6L4.8 16.6L8.8 16.4Z",
    fill: "paper",
  },
  { d: "M8.8 16.4L9 38.6Q8.8 41.6 6.6 41.8", w: 1.8 },
  { d: "M14 11.8L39 11.2", w: 4.4 },
  { d: "M14 18.4L26 18.2L26.2 29.2L14.2 29.4Z", fill: "info", w: 2 },
  {
    d: "M30.4 19.6L39.4 19.4M30.4 24.4L39.2 24.2M30.4 29L39.4 28.8M14.2 34.4L39.2 34M14.2 39L32.4 38.6",
    tone: "sub",
    w: 1.9,
  },
]);

const SCALES = draw("scales", [
  { d: "M14 43.6Q24 37.4 34.4 43.4Z", fill: "wood" },
  { d: "M24 8.6L24.2 40.4", w: 2.8 },
  { d: "M7.8 15.6L40.6 10.6", w: 2.8 },
  { d: "M7.8 15.6L3.6 29M7.8 15.6L13.4 28.8M40.6 10.6L35 23.4M40.6 10.6L45 23.2", w: 1.6 },
  { d: ring(8.4, 25, 4.4, 4.4, -2, 0.3), fill: "warning", w: 2 },
  { d: "M1.8 29.2L15.4 28.8Q14 35.6 8.6 35.6Q3 35.6 1.8 29.2Z", fill: "accent2" },
  { d: "M33.4 23.6L46.6 23.2Q45.2 30 40 30Q34.8 30 33.4 23.6Z", fill: "accent2" },
  { d: ring(24, 6.8, 2.8, 2.8, -2, 0.3), fill: "warning", w: 2 },
]);

const SKETCHED_PITCH = draw("sketched-pitch", [
  { d: "M4.4 7.6L36.8 4.6L40 39.4L7.2 42.6Z", fill: "paper" },
  { d: "M11.4 15.4L20 14.6L20.8 23.6L12.2 24.4Z", w: 3 },
  { d: "M23.8 19L31.4 18.2M27.8 14.6L31.8 18.2L28.6 22.2", w: 3 },
  { d: "M13 33.2Q15.8 28.8 18.6 32.4Q21.4 35.4 24 31.2", w: 3 },
  { d: "M28.6 41.4L30.4 34.4L42.2 18.4L47 22L35.2 38.2Z", fill: "danger" },
  { d: "M30.4 34.4L35.2 38.2M28.6 41.4L30.8 39.8", w: 2.6 },
]);

/** A format's picture, by its id. */
export const FORMAT_ART = {
  "vision-board": VISION_BOARD,
  "value-proposition": VALUE_PROPOSITION,
  idea: IDEA_INBOX,
  "lean-ux": LEAN_UX,
  "pr-faq": NEWSPAPER,
  "business-case": SCALES,
  "shape-up": SKETCHED_PITCH,
} as const;

/* The kinds of box they are made of: one picture each, whatever the format calls it. */

const SUNRISE = draw("sunrise", [
  { d: "M12.2 31Q12.6 19.4 24 19Q35.4 19.2 36 30.8Z", fill: "warning" },
  { d: "M3.4 31.2L44.8 30.6", w: 2.6 },
  {
    d: "M24 13L24 5.6M13 17.2L8.2 11.8M35 17L40.2 11.6M7.8 25L2.6 22.8M40.4 24.8L45.6 22.4",
    w: 2,
  },
  { d: "M9.6 37.4L27 36.8M20 42.8L38.4 42.2", tone: "sub", w: 1.8 },
]);

const PERSON = draw("person", [
  { d: "M7.8 43.6Q8.6 27.8 24 27.4Q39.6 27.8 40.4 43.4Q24 45 7.8 43.6Z", fill: "accent2" },
  { d: ring(24, 14.4, 9, 9.4, -2.2, 0.3), fill: "paper" },
]);

const HAMMER = draw("hammer", [
  { d: "M22.4 18.4L28 17.6L31.4 41.6Q29.4 44.8 26 42.4Z", fill: "wood" },
  {
    d: "M10.8 8.6L30.4 6.2Q38.8 6.2 43.2 14.6Q37.6 13.2 33.4 16.8L12.2 19.6Q8.4 14.2 10.8 8.6Z",
    fill: "sub",
  },
  { d: "M5.2 24.4L8.8 27M4 31.4L8.6 31.6", tone: "sub", w: 1.8 },
]);

const TANGLE = draw("tangle", [
  { d: ring(24.4, 23.4, 15.4, 14.4, -2.2, 0.3), fill: "danger", w: 2.4 },
  {
    d: "M3 41.6Q14.6 41.4 16.4 30.4Q17.6 16.4 27.4 15.4Q35.6 16.4 33.6 24.6Q30.4 32.4 22.2 29.8Q14.6 25.2 20.6 17.8M12.4 17Q22 24.6 25.6 37.2M37.8 17.6Q24.8 22.6 14.4 33.6",
    w: 2.4,
  },
]);

/** What would make them smile. */
const SMILE = draw("smile", [
  { d: ring(24, 24, 18.6, 18.8, -2.2, 0.3), fill: "warning" },
  { d: `${dot(17.4, 19.2)}${dot(30.4, 19)}`, w: 4 },
  { d: "M14 27.6Q17.4 35.8 24.4 35.8Q31.6 35.6 34.2 27.2", w: 2.8 },
]);

const GIFT = draw("gift", [
  { d: "M7.8 22.6L40.4 22L40 43.2L8.4 43.6Z", fill: "accent3" },
  { d: "M4.8 15L43.4 14.4L43.6 22.4L4.8 23Z", fill: "accent3" },
  { d: "M20.8 15L27.6 14.8L27.8 43.4L21 43.4Z", fill: "warning", w: 2 },
  {
    d: "M24 14.6Q11.8 13.8 13.6 7.4Q17 2.6 24 14.6Q31 2.4 34.8 7.2Q36.4 13.6 24 14.6Z",
    fill: "warning",
  },
]);

const PLASTER = draw("plaster", [
  {
    d: "M33.6 6.8Q37.4 3.6 41.2 7.2Q44.8 11 41.6 14.6L14.4 41.4Q10.6 44.6 6.8 40.8Q3.4 37 6.4 33.4Z",
    fill: "warning",
  },
  { d: "M16 24L23.8 16.4L32 23.6L24 31.8Z", fill: "paper", w: 2 },
  {
    d: `${dot(20.8, 24)}${dot(24, 20.8)}${dot(27.2, 23.8)}${dot(24, 27.2)}${dot(11.8, 36)}${dot(36, 12)}`,
    w: 2.6,
  },
]);

const BULB = draw("bulb", [
  {
    d: "M24 4.4Q36.8 5 37.2 17Q37 23.6 32 27.8Q30.2 29.6 30.2 33.2L18.2 33.4Q18 29.8 16 27.8Q11.2 23.4 11 17Q11.6 4.8 24 4.4Z",
    fill: "warning",
  },
  { d: "M18.2 33.4L30.2 33.2L29.6 40.8Q24 45.2 19 41Z", fill: "paper" },
  { d: "M18.8 37.4L29.8 37M20 20.6L24 26L28 20.4", w: 1.9 },
]);

const FLASK = draw("flask", [
  {
    d: "M18.6 5.6L29.6 5.4L29.6 18L41.2 39.2Q43 43.8 38.4 44L9.8 44.2Q5.2 44 7.2 39.4L18.8 18.2Z",
    fill: "paper",
  },
  { d: "M13 29L35.6 28.6L41.2 39.2Q43 43.8 38.4 44L9.8 44.2Q5.2 44 7.2 39.4Z", fill: "info" },
  { d: "M15.6 5.6L32.6 5.2", w: 2.8 },
  { d: `${ring(20.4, 37, 2.4, 2.4, -2, 0.3)}${dot(28.4, 34.8)}`, w: 2 },
]);

/** Just enough to see what happens. */
const TEST_TUBE = draw("test-tube", [
  { d: "M27.4 6.4L40.4 17.8L19.2 41.8Q14.6 45.4 9.4 41Q4.8 36.2 7.4 31.2Z", fill: "paper" },
  { d: "M15.4 21.6L30.2 29.4L19.2 41.8Q14.6 45.4 9.4 41Q4.8 36.2 7.4 31.2Z", fill: "accent" },
  { d: "M24.8 4L42.8 19.8", w: 3 },
  { d: `${ring(15.4, 34.6, 2.4, 2.4, -2, 0.3)}${dot(21, 30.2)}`, w: 2 },
]);

/** The first leaves: something has begun. */
const SPROUT = draw("sprout", [
  { d: "M24 36.4Q24.8 27 23.8 18.6", w: 2.8 },
  { d: "M23.8 21.4Q12.6 22.4 7.4 10.6Q20.4 7.4 23.8 21.4Z", fill: "success" },
  { d: "M24 17Q25.4 4.6 39.8 5Q38 18.4 24 17Z", fill: "success" },
  { d: "M4 43.6Q7.8 35.4 24.2 35.2Q40.6 35.4 44.4 43.2Z", fill: "wood" },
]);

/** The small cost, beside `coins` for the whole one. */
const TWO_COINS = draw("two-coins", [
  { d: ring(17, 19, 11, 11.2, -2.2, 0.3), fill: "warning" },
  { d: "M17 13.6L17.2 24.6", w: 2.6 },
  { d: ring(31.6, 33, 9.4, 9.6, -2.2, 0.3), fill: "warning" },
  { d: "M31.6 28.6L31.8 37.6", w: 2.4 },
]);

const COINS = draw("coins", [
  { d: "M4.6 20.6L4.8 38.4Q13.8 44 23 38.2L22.8 20.4Z", fill: "warning" },
  { d: ring(13.7, 20.6, 9.1, 3.8, -2.4, 0.3), fill: "paper" },
  { d: "M4.7 27Q13.8 32.2 22.8 26.8M4.8 32.8Q13.8 38.2 22.9 32.6", w: 1.9 },
  { d: "M26.4 32.6L26.6 39.6Q35 44.8 43.6 39.4L43.4 32.4Z", fill: "warning" },
  { d: ring(34.9, 32.6, 8.5, 3.6, -2.4, 0.3), fill: "paper" },
  { d: ring(34.4, 13.8, 7.2, 7.4, -2, 0.3), fill: "warning" },
  { d: "M34.4 10.4L34.5 17.4", w: 2.2 },
]);

const WARNING_SIGN = draw("warning-sign", [
  {
    d: "M24 5Q26.2 5 27.4 7.4L44 38.4Q45 42.6 41.2 42.8L6.8 43.2Q3.2 42.8 4.2 38.6L20.6 7.6Q21.8 5.2 24 5Z",
    fill: "warning",
  },
  { d: "M24 17L24.2 28.8", w: 3.6 },
  { d: dot(24.2, 35.6), w: 4.2 },
]);

/** Its ears are all you see of it. */
const RABBIT_HOLE = draw("rabbit-hole", [
  { d: ring(24, 33, 17.4, 7, -2.4, 0.3), fill: "sub" },
  { d: "M17.4 38Q11.4 16.6 16 6.2Q22.6 9 23.4 37.6Z", fill: "paper" },
  { d: "M25.4 37.4Q27 11.4 33.8 7.2Q37.6 17.6 31.4 37.8Z", fill: "paper" },
  {
    d: "M3 34.6Q8.4 33 11 36Q16 40.6 24.2 40.4Q32.4 40.4 37 35.8Q40 32.8 45 34.4L45.2 44L2.8 44.2Z",
    fill: "moss",
  },
]);

const FENCE = draw("fence", [
  { d: "M2.8 23.8L45.2 23.2M2.8 35L45.2 34.4", w: 2.8 },
  { d: "M6 43.4L6.2 14.6L10.6 9L15 14.4L14.8 43.2Z", fill: "paper" },
  { d: "M19.6 43.2L19.8 14.2L24.2 8.6L28.6 14L28.4 43Z", fill: "paper" },
  { d: "M33.2 43L33.4 14L37.8 8.4L42.2 13.8L42 42.8Z", fill: "paper" },
]);

const CRATE = draw("crate", [
  { d: "M5.6 24.4L42.4 24L40.6 43.2L7.6 43.6Z", fill: "wood" },
  { d: "M6.6 33.8L41.6 33.4M17.8 24.4L18.4 43.4M30.2 24.2L29.8 43.2", w: 1.9 },
  { d: "M24 4.4L24.2 17.8M17.6 12L24.2 18.6L30.8 11.8", w: 3 },
]);

const PARCEL = draw("parcel", [
  { d: "M6.4 16.4L24 21.8L24 44.4L6.8 37.8Z", fill: "wood" },
  { d: "M24 21.8L41.8 15.8L41.6 37.2L24 44.4Z", fill: "wood" },
  { d: "M6.4 16.4L23.6 9.8L41.8 15.8L24 21.8Z", fill: "paper" },
  { d: "M14.8 13.2L32.6 18.8L32.6 27.4M10.4 32.6L16.4 35", w: 1.9 },
]);

const CHART_UP = draw("chart-up", [
  { d: "M7.4 34.6L17.6 26.8L26 30L39.6 13.8L39.8 41L7.2 41.4Z", fill: "accent2" },
  { d: "M7.6 5.4L7.2 41.4L44.6 40.8", w: 2.6 },
  { d: "M7.6 34.4L17.6 26.8L26 30L39.2 14M31.4 12.8L39.8 12.8L39.6 21", w: 2.8 },
]);

const QUESTION = draw("question", [
  { d: "M7.2 5.4L40.8 4.6L41.2 36L30.6 43.6L7 44Z", fill: "paper" },
  { d: "M41.2 36L30.8 36.4L30.6 43.6Z", fill: "warning", w: 2 },
  { d: "M17.6 16.2Q18 10.4 24.2 10.6Q30.8 11.2 30 17Q28.8 21 24.4 23.2L24.2 27", w: 3 },
  { d: dot(24.2, 33), w: 3.8 },
]);

/** A question somebody asks out loud. */
const ASKED = draw("asked", [
  {
    d: "M8 5.4Q24 2.4 40.4 5.4Q45 7 44.8 19Q44.6 30.8 40 32.2L23 33.2L11.6 44L12.6 32.8Q4 31.8 3.6 19Q3.4 7.2 8 5.4Z",
    fill: "info",
  },
  { d: "M18 13.8Q18.4 8.6 24.4 8.8Q30.6 9.4 29.8 14.6Q28.6 18.2 24.6 20.2L24.4 22.8", w: 3 },
  { d: dot(24.4, 27.8), w: 3.6 },
]);

/** A question kept in the team's own folder. */
const FOLDER_QUESTION = draw("folder-question", [
  { d: "M4.4 12.4L4.6 8.6Q5 6.6 7 6.6L17.4 6.4L21.6 11.8L41.4 11.4L41.8 40L5 40.6Z", fill: "wood" },
  { d: "M2.8 17.4L45.4 16.8L42.4 42.6L6 43.2Z", fill: "warning" },
  { d: "M18.6 25Q19 20.4 24.2 20.6Q29.6 21 29 25.4Q28 28.6 24.4 30.2L24.2 32.4", w: 2.8 },
  { d: dot(24.2, 37.4), w: 3.4 },
]);

const QUOTE = draw("quote", [
  {
    d: "M8 6.6Q24 3.4 40.4 6.6Q45 8.2 44.8 19.4Q44.6 30 40 31.4L23 32.4L11.8 43L12.6 32Q4 31 3.6 19.4Q3.4 8.4 8 6.6Z",
    fill: "paper",
  },
  {
    d: "M12.6 21.6Q11.6 13.8 19.6 11.6L20 14.6Q17.2 16 17.4 18Q21.6 18 21.4 21.6Q20.6 25 16.8 24.8Q13.4 24.6 12.6 21.6Z",
    fill: "accent2",
    w: 1.8,
  },
  {
    d: "M26.4 21.4Q25.4 13.6 33.4 11.4L33.8 14.4Q31 15.8 31.2 17.8Q35.4 17.8 35.2 21.4Q34.4 24.8 30.6 24.6Q27.2 24.4 26.4 21.4Z",
    fill: "accent2",
    w: 1.8,
  },
]);

/** What one customer says, beside the one who says it. */
const CUSTOMER_SAYS = draw("customer-says", [
  { d: "M3.4 43.8Q3.8 31.8 13.6 31.4Q23.4 31.8 24 43.6Q13.6 45 3.4 43.8Z", fill: "accent2" },
  { d: ring(13.6, 23.4, 6.2, 6.6, -2.2, 0.3), fill: "paper" },
  {
    d: "M22 4.8Q33 2.8 42.4 4.8Q45.6 6 45.4 14Q45.2 21.8 42 22.8L31.4 23.4L23.8 30.2L25 22.8Q19.2 21.8 19 14Q18.8 6 22 4.8Z",
    fill: "paper",
  },
  { d: "M25.4 11L39.2 10.6M25.4 16.6L35 16.4", tone: "sub", w: 2.2 },
]);

/** A heading's second line, set under the first. */
const UNDERLINE_TITLE = draw("underline-title", [
  { d: "M4.6 6.6L43.4 6L43.8 41.6L5 42.2Z", fill: "paper" },
  { d: "M11 14.4L37.2 14", w: 4.6 },
  { d: "M10.4 21L37.8 20.6L38 28L10.6 28.4Z", fill: "accent2", w: 2 },
  { d: "M11.2 35L29.4 34.6", tone: "sub", w: 2 },
]);

const SHEET = draw("sheet", [
  { d: "M8.4 4.8L31.4 4.4L40.2 13L40.4 43.4L8.2 43.8Z", fill: "paper" },
  { d: "M31.4 4.4L31.6 13.2L40.2 13Z", fill: "accent2", w: 2 },
  {
    d: "M14.4 14L25 13.8M14.4 20.8L33.8 20.4M14.2 27.4L33.8 27M14.4 34L28 33.8",
    tone: "sub",
    w: 2.2,
  },
]);

const CALENDAR = draw("calendar", [
  { d: "M5.8 10L42.4 9.4L42.6 42.8L6.2 43.2Z", fill: "paper" },
  { d: "M5.8 10L42.4 9.4L42.4 19.4L5.9 20Z", fill: "danger" },
  { d: "M15 5L15.1 13.6M33.4 4.6L33.4 13.2", w: 2.8 },
  { d: "M16.4 30.6Q19.8 32 21.8 36Q25.6 28 32.8 24.6", w: 3.2 },
]);

const STEPS_UP = draw("steps-up", [
  {
    d: "M4.2 43.6L4.4 34.4L16.8 34.2L17 25L29.6 24.6L29.8 15.4L43.4 15L43.6 43.2Z",
    fill: "accent2",
  },
  { d: "M5.8 24.4L20 10.6M12 9.4L20.8 9.8L20.6 18.6", w: 2.8 },
]);

const SIGNPOST = draw("signpost", [
  { d: "M24 4.4L24.2 44", w: 3.2 },
  { d: "M17.4 8.6L36.8 8.2L42.8 13.6L37 19.2L17.6 19.6Z", fill: "accent2" },
  { d: "M31 22.8L11.4 23.2L5.4 28.8L11.2 34.2L31 33.8Z", fill: "warning" },
  { d: "M12.6 44.4L36.4 43.8", tone: "sub", w: 1.8 },
]);

/** A bucket under the drip: it does, for now. */
const MAKESHIFT = draw("makeshift", [
  { d: "M9 22.4L39.2 22L35 43.2L13.4 43.6Z", fill: "sub" },
  { d: ring(24.1, 22.2, 15.2, 4, -2.4, 0.3), fill: "info" },
  { d: "M24 4.2Q29.4 11 24.2 13.8Q18.8 11.2 24 4.2Z", fill: "info", w: 2 },
  { d: "M17.4 31.8L30 30.8L30.6 36.6L18 37.8Z", fill: "warning", w: 2 },
]);

const ODD_ONE_OUT = draw("odd-one-out", [
  {
    d: `${ring(9.8, 11, 5.4, 5.4, -2, 0.3)}${ring(9.6, 36.6, 5.4, 5.4, -2, 0.3)}${ring(38.4, 37, 5.4, 5.4, -2, 0.3)}`,
    fill: "paper",
  },
  {
    d: "M27.8 4.4L31.6 13.2L41.2 14.2L34.2 20.6L36 30.2L27.6 25.2L19.2 30L21.2 20.6L14.4 14L24 13Z",
    fill: "warning",
  },
]);

const NAME_TAG = draw("name-tag", [
  { d: "M19.6 14L19.8 5.4L28.4 5.2L28.4 13.8", w: 2.4 },
  { d: "M4.4 13.6L43.4 13L43.8 40.4L4.8 41Z", fill: "paper" },
  { d: "M4.4 13.6L43.4 13L43.5 21.4L4.5 22Z", fill: "accent2" },
  { d: "M10.6 32.8Q14 26.6 17 32Q19.8 36.6 22.8 31Q26.2 27 28.8 32.2Q31.6 35.6 37.4 30.2", w: 2.8 },
]);

const BLOCKS = draw("blocks", [
  { d: "M4.4 26.4L22.6 26L22.8 43.2L4.8 43.6Z", fill: "accent2" },
  { d: "M25.4 26L43.4 25.6L43.8 42.8L25.8 43.2Z", fill: "info" },
  { d: "M14.6 6.4L33 6L33.4 23.2L15 23.6Z", fill: "warning" },
]);

/** The stone that everything else leans on. */
const KEYSTONE = draw("keystone", [
  {
    d: "M4.6 43.6L4.8 25Q7 8.4 24 8Q41.2 8.4 43 24.8L43.2 43.2L31.6 43.4L31.4 27.4Q30.6 20 24 19.8Q17.4 20 16.8 27.6L16.6 43.6Z",
    fill: "paper",
  },
  { d: "M6.4 18.4L17.6 23.6M41.6 18.2L30.8 23.4M4.8 32.4L16.7 32.6M31.5 32.4L43.1 32.2", w: 1.9 },
  { d: "M18.4 4.8L29.6 4.6L27.2 21.6L20.8 21.8Z", fill: "warning" },
]);

const THICK_BOOK = draw("thick-book", [
  { d: "M8 39.4L8.2 9.2Q8.6 5 12.8 4.8L39.6 4.4L39.8 34.6L13 35.2Q8.4 35.6 8 39.4Z", fill: "plum" },
  { d: "M8 39.4Q8.4 35.6 13 35.2L39.8 34.6L39.6 43.6L12.6 44Q8.2 43.8 8 39.4Z", fill: "paper" },
  { d: "M12.8 39.6L39.6 39.2", tone: "sub", w: 1.7 },
  { d: "M17.6 12.6L31.6 12.4L31.8 21.4L17.8 21.6Z", fill: "paper", w: 2 },
]);

/** A box's picture, by its id; the few that mean another thing in another format are named with it. */
export const BOX_ART: Readonly<Record<string, InkDrawing>> = {
  vision: SUNRISE,
  who: PERSON,
  needs: HAMMER,
  product: PARCEL,
  gains: GIFT,
  "vision-board:gains": COINS,
  "value-proposition:gains": SMILE,
  "pitch-name": NAME_TAG,
  "pitch-who": PERSON,
  "pitch-need": HAMMER,
  "pitch-benefit": GIFT,
  "pitch-today": MAKESHIFT,
  "pitch-difference": ODD_ONE_OUT,
  customer: PERSON,
  jobs: HAMMER,
  pains: BARRIER,
  offer: PARCEL,
  eases: PLASTER,
  adds: GIFT,
  problem: TANGLE,
  outcomes: CHART_UP,
  users: PERSON,
  benefits: GIFT,
  solutions: BULB,
  hypotheses: FLASK,
  "learn-first": WARNING_SIGN,
  "smallest-test": TEST_TUBE,
  headline: NEWSPAPER,
  subheading: UNDERLINE_TITLE,
  "launch-date": CALENDAR,
  summary: SHEET,
  solution: BULB,
  "our-quote": QUOTE,
  "how-to-start": STEPS_UP,
  "customer-quote": CUSTOMER_SAYS,
  "call-to-action": SIGNPOST,
  "customer-faq": ASKED,
  "internal-faq": FOLDER_QUESTION,
  idea: BULB,
  today: MAKESHIFT,
  gain: GIFT,
  signal: CHART_UP,
  "why-us": FLAG_PLANTED,
  cost: COINS,
  epic: THICK_BOOK,
  expect: SUNRISE,
  signs: SPROUT,
  "must-be-true": KEYSTONE,
  "in-scope": CRATE,
  "out-of-scope": FENCE,
  mvp: FLASK,
  "mvp-cost": TWO_COINS,
  "full-cost": COINS,
  risks: WARNING_SIGN,
  options: SIGNPOST,
  "rabbit-holes": RABBIT_HOLE,
  "no-gos": FENCE,
  scopes: BLOCKS,
  questions: QUESTION,
};

export const boxArt = (format: string, box: string): InkDrawing | undefined =>
  BOX_ART[`${format}:${box}`] ?? BOX_ART[box];

/* What the panels say. */

/** The switch that goes off by itself. */
export const TRIPPED_SWITCH = draw("tripped-switch", [
  { d: "M9.6 5L38.2 4.6L38.6 43.2L9.8 43.6Z", fill: "paper" },
  { d: "M18.6 11.4L29.6 11.2L29.8 37L18.8 37.2Z", fill: "sub", w: 2 },
  { d: "M15.8 26.4L32.4 26L32.6 38.4L16 38.8Z", fill: "danger" },
  { d: "M19.8 32.6L28.8 32.4", w: 2 },
  { d: "M3.4 12.6L7 15M44.6 12.2L41.2 14.8M3 20.4L6.8 20.6M45 20L41.4 20.4", tone: "sub", w: 1.8 },
]);

/** Two slips that say the same. */
export const LOOK_ALIKES = draw("look-alikes", [
  { d: "M4.4 6.4L29.6 5.8L30 29.4L4.8 30Z", fill: "accent2" },
  { d: "M9.6 12.8Q12.4 9.4 15 12.4Q17.6 15 20 12", w: 2.2 },
  { d: "M17.6 17L43.2 16.4L43.6 42.8L18 43.4Z", fill: "paper" },
  { d: "M23 24Q25.8 20.6 28.4 23.6Q31 26.2 33.4 23.2M23.2 31L37.6 30.6M23.2 37L33 36.8", w: 2.2 },
]);

/* A business case's verdicts. */

const HOURGLASS = draw("hourglass", [
  {
    d: "M12.6 6Q12.4 17 22 24Q12.6 31.4 12.8 42.4L35.4 42.2Q35.6 31.2 26.2 24Q35.4 16.8 35.2 5.8Z",
    fill: "paper",
  },
  { d: "M16.6 15.4L31.2 15.2Q28.8 20 24.1 23.6Q19 20 16.6 15.4Z", fill: "warning", w: 1.8 },
  { d: "M13.4 42.2Q15.2 34.6 24 32Q33 34.4 34.8 42Z", fill: "warning", w: 1.8 },
  { d: "M9.4 5.4L38.6 5M9.6 43.4L38.8 43", w: 3.2 },
]);

const TURN_BACK = draw("turn-back", [
  {
    d: "M39 43.6L38.6 19.4Q37.2 4.8 23.6 4.6Q9.8 5 8.6 19.2L8.6 24.4L2.6 24.6L13.2 38L24 24L18 24.2L18 19.8Q18.8 14 23.6 13.8Q28.8 14 29.4 19.8L29.6 43.8Z",
    fill: "info",
  },
]);

export const VERDICT_ART = {
  pending: HOURGLASS,
  go: GATE_UP,
  "no-go": GATE_DOWN,
  change: TURN_BACK,
} as const;
