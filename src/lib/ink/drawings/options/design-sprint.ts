import { disc, dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes,
});
/** For a sheet or a pencil lying on another: its paint covers what is under it. */
const over = (name: string, strokes: InkStroke[]): InkDrawing => ({
  ...draw(name, strokes),
  opaque: true,
});

/** A dot stuck on a sheet, or a frame's own picture. */
const spot = (cx: number, cy: number, r: number, fill: InkStroke["fill"], w = 1.8): InkStroke => ({
  d: ring(cx, cy, r, r, -2.2, 0.3),
  fill,
  w,
});

/** What each of the five days is about, for its leaf on the string. */
export const DAY_ART = {
  /** Map: the route from a customer's first step to the target. */
  1: draw("day-map", [
    {
      d: "M3.6 17.4L16.8 13L31.2 17.6L44.2 13.4L44.6 40L31.4 44.4L17 40.2L3.8 44.4Z",
      fill: "moss",
    },
    { d: "M16.8 13L17 40.2M31.2 17.6L31.4 44.4", tone: "sub", w: 1.7 },
    { d: "M10.6 34.6L13.4 32.2M17.6 31.2L21.2 31.8M25.2 32.4L28.4 31.4", w: 2.6 },
    { d: dot(7.8, 37.4), w: 4.6 },
    { d: "M32.6 30.4L32.4 4.4", w: 2.8 },
    { d: "M32.6 4.8L44.4 8.6L32.8 13.8Z", fill: "danger" },
  ]),
  /** Sketch: a solution in three panels, the last one under the pencil. */
  2: over("day-sketch", [
    { d: "M4.4 6.4L32.6 5L34.2 43.2L5.8 44.2Z", fill: "paper" },
    { d: "M5 18.6L33 17.4M5.6 31L33.6 30", tone: "sub", w: 1.7 },
    { d: "M9.4 13.6L14 8.8L18.2 13.2M22 9.6L28.4 9.4M22.2 13L26 12.8", w: 1.8 },
    { d: "M10 25.8L17.4 25.6M10 22L15 21.8M22 21.2L28.8 21L29 26.6L22.2 26.8Z", w: 1.8 },
    { d: "M9.8 38.8Q13 34.2 16 37.8Q18.6 41 22.6 38.2", w: 1.8 },
    { d: "M25 29.8L38.2 8.8L45 13L31.8 34L24 38.4Z", fill: "warning" },
    { d: "M25 29.8L31.8 34L24 38.4Z", fill: "paper", w: 1.8 },
    { d: "M36 12.4L42.8 16.6", w: 1.8 },
  ]),
  /** Decide: the dots go where a sketch is good, and one big one settles it. */
  3: draw("day-decide", [
    { d: "M3.4 8.6L18 7.4L19.4 33.4L4.6 34.8Z", fill: "paper" },
    { d: "M7.4 14.4L14.2 13.8M7.6 19.2L12 18.8", tone: "sub", w: 1.7 },
    spot(13.4, 27, 2.7, "danger"),
    { d: "M23.4 4.6L43.4 3.8L45 42.6L24.6 43.8Z", fill: "paper" },
    { d: "M27.6 10.6L39 10.2M27.8 15.4L33.2 15.2", tone: "sub", w: 1.7 },
    spot(39.4, 17.4, 2.7, "danger"),
    spot(29.4, 22, 2.7, "danger"),
    spot(36.2, 23, 2.7, "danger"),
    { d: ring(34.6, 34.2, 6.8, 6.8, -2.2, 0.3), fill: "accent" },
    { d: "M31.2 34.4L33.8 37.2L38.2 31.4", w: 2.4 },
  ]),
  /** Prototype: a phone that only looks finished, and somebody tapping it. */
  4: draw("day-prototype", [
    {
      d: "M10 3.8L31 3.4Q33.6 3.6 33.6 6.2L34 41.6Q34 44.2 31.4 44.4L10.6 44.6Q8 44.4 8 41.8L7.6 6.4Q7.6 4 10 3.8Z",
      fill: "paper",
    },
    { d: "M11.4 9.4L30.2 9L30.4 38L11.6 38.4Z", fill: "accent2", w: 1.7 },
    { d: "M15 13L26.8 12.8L26.8 21.4L15 21.6Z", fill: "paper", w: 1.7 },
    { d: "M15.2 26.8L26.8 26.6L26.8 32.4L15.2 32.6Z", fill: "warning", w: 1.7 },
    { d: "M25.6 28.4L42 34.8L35.4 37.2L38.8 43L35 44.8L31.8 39L26.8 43.2Z", fill: "paper" },
  ]),
  /** Test: a customer, and what they say. */
  5: draw("day-test", [
    { d: "M3.6 44.2Q4.6 31.8 14.4 31.4Q24.4 31.8 25.6 44.2Z", fill: "wood" },
    { d: ring(14.4, 22.6, 7, 7.2, -2.2, 0.3), fill: "paper" },
    { d: "M11 25.4Q14.6 28.8 18 25", w: 1.8 },
    { d: `${dot(11.8, 21.4)}${dot(17, 21.2)}`, w: 2.6 },
    {
      d: "M23.4 3.8L41 3.6Q44.6 4 44.6 7.4L44.4 16.8Q44.2 20 40.8 20.2L31 20.4L24.6 25.4L25.8 20.4L23.2 20.2Q20 19.8 19.8 16.8L19.8 7.2Q20 4 23.4 3.8Z",
      fill: "accent3",
    },
    { d: "M25.4 9.4L38.8 9M25.6 14.4L34 14.2", w: 1.9 },
    { d: "M30.6 28.6L41.4 28.4L41.6 44.4L30.8 44.6Z", fill: "paper" },
    { d: "M33 32L39.2 31.8L39.2 39.4L33 39.6Z", fill: "accent2", w: 1.6 },
  ]),
} as const;

