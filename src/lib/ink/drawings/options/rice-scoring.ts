import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** RICE's two scales: what an impact does to the water, and what a confidence would carry. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** The water all five impacts fall on, still at both edges. */
const water = (top: string): InkStroke => ({
  d: `${top}L45.6 45.2Q24 46.2 2.4 45.2Z`,
  fill: "info",
  w: 2.6,
});
const drop = (x: number, y: number, k = 1): string =>
  `M${x} ${y - 5 * k}Q${x + 3.6 * k} ${y + 0.4 * k} ${x + 2.6 * k} ${y + 2.6 * k}Q${x} ${y + 5 * k} ${x - 2.6 * k} ${y + 2.6 * k}Q${x - 3.6 * k} ${y + 0.4 * k} ${x} ${y - 5 * k}Z`;

/** 0.25: a drop on its way, the water still. */
export const IMPACT_DROP = draw("impact-drop", [
  water("M2.4 39.2Q24 38.6 45.6 39.2"),
  { d: drop(24, 27, 1.1), fill: "info", w: 2 },
]);

/** 0.5: rings run out from where it fell. */
export const IMPACT_RIPPLE = draw("impact-ripple", [
  water("M2.4 32.8Q24 31.6 45.6 32.8"),
  { d: `${ring(24, 39.2, 15.6, 4, 0.1, 0.2)}${ring(24, 39.2, 7, 1.5, 0.1, 0.1)}`, w: 1.3 },
  { d: drop(24, 23, 0.8), fill: "info", w: 1.8 },
]);

/** 1: a splash. */
export const IMPACT_SPLASH = draw("impact-splash", [
  water(
    "M2.4 36.6Q10 36.8 14.4 33.6Q14.6 28 11.6 23.6Q17.4 25.8 19.8 30Q21.4 24.6 24 19.6Q26.8 24.8 28.4 30Q31 25.6 36.6 23.8Q33.6 28.4 33.8 33.8Q38.6 37 45.6 36.6"
  ),
  {
    d: `${drop(12.6, 16.6, 0.7)}${drop(35.6, 16.8, 0.7)}${drop(24, 11.4, 0.7)}`,
    fill: "info",
    w: 1.8,
  },
]);

/** 2: a wave with a crest. */
export const IMPACT_WAVE = draw("impact-wave", [
  water(
    "M2.4 38.4Q12.4 36.6 17 26.4Q21.4 15.4 32 15.8Q40 16.8 41 24.2Q35.4 20.8 31.6 24.4Q28.6 29.8 33.4 34Q38.6 37.8 45.6 38"
  ),
  { d: "M31.4 15.8Q40 16.8 41 24.2Q36 20.6 31.8 24", fill: "paper", w: 2.2 },
  { d: "M12 39.6Q19 37 22.4 27.4", tone: "sub", w: 1.6 },
]);

/** 3: one that takes everything along: it stands to the top and breaks. */
export const IMPACT_BREAKER = draw("impact-breaker", [
  water(
    "M2.4 34.6Q6.6 28 8 20.4Q11.4 4.6 26.4 2.8Q41.6 3.2 45.4 18.6Q39.6 11.6 32.4 14.6Q25.2 19 28.4 27.4Q33.4 35.8 45.6 36"
  ),
  {
    d: "M24.4 3Q41.6 3.2 45.4 18.6Q42 15 38.6 14.2Q38.4 17.8 35.6 19.4Q34.8 16 32.4 14.8Q30.6 18.4 27.2 19.4Q26.4 9.6 24.4 3Z",
    fill: "paper",
    w: 2.2,
  },
  { d: "M8.8 38.6Q14.4 31 15.4 21.4M17.6 40.6Q21.4 35 21.2 26.6", tone: "sub", w: 1.7 },
]);

/** The gap all three confidences have to cross. */
const banks: InkStroke = {
  d: "M2.2 25.4L13 25.2Q11.2 33 13.8 45.4L2.4 45.6ZM45.8 25.4L35 25.2Q36.8 33 34.2 45.4L45.6 45.6Z",
  fill: "success",
};

/** 50: a rope over the gap. */
export const CONFIDENCE_ROPE = draw("confidence-rope", [
  banks,
  { d: "M8.4 25.2L8.8 13.6M39.6 25.2L39.2 13.6", w: 2.6 },
  { d: "M8.8 15.4Q24 24 39.2 15.4", w: 2, tone: "danger" },
]);

/** 80: planks, and something to hold on to. */
export const CONFIDENCE_PLANKS = draw("confidence-planks", [
  banks,
  { d: "M8.6 24.4L8.8 12.6M39.4 24.4L39.2 12.6M8.8 14.4Q24 19.6 39.2 14.4", w: 2.2 },
  { d: "M7.4 21.4L40.8 21.6L40.6 26.8L7.6 26.6Z", fill: "wood", w: 2.4 },
  { d: "M15.8 21.8L15.6 26.4M24 21.8L24.2 26.4M32.4 21.8L32.2 26.4", w: 1.7 },
]);

/** 100: a bridge of stone. */
export const CONFIDENCE_STONE = draw("confidence-stone", [
  banks,
  {
    d: "M3.4 13.6L44.6 13.4L44.8 45.4L36.2 45.4Q36 27.4 24 27.2Q12 27.4 11.8 45.4L3.2 45.4Z",
    fill: "wood",
  },
  {
    d: "M3.6 20.4L44.4 20.2M11.4 14L11.6 20M20 14L19.8 20M28.6 14L28.8 20M37 14L36.8 20M9.8 30.4L4 30M38.2 30.4L44 30M16 23.4L14 20.8M32 23.4L34 20.8M24 26.6L24 21",
    w: 1.7,
  },
]);
