import { disc, dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The quiz's question sets, kinds of question and ways of playing (DNA-SPEC §9). */
const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes,
});

/** The Scrum Guide: a thin guide lying open, a ribbon over its edge. */
export const SET_GUIDE = draw("set-guide", [
  { d: "M24 13Q15 8 5 11L4.6 37Q14 34 24 39Z", fill: "paper" },
  { d: "M24 13Q33 8 43 11L43.4 37Q34 34 24 39Z", fill: "paper" },
  { d: "M32 9.8L38.4 9.8L38.6 24L35.4 20.6L32.2 24Z", fill: "danger" },
  {
    d: "M9.4 17.4Q14 16.4 19.4 18.4M9.4 23.4Q14 22.4 19.4 24.4M9.4 29.4Q14 28.4 19.4 30.4",
    tone: "sub",
    w: 1.7,
  },
  { d: "M28.6 30.6Q33 28.6 38.6 29.4", tone: "sub", w: 1.7 },
  { d: "M4.6 41Q14 38 24 42.8Q34 38 43.4 41", w: 2.6 },
]);

/** Scrum in practice: the team's board, a card moved across it. */
export const SET_PRACTICE = draw("set-practice", [
  { d: "M4 6.4L44 5.4L44.4 38L4.6 38.8Z", fill: "paper" },
  { d: "M17.4 6.4L17.8 38M30.8 6L31.2 38", tone: "sub", w: 1.6 },
  { d: "M7.6 11.4L14.4 11.2L14.6 18L7.8 18.2Z", fill: "accent2", w: 1.8 },
  { d: "M7.8 22.4L14.6 22.2L14.8 29L8 29.2Z", fill: "accent2", w: 1.8 },
  { d: "M21 16.4L27.8 16.2L28 23L21.2 23.2Z", fill: "warning", w: 1.8 },
  { d: "M34.2 10.6L41 10.4L41.2 17.2L34.4 17.4Z", fill: "success", w: 1.8 },
  { d: "M23 28.4Q29.6 33.6 36.4 24.8M31.8 25.2L36.8 23.8L37.4 29", w: 2.2 },
  { d: "M12 39L9.4 44.6M36.6 38.6L39.4 44.4", w: 2.6 },
]);

/** Product ownership: one flag standing on an ordered pile. */
export const SET_OWNERSHIP = draw("set-ownership", [
  { d: "M8 37.4L40 36.6L40.4 43.4L8.4 44Z", fill: "paper" },
  { d: "M10.6 30.4L37.4 29.8L37.8 36.4L11 37Z", fill: "accent2" },
  { d: "M13.4 23.6L34.6 23L35 29.6L13.8 30.2Z", fill: "accent" },
  { d: "M23.6 23L23 3.8", w: 2.6 },
  { d: "M23.2 5Q30 2 39.4 6.4L35.4 11L39.6 16.2Q30.6 13 23.6 16Z", fill: "danger" },
]);

/** Flow and forecasting: the line so far, and the spread of where it may go. */
export const SET_FLOW = draw("set-flow", [
  { d: "M27 25.4L43 6.4L43.4 24.8Z", fill: "accent2", w: 1.2, tone: "sub" },
  { d: "M6 5L6.4 42.4L44 41.6", w: 2.6 },
  { d: "M9.4 37L15 33.4L20.6 32.6L27 25.4", w: 3 },
  { d: "M27 25.4L31.4 20.2M34.6 16.4L38.6 11.6M41.4 8.4L43 6.4", w: 2 },
  { d: "M27 25.4L33.2 25.2M37 25.2L43.4 24.8", w: 2 },
  { d: disc(27, 25.4, 3), fill: "warning" },
]);

/** Scrum patterns: two pieces that fit. */
export const SET_PATTERNS = draw("set-patterns", [
  {
    d: "M4.6 14L22 13.4L22.2 20.4Q28.4 17.2 29.2 23.6Q29 30.4 22.4 27.4L22.6 35.8L5 36.4Z",
    fill: "accent2",
  },
  {
    d: "M31 10L43.6 9.6L44 32L31.6 32.6L31.4 24.2Q37.8 26.8 37.8 20.4Q37 14 31.2 17Z",
    fill: "warning",
  },
  { d: "M9.4 20L15.4 19.8M9.6 30.4L17 30.2", tone: "sub", w: 1.7 },
]);

/** A quiz of one's own: a sheet with a question and its rings to fill. */
export const SET_OWN = draw("set-own", [
  { d: "M9 6.4L39 5.4L40 43L9.8 43.8Z", fill: "paper" },
  { d: "M18.4 3.8L29.6 3.4L30 9.6L18.8 10Z", fill: "accent" },
  { d: "M20.4 17.4Q20.8 13.4 24.6 13.6Q28.8 14 28.2 17.8Q27.6 20.2 24.8 21.6L24.6 24", w: 2.8 },
  { d: dot(24.4, 28), w: 3.4 },
  { d: ring(16.4, 36, 2.8), fill: "success", fillD: disc(16.4, 36, 2.8), w: 1.9 },
  { d: ring(28, 35.6, 2.8), w: 1.9 },
  { d: "M20.8 36.2L23.8 36M32.4 35.8L35.6 35.6", tone: "sub", w: 1.8 },
]);

/** The same sheet with a pencil on it: some of its questions still wait for a check. */
export const SET_OWN_CHECK = draw("set-own-check", [
  ...SET_OWN.strokes.slice(0, 4),
  { d: "M14.6 35.8L22 35.4", tone: "sub", w: 1.8 },
  { d: "M25.4 40.4L27.4 33.4L40 20.4L45 25.4L32.4 38.4Z", fill: "warning" },
  { d: "M36.6 24L41.6 29M27.4 33.4L32.4 38.4", w: 1.8 },
]);

