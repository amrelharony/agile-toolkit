/** The four counts over the registry: every prompt, and the three places one can be in. */

import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** A pile of cards, the top one with a cursor waiting on it. */
export const ALL_PROMPTS = draw("prompts-all", [
  { d: "M16.4 4.6L43.4 9L39.4 33.6L12.6 29.4Z", fill: "wood" },
  { d: "M10.4 9L37.8 9.6L37.4 36L10 35.4Z", fill: "accent2" },
  { d: "M4.6 16.4L32.6 13.8L35 41L7 43.6Z", fill: "paper" },
  { d: "M12.4 24.4L18 28.2L13.6 33.6", tone: "accent", w: 3 },
  { d: "M21.4 34.4L28.4 33.8", w: 2.8 },
]);

/** A rocket on its way. */
export const LAUNCHED = draw("prompts-launched", [
  { d: "M19.6 33.6Q19.8 40.4 24 44.8Q28.4 40.4 28.6 33.4Z", fill: "warning" },
  { d: "M16 20.4Q8.4 25 9.6 35.6L17 30.4Z", fill: "danger" },
  { d: "M32 20.2Q39.6 25 38.6 35.4L31.2 30.2Z", fill: "danger" },
  { d: "M24 3.4Q34 13.6 31.4 33.2Q24 34.4 16.8 33.4Q14 13.8 24 3.4Z", fill: "paper" },
  { d: ring(24, 18.6, 4, 4, -2, 0.3), fill: "info" },
  { d: "M18.8 11.4Q24 13.2 29.2 11.2", w: 2 },
  { d: "M7 10.6V16M4.4 13.4H9.6M40.6 8V12.4M38.4 10.2H42.8", tone: "sub", w: 1.8 },
]);

/** A page still being written. */
export const DRAFTS = draw("prompts-drafts", [
  { d: "M6.6 6.4L31 5L36.6 11L37.4 42.4L8 43.4Z", fill: "paper" },
  { d: "M30.8 5.2L31.2 11.4L36.4 11.2", w: 2 },
  { d: "M13 16.6L27.4 16M13.2 24L23.6 23.6M13.4 31.4L18.8 31.2", tone: "sub", w: 2.2 },
  { d: "M39.4 16.4L44.4 21L29.4 37.4L22.4 40L24.4 32.8Z", fill: "warning" },
  { d: "M24.6 33.2L28.8 37.2M36.2 20L41 24.4", w: 1.9 },
]);

/** Put away in a box, with its lid on. */
export const RETIRED = draw("prompts-retired", [
  { d: "M13.4 15L12.2 5.4L33.6 3.8L35 14.4Z", fill: "paper" },
  { d: "M18 9.4L28.6 8.6", tone: "sub", w: 2 },
  { d: "M7.6 21L40.8 20.4L39.6 42.4L9 43Z", fill: "wood" },
  { d: "M4.4 13.6L43.2 12.8L43.8 21.6L4.8 22.4Z", fill: "wood" },
  { d: "M18.6 28.4L30 28L29.8 33L19 33.2Z", fill: "paper", w: 2 },
]);
