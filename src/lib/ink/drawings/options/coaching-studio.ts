import type { CoachingAgreementStatus, CoachModel } from "@/lib/stores/workspace-types";
import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { person, star } from "../people";
import { FLAG_PLANTED } from "./signs";

/**
 * Coaching Studio: the three ways of coaching, a picture for each of their
 * steps, who a session is about, and the agreement from draft to filed away.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const BALLOON =
  "M9 5Q24 3 39.4 4.8Q44.2 6 44 11.4L43.4 27Q42.6 31.4 37.8 31.8L22.6 32.4L11.4 43.6L13 32.4L9.4 32.2Q5 31.4 4.6 26.8L4 11.2Q4.4 6 9 5Z";

/** GROW: a way up to a flag. */
const HILL = draw("coaching-grow", [
  { d: "M3 43.8L20.8 15.4Q23.8 11.6 27 15.2L45 43.4Z", fill: "moss" },
  {
    d: "M17.4 43.2Q31.6 40.4 28.4 35.8Q18.8 31.8 20.6 28.4Q27.8 25.4 24.2 17",
    tone: "paper",
    w: 3.4,
  },
  { d: "M24 14L23.8 3.6", w: 2.6 },
  { d: "M24 4.2L36.2 7.4L24.2 11.2Z", fill: "danger" },
]);

/** OSKAR: a ladder with today's rung painted. */
export const LADDER = draw("coaching-oskar", [
  { d: "M14.8 39.4L33.4 39M15 31.8L33.4 31.4M15.4 14.4L32.6 14M15.6 7.6L32.4 7.2", w: 2.8 },
  { d: "M14.6 20L33 19.6L33.2 26L14.8 26.4Z", fill: "warning", w: 2.4 },
  { d: "M14 44.6L15.2 3.4M34.2 44.4L32.8 3.4", w: 3.4 },
  { d: "M38.4 23L45 18.4L45.2 27.4Z", fill: "danger", w: 2 },
]);

/** Clean Language: their words, between quote marks. */
const QUOTED = draw("coaching-clean", [
  { d: BALLOON, fill: "accent2" },
  { d: `${dot(17.2, 21)}${dot(29.6, 20.8)}`, w: 7 },
  { d: "M14.4 20.4Q14 14.4 19.6 11.8M26.8 20.2Q26.4 14.2 32 11.6", w: 2.6 },
]);

export const MODEL_ART: Record<CoachModel, InkDrawing> = {
  grow: HILL,
  oskar: LADDER,
  clean: QUOTED,
};

/** Where things are: a map, and "you are here". */
const HERE = draw("coaching-reality", [
  {
    d: "M4 17.4L16.6 12.6L31.4 17.2L44 12.2L44.2 39.4L31.6 44.2L16.8 39.8L4.2 44.4Z",
    fill: "paper",
  },
  { d: "M16.6 12.6L16.8 39.8M31.4 17.2L31.6 44.2", tone: "sub", w: 1.8 },
  {
    d: "M24.2 34.6Q14.2 22.8 14.6 14.6Q15.8 4.6 24.2 4.4Q32.8 4.6 33.8 14.6Q34 22.8 24.2 34.6Z",
    fill: "danger",
  },
  { d: ring(24.2, 14.8, 4, 3.9, -2, 0.3), fill: "paper", w: 2.2 },
]);

const SIGNPOST = draw("coaching-options", [
  { d: "M23.6 44.4L24 3.8", w: 3.4 },
  { d: "M20.4 6L36.6 5.6L42.6 10.8L36.8 15.8L20.2 16.2Z", fill: "warning", w: 2.2 },
  { d: "M28 17.8L11.4 18.2L5.4 23.2L11.6 28.2L28.2 27.8Z", fill: "accent", w: 2.2 },
  { d: "M20.4 29.4L34.8 29L40.6 33.8L35 38.6L20.2 39Z", fill: "accent3", w: 2.2 },
  { d: "M15 44.6L33 44.2", w: 2.6 },
]);

const STEPPING_OFF = draw("coaching-will", [
  { d: "M4.4 17.4H9.8M3.2 25.4H8.6M5 33.4H9.6", tone: "sub", w: 2.4 },
  {
    d: "M14.6 5.4Q21 6.4 28 5Q27.4 13 28.6 19.4Q31.2 25.4 38.6 26.6Q44.6 28 44.4 35L14.4 35.6Q13.2 30 14.8 23.8Q15.6 14 14.6 5.4Z",
    fill: "warning",
  },
  {
    d: "M14.2 35.6L44.6 35Q45 39.4 43.4 41.4H27.6L26.4 38.8L24.8 41.6H14.6Q13.4 38.8 14.2 35.6Z",
    fill: "wood",
    w: 2.4,
  },
  { d: "M22.8 13.6L28 12.6M23.4 19.2L28.6 18.2M27.4 25L31.6 22.6", w: 2.2 },
]);