/** The two halves of a face that is of two minds. */
const HALF_LEFT = "M24 6.4Q23.2 24 24 41.6A17.8 17.6 0 0 1 24 6.4Z";
const HALF_RIGHT = "M24 6.4Q23.2 24 24 41.6A17.8 17.6 0 0 0 24 6.4Z";
const FACE = ring(24, 24, 17.8, 17.6, -2.2, 0.32);
const EYES: InkStroke = { d: `${dot(17.4, 20.4)}${dot(30.2, 20.2)}`, w: 4 };

/** How the customers took it, on a finding and in its form. */
export const SIGNAL_ART = {
  /** An empty outline: no face until somebody has judged it. */
  none: draw("signal-none", [
    {
      d: "M15 8.6Q19 6.4 23.4 6.2M28.6 6.8Q33 8 36 11M39.4 15.4Q41.6 19.4 41.8 24M41 29Q39.6 33.4 36.6 36.6M32.6 39.6Q28.4 41.8 23.8 41.8M18.8 41Q14.6 39.6 11.4 36.4M8.6 32.4Q6.6 28.4 6.4 23.8M7.2 18.8Q8.6 14.6 11 11.8",
      tone: "sub",
      w: 2.4,
    },
  ]),
  positive: draw("signal-positive", [
    { d: FACE, fill: "success", w: 2.6 },
    EYES,
    { d: "M15 27.6Q24 37.6 33.2 27.2", w: 2.8 },
  ]),
  negative: draw("signal-negative", [
    { d: FACE, fill: "danger", w: 2.6 },
    EYES,
    { d: "M15.6 34Q24 24.6 32.6 33.6", w: 2.8 },
  ]),
  mixed: draw("signal-mixed", [
    { d: "M24 6.4Q23.2 24 24 41.6", fill: "success", fillD: HALF_LEFT, w: 1.8 },
    { d: FACE, fill: "danger", fillD: HALF_RIGHT, w: 2.6 },
    EYES,
    { d: "M14.6 28Q18.6 34.4 24 30.6Q29.4 26.8 33.6 33", w: 2.8 },
  ]),
} as const;

