import { disc, dot } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/**
 * Hiring by the same questions for everybody: how much evidence an answer gave,
 * the kinds of question, a plan's door, a candidate's folder, and why a skill
 * is worth hiring for.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* ── The four scores: what was written down ─────────────────────────────── */

const PAGE: InkStroke = { d: "M8.6 4.4L30.4 3.8L39.4 12.6L39.8 43.6L8.8 44.2Z", fill: "paper" };
const EAR: InkStroke = { d: "M30.2 4.2L30.8 12.8L39.2 12.8", w: 2 };
const FULL = "M15 20L33.4 19.7M15 26.2L33.6 26M15 32.4L33 32.2M15 38.4L28 38.2";

export const NO_EVIDENCE = draw("hiring-no-evidence", [PAGE, EAR]);
export const SOME_EVIDENCE = draw("hiring-some-evidence", [
  PAGE,
  EAR,
  { d: "M15 20L25 19.8M15 26.2L20.4 26.1", tone: "accent", w: 2.6 },
]);
export const CLEAR_EVIDENCE = draw("hiring-clear-evidence", [
  PAGE,
  EAR,
  { d: "M15 12.6L24.6 12.4", tone: "accent", w: 2.6 },
  { d: FULL, tone: "accent", w: 2.6 },
]);
export const STRONG_EVIDENCE = draw("hiring-strong-evidence", [
  PAGE,
  EAR,
  { d: "M15 12.6L24.6 12.4", tone: "accent", w: 2.6 },
  { d: "M15 20L33.4 19.7M15 26.2L24 26M15 32.4L20 32.3", tone: "accent", w: 2.6 },
  {
    d: "M34 22.4L37.4 29.4L45 30.4L39.6 35.8L40.8 43.6L34 39.8L27.2 43.6L28.4 35.8L23 30.4L30.6 29.4Z",
    fill: "warning",
    w: 2.2,
  },
]);
/** Sealed: this one was never opened. */
export const NOT_ASKED_ART = draw("hiring-not-asked", [
  { d: "M4.4 12.6L43.4 12L43.8 38.6L4.6 39.2Z", fill: "paper" },
  { d: "M4.8 13L24 28.4L43.2 12.4", w: 2.2 },
  { d: disc(24, 27, 4.4), fill: "sub", w: 2 },
]);

/* ── The kinds of question ──────────────────────────────────────────────── */

export const PAST_WORK = draw("hiring-past-work", [
  { d: disc(25.6, 24.6, 13.4), fill: "info" },
  { d: "M25.6 16.4L25.8 25L31.8 28", w: 2.6 },
  { d: "M7 31.4Q0.8 11.6 17.4 5.2Q28 1.8 36.6 7", w: 2.6 },
  { d: "M1.8 25.6L7.4 32.6L13 25.2", w: 2.6 },
]);
export const SITUATION = draw("hiring-situation", [
  { d: "M23.6 44.4L24 4", w: 3.2 },
  { d: "M24 7.4L38.8 7L44.6 12.4L39 17.8L24 18.2Z", fill: "warning", w: 2.2 },
  { d: "M24 21.8L9.4 22.2L3.6 27.4L9.6 32.6L24 32.2Z", fill: "accent", w: 2.2 },
  { d: "M14.6 44.4L33.4 44", w: 2.6 },
]);
export const WORK_SAMPLE = draw("hiring-work-sample", [
  { d: "M3.8 34.6L34.8 4.4L43.6 13.6L12.8 43.8Z", fill: "warning" },
  { d: "M10.6 28L14.8 32.4M16.6 22.2L19.4 25.2M22.6 16.4L26.8 20.8M28.6 10.6L31.4 13.6", w: 1.8 },
  { d: "M5 4.6L13.6 7.4L42.8 37.4L36.8 43.4L7.4 13.4Z", fill: "accent", w: 2.2 },
  { d: "M13.8 7.6L7.6 13.6M38.6 33.2L32.6 39.2", w: 1.8 },
]);

/* ── The plan's door ────────────────────────────────────────────────────── */

const FRAME: InkStroke = { d: "M9 44.2L9.2 4L38.8 3.8L39.2 44.2", w: 2.6 };
const STEP: InkStroke = { d: "M4 44.4L44 44.2", w: 2.6 };
const LEAF: InkStroke = { d: "M13 44L13.2 8L35 7.8L35.2 44Z", fill: "wood", w: 2 };