/** The day they want, as if it were here. */
const FRAMED_DAY = draw("coaching-outcome", [
  { d: "M3.8 7.4L43.8 6.6L44.2 41.4L4 42.2Z", fill: "wood" },
  { d: "M10 13.2L37.8 12.6L38 35.6L10.2 36.2Z", fill: "info", w: 2.2 },
  { d: "M10.2 36.2L10.2 31Q17 22.8 24 30.4Q30.6 26 38 31.6L38 35.6Z", fill: "moss", w: 2.2 },
  { d: ring(29.6, 20.2, 4.2, 4.1, -2, 0.3), fill: "warning", w: 2.2 },
]);

const TOOLBOX = draw("coaching-know-how", [
  { d: "M17 18L17.4 10.4L30.8 10.2L31 17.8", w: 3 },
  { d: "M4.4 18.4L43.6 17.6L44 40.4L4.8 41.2Z", fill: "danger" },
  { d: "M4.6 27.4L43.8 26.8", w: 2.2 },
  { d: "M20.4 23.8L27.8 23.6L28 31L20.6 31.2Z", fill: "warning", w: 2 },
]);

const ROSETTE = draw("coaching-affirm", [
  {
    d: "M15.6 28L10.4 44.2L17.8 41L22 45L24.8 32.4M32.2 27.8L37.8 43.8L30.6 40.8L26.4 45L23.6 32.4",
    fill: "accent2",
    w: 2.2,
  },
  { d: ring(24, 18.6, 15.2, 15, -2.2, 0.24), fill: "warning" },
  { d: star(24, 18.8, 9.4, 4.2), fill: "paper", w: 2 },
]);

/** The day to look back on is ringed. */
const RINGED_DAY = draw("coaching-review", [
  { d: "M5 9.8L42.6 9.2L43 43.6L5.4 44.2Z", fill: "paper" },
  { d: "M5 9.8L42.6 9.2L42.7 18L5.1 18.6Z", fill: "accent2", w: 2.2 },
  { d: "M14.6 4.6L14.8 13M33 4.2L33.2 12.6", w: 3.2 },
  {
    d: `${dot(12.6, 25.6)}${dot(21, 25.4)}${dot(12.8, 34.6)}${dot(21.2, 34.4)}`,
    tone: "sub",
    w: 3.6,
  },
  { d: ring(32, 31, 7.4, 7, -2.3, 0.5), tone: "danger", w: 2.8 },
  { d: dot(31.8, 31), w: 4.6 },
]);

/** What they'd like, in their own words. */
const WISH = draw("coaching-clean-outcome", [
  { d: BALLOON, fill: "accent2" },
  { d: star(24, 18.2, 10.4, 4.6), fill: "warning", w: 2.2 },
]);

const WORDS_LOOKED_AT = draw("coaching-clean-explore", [
  { d: "M31 31.8L34.4 28.6L44.4 39Q44.2 43.6 39.8 43.8Z", fill: "wood" },
  { d: ring(20, 19.8, 15.8, 15.6, -2.2, 0.24), fill: "paper", w: 2.8 },
  { d: `${dot(15.4, 23)}${dot(25.4, 22.8)}`, w: 5.8 },
  { d: "M13 22.6Q12.8 17.4 17.4 15.2M23 22.4Q22.8 17.2 27.4 15", w: 2.4 },
]);

const WATERING = draw("coaching-clean-next", [
  { d: "M24.6 17.4Q27.4 5.4 36 8.4Q45 13.4 41.4 28.6", w: 3 },
  { d: "M20.6 28.2L9.4 15L5.4 18.6", w: 3.4 },
  { d: "M18.8 17.8L39.4 16.6L42.6 38.4L18 39.2Z", fill: "accent2" },
  {
    d: "M4.4 24.8L4.2 28.4M9.2 26.4L9 30M5.6 34L5.4 37.4M11 35.4L10.8 38.8",
    tone: "accent2",
    w: 2.4,
  },
]);

const STEPS: Readonly<Record<string, InkDrawing>> = {
  "grow-goal": FLAG_PLANTED,
  "grow-reality": HERE,
  "grow-options": SIGNPOST,
  "grow-will": STEPPING_OFF,
  "oskar-outcome": FRAMED_DAY,
  "oskar-scaling": LADDER,
  "oskar-know-how": TOOLBOX,
  "oskar-affirm": ROSETTE,
  "oskar-action": STEPPING_OFF,
  "oskar-review": RINGED_DAY,
  "clean-outcome": WISH,
  "clean-explore": WORDS_LOOKED_AT,
  "clean-next": WATERING,
};
export const STEP_ART = STEPS;
/** The picture of a step, by its id in lib/coaching/models.ts. */
export const stepArt = (model: CoachModel, step: string): InkDrawing =>
  STEPS[`${model}-${step}`] ?? MODEL_ART[model];

