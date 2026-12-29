import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/**
 * What each of the seven statements is about, how a round was taken, and the
 * figures of a round. They stand beside results only, never on the answer sheet,
 * whose wording is validated. None is painted green, amber or red: a statement's
 * topic is neither good nor bad.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Somebody's mug, knocked over: a mistake. */
const MISTAKE = draw("mistake", [
  {
    d: "M29 34.6Q36.4 33.4 38.4 36.8Q45 37.4 44.6 41.2Q42.6 45 30.4 44.6Q18.4 45 18 41.4Q19.4 38.2 29 34.6Z",
    fill: "info",
    w: 1.9,
  },
  { d: "M12.4 14.6Q10.6 3.8 18.8 4Q27.4 4.2 25.8 13", w: 3 },
  { d: "M6 15.6Q3.4 24.8 6.6 33.8L32 36.2L31.6 11.6Z", fill: "accent3" },
  { d: ring(32, 23.9, 5.4, 12.4, -2.2, 0.3), fill: "paper" },
]);

/** Something knotty, said aloud. */
const PROBLEMS = draw("problems", [
  {
    d: "M8.6 5.4Q23 3.6 38.6 5Q44.4 6 44.2 12.4L44 26.4Q43.4 32.2 37.6 32.6L22.4 33.2L12.6 43.6L13.4 33.2Q4.8 33 4.4 26.6L4 12.6Q4 6.4 8.6 5.4Z",
    fill: "accent2",
  },
  {
    d: "M9.8 24.4Q15.6 26.6 18.4 19.6Q21.4 10.4 27.4 12Q32.8 14.4 29 21.2Q24.4 27.6 19.4 24Q15.2 19 21 14.4Q27.4 10.6 31.8 17.6Q34.4 25.4 27.6 25.6Q21.6 24.6 25.4 18.4Q30.6 11.4 38.4 14.2",
    w: 2,
  },
]);

const PAWN = (x: number, y: number) =>
  `M${x - 5.6} ${y + 17}Q${x - 5} ${y + 6.4} ${x} ${y + 6.2}Q${x + 5.2} ${y + 6.4} ${x + 5.8} ${y + 16.8}Z`;
/** Three of a kind, and one of another standing outside. */
const DIFFERENT = draw("different", [
  { d: PAWN(17.6, 10), fill: "accent2" },
  { d: ring(17.6, 10.6, 5, 5, -2.2, 0.3), fill: "accent2" },
  { d: PAWN(9.6, 22.4), fill: "accent2" },
  { d: ring(9.6, 23, 5, 5, -2, 0.3), fill: "accent2" },
  { d: PAWN(24, 24.8), fill: "accent2" },
  { d: ring(24, 25.4, 5, 5, -1.6, 0.3), fill: "accent2" },
  { d: "M31.8 7.6L31.6 12.4M31.4 17.6L31.3 22.4M31.6 36.4L31.8 41", tone: "sub", w: 1.8 },
  { d: PAWN(39, 23.4), fill: "accent3" },
  { d: "M34 18.8L43.8 18.4L44.2 28L34.4 28.4Z", fill: "accent3" },
]);

/** A walk on a high rope, with a net under it. */
const RISK = draw("risk", [
  { d: "M4.8 44.6L4.4 21M43.6 44.4L43.8 20.8", w: 2.8 },
  { d: "M5 37.4Q24 46.6 43.2 37.2L43.2 42Q24 49.4 5 42.2Z", fill: "accent2", w: 1.8 },
  { d: "M4.6 28.6Q24 33.6 43.6 28.4" },
  { d: "M22 22L18.6 31M26.2 22L29.6 31", w: 2.6 },
  { d: "M24.2 11.8Q30.6 12.6 28.8 22.6L19.6 22.6Q17.8 12.8 24.2 11.8Z", fill: "accent3" },
  { d: ring(24.2, 7.6, 4.8, 4.7, -2.2, 0.3), fill: "paper" },
  { d: "M8.6 18Q24 13.2 39.6 17.6", w: 2.4 },
]);

/** A lifebuoy to throw: help, for the asking. */
const HELP = draw("help", [
  { d: ring(24, 24, 19.4, 19, -2.2, 0.3), fill: "paper" },
  { d: "M17.4 6L30.8 6L27.8 16L20.4 16.1Z", fill: "accent2", w: 1.9 },
  { d: "M42 17.4L42.1 30.8L31.9 27.8L31.8 20.4Z", fill: "accent2", w: 1.9 },
  { d: "M30.6 42L17.2 42.1L20.2 31.9L27.6 31.8Z", fill: "accent2", w: 1.9 },
  { d: "M6 30.6L5.9 17.2L16.1 20.2L16.2 27.6Z", fill: "accent2", w: 1.9 },
  { d: ring(24, 24, 8.4, 8.2, -1.4, 0.3), fill: "paper" },
]);

/** A saw at the leg of somebody's stool. */
const UNDERMINED = draw("undermined", [
  { d: "M9.4 13.4L5.4 44M25.4 13.2L30 43.8", w: 3 },
  { d: "M8.2 24.6L27 24.4", w: 2.4 },
  { d: "M3.8 7.4Q17 5.6 31 7L31.2 13.2Q17 14.8 4 13.6Z", fill: "accent3" },
  {
    d: "M17 31L38.4 27.6L38.6 35.8L36 34.4L34.4 36.6L31.8 35.2L30 37.4L27.6 35.8L25.6 38L23.4 36.4L21.2 38.4L18 37.4Z",
    fill: "paper",
    w: 1.9,
  },
  {
    d: "M38 25.4Q44.6 24.4 45 30.4Q45 37.4 38.8 37.8ZM40.6 29.2L42 32.8L40.8 34",
    fill: "wood",
    w: 2,
  },
  { d: "M14.4 40.4L16.6 41.8M20.6 42L22.4 43.8", tone: "sub", w: 1.8 },
]);

