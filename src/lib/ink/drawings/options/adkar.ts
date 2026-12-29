import type { AdkarElement, ChangeCurveStage, LeanChangeStage } from "@/lib/stores/workspace-types";
import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/**
 * ADKAR's five elements, somebody at each stage of the change curve, and an
 * experiment on its way: the same flask from empty to corked.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Awareness, a bell. Desire, a heart. Knowledge, a book. Ability, a hand at work. Reinforcement, an anchor. */
export const ELEMENT_ART: Record<AdkarElement, InkDrawing> = {
  awareness: draw("awareness", [
    { d: "M20.6 37.4Q21 43.6 24.6 43.6Q28 43.4 28.2 37.2Z", fill: "wood" },
    {
      d: "M8.8 36.8Q14.2 32.4 14.4 22.4Q15 9.4 24.2 9.2Q33.4 9.4 33.8 22.2Q34 32.4 39.4 36.4Z",
      fill: "warning",
    },
    { d: "M24.2 9.2L24 4.6", w: 3.4 },
    { d: "M20 15.4Q18.6 19 18.6 24", tone: "paper", w: 2 },
    { d: "M7.6 11.6Q4.2 17.4 5.6 25M40.6 11.4Q44 17 42.8 24.8", tone: "sub", w: 1.8 },
  ]),
  desire: draw("desire", [
    {
      d: "M24 43Q4.8 29.6 4.6 17.4Q5 6.8 14.4 6.4Q21.2 6.6 24.2 13.8Q27.4 6.4 34.2 6.4Q43.2 7 43.4 17.6Q43 29.8 24 43Z",
      fill: "danger",
    },
    { d: "M10.4 19Q10.4 12.8 15.6 12.2", tone: "paper", w: 2.4 },
  ]),
  knowledge: draw("knowledge", [
    { d: "M3.6 12.2L3.4 41.4Q14 38.8 24 43Q34.2 38.6 44.6 41L44.4 12Z", fill: "accent2" },
    { d: "M24 12.6Q16.4 5.6 6.8 7.4L6.6 36.2Q16.6 34.4 24 40Z", fill: "paper" },
    { d: "M24 12.6Q31.8 5.4 41.2 7.2L41.4 36Q31.6 34.2 24 40Z", fill: "paper" },
    {
      d: "M11 14.2Q15.6 14 19.6 16.8M11 20.4Q15.6 20.2 19.6 23M11 26.6Q15.4 26.4 19.4 29M28.4 16.8Q32.6 14 37 14M28.4 23Q32.6 20.2 37 20.2",
      tone: "sub",
      w: 1.8,
    },
  ]),
  ability: draw("ability", [
    { d: "M20.4 44.4L22.8 14L28.4 14.4L26 44.6Z", fill: "wood" },
    { d: "M10.4 5.4L34.6 6.2Q41.6 8.4 42.6 15L10.2 14.8Q8.6 10 10.4 5.4Z", fill: "sub" },
    { d: "M32.4 25.6L45 28.8L44.2 42.4L31 38.2Z", fill: "plum" },
    {
      d: "M13.6 25.8Q13.8 22.2 17.4 22.2L30.6 23Q34.2 23.4 34 27L33.4 36.6Q33 40 29.4 39.8L16.4 39Q12.8 38.6 13 35Z",
      fill: "paper",
    },
    { d: "M13.4 27.6L23.8 28.2M13.2 31.4L23.6 32M13.2 35.2L23.4 35.8", w: 1.9 },
  ]),
  reinforcement: draw("reinforcement", [
    { d: ring(24.1, 8.8, 5, 4.9, -2.2, 0.3), w: 2.8 },
    {
      d: "M5.4 25.6L14.2 27.2L11.4 30.4Q15.4 36.6 21.4 37.6L21.4 14L26.8 13.8L26.8 37.4Q33 36.2 36.8 30L33.8 26.8L42.8 25L43 34.4L40.2 32.8Q34.4 43.6 24.2 43.8Q13.8 43.6 8 33.2L5.2 34.8Z",
      fill: "accent2",
    },
    { d: "M14 17.4L34.4 17L34.6 21.4L14.2 21.8Z", fill: "accent2" },
  ]),
};

