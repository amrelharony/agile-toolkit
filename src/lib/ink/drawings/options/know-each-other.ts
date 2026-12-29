import { disc, dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** Know Each Other's four parts, its choices and what a user manual asks about (DNA-SPEC §9). */
const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes,
});

/** User manual: a stapled booklet with its owner on the cover. */
export const PART_MANUAL = draw("part-manual", [
  { d: "M13 8.4L42 7.4L42.6 43L13.4 43.8Z", fill: "paper" },
  { d: "M6.4 5.4L36 4.4L36.6 40L7 40.8Z", fill: "accent2" },
  { d: ring(23, 16.4, 4.8), fill: "paper", fillD: disc(23, 16.4, 4.8), w: 2 },
  { d: "M14.6 30.6Q15.4 23.4 23 23.2Q30.6 23.4 31.4 30.2Z", fill: "paper", w: 2 },
  { d: "M10.4 11.4L10.6 16.6M11 29.4L11.2 34.6", w: 2.4 },
  { d: "M16.4 35.6L30.4 35", tone: "sub", w: 1.8 },
]);

/** Personal map: somebody in the middle, and what grows round them. */
export const PART_MAP = draw("part-map", [
  {
    d: "M20 19Q17 11 11 9.4M29 19.4Q31 11.4 38 9.8M30.6 27Q36 31 40 37M18 27.4Q12 31 9.4 37.4",
    w: 2.6,
  },
  { d: ring(24, 23.4, 8.4, 7), fill: "warning", fillD: disc(24, 23.4, 8.4, 7) },
  { d: ring(9.4, 9, 5), fill: "accent2", fillD: disc(9.4, 9, 5), w: 2 },
  { d: ring(39, 9.4, 5), fill: "success", fillD: disc(39, 9.4, 5), w: 2 },
  { d: ring(40, 38.4, 5), fill: "danger", fillD: disc(40, 38.4, 5), w: 2 },
  { d: ring(9, 39, 5), fill: "accent", fillD: disc(9, 39, 5), w: 2 },
]);

/** Johari: a window of four panes, one lit, one with its blind down. */
export const PART_WINDOW = draw("part-window", [
  { d: "M7.4 5L40.6 4.4L41 38.6L7.8 39Z", fill: "paper" },
  { d: "M7.4 5L24 4.7L24.2 21.8L7.6 22Z", fill: "warning", w: 0.8 },
  { d: "M24 4.7L40.6 4.4L40.8 21.6L24.2 21.8Z", fill: "accent2", w: 0.8 },
  { d: "M27 9.4L38 9.2M27 13.4L38 13.2M27 17.4L38 17.2", w: 1.7 },
  { d: "M24 5L24.4 38.4M8 22L40.6 21.4", w: 2.6 },
  { d: "M27.4 35L37.4 25.4M31.4 36L38.4 29.4M27.4 29.4L31.6 25.4", tone: "sub", w: 1.6 },
  { d: "M4 39.6L44.4 39L44.6 43.6L4.2 44.2Z", fill: "wood" },
]);

/** Game facts: a card face down with whose it is still to guess. */
export const PART_FACT = draw("part-fact", [
  { d: "M17 5.6L40.4 9L35.6 43.4L12.4 40Z", fill: "danger" },
  { d: "M7.4 8.6L31 5.6L35.6 39.6L12 42.8Z", fill: "paper" },
  { d: "M16 17.6Q15.8 12.6 20.6 12.2Q26 12.4 25.6 17.2Q25 20.4 21.6 22.2L22 26.4", w: 3 },
  { d: dot(22.6, 32.6), w: 3.8 },
]);

/** Pass the phone: it goes from one to the next. */
export const COLLECT_PASS = draw("collect-pass", [
  { d: "M3.6 44Q4 33 11.4 32.8Q18.6 33 19 44Z", fill: "danger" },
  { d: ring(11.2, 26.4, 5.4), fill: "danger", fillD: disc(11.2, 26.4, 5.4) },
  { d: "M29 44Q29.4 33 36.8 32.8Q44 33 44.4 44Z", fill: "accent" },
  { d: ring(36.8, 26.4, 5.4), fill: "accent", fillD: disc(36.8, 26.4, 5.4) },
  { d: "M19.4 13L28.6 12.6L29 29.4L19.8 29.8Z", fill: "accent2" },
  { d: "M23 26L25.6 25.9", w: 2 },
  { d: "M8.6 16Q22 0.8 38.4 13.4M39 6.6L39 14L31.6 14", w: 2.6 },
]);

/** Counts from paper: the slips people ticked, and the count kept beside them. */
export const COLLECT_PAPER = draw("collect-paper", [
  { d: "M20 4.4L43 6.6L40.4 33.4L17.4 31.2Z", fill: "accent2" },
  { d: "M5 10.4L30.4 8.6L32.8 42.4L7.4 44.2Z", fill: "paper" },
  { d: "M12.4 17.4L13.2 28M17.4 17L18.2 27.6M22.4 16.6L23.2 27.4", w: 2.6 },
  { d: "M9.6 27.4Q18 22.6 27 17.4", w: 2.6 },
  { d: "M12.8 35.4L15.4 38L20.4 32.6", tone: "success", w: 2.8 },
  { d: "M23 36.6L28 36.2", tone: "sub", w: 1.8 },
]);