/** A box of somebody's own tools, open and in use. */
const SKILLS = draw("skills", [
  { d: "M13.6 25L9.4 9.2Q8.4 4.4 12 3.8Q15.4 3.6 16 8.2L18.6 24.6", fill: "accent2" },
  { d: "M9.8 11.2L16.2 9.8", w: 1.8 },
  { d: "M22 25L22.2 10.6L25.2 3.8L28 10.6L28 25", fill: "paper" },
  { d: "M22.2 10.6L28 10.6", w: 1.8 },
  {
    d: "M33.8 25L35.4 14.4Q30.8 11 33.4 5.8L36.8 9.6L40.4 8.6L41 4.8Q45 9.2 41.4 14L39 15.4L38.2 25",
    fill: "info",
  },
  { d: "M4.6 24.4L43.4 23.8L42.8 43.2L5.4 43.8Z", fill: "accent3" },
  { d: "M4.9 31.8L43.2 31.2", w: 1.8 },
  { d: "M20.4 28.6L27.8 28.4L28 35.6L20.6 35.8Z", fill: "paper", w: 1.9 },
]);

/** One picture for each statement, by its id (lib/psych-safety/instrument.ts). */
export const STATEMENT_ART: Readonly<Record<string, InkDrawing>> = {
  q1: MISTAKE,
  q2: PROBLEMS,
  q3: DIFFERENT,
  q4: RISK,
  q5: HELP,
  q6: UNDERMINED,
  q7: SKILLS,
};

/** Two people dry under one umbrella: how safe the team feels. */
export const SHELTER = draw("shelter", [
  { d: "M24 20L24 34", w: 2.4 },
  {
    d: "M6.4 45Q7 36.6 15 36.4Q22.8 36.6 23.4 45M24.8 45Q25.4 36.6 33.2 36.4Q41 36.6 41.8 45",
    fill: "paper",
    cut: true,
  },
  { d: ring(15, 30.4, 4.8, 4.8, -2.2, 0.3), fill: "paper" },
  { d: ring(33.2, 30.4, 4.8, 4.8, -2, 0.3), fill: "paper" },
  {
    d: "M3.6 22.2Q5 5.6 24 5Q43 5.6 44.4 22Q39.4 18.4 34.4 21.8Q29.2 18.2 24 21.8Q18.8 18.2 13.6 21.8Q8.6 18.4 3.6 22.2Z",
    fill: "accent",
  },
  { d: "M24 5.2Q16 10.6 13.6 21.6M24 5.2Q32 10.6 34.4 21.6M24 5L23.8 2.8", w: 1.8 },
]);

/** How a round was taken: on phones, from paper slips, or as answer sheets kept one by one. */
export const TAKEN_ART = {
  room: draw("taken-on-phones", [
    {
      d: "M14.6 5.4Q24 4.2 33.2 5.2Q35.2 6 35.2 8.2L35.4 40Q35 43 32.6 43.2L15.8 43.6Q13 43.2 12.8 40.4L12.6 8Q12.8 6 14.6 5.4Z",
      fill: "accent2",
    },
    { d: "M16.4 10.6L31.6 10.4L31.8 35.4L16.6 35.6Z", fill: "paper", w: 1.9 },
    { d: "M20.2 23.4L23.2 27L28.4 18.4", w: 2.6 },
    { d: dot(24, 39.6), w: 3.4 },
    {
      d: "M7.8 17.4Q5 23.4 7.8 29.4M3.8 14.2Q-0.2 23.4 3.8 32.6M40.2 17.2Q43 23.2 40.2 29.2M44.2 14Q48.2 23.2 44.2 32.4",
      tone: "sub",
      w: 1.9,
    },
  ]),
  facilitator: draw("counted-slips", [
    { d: "M7.4 8.6L38.8 8L39.4 43.4L8 43.8Z", fill: "wood" },
    { d: "M11.2 12.2L35.2 11.8L35.6 39.8L11.6 40.2Z", fill: "paper", w: 1.9 },
    { d: "M16.8 11.8L17 7.4Q23 1.8 29.2 7.2L29.4 11.6Z", fill: "accent2" },
    {
      d: "M15.8 17.6L15.6 25.6M19.6 17.4L19.6 25.8M23.4 17.6L23.2 25.4M27.2 17.4L27.4 25.6M13.8 24.6L30.4 18.4",
      w: 2,
    },
    { d: "M15.8 29.6L15.6 36.6M19.6 29.4L19.6 36.4", w: 2 },
    { d: "M42.6 13.4L44.8 14.6L36.6 32.8L33.4 35.4L33.8 31.4Z", fill: "accent3", w: 1.9 },
  ]),
  legacy: draw("earlier-sheets", [
    { d: "M13.8 12.8L42.4 15.2L40 44.4L11.6 42Z", fill: "paper" },
    { d: "M10.4 9L39 9.4L38.8 40.2L10 40Z", fill: "paper" },
    { d: "M6.4 5.6L35 4.8L35.8 36L7 36.8Z", fill: "accent2" },
    {
      d: "M13 14.6L15.2 16.8L18.6 12.6M22.4 15L30 14.8M13 22.6L15.2 24.8L18.6 20.6M22.4 23L30 22.8M13 30.2L15.2 32.2L18.6 28.2M22.4 30.6L28 30.4",
      w: 1.9,
    },
  ]),
} as const satisfies Record<string, InkDrawing>;
