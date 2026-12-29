import { disc, dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* The four phases of a retro. */

export const WRITE = draw("write", [
  { d: "M5 8.6L33.4 7L35 38.4L27.4 44L6.6 43.6Z", fill: "warning" },
  { d: "M11 16.4L24 15.6M11.2 23.4L20 23", tone: "sub", w: 1.8 },
  { d: "M20.6 33.4L38.6 10.6L45 15.8L27 38.2L19.2 40.6Z", fill: "accent2" },
  { d: "M20.6 33.4L27 38.2M35.2 15L41.4 20", w: 1.8 },
]);

export const VOTE = draw("vote", [
  { d: "M6 6.8L41.4 5L43 34.6L34.4 42.8L7.8 43Z", fill: "paper" },
  { d: "M43 34.6L34.8 35L34.4 42.8", w: 1.8 },
  { d: "M13 13.6L34.4 12.4", tone: "sub", w: 1.8 },
  { d: ring(15, 24.4, 4.8, 4.8, -2.2, 0.3), fill: "danger" },
  { d: ring(28.6, 23.6, 4.8, 4.8, -1.6, 0.3), fill: "danger" },
  { d: ring(20.8, 35.4, 4.8, 4.8, -2.6, 0.3), fill: "danger" },
]);

export const DISCUSS = draw("discuss", [
  { d: "M21 17.4L44.4 17.6L44 35.6L39.4 35.8L39.8 43.4L31.4 36L21.2 35.8Z", fill: "accent3" },
  { d: "M4 4.8L30 4.4L29.8 24.4L16.4 24.8L8.4 32L8.8 24.8L4.2 24.6Z", fill: "paper" },
  { d: "M9.4 11.4L24.6 11M9.6 17.4L19.4 17.2", tone: "sub", w: 1.8 },
  { d: `${dot(33.4, 27.6)}${dot(38.2, 27.6)}`, w: 3.2 },
]);

export const ACT = draw("act", [
  { d: "M4.6 44Q9.6 33.6 20 33.4Q32.6 33.6 43.6 43.8Z", fill: "moss" },
  { d: "M18.2 38.6L17.4 4.4", w: 3 },
  {
    d: "M17.6 6Q25 3.4 30.8 7.4Q36.4 10.6 43.4 7.6L43 22.4Q36.4 25.6 30.8 22.2Q25 18.6 18 21.2Z",
    fill: "danger",
  },
]);

/* The columns of the ready-made formats. */

const POST: InkStroke = { d: "M24 34.4L24.4 44.6", w: 3.2 };
const GROUND: InkStroke = { d: "M13 45Q24 45.8 35.4 44.8", tone: "sub", w: 1.6 };

export const START = draw("start", [
  POST,
  GROUND,
  { d: ring(24, 19, 15.4, 15, -2.2, 0.3), fill: "moss" },
  { d: "M18.8 10.8L33.6 19L19.2 27.4Z", fill: "paper" },
]);

export const STOP = draw("stop", [
  POST,
  GROUND,
  {
    d: "M17.6 4.2L30.6 4L39.4 12.8L39.6 25.4L30.4 34.4L17.4 34.6L8.4 25.4L8.6 12.8Z",
    fill: "danger",
  },
  { d: "M14.6 16L33.2 15.6L33 22.8L14.8 23Z", fill: "paper" },
]);

export const CONTINUE = draw("continue", [
  POST,
  GROUND,
  { d: ring(24, 19, 15.4, 15, -2.2, 0.3), fill: "accent" },
  {
    d: "M32.8 20.6Q31.4 27.6 24.2 27.8Q16 27.2 15.4 19.2Q15.8 11 23.6 10.2Q28.6 10.2 31.6 14",
    w: 2.8,
  },
  { d: "M33.6 7.4L32.4 15.2L25 14", w: 2.8 },
]);

export const LIKED = draw("liked", [
  {
    d: "M24.2 42.4Q5.4 30 4.8 17.4Q5.2 7.2 14 6.8Q21 7 24 14.4Q27.4 6.8 34.6 7Q43.4 8 43.2 18Q41.8 30.6 24.2 42.4Z",
    fill: "danger",
  },
  { d: "M10.6 18.6Q10.8 13.2 15 12.2", tone: "paper", w: 2.6 },
]);

export const LEARNED = draw("learned", [
  { d: "M3.4 14.4L3.8 41.6Q14 38.8 24 43.8Q34 38.6 44.4 41.2L44.6 14Z", fill: "accent" },
  { d: "M24 14.4Q15.4 7.4 6.4 9.4L6.6 36Q15.8 33.8 24 39.6Z", fill: "paper" },
  { d: "M24 14.4Q32.8 7 41.6 9.2L41.4 35.8Q32.4 33.6 24 39.6Z", fill: "paper" },
  {
    d: "M11 16.4Q15.4 16 19.6 18.4M11 23Q15.4 22.6 19.6 25M28.6 18.2Q32.6 15.8 37 16.2M28.6 24.8Q32.6 22.4 37 22.8",
    tone: "sub",
    w: 1.8,
  },
]);

/** Three on a shelf, and the middle one isn't there. */
export const LACKED = draw("lacked", [
  { d: "M4.6 17L7.4 13L7.2 7.6L12.8 7.4L12.8 13L15.6 17L15.4 38.4L4.8 38.6Z", fill: "wood" },
  { d: "M32.6 17L35.4 13L35.2 7.6L40.8 7.4L40.8 13L43.6 17L43.4 38.4L32.8 38.6Z", fill: "wood" },
  {
    d: "M18.8 19.4L18.8 23M18.8 27L18.9 30.6M19 34.6L19 38M29.4 19.4L29.4 23M29.4 27L29.3 30.6M29.3 34.6L29.2 38M19.4 16L21.2 13.4M28.8 16L27 13.4M21.4 10L21.4 7.6L24 7.5M27 9.8L27 7.6",
    tone: "sub",
    w: 2,
  },
  { d: "M3 40.4L45 39.8", w: 3.2 },
]);

/** A star, and the wish that goes up to it. */
export const LONGED_FOR = draw("longed-for", [
  {
    d: "M29 3.8L33 12.8L43 13.6L35.4 20L37.8 29.8L29.2 24.4L20.8 29.6L23.2 20L15.4 13.8L25.4 13Z",
    fill: "warning",
  },
  { d: "M19.6 34L8.4 44.4M12.2 25.4L4 33M26.4 37L20.6 43.4", tone: "sub", w: 2.2 },
]);

export const ANCHOR = draw("anchor", [
  { d: ring(24, 8.6, 5, 5, -2.2, 0.3), w: 3 },
  { d: "M24 14L24.2 40.6M13.6 19L34.6 18.6M6.6 28.8Q8.6 41 24 41.8Q39.6 41 41.4 28.4", w: 5.8 },
  {
    d: "M24 15.4L24.2 40.8M15.2 19L33 18.6M8 31.6Q11.4 39.8 24 40.4Q36.8 39.8 40 31.2",
    tone: "accent2",
    w: 2,
  },
  { d: "M2.8 33.6L6.4 24.8L13.4 31.6Z", fill: "accent2" },
  { d: "M34.8 31.4L41.6 24.4L45.2 33.2Z", fill: "accent2" },
]);

export const WIND = draw("wind", [
  {
    d: "M9.6 22Q3.4 21.6 3.8 15.8Q4.6 11 9.4 11.2Q10.6 4.2 17.6 4.2Q23.4 4.6 24.8 9.8Q31.4 9.4 31.8 15.4Q31.4 21.6 25.6 21.8Z",
    fill: "info",
  },
  { d: "M12 29.4Q26 27.8 37 28.6Q44.6 29 44.2 34.6Q42.8 39.6 38 38.6Q34.8 37.2 36 34", w: 2.8 },
  { d: "M4.6 36.6Q14 35.4 23 36.2Q29.2 36.8 28.4 41.2Q27 44.8 23.2 43.4", w: 2.8 },
  { d: "M36 20.4Q42.4 20 43.4 14.4Q43 9.4 38.4 9.8", w: 2.8 },
]);

export const ROCKS = draw("rocks", [
  { d: "M21.6 38.6L25.8 25.4L34.4 20.4L41.4 28L44.4 38.6Z", fill: "wood" },
  { d: "M34.4 20.4L34.8 29.4L30.6 35", w: 1.6 },
  { d: "M4.2 38.8L8 21L17 8.4L24.8 17.4L29.4 38.8Z", fill: "wood" },
  { d: "M17 8.4L16.2 21.4L11 30.6M24.8 17.4L21.8 26.4L23.4 33", w: 1.6 },
  {
    d: "M3 40.8Q7.6 37 12.4 40.4Q17.6 43.8 22.8 40.4Q28 37 33 40.4Q38.4 43.8 45 40",
    tone: "info",
    w: 3,
  },
]);

export const ISLAND = draw("island", [
  { d: "M4.6 40Q11.4 29.4 24 29.2Q37 29.4 43.6 39.8Z", fill: "warning" },
  { d: "M23.4 30.4Q21.4 21 26.4 12.6", w: 3.4 },
  {
    d: "M26.6 12.4Q20.6 3.6 9.6 10.4Q18.6 10 26.6 12.4ZM26.6 12.4Q31 2.8 41.4 7.4Q33.4 8.8 26.6 12.4Z",
    fill: "moss",
  },
  {
    d: "M26.6 12.4Q16.6 12.8 13.6 22Q19.4 14.8 26.6 12.4ZM26.6 12.4Q37.4 11.8 40 21.4Q34 14.8 26.6 12.4Z",
    fill: "moss",
  },
  {
    d: "M3 41.6Q8 38.4 13 41.4Q18.4 44.4 23.6 41.4Q29 38.4 34 41.4Q39.4 44.2 45 41",
    tone: "info",
    w: 3,
  },
]);

const FACE = ring(24, 24.4, 19.4, 18.8, -2.2, 0.3);

export const MAD = draw("mad", [
  { d: FACE, fill: "danger" },
  { d: "M10.8 15.4L20.8 20.4M37 15L27.4 20.4", w: 3.2 },
  { d: `${dot(17, 24)}${dot(31.2, 23.8)}`, w: 4 },
  { d: "M14.8 36.4Q24 28.6 33.6 36Z", fill: "paper" },
]);

export const SAD = draw("sad", [
  { d: FACE, fill: "info" },
  { d: "M12.6 18.6L19.8 15M35.6 18.2L28.4 14.8", w: 2.4 },
  { d: `${dot(17.4, 23)}${dot(30.8, 22.8)}`, w: 4 },
  { d: "M16.6 36Q24 30 31.6 35.6", w: 2.8 },
  { d: "M34.4 26.4Q39 32.4 37.4 35.4Q34.8 38 32.4 35.2Q31.2 32 34.4 26.4Z", fill: "paper", w: 1.8 },
]);

export const GLAD = draw("glad", [
  { d: FACE, fill: "moss" },
  { d: "M12.8 20.6Q16.4 14.8 20 20.2M28.2 20.2Q31.8 14.4 35.4 20", w: 3 },
  { d: "M13.6 26.6Q24 28 34.8 26.2Q33.4 37.4 24.2 37.6Q15.4 37.4 13.6 26.6Z", fill: "paper" },
]);

export const DROP = draw("drop", [
  { d: "M13.4 23L15.8 4.4L33.8 6.6L31.8 24Z", fill: "paper" },
  { d: "M20.4 10.8L28.8 11.8M19.8 16.4L25.8 17", tone: "sub", w: 1.8 },
  { d: "M9.8 22.6L38.4 22.2L35.8 44.4L12.8 44.6Z", fill: "danger" },
  { d: "M17.8 28.6L18.4 38.8M24.2 28.4L24.2 38.8M30.6 28.4L29.8 38.6", w: 1.8 },
  { d: "M6.6 22.8L41.6 22", w: 3.4 },
]);

const SHEET = "M6.4 8.6L40.4 7L42 33.4L33.6 42L7.8 42.2Z";
const FOLD: InkStroke = { d: "M42 33.4L34 34L33.6 42", w: 1.8 };

export const ADD = draw("add", [
  { d: SHEET, fill: "moss" },
  FOLD,
  { d: "M23.8 14.6L24.2 34.4M14.4 24.8L33.6 24.2", w: 4.2 },
]);

export const KEEP = draw("keep", [
  { d: SHEET, fill: "accent" },
  FOLD,
  { d: "M14.4 26.4Q18.4 29.4 21 34.8Q25.6 23.6 33.6 18.4", w: 4.2 },
  { d: ring(24, 8, 4.4, 4.2, -2.2, 0.3), fill: "danger" },
]);

/** The same work, a step up each time. */
export const IMPROVE = draw("improve", [
  {
    d: "M4 44L4.2 36.2L14.8 36L15 28.2L25.8 28L26 19.8L37 19.6L43.4 19.8L43.6 43.8Z",
    fill: "warning",
  },
  { d: "M5.6 27.4Q17.6 22.4 29.4 8.8", w: 3 },
  { d: "M20.6 7L30.4 7.4L29.6 17", w: 3 },
]);

const JAR =
  "M9 14.4Q5.4 17.6 5.4 21.6L5.6 40.2Q5.8 44 9.4 44.2L28.6 44Q32.4 43.8 32.4 40L32.2 21.4Q32.2 17.2 28.6 14.2Z";
const LID: InkStroke = { d: "M7.8 7.4L30 7L29.8 14L8 14.4Z", fill: "accent2" };

export const LESS_OF = draw("less-of", [
  { d: JAR, fill: "paper" },
  {
    d: "M5.5 35.6Q12 33.8 18.6 35.4Q26 37.2 32.4 35L32.4 40Q32.4 43.8 28.6 44L9.4 44.2Q5.8 44 5.6 40.2Z",
    fill: "wood",
  },
  LID,
  { d: "M40.4 14L40.6 34M35.8 28.6L40.6 34.4L45 28.4", w: 3 },
]);

export const MORE_OF = draw("more-of", [
  { d: JAR, fill: "paper" },
  {
    d: "M5.4 21.6Q12 19.6 18.6 21.4Q26 23.2 32.3 21L32.4 40Q32.4 43.8 28.6 44L9.4 44.2Q5.8 44 5.6 40.2Z",
    fill: "wood",
  },
  LID,
  { d: "M40.4 35L40.6 15M35.8 20.4L40.6 14.6L45 20.6", w: 3 },
]);

export const TO_DISCUSS = draw("to-discuss", [
  { d: "M15 4.8L43.6 7L42 28L13.4 25.8Z", fill: "accent2" },
  { d: "M9.8 11.6L39.4 12L39.2 34.2L9.4 34Z", fill: "warning" },
  { d: "M4.4 19.6L34.6 17.8L35.8 41.4L5.6 43.2Z", fill: "paper" },
  { d: "M10.4 27L29 25.8M10.8 34L22.4 33.2", tone: "sub", w: 1.8 },
]);

const CUP =
  "M5.6 19.4L34.4 19Q34.6 30.4 31.4 36.6Q29 40.4 24 40.6L16.2 40.6Q11.2 40.4 8.8 36.6Q5.4 30.6 5.6 19.4Z";

/** The cup that goes with a Lean Coffee. */
export const CUP_OF_COFFEE = draw("cup-of-coffee", [
  { d: "M34 23Q43.8 21.2 43.8 28Q43 35 32.4 34.2", w: 3.4 },
  { d: CUP, fill: "paper" },
  { d: ring(20, 19.4, 14.4, 3.8, -2.6, 0.3), fill: "wood" },
  {
    d: "M14 12.8Q11.4 9.8 13.8 7Q15.8 4.8 14.2 3.2M24.6 12.6Q22 9.6 24.4 6.8Q26.4 4.6 24.8 3",
    tone: "sub",
    w: 2,
  },
  { d: "M3.6 44Q20 46 37 43.8", w: 3 },
]);

export const TALKED_OVER = draw("talked-over", [
  { d: SHEET, fill: "paper" },
  FOLD,
  { d: "M13.4 25.2Q18 28.4 21 34.6Q26 21.6 35 15.4", tone: "success", w: 4.6 },
]);

/** The year as a dial, with one of its quarters painted. */
const quarter = (n: number, tail: string, fill: InkStroke["fill"]) =>
  draw(`quarter-${n}`, [
    { d: disc(24, 24, 19.6), fill: "paper" },
    { d: `M24 24${tail}Z`, fill },
    { d: ring(24, 24, 19.6, 19.6, -2.2, 0.3) },
    { d: "M24 4.6L24.2 9M43.4 24L39 24.2M24.2 43.4L24 39M4.6 24.2L9 24", w: 1.8 },
  ]);

export const QUARTERS: readonly InkDrawing[] = [
  quarter(1, "L24 4.4Q43.2 5 43.6 24", "accent"),
  quarter(2, "L43.6 24Q43 43 24 43.6", "moss"),
  quarter(3, "L24 43.6Q5 43 4.4 24", "warning"),
  quarter(4, "L4.4 24Q5 5 24 4.4", "accent3"),
];

const STRIP: InkStroke = { d: "M3.2 10L44.6 9.2L44.8 38.4L3.4 39Z", fill: "paper" };
const HOLES: InkStroke = {
  d: [9, 17, 25, 33, 40].map((x) => `${dot(x, 13.6)}${dot(x, 34.8)}`).join(""),
  tone: "sub",
  w: 2,
};

export const HIGHS = draw("highs", [
  STRIP,
  HOLES,
  { d: "M4.4 30L13.6 29.6L17 25.6L23.6 14.4L29.4 27L32.6 29.4L43.4 29.2", fill: "moss", w: 3 },
]);

export const STEADY = draw("steady", [
  STRIP,
  HOLES,
  {
    d: "M4.4 24.6Q9 22.4 13.4 24.4Q18.2 26.6 23 24.4Q28 22.2 33 24.4Q38 26.6 43.4 24",
    tone: "info",
    w: 3.6,
  },
]);

export const LOWS = draw("lows", [
  STRIP,
  HOLES,
  { d: "M4.4 18.6L13.6 18.8L17 22.8L23.8 34L29.4 21.4L32.6 18.8L43.4 18.4", fill: "warning", w: 3 },
]);

/* The three columns of a retro across teams. */

/** Two banks, and the bridge one team holds out to another. */
export const ACROSS = draw("across", [
  { d: "M3.2 24L10.8 23.8L14.4 44L3.4 44.2Z", fill: "moss" },
  { d: "M37.4 23.8L44.8 24L44.6 44.2L33.6 44Z", fill: "moss" },
  { d: "M7.6 24Q24 11.4 40.6 23.8L40.2 29.6Q24 18 8 29.8Z", fill: "wood" },
  { d: "M7.4 22.4L7 5.4L16.4 8.8L7.4 12.6", fill: "accent" },
  { d: "M41 22.2L40.8 5.2L31.6 8.6L40.8 12.4", fill: "accent3" },
  { d: "M16.6 40Q20.4 37.6 24 39.8Q28 42.2 31.6 39.6", tone: "info", w: 2.4 },
]);

export const BETWEEN = draw("between", [
  { d: `${disc(8.4, 21.4, 4.8)}M3 44L3.4 34.4Q8.4 26 13.6 34L13.8 44Z`, fill: "accent" },
  { d: `${disc(39.8, 21.4, 4.8)}M34.4 44L34.6 34Q39.8 26 45 34.4L45 44Z`, fill: "accent3" },
  { d: "M17.2 8.6L31 8.2L31.2 44L17 44.2Z", fill: "danger" },
  {
    d: "M17.4 17.4L31 17M17.2 26.4L31 26M17 35.4L31.2 35M24.2 8.6L24.2 17M20.6 17.4L20.8 26M27.4 17.2L27.4 26M24.2 26.4L24.2 35M20.6 35.4L20.6 44M27.6 35.2L27.4 44",
    w: 1.6,
  },
]);

/** The way things go round, with one part of it swapped. */
export const SYSTEM = draw("system", [
  {
    d: "M31.6 11.4Q38.4 15.8 39.4 23.6M30.4 38.6Q24 41 17.4 38.4M8.8 23.4Q9.8 15.6 16.4 11.4",
    w: 2.6,
  },
  {
    d: "M34.8 21.4L39.8 24.4L42.6 19.2M22 34.8L17 38.4L21.4 42.6M10.6 13.4L16.8 11.2L17.6 17.4",
    w: 2.6,
  },
  { d: ring(24, 9.6, 6.2, 6, -2.2, 0.3), fill: "paper" },
  { d: ring(10.6, 32.6, 6.2, 6, -1.8, 0.3), fill: "paper" },
  { d: ring(37.6, 32.6, 7, 6.8, -2.4, 0.3), fill: "accent" },
  { d: "M34.6 32.8L36.8 35.4L41 29.8", w: 2.2 },
]);

/* How a retro starts and ends: the plan's two activities. */

export const DOOR_OPEN = draw("door-open", [
  { d: "M7.4 44.6L7.8 5L33.6 4.6L34 44.4Z", fill: "paper" },
  { d: "M11.8 44.4L12 9.2L29.4 9L29.6 44.2Z", fill: "warning" },
  { d: "M29.6 9L42.2 4.8L42.8 45L29.8 44.2Z", fill: "wood" },
  { d: dot(39, 26.4), w: 4 },
  { d: "M3.4 45Q7 45.6 12 44.8", tone: "sub", w: 1.6 },
]);

export const DOOR_SHUT = draw("door-shut", [
  { d: "M8.8 44.8L9.2 4.8L39 4.4L39.4 44.6Z", fill: "paper" },
  { d: "M13.4 44.6L13.6 9L34.8 8.8L35 44.4Z", fill: "wood" },
  {
    d: "M17.8 13.6L30.2 13.4L30.4 22.6L18 22.8ZM18 30L30.4 29.8L30.6 39.4L18.2 39.6Z",
    w: 1.8,
  },
  { d: dot(31, 26.6), w: 4 },
  { d: "M4 45.2Q24 46 44 45", tone: "sub", w: 1.6 },
]);

/* What the other tools know about the sprint: one picture to a fact. */

export const SAID_AND_DONE = draw("said-and-done", [
  { d: "M4.6 5.8L42.8 5L43.2 31.4L24.4 31.8L14.4 42.6L14.8 32L4.8 31.8Z", fill: "accent2" },
  { d: "M13.8 18.4Q18.4 20.6 21.4 25.2Q26.2 15.6 34.6 10.4", w: 3.6 },
]);

export const BURNING_DOWN = draw("burning-down", [
  {
    d: "M8.6 9.4L16.4 9.8L16.8 17.6L24.8 18L25.2 27L33 27.4L33.4 33.8L41.6 34.2L41.4 40.6L8.8 41Z",
    fill: "accent",
  },
  { d: "M7.4 4.4L7 42L45 41.6", w: 2.8 },
  { d: "M13 5.6L42.6 28.2", tone: "sub", w: 1.6 },
]);

export const SPRINT_DATES = draw("sprint-dates", [
  { d: "M5.2 9.4L42.4 8.8L43 43.6L5.6 44Z", fill: "paper" },
  { d: "M5.2 9.4L42.4 8.8L42.6 18.4L5.4 18.8Z", fill: "accent2" },
  { d: "M14.4 4.4L14.6 13M33 4L33.2 12.6", w: 3 },
  {
    d: `${dot(14, 26.4)}${dot(23.6, 26.2)}${dot(33.4, 26)}${dot(14.2, 35.8)}${dot(23.8, 35.6)}`,
    tone: "sub",
    w: 3.4,
  },
  { d: ring(33.6, 35.4, 5.4, 5.2, -2.2, 0.4), tone: "danger", w: 2.4 },
]);

export const ROAD_BLOCK = draw("road-block", [
  { d: "M11 27L10.2 44.4M37 26.6L37.8 44.2", w: 3.2 },
  { d: "M10.8 36L37.2 35.6", w: 2 },
  { d: "M4 13.2L44 12.6L44.2 26.4L4.2 27Z", fill: "paper" },
  { d: "M8.4 26.8L15.8 13.2L24.6 13L17.2 26.8Z", fill: "danger", w: 1.8 },
  { d: "M26.6 26.6L34 12.8L42.6 12.7L35.2 26.4Z", fill: "danger", w: 1.8 },
  { d: ring(11, 7.8, 3.8, 3.8, -2, 0.3), fill: "warning", w: 1.8 },
  { d: ring(37, 7.4, 3.8, 3.8, -2.4, 0.3), fill: "warning", w: 1.8 },
]);

export const FOLLOWED_UP = draw("followed-up", [
  { d: "M11.6 44.4L10.6 4.2", w: 3 },
  {
    d: "M10.8 5.8Q20 2.8 27 6.8Q34 10.4 43.6 7L43.2 28.4Q34 31.4 27 27.6Q20 23.8 11.4 26.8Z",
    fill: "success",
  },
  { d: "M18.4 16.8Q22 18.4 24.4 22Q28.4 14.6 35 11.8", w: 3.4 },
  { d: "M4.6 45Q12 43.8 21 45", tone: "sub", w: 1.6 },
]);