/** One right answer: three rings, one filled in. */
export const KIND_SINGLE = draw("kind-single", [
  { d: ring(10, 10, 5), w: 2 },
  { d: ring(10, 24.4, 5.4), fill: "success", fillD: disc(10, 24.4, 5.4), w: 2.4 },
  { d: disc(10, 24.4, 1.4), fill: "ink", w: 1.8 },
  { d: ring(10, 38.6, 5), w: 2 },
  { d: "M20.6 10.4L41 9.6M20.6 38.8L36.4 38.2", tone: "sub", w: 2.4 },
  { d: "M20.6 24.8Q32 23.4 43 24", w: 3.2 },
]);

/** Several right answers: three boxes, two ticked. */
export const KIND_MULTI = draw("kind-multi", [
  { d: "M5 5.4L14.6 5L15 14.8L5.4 15.2Z", fill: "success", w: 2 },
  { d: "M5 19.6L14.6 19.2L15 29L5.4 29.4Z", w: 2 },
  { d: "M5 33.8L14.6 33.4L15 43.2L5.4 43.6Z", fill: "success", w: 2 },
  { d: "M7.4 9.8L10 12.8L17 3.6M7.4 38.2L10 41.2L17 32", w: 2.8 },
  { d: "M22 10.4Q32 9 42.6 9.6M22 38.8Q32 37.4 41 38", w: 3.2 },
  { d: "M22 24.6L37.4 24", tone: "sub", w: 2.4 },
]);

/** True or false: two cards, a tick and a cross. */
export const KIND_TRUEFALSE = draw("kind-truefalse", [
  { d: "M4 11.4L21 7.6L25.4 32L8.6 35.6Z", fill: "success" },
  { d: "M26.4 13.8L43.8 16L40.8 41L23.6 38.8Z", fill: "danger" },
  { d: "M10 22.4L14 26.6L19.4 14.6", w: 3 },
  { d: "M29.4 22.2L38 32.6M38.8 23L28.6 31.8", w: 3 },
]);

/** Put in order: a list whose last line is being carried to the top. */
export const KIND_ORDER = draw("kind-order", [
  { d: "M5 6L30 5.2L30.4 14.4L5.4 15.2Z", fill: "accent2" },
  { d: "M5 19.6L30 18.8L30.4 28L5.4 28.8Z", fill: "accent" },
  { d: "M5 33.2L30 32.4L30.4 41.6L5.4 42.4Z", fill: "warning" },
  { d: "M10 10.4L16.4 10.2", w: 2.6 },
  { d: "M10 24L20 23.6", w: 2.6 },
  { d: "M10 37.6L24.6 37", w: 2.6 },
  { d: "M34 37.4Q44.4 34 43 22.6Q42 12.6 35 10.2M39.4 7L34 9.8L37.4 15", w: 2.6 },
]);

/** A poll: columns of picks, none of them right. */
export const KIND_POLL = draw("kind-poll", [
  { d: "M8 26L16.6 25.6L16.8 41.6L8 41.8Z", fill: "accent2" },
  { d: "M20 7.4L28.6 7L28.8 41.4L20 41.6Z", fill: "warning" },
  { d: "M32 17.4L40.6 17L40.8 41.2L32 41.4Z", fill: "accent" },
  { d: "M4 42.4L44.4 41.4", w: 2.8 },
]);

/** Everyone on their own device: phones round a screen, a pick lit on each. */
export const WAY_PHONES = draw("way-phones", [
  { d: "M9 4.6L39 3.8L39.4 22L9.4 22.8Z", fill: "paper" },
  { d: "M14 9.6L27 9.2M14 14.4L33.4 13.8", tone: "sub", w: 1.8 },
  { d: "M3.6 25.4L13 24.8L14 43.4L4.6 44Z", fill: "accent2" },
  { d: "M19 27.4L28.6 27.2L28.8 45L19.2 45Z", fill: "warning" },
  { d: "M35 24.8L44.4 25.4L43.4 44L34 43.4Z", fill: "success" },
  { d: disc(8.8, 33.6, 1.9), fill: "ink", w: 1.4 },
  { d: disc(23.9, 35, 1.9), fill: "ink", w: 1.4 },
  { d: disc(39.2, 33.6, 1.9), fill: "ink", w: 1.4 },
]);

/** One screen for everybody: a question on the wall, the group in front of it. */
export const WAY_SCREEN = draw("way-screen", [
  { d: "M5 5L43 4L43.4 28L5.4 28.8Z", fill: "paper" },
  { d: "M20.4 11.6Q20.8 8.2 24.4 8.4Q28.2 8.8 27.6 12.2Q27 14.4 24.6 15.6L24.4 17.8", w: 2.6 },
  { d: dot(24.2, 21.6), w: 3.2 },
  { d: "M4 45Q4.6 37.4 11 37.2Q17.4 37.4 18 45Z", fill: "accent2" },
  { d: "M30 45Q30.6 37.4 37 37.2Q43.4 37.4 44 45Z", fill: "success" },
  { d: "M16.4 45Q17 36.6 24 36.4Q31 36.6 31.6 45Z", fill: "warning" },
  { d: ring(11, 32.4, 4.4), fill: "accent2", fillD: disc(11, 32.4, 4.4) },
  { d: ring(37, 32.4, 4.4), fill: "success", fillD: disc(37, 32.4, 4.4) },
  { d: ring(24, 31.4, 4.8), fill: "warning", fillD: disc(24, 31.4, 4.8) },
]);