/** The guide's own questions. */
export const GUIDE_BOOK = draw("coaching-guide-book", [
  { d: "M8 6.4Q22 4.4 37.6 5L38 38.4Q22 38.4 8.6 40.4Z", fill: "accent3" },
  {
    d: "M8.6 40.4Q22 38.4 38 38.4L38.4 43.6Q22 43.4 10.4 44.6Q7.4 43.4 8.6 40.4Z",
    fill: "paper",
    w: 2.2,
  },
  { d: "M14.2 6L14.6 39.4", w: 2.2 },
  {
    d: "M22 17.4Q22.2 12.6 26.6 12.8Q31.4 13.4 30.4 17.6Q29.2 20 27 20.8Q26.4 21.4 26.4 23.2",
    w: 2.8,
  },
  { d: dot(26.4, 28.4), w: 3.8 },
]);

/** Your own situation: you, thinking it over. */
export const ABOUT_ME = draw("coaching-about-me", [
  ...person(16.4, 27, 1.22, "accent2", 2.4),
  {
    d: "M25.4 16.6Q20.6 14.6 23.4 10.4Q25 5.6 30 6.8Q34 2.6 38 6Q43.8 6.2 43.4 11.4Q44.6 16.8 38.8 17.2Q34.2 20.6 30.6 17.4Q27.6 18.8 25.4 16.6Z",
    fill: "paper",
    w: 2.2,
  },
  { d: `${dot(29.4, 11.8)}${dot(34, 11.6)}${dot(38.6, 11.4)}`, w: 3 },
  { d: ring(26.6, 21.6, 1.7, 1.6, -2, 0.3), w: 1.8 },
]);

/** Someone you coach: the two of you, and a question between you. */
export const ABOUT_THEM = draw("coaching-about-them", [
  ...person(11.8, 29, 1, "accent2", 2.4),
  ...person(36, 29, 1, "plum", 2.4),
  {
    d: "M17.4 4.4Q24.6 3.4 31.4 4.2Q34.8 5 34.6 8.4L34.2 15.6Q33.6 18.4 30.6 18.6L22.8 18.8L17.2 23.6L18 18.8Q14.6 18.2 14.4 15.2L14 8.2Q14.2 5 17.4 4.4Z",
    fill: "warning",
    w: 2.2,
  },
  { d: "M21.6 9.2Q22 6.8 24.6 7Q27.6 7.6 26.6 10Q24.6 11.4 24.4 12.6", w: 2 },
  { d: dot(24.2, 15.6), w: 2.6 },
]);

const SHEET: InkStroke = { d: "M6.4 4.6L34.4 4L35.2 43.4L7 44.2Z", fill: "paper" };
const WRITTEN: InkStroke = { d: "M12 12.4L28.6 12M12.2 19L28.8 18.6M12.4 25.6L23 25.4", w: 2.2 };

/** An agreement: being written, signed and sealed, put away in its folder. */
export const AGREEMENT_ART: Record<CoachingAgreementStatus, InkDrawing> = {
  draft: draw("coaching-agreement-draft", [
    SHEET,
    WRITTEN,
    { d: "M12.4 36.8L17 36.6M20.2 36.6L24 36.4", tone: "sub", w: 1.8 },
    { d: "M40.4 14.4L45 17.6L31.8 35.4L26.6 37L27 31.8Z", fill: "warning", w: 2.2 },
  ]),
  agreed: draw("coaching-agreement-agreed", [
    SHEET,
    WRITTEN,
    { d: "M11.8 37Q14.4 30.6 16 35.2Q17.2 38.6 19.6 34.6", tone: "accent2", w: 2.4 },
    { d: "M26.6 34.4L24.6 45L30.6 42.4L36.2 45L35 34.2Z", fill: "accent2", w: 2 },
    { d: ring(31, 30.4, 8.2, 8, -2.2, 0.3), fill: "danger" },
    { d: "M27.4 30.6L30.2 33.4L35 26.8", w: 2.4 },
  ]),
  ended: draw("coaching-agreement-ended", [
    { d: "M4 41.4L4.2 9.4L17.4 9L20.6 13.6L42 13.2L42.4 24Z", fill: "wood" },
    { d: "M9.8 34L9.6 17L37.4 16.4L37.6 34Z", fill: "paper", w: 2.2 },
    { d: "M15 21.6L31.6 21.2", tone: "sub", w: 2 },
    { d: "M4 41.4L6.4 25.6L45 25L42.2 41Z", fill: "wood" },
  ]),
};

/** Somebody on their way along the ladder. */
export const WALKER = draw("coaching-walker", [
  { d: "M23 31.6L15.4 44.6M26.4 31.6L33.4 37.2L35.4 45", w: 4.4 },
  { d: "M18.8 21.4L10.4 29.4M31 21.2L39.4 26", w: 3.8 },
  { d: "M16 33.6Q14.6 18.4 25 17.8Q35.4 18.4 33.8 33.4Z", fill: "accent2", w: 3.2 },
  { d: ring(26, 10.4, 7.8, 7.6, -2.2, 0.3), fill: "paper", w: 3.2 },
]);