/** What the customers said to a sprint question: four people, one of them not there yet. */
export const ANSWER_ART = {
  /** A chair nobody has sat down on. */
  none: draw("answer-none", [
    { d: "M13.2 4.6L15.6 25.6M31.8 4.2L31.6 25", tone: "sub", w: 2.6 },
    { d: "M13.6 7.6L31.8 7L31.8 15.4L14.6 16Z", fill: "paper", tone: "sub" },
    { d: "M14.6 25.8L33.4 25.2L37.6 32L12.8 32.8Z", fill: "paper", tone: "sub" },
    { d: "M13.6 32.8L12.4 44.2M37 32.2L38 43.6M31.6 32.6L31.8 38.6M18.4 33L18.2 39", tone: "sub" },
  ]),
  /** A nod. */
  yes: draw("answer-yes", [
    { d: "M8.4 44.2Q9.6 32.4 22 32Q34.6 32.4 36 44.2Z", fill: "success" },
    { d: ring(22, 18, 10.4, 10.6, -2.2, 0.3), fill: "paper" },
    { d: `${dot(18, 17.8)}${dot(26, 17.6)}`, w: 3.4 },
    { d: "M16.6 22Q22 27.8 27.6 21.6", w: 2.4 },
    { d: "M38.4 8Q42.8 15 39.6 23.8M36 20.4L39.4 24.6L43.8 21.4", w: 2.2 },
  ]),
  /** A shake of the head. */
  no: draw("answer-no", [
    { d: "M10.4 44.2Q11.6 34.6 24 34.2Q36.6 34.6 38 44.2Z", fill: "danger" },
    { d: ring(24, 21.4, 9.8, 10, -2.2, 0.3), fill: "paper" },
    { d: `${dot(20.2, 20.4)}${dot(28, 20.2)}`, w: 3.4 },
    { d: "M19 27.2Q24 22.8 29.2 26.8", w: 2.4 },
    {
      d: "M10.4 9.8Q24 1.4 37.8 9.4M10.8 4.4L9.8 10.2L15.6 10.4M37.6 4L38.4 9.8L32.6 10.2",
      w: 2.2,
    },
  ]),
  /** A shrug: nobody could tell. */
  unclear: draw("answer-unclear", [
    { d: "M12.4 44.2Q12.6 40 13.4 37.4L5.6 27.2M35.6 44.2Q35.4 40 34.6 37.4L42.4 27", w: 2.6 },
    { d: "M3.6 24.4L8.6 27M44.4 24.2L39.4 26.8", w: 2.6 },
    { d: "M12.4 44.2Q12.6 33.4 24 33Q35.4 33.4 35.6 44.2Z", fill: "warning" },
    { d: ring(24, 19.6, 9.4, 9.6, -2.2, 0.3), fill: "paper" },
    { d: `${dot(20.4, 18.6)}${dot(27.8, 18.4)}`, w: 3.4 },
    { d: "M20 24.4L28 23.6", w: 2.4 },
    { d: "M13.4 8.6L10.4 5.4M34.4 8.4L37.6 5.2M24 6.2L24 3.4", tone: "sub", w: 1.9 },
  ]),
} as const;

const STAR =
  "M31.4 20.6L34.6 27L41.8 27.8L36.6 32.8L38.2 40L31.6 36.6L25.4 40.2L26.6 33L21.4 28.2L28.4 27.2Z";