/** The same person all along the curve, in one shirt. */
const HEAD = (x = 24, y = 11.6): InkStroke => ({
  d: ring(x, y, 6.9, 6.7, -2.2, 0.3),
  fill: "paper",
});
const SHIRT: InkStroke = {
  d: "M17.2 33.4Q16 20 24 19.6Q32 20 30.8 33.2Z",
  fill: "plum",
};
const LEGS: InkStroke = { d: "M20.6 33.4L20.2 43.8L17 44M27.4 33.4L28 43.8L31.2 44", w: 2.8 };
const EYES = (x = 24, y = 11): InkStroke => ({ d: `${dot(x - 2.7, y)}${dot(x + 2.5, y)}`, w: 2.4 });

export const CURVE_ART: Record<ChangeCurveStage, InkDrawing> = {
  surprised: draw("surprised", [
    { d: "M18.6 23.6L9.8 19.4L7.6 9.8M29.4 23.6L38.2 19.2L40.6 9.6", w: 2.8 },
    LEGS,
    SHIRT,
    HEAD(),
    EYES(24, 10),
    { d: ring(24, 14.4, 1.5, 1.7, -2, 0.3), w: 1.7 },
    { d: "M14.2 4.4L15.8 6.8M34 4.2L32.4 6.8", tone: "sub", w: 1.6 },
  ]),
  resisting: draw("resisting", [
    { d: "M20.4 33.4L25 43.8L28.6 43.8M14.2 33.4L10.4 43.8L7 44", w: 2.8 },
    { d: "M11 33.4Q10.6 20 19 19.6Q26.6 20.2 24.8 33.2Z", fill: "plum" },
    { d: "M12.6 23.4L6.4 28.6L12.4 32.6", w: 2.8 },
    { d: "M23.8 23.8L36.4 21.4", w: 2.8 },
    { d: "M36.8 14.8Q40.4 15 40.6 21Q40.4 27.6 37 27.8Q35 21.4 36.8 14.8Z", fill: "paper" },
    HEAD(17.6),
    EYES(19),
    { d: "M14.4 7.6L17.4 8.6M23.8 7.4L20.8 8.6M16.4 15.4L21.4 15.2", w: 1.7 },
    { d: "M43.8 15.4L44.8 20.8L43.8 26.6", tone: "sub", w: 1.6 },
  ]),
  frustrated: draw("frustrated", [
    { d: "M18.4 23L10.4 20.4L16.6 10.4M29.6 23L37.6 20.2L31.4 10.2", w: 2.8 },
    LEGS,
    SHIRT,
    HEAD(24, 13),
    EYES(24, 12.4),
    { d: "M19.6 9.6L22.4 10.8M28.6 9.4L25.8 10.8M21 17.2Q24 15 27 17", w: 1.7 },
    {
      d: "M34.6 7.8Q34.8 3.8 38.4 4.2Q41.4 5.4 39 7.8Q36.4 9 36.8 6.2Q39.4 2.8 43.4 5.2Q45 8.4 41.6 9.2",
      w: 1.7,
    },
  ]),
  low: draw("low", [
    { d: "M15.6 41.8L29 31.6L33.2 43.4L38 43.6", w: 3 },
    { d: "M12.4 43.6Q8.4 28.6 17.4 26.2Q24.4 26 23.4 34L21.6 43.6Z", fill: "plum" },
    { d: "M18.6 31.2Q24.4 37 32 34.6", w: 2.8 },
    HEAD(22, 21.4),
    { d: "M22.4 21.8L25 22.4M21.4 25.6Q23.4 24.4 25.2 25.8", w: 1.7 },
    { d: "M4.4 44.6Q24 46 43.6 44.4", tone: "sub", w: 1.6 },
  ]),
  trying: draw("trying", [
    { d: "M18.4 23.4L8.4 27.6M29.6 23.2L39.8 19.8", w: 2.8 },
    { d: "M21.2 33L17.2 43.8L13.6 44M26.8 33L34.6 37L39.4 34.4", w: 2.8 },
    SHIRT,
    HEAD(25),
    EYES(26),
    { d: "M22.6 15Q25.6 16.6 28.6 14.6", w: 1.7 },
    { d: "M35.4 42.6L41.4 41M37.4 45L43.6 44", tone: "sub", w: 1.6 },
  ]),
  deciding: draw("deciding", [
    LEGS,
    SHIRT,
    { d: "M18.4 23.4L10.4 28.2L16.8 32.6", w: 2.8 },
    { d: "M29.8 23.2L38.4 28.6L29.8 18.2", w: 2.8 },
    HEAD(),
    EYES(25, 9.8),
    { d: "M22 15Q24 15.6 26.2 14.4", w: 1.7 },
    { d: ring(40, 6.6, 2.9, 2.8, -2, 0.3), w: 1.7 },
    { d: dot(35, 11.6), w: 3 },
  ]),
  owning: draw("owning", [
    { d: "M37.8 44.2L38 4", w: 2.6 },
    { d: "M37.8 4.6L22.4 4L25 8.6L22 13L38 13.4Z", fill: "accent" },
    { d: "M12.6 24.4L5.8 28.8L11 34.2", w: 2.8 },
    { d: "M13.6 33.8L13.2 43.8L10 44M20.4 33.8L21 43.8L24.2 44", w: 2.8 },
    { d: "M10.2 33.8Q9 21 17 20.6Q25 21 23.8 33.6Z", fill: "plum" },
    { d: "M22.4 24.6L37.8 24.2", w: 2.8 },
    HEAD(16.4, 13),
    EYES(16.6, 12.2),
    { d: "M13.2 15.4Q16.6 19 20 15.2", w: 1.7 },
  ]),
};