/** One fact each: somebody with one card. */
export const FACTS_ONE = draw("facts-one", [
  { d: "M3.6 44Q4.2 31.4 13 31.2Q21.8 31.4 22.4 44Z", fill: "accent2" },
  { d: ring(12.8, 23.4, 6.4), fill: "accent2", fillD: disc(12.8, 23.4, 6.4) },
  { d: "M26 9.4L41.4 8.4L42.8 32.4L27.4 33.4Z", fill: "warning" },
  { d: "M31 17Q31 14 34 14Q37.2 14.2 36.8 17Q36.4 18.8 34.4 19.8L34.5 22", w: 2.5 },
  { d: dot(34.8, 26.6), w: 3 },
]);

/** Every fact: the same person with all of theirs. */
export const FACTS_ALL = draw("facts-all", [
  { d: "M3.6 44Q4.2 31.4 13 31.2Q21.8 31.4 22.4 44Z", fill: "accent2" },
  { d: ring(12.8, 23.4, 6.4), fill: "accent2", fillD: disc(12.8, 23.4, 6.4) },
  { d: "M16.6 9.6L28 4.4L37.6 26L26 31.2Z", fill: "success" },
  { d: "M35.4 7L45.6 11.6L37.4 33.4L27 29Z", fill: "danger" },
  { d: "M24 11.6L38 10.8L39.2 33.6L25.2 34.4Z", fill: "paper" },
  { d: "M24 11.6L38 10.8L39.2 33.6L25.2 34.4Z", fill: "warning", w: 1 },
  { d: "M28.4 19Q28.2 16 31 15.8Q34.2 15.8 34 18.8Q33.6 20.6 31.6 21.8L31.8 24", w: 2.4 },
  { d: dot(32, 28.4), w: 3 },
]);

/** Best ways to reach me: a letter, and a word in the chat. */
const REACH = draw("manual-reach", [
  { d: "M4 20.4L32 19L33 41L5 42Z", fill: "paper" },
  { d: "M4.6 21Q12 28 19 33Q25 27 32 19.6", w: 2.4 },
  { d: "M21.6 5L43.6 4.4L44 20.4L36 20.8L34.6 27L29.4 21L22 21.2Z", fill: "accent2" },
  { d: dot(28, 13) + dot(33, 12.8) + dot(38, 12.6), w: 3.4 },
]);

/** When I do my best work: the desk set up, something hot beside it. */
const BEST_WORK = draw("manual-best-work", [
  { d: "M7 12L32 11L32.6 30L7.6 30.8Z", fill: "accent2" },
  { d: "M3.6 31L36 30L38 36L4 36.8Z", fill: "paper" },
  { d: "M12 18.4L20.4 18M12.2 23.4L25 22.8", tone: "sub", w: 1.9 },
  { d: "M33 25.4L43 25L42 36.4L34.4 36.6Z", fill: "warning" },
  { d: "M43 27.4Q47 28.6 42.6 33", w: 2 },
  { d: "M36.4 21Q34.6 18 36.8 15.4M40.4 20.6Q38.8 17.8 40.8 15", tone: "sub", w: 1.7 },
  { d: "M3 42.4Q24 40.8 45 41.8", w: 2.6 },
]);

/** How I like feedback: a sheet of work with somebody's words beside it. */
const FEEDBACK = draw("manual-feedback", [
  { d: "M4.6 6L30 5L31 42.6L5.6 43.4Z", fill: "paper" },
  { d: "M10 13.4L24.4 12.6M10.4 20.4L18 20M10.8 34.4L23 33.8", tone: "sub", w: 1.9 },
  { d: "M10.6 28Q14 25.8 17 27.8Q20 29.4 23 27", tone: "danger", w: 2.6 },
  { d: "M22.4 15.4L44 14.4L44.6 30.4L33 31L27.6 36.8L27.4 31.2L23 31.4Z", fill: "success" },
  { d: "M28.4 22.8L31.8 26.2L38.6 19", w: 2.8 },
]);

/** What I need from the team: a battery on the charger. */
const NEED = draw("manual-need", [
  { d: "M14 9L34 8.4L34.6 43.4L14.6 44Z", fill: "paper" },
  { d: "M19.6 4.6L28.4 4.4L28.6 8.8L19.8 9Z", fill: "ink", w: 1.8 },
  { d: "M14.3 23.4L34.3 22.8L34.6 43.4L14.6 44Z", fill: "success" },
  { d: "M26.6 13L19.6 27L24.4 26.8L21.8 38.4L30 23.4L25 23.6Z", fill: "warning", w: 2 },
  {
    d: "M4.4 19.4L8.4 19.2M4 27.6L8 27.6M40 18.8L44 18.6M40.4 27.2L44.4 27.2",
    tone: "sub",
    w: 1.9,
  },
]);

