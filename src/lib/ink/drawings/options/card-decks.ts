import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** What each deck is about: on its box, and in the corners of its cards. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Retro prompts: the road behind, in the mirror. */
export const REAR_MIRROR = draw("rear-mirror", [
  { d: "M24.4 13L25.8 4.4", w: 3.6 },
  {
    d: "M9 13.4Q24 10.4 39.4 13.2Q44.6 14.2 44.4 20.6L43.4 31.6Q42.6 37 37.6 37.8Q24 40.4 10.4 38Q5.4 37.2 4.8 31.6L3.9 20.8Q3.8 14.4 9 13.4Z",
    fill: "info",
  },
  { d: "M21.4 22.6L27 22.6L34.8 38.2L13.6 38.4Z", fill: "paper", w: 2 },
  { d: "M5.4 23Q14 20.6 21.4 22.6M27 22.6Q36 20.2 43.2 22.6", w: 2 },
  { d: "M24.2 26.4L24.2 28.8M24.2 32.6L24.2 35.6", w: 2 },
]);

/** Coaching questions: a question that grows. */
export const SPROUT = draw("question-sprout", [
  { d: "M31.8 14.2Q34.4 4.4 44.4 5.6Q44.6 16.4 32.8 18Z", fill: "moss", w: 2 },
  { d: "M23.6 30.8Q15.6 24.8 9.6 29.6Q14 37 23.6 34Z", fill: "moss", w: 2 },
  {
    d: "M12.4 16.4Q12.4 5.6 22.8 5.4Q33.4 5.8 33 15Q32.4 21.2 26.4 23.6Q23.6 25.2 23.6 34",
    tone: "accent",
    w: 5,
  },
  { d: dot(23.6, 41.4), tone: "accent", w: 6.4 },
]);

/** Tell us about…: stories round the fire. */
export const CAMPFIRE = draw("campfire", [
  { d: "M7.4 43L40.6 35.6M40.8 43L7.6 35.4", tone: "wood", w: 5 },
  {
    d: "M24.4 36.4Q11.4 35.8 11.6 24.4Q12.4 17.4 17.8 13.4Q18 17.6 21 19Q20.4 9.2 27.4 3.6Q27.6 11.4 33.2 16.4Q37.6 21.4 36.4 27.2Q34.6 35.8 24.4 36.4Z",
    fill: "danger",
  },
  {
    d: "M24.2 36Q17 34.6 18 28.2Q19.6 24 24.2 21.2Q24.8 25 28.6 27.4Q31.4 32.4 27.8 35.4Z",
    fill: "warning",
    w: 2,
  },
]);

/** Story splitting: a log with the axe already in it. */
export const SPLIT_LOG = draw("split-log", [
  { d: "M8.6 24.6L8.8 40.4Q21 47 33.6 40.2L33.4 24.4Z", fill: "wood" },
  { d: ring(21, 24.4, 12.6, 5, -2.3, 0.3), fill: "paper" },
  { d: "M21 25.4L19.4 32.4L22.2 36.4L21 41", w: 2.2 },
  { d: "M28 11.6L43 3.6", tone: "wood", w: 4.4 },
  { d: "M25.4 7.6L32.2 15L28 27.4Q14.8 25.6 10.4 12.6Z", fill: "info" },
]);

/** Check-in: the door stands open, come in. */
export const DOOR_IN = draw("door-in", [
  { d: "M19 43.8L19.2 4.4L43.4 4.2L43.8 43.4Z", fill: "warning" },
  { d: "M43.4 4.2L31.6 8.6L31.8 45L43.8 43.4Z", fill: "accent" },
  { d: dot(35, 27), w: 4 },
  { d: "M3.8 25L21.4 24.8M15.4 18.6L22 24.8L15.6 31", w: 3 },
]);

/** Check-out: the door shuts behind you. */
export const DOOR_OUT = draw("door-out", [
  { d: "M4.4 43.8L4.6 4.4L27.6 4.2L28 43.6Z", fill: "accent2" },
  { d: "M9.4 9.6L22.8 9.4L22.8 20L9.4 20.2ZM9.4 27.4L20 27.4M9.4 33.6L22.8 33.4", w: 1.8 },
  { d: dot(23.4, 25.4), w: 4 },
  { d: "M31.8 25L43.6 24.8M37.6 18.6L44.2 24.8L37.8 31", w: 3 },
]);

/** The team's own: a card still to be written. */
export const OWN_CARD = draw("own-card", [
  { d: "M5.4 5.8Q17 3.8 30.6 4.8L31.8 41.8Q18 44 6.8 42.8Z", fill: "paper" },
  { d: "M11 13.4L24.8 12.8M11.4 20L20.4 19.6", tone: "sub", w: 2 },
  { d: "M38.2 10.4L44.4 16L25.6 37L18.6 39.4L20.4 31.8Z", fill: "warning" },
  { d: "M34 15.4L40 20.8", w: 2 },
]);

/** The star somebody gave a card. */
export const GOLD_STAR = draw("gold-star", [
  {
    d: "M24 4L30 17.2L44.4 18.8L33.6 28.4L36.8 43L24.2 35.4L11.4 43.2L14.4 28.6L3.8 19L18 17.4Z",
    fill: "warning",
  },
]);