/** Where the change is now. */
export const PIN = draw("pin", [
  { d: "M24 44Q8.6 28.4 8.8 18Q9.8 4.8 24 4.4Q38.2 4.8 39.2 18Q39.4 28.4 24 44Z", fill: "accent" },
  { d: ring(24, 18.4, 5.6, 5.5, -2, 0.3), fill: "paper" },
]);

/** The flask, standing on the bench. */
const FLASK =
  "M19.6 8L19.8 19.6L8.6 38.4Q7.2 43 12 43.2L36.4 43Q41 42.6 39.6 38.2L28.6 19.4L28.8 8";
const FILLED =
  "M14.2 29.4Q19.6 26.8 24.4 29.2Q29.4 31.4 34 28.8L39.6 38.2Q41 42.6 36.4 43L12 43.2Q7.2 43 8.6 38.4Z";
const LIP: InkStroke = { d: "M17 7.6L31.4 7.4", w: 3 };

export const EXPERIMENT_ART: Record<LeanChangeStage, InkDrawing> = {
  prepare: draw("prepare", [
    { d: FLASK, fill: "paper" },
    LIP,
    { d: "M12.2 32.6L16 34.6M10 36.6L14 38.4", tone: "sub", w: 1.7 },
  ]),
  introduce: draw("introduce", [
    { d: FLASK, fill: "paper" },
    { d: FILLED, fill: "accent3", w: 1.8 },
    LIP,
    { d: ring(19.8, 35.6, 2.4, 2.3, -2, 0.3), fill: "paper", w: 1.7 },
    { d: ring(28.6, 37.6, 1.7, 1.7, -1, 0.3), fill: "paper", w: 1.6 },
    { d: ring(26.4, 13.4, 1.9, 1.8, -1, 0.3), w: 1.6 },
    { d: "M36 13.6Q39.4 11.6 37.4 8.4M12.4 13.8Q9.2 11.6 11.4 8.4", tone: "sub", w: 1.6 },
  ]),
  review: draw("review", [
    {
      d: "M16 8L16.2 19.6L5 38.4Q3.6 43 8.4 43.2L32.8 43Q37.4 42.6 36 38.2L25 19.4L25.2 8",
      fill: "paper",
    },
    {
      d: "M10.6 29.4Q16 26.8 20.8 29.2Q25.8 31.4 30.4 28.8L36 38.2Q37.4 42.6 32.8 43L8.4 43.2Q3.6 43 5 38.4Z",
      fill: "accent3",
      w: 1.8,
    },
    { d: "M13.4 7.6L27.8 7.4", w: 3 },
    { d: "M36.8 33L43.8 42.6", w: 4 },
    { d: ring(31.4, 25.2, 9.6, 9.4, -2.2, 0.3), fill: "paper", w: 2.6 },
    { d: "M26.2 25Q27 20.4 31 19.8", tone: "sub", w: 1.7 },
  ]),
  done: draw("done", [
    { d: FLASK, fill: "paper" },
    { d: FILLED, fill: "accent3", w: 1.8 },
    { d: "M20 4.2L28.4 4L28 11.6L20.4 11.8Z", fill: "wood" },
    { d: "M15.8 28.6L32.8 27.8L33.4 39.4L16.2 40Z", fill: "paper", w: 1.9 },
    { d: "M20 34.2Q22 35 23.2 37.4Q25.4 32.6 29.4 30.6", tone: "success", w: 2.8 },
  ]),
};