/** Shut, and still being written on. */
export const DOOR_DRAFT = draw("hiring-door-draft", [
  STEP,
  FRAME,
  { ...LEAF, fill: "paper" },
  { d: "M18 15.4L30 15.2M18 20.8L25.6 20.6", tone: "sub", w: 1.8 },
  { d: "M20.4 37.4L22 31.2L38.4 14.6L43.2 19.4L26.8 36Z", fill: "warning", w: 2 },
  { d: "M22.2 31.4L26.6 35.8", w: 1.8 },
]);
export const DOOR_OPEN = draw("hiring-door-open", [
  STEP,
  { d: "M9 44.2L9.2 4L38.8 3.8L39.2 44.2Z", fill: "warning", w: 2.6 },
  { d: "M9.4 4.2L24.4 9.2L24.6 45L9.2 44.2Z", fill: "wood", w: 2.2 },
  { d: dot(20.4, 27.4), w: 3.4 },
]);
/** Shut, and done. */
export const DOOR_DONE = draw("hiring-door-done", [
  STEP,
  FRAME,
  LEAF,
  { d: dot(31, 31), w: 3.4 },
  { d: disc(23.4, 19.4, 7.6), fill: "paper", w: 1.8 },
  { d: "M19.4 19.8L22.4 23.2L28 15.4", tone: "success", w: 2.8 },
]);

/* ── A candidate's folder ───────────────────────────────────────────────── */

const FOLDER_BACK: InkStroke = {
  d: "M4.2 41.4L4 9.6L17.4 9.2L21.4 14L43.4 13.6L43.8 41Z",
  fill: "wood",
};
export const FOLDER = draw("hiring-folder", [
  FOLDER_BACK,
  { d: "M4.4 19.4L43.4 19L43.8 41L4.2 41.4Z", fill: "wood", w: 2.2 },
]);
/** Its flap down and its cards out on show: the debrief is open. */
export const FOLDER_OPEN = draw("hiring-folder-open", [
  FOLDER_BACK,
  { d: "M10.6 30L10 5.4L27 5L27.4 30Z", fill: "paper", w: 2 },
  { d: "M20.6 30L20.4 9.6L37.4 9.2L37.8 30Z", fill: "paper", w: 2 },
  { d: "M24.4 15.6L33.4 15.4M24.4 20.4L30 20.2", tone: "sub", w: 1.8 },
  { d: "M4.4 41.4L10 25.4L46.4 25L42.8 41Z", fill: "wood", w: 2.4 },
]);
/** Tied up with a cord; which way it went is only said in words. */
export const FOLDER_DECIDED = draw("hiring-folder-decided", [
  FOLDER_BACK,
  { d: "M4.4 19.4L43.4 19L43.8 41L4.2 41.4Z", fill: "wood", w: 2.2 },
  { d: "M30.4 14L31 41.2M4.4 30.4L43.6 30", tone: "sub", w: 2.8 },
  {
    d: "M30.6 30.2Q21 21 19.4 27.4Q19.6 33.4 30.6 30.2Q40.4 21 41.8 27Q41.6 33 30.6 30.2Z",
    fill: "plum",
    w: 1.9,
  },
  { d: "M30.4 30.4L25.6 38.4M31 30.4L36.6 37.8", w: 2.2 },
]);

/* ── Why a skill is worth hiring for ────────────────────────────────────── */

/** A chair, and nobody to sit on it. */
export const EMPTY_CHAIR = draw("hiring-empty-chair", [
  { d: "M13.6 5L34.2 4.6L33.4 25.4L14.4 25.8Z", fill: "accent" },
  { d: "M9.6 26L38.4 25.4L40 32.6L8.2 33.2Z", fill: "accent" },
  { d: "M11.4 33.4L9.8 44.4M36.8 33L38.4 44.2", w: 2.8 },
]);
/** One person, holding it all up on their own. */
export const ONE_PERSON = draw("hiring-one-person", [
  { d: "M13.6 44.2L14.2 36.4L35 36L35.4 44Z", fill: "wood", w: 2.2 },
  { d: "M17.6 36.2L16.4 28.8L33.6 27.6L34.2 35.8Z", fill: "wood", w: 2.2 },
  { d: "M15 27.6Q15 18.8 24.2 18.6Q33.4 18.4 33.6 27Z", fill: "accent", w: 2.2 },
  { d: disc(24.4, 10.6, 6.4), fill: "paper", w: 2.4 },
  { d: "M5 21.4Q2.6 26 5 30.6M43 20.6Q45.6 25 43.2 29.8", tone: "sub", w: 2.2 },
]);

/** Two who saw it differently. */
export const TALK_FIRST = draw("hiring-talk-first", [
  { d: "M4 6L28.4 5.4L28.8 21.6L15.4 22L9.2 28.4L9.4 22.2L4.2 22.4Z", fill: "info" },
  { d: "M20 25.8L43.8 25L44.2 39L39.4 39.2L39.8 44.8L33.2 39.4L20.2 39.8Z", fill: "warning" },
]);