/** What the days produce, each as the thing it is. */
export const OUTPUT_ART = {
  /** Where the project wants to be: a flag to head for. */
  "long-term-goal": draw("output-goal", [
    { d: "M3.6 44.2Q13 37.6 24.6 44Z", fill: "moss" },
    { d: "M13.2 40.6L12.4 4.2", w: 3 },
    {
      d: "M12.6 6Q20 2.8 27.4 6.4Q34.4 10 43 6.6L43.2 24.2Q34.8 28 27.6 24.2Q20.4 20.4 13 24Z",
      fill: "accent",
    },
    { d: "M18.6 13.8Q23.4 12.4 28 14.8Q32.6 17.4 37.4 16.4", w: 1.8 },
  ]),
  /** Questions, written on notes. */
  "sprint-question": over("output-question", [
    { d: "M17.4 6L43.4 3.8L45 28L19 30.4Z", fill: "warning" },
    { d: "M4 13.8L32 12.2L33.6 42.6L5.4 44.2Z", fill: "warning" },
    {
      d: "M14 22.8Q14.6 18.2 18.8 18.2Q23.8 18.6 23.4 23.2Q22.8 26.2 19.8 27.8Q18.4 28.8 18.4 31.4",
      w: 2.8,
    },
    { d: dot(18.6, 36.8), w: 4 },
  ]),
  /** The one customer and moment to aim at. */
  target: draw("output-target", [
    { d: ring(21.6, 26.4, 18, 18, -2.2, 0.3), fill: "danger", w: 2.4 },
    { d: ring(21.6, 26.4, 11.6, 11.6, -1.4, 0.3), fill: "paper", fillD: disc(21.6, 26.4, 11.6) },
    { d: ring(21.6, 26.4, 5.2, 5.2, -2, 0.3), fill: "danger" },
    { d: "M22 26L41 7", w: 2.6 },
    { d: "M36.2 11.8L36.6 5.8L42.4 3.4L42.4 7L44.8 7.4L42.2 12.4Z", fill: "accent2", w: 1.9 },
  ]),
  /** A solution sketch: three panels, one under the other. */
  sketch: draw("output-sketch", [
    { d: "M8.4 3.8L39.2 4.6L38.8 44.4L7.8 43.6Z", fill: "paper" },
    { d: "M13 8L34.4 8.4L34.2 17.4L12.8 17Z", fill: "accent3", w: 1.8 },
    { d: "M12.8 19.8L34.2 20.2L34 29.2L12.6 28.8Z", fill: "accent3", w: 1.8 },
    { d: "M12.6 31.6L34 32L33.8 40.8L12.4 40.4Z", fill: "accent3", w: 1.8 },
    {
      d: "M16.6 14L20.6 10.8L24.4 14.2M28 11.4L31.2 11.4M16.4 24.6L22.4 24.6M26.4 26L26.4 23L30.6 23M16.2 36.8Q20 33.6 23 36.6Q26 39 30 35.6",
      w: 1.8,
    },
  ]),
  /** The sketch the Decider's star is on. */
  decision: draw("output-decision", [
    { d: "M5.6 4.6L35.4 3.8L36.6 41L6.8 42Z", fill: "paper" },
    {
      d: "M10.8 11L29.6 10.6M11 16.4L24 16M11.2 21.8L18.6 21.6M11.4 27.2L17 27",
      tone: "sub",
      w: 1.8,
    },
    { d: STAR, fill: "warning", w: 2.4 },
  ]),
  /** The story, frame by frame. */
  storyboard: draw("output-storyboard", [
    { d: "M3.8 7.4L44 6.6L44.4 41L4.2 41.8Z", fill: "paper" },
    { d: "M7.2 11L15 10.8L15 22L7.4 22.2Z", fill: "info", w: 1.7 },
    { d: "M20 10.8L28 10.6L28 21.8L20.2 22Z", fill: "accent3", w: 1.7 },
    { d: "M32.8 10.6L40.8 10.4L40.8 21.6L33 21.8Z", fill: "moss", w: 1.7 },
    { d: "M7.4 26.8L15.2 26.6L15.2 37.8L7.6 38Z", fill: "wood", w: 1.7 },
    { d: "M20.2 26.6L28.2 26.4L28.2 37.6L20.4 37.8Z", fill: "info", w: 1.7 },
    { d: "M33 26.4L41 26.2L41 37.4L33.2 37.6Z", fill: "accent3", w: 1.7 },
    {
      d: "M9.4 19.4L12.8 14.6M22.4 17.4L25.8 17.2M35 18.6L38.6 13.8M9.6 33.4L13 33.2M22.4 35L26 29.8M35.4 34.4L38.8 29.8",
      w: 1.7,
    },
  ]),
  /** A screen people can tap. */
  prototype: draw("output-prototype", [
    {
      d: "M14.2 3.8L33.4 3.6Q36.2 3.8 36.2 6.6L36.4 41.4Q36.4 44.2 33.6 44.4L14.6 44.6Q11.8 44.4 11.8 41.6L11.6 6.8Q11.6 4 14.2 3.8Z",
      fill: "paper",
    },
    { d: "M15.2 9.4L32.8 9.2L33 38L15.4 38.2Z", fill: "accent2", w: 1.8 },
    { d: "M18.6 13.4L29.4 13.2M18.8 17.6L25.6 17.4", w: 1.8 },
    { d: "M18.8 27.4L29.6 27.2L29.6 33.4L18.8 33.6Z", fill: "warning", w: 1.8 },
    { d: dot(24, 41.4), w: 2.8 },
  ]),
  /** The pattern in what five people did. */
  finding: draw("output-finding", [
    { d: "M31.4 32.2L43.6 43.6", w: 5 },
    { d: ring(20.6, 20.6, 16.4, 16.4, -2.2, 0.3), fill: "info", w: 2.6 },
    { d: "M11.4 31.2Q12.2 23.8 20.6 23.6Q29.2 23.8 30 31", fill: "paper", w: 2 },
    { d: ring(20.6, 16.4, 5.2, 5.4, -2.2, 0.3), fill: "paper", w: 2 },
  ]),
  note: draw("output-note", [
    { d: "M8.4 5L32 4.2L39 11.4L39.6 43.4L9.2 44.2Z", fill: "paper" },
    { d: "M32 4.2L32.2 11.8L39 11.4", w: 1.8 },
    { d: "M14 17.4L32.4 16.8M14.2 24.4L33 23.8M14.4 31.4L26.8 31", tone: "sub", w: 1.9 },
  ]),
} as const;