/** What slows me down: a snail. */
const SLOWS = draw("manual-slows", [
  {
    d: "M4 40Q4.6 35 11 35.4L32 34.6Q35.4 33.4 36 26.4Q37 21 41.4 22Q45.4 23.6 44 30Q42.4 40.4 33 40.6Z",
    fill: "moss",
  },
  { d: ring(20.4, 23, 14, 13.4), fill: "wood", fillD: disc(20.4, 23, 14, 13.4) },
  {
    d: "M20.8 23.6Q22.6 20.6 24.6 23Q25.8 27 20.8 27.8Q14.6 27.4 15 21.6Q16.4 15.6 22.6 16.4Q29.4 18 28.6 26",
    w: 2.4,
  },
  { d: "M39.4 22Q38.6 17.6 36.8 15.4M42.6 22.4Q43.4 18 44.6 16.2", w: 2 },
  { d: "M3.4 44.4Q22 43 45 44", tone: "sub", w: 1.6 },
]);

/** When I'm stuck: somebody far inside a maze. */
const STUCK = draw("manual-stuck", [
  {
    d: "M14.4 43.4L43.4 43L43 4.6L5 5.4L5.4 34.6L34.2 34.2L33.8 13.8L14.4 14.2L14.6 24.8",
    fill: "paper",
    fillD: "M5 5.4L43 4.6L43.4 43L5.6 43.6Z",
    w: 3,
  },
  { d: disc(24.2, 24.4, 3.6), fill: "danger", w: 2.2 },
]);

/** Happy to help with: a lifebelt. */
const HELP = draw("manual-help", [
  { d: disc(24, 24, 19.4), fill: "paper", w: 1 },
  {
    d: "M17.4 5.8Q24 3.4 30.6 5.8L27.4 15.6Q24 14.4 20.6 15.6ZM42.2 17.4Q44.6 24 42.2 30.6L32.4 27.4Q33.6 24 32.4 20.6ZM30.6 42.2Q24 44.6 17.4 42.2L20.6 32.4Q24 33.6 27.4 32.4ZM5.8 30.6Q3.4 24 5.8 17.4L15.6 20.6Q14.4 24 15.6 27.4Z",
    fill: "danger",
    w: 1.8,
  },
  { d: ring(24, 24, 19.6), w: 2.6 },
  { d: ring(24, 24, 8.8, 8.8, -1.4), fill: "paper", fillD: disc(24, 24, 8.8), w: 2.4 },
]);

/** Good to know about me: the badge people read first. */
const GOOD_TO_KNOW = draw("manual-good-to-know", [
  {
    d: "M17.4 3L22 13.6L26.6 13.4L31 3",
    fill: "danger",
    fillD: "M17.4 3L22 13.6L26.6 13.4L31 3L27.6 3L24.3 11L21 3Z",
    w: 2,
  },
  { d: "M21 12.6L27.4 12.4L27.6 18.4L21.2 18.6Z", fill: "accent", w: 1.9 },
  { d: "M7.4 17.6L40.4 16.4L41.4 43L8.4 44Z", fill: "paper" },
  { d: "M7.6 18L40.4 16.8L40.6 24.4L7.9 25.6Z", fill: "warning", w: 1.8 },
  { d: ring(16.6, 34.4, 4.8), fill: "accent2", fillD: disc(16.6, 34.4, 4.8), w: 2 },
  { d: "M25.4 31.4L36.4 31M25.6 37L33 36.8", w: 2.6 },
]);

/** A prompt the team wrote itself: a slip with a question on it. */
const OWN_PROMPT = draw("manual-own", [
  { d: "M7 9L40.4 7.4L41.6 40L8.4 41.6Z", fill: "paper" },
  { d: "M17 3.8L31.4 3.2L31.8 11L17.4 11.6Z", fill: "accent2", w: 1.8 },
  { d: "M19.4 21.4Q19.4 16.4 24.4 16.2Q30 16.6 29.2 21.2Q28.4 24.4 24.8 26L25 29.4", w: 3 },
  { d: dot(25.2, 35), w: 3.6 },
]);

/** The starter prompts of a user manual, by their id; any other prompt is the team's own. */
export const MANUAL_ART: Readonly<Record<string, InkDrawing>> = {
  "reach-me": REACH,
  "best-work": BEST_WORK,
  feedback: FEEDBACK,
  need: NEED,
  slows: SLOWS,
  stuck: STUCK,
  "help-with": HELP,
  "good-to-know": GOOD_TO_KNOW,
};

export const manualArt = (promptId: string): InkDrawing =>
  Object.prototype.hasOwnProperty.call(MANUAL_ART, promptId) ? MANUAL_ART[promptId] : OWN_PROMPT;

export { OWN_PROMPT };
