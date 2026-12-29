import { disc, dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/**
 * STRIDE, each letter as the thing it does to a system, and a shield for what
 * became of a threat: only dashes while it is open, whole once it is mitigated.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Somebody else's face, on strings. */
export const SPOOFING = draw("spoofing", [
  {
    d: "M8.4 15.4Q3.4 17.6 4.6 23.8Q5.4 28 3 31.6M39.8 15Q44.8 17 43.6 23.4Q42.8 27.6 45.2 31",
    tone: "sub",
    w: 2,
  },
  {
    d: "M8.4 9.4Q24 3.6 39.6 9Q41.6 25.4 35.2 35.4Q30 43.4 24 43.6Q17.8 43.2 12.6 35.2Q6.8 25.2 8.4 9.4Z",
    fill: "plum",
  },
  { d: "M13.4 20.4Q17.4 15.4 22 20.6Q17.6 24 13.4 20.4Z", fill: "ink", w: 1.8 },
  { d: "M26.4 20.4Q30.8 15.2 35 20Q30.8 23.8 26.4 20.4Z", fill: "ink", w: 1.8 },
  { d: "M15.8 30Q24.2 38.4 32.6 29.6Q24.4 33.6 15.8 30Z", fill: "paper", w: 2 },
]);

/** A line struck out of a paper, and something else written over it. */
export const TAMPERING = draw("tampering", [
  { d: "M5.4 5.4L33 4.4L34.4 43L6.4 44Z", fill: "paper" },
  { d: "M11 13.4L26.6 12.8M11.6 32.4L19.4 32M11.8 37.8L18 37.6", tone: "sub", w: 2 },
  { d: "M11 21.4L15.4 19.2L15.2 24.4L20 19L19.8 24.4L24.6 19.4L24.4 23.4", tone: "danger", w: 2.4 },
  { d: "M39.4 12.6L45 18L29.4 35.4L22.4 38.4L24.4 30.6Z", fill: "warning" },
  { d: "M24.4 30.6L29.4 35.4M36 16.4L41.4 21.8", w: 1.8 },
]);

/** The receipt torn through, the signed half gone its own way. */
export const REPUDIATION = draw("repudiation", [
  {
    d: "M9 3.8L36.4 4.6L36.8 20.6L31.6 17.4L27.2 22L22.4 18L17.8 22.8L13.6 19.2L8.6 23.4Z",
    fill: "paper",
  },
  { d: "M14.4 10.2L30.6 10.4", tone: "sub", w: 2 },
  {
    d: "M13.4 31L17.4 26.6L22 30.6L26.4 25.8L31.2 29.8L35.4 25.2L41 28.6L39.4 44.2L12.2 44Z",
    fill: "accent3",
  },
  { d: "M18 39.4Q21 33 22.8 37Q24 41.4 26.6 36.6Q28.6 34 29.4 37.6Q31 39.4 35 36", w: 2 },
]);

/** An eye at the keyhole. */
export const DISCLOSURE = draw("information-disclosure", [
  { d: "M8.8 5.4Q24 3 39.4 5Q41.6 24 39.6 43Q24 45.4 8.6 43.2Q6.8 24 8.8 5.4Z", fill: "wood" },
  {
    d: "M16.8 29A12 12 0 1 1 31.4 28.8L34 39.4L14.2 39.6Z",
    fill: "ink",
  },
  { d: "M13.6 19.6Q24 10.8 34.6 19.2Q24.2 28.6 13.6 19.6Z", fill: "paper", w: 1.6 },
  { d: disc(24.2, 19.4, 4), fill: "accent2", w: 1.8 },
  { d: dot(24, 19.4), w: 3 },
]);

/** The way in, nailed shut. */
export const DENIAL = draw("denial-of-service", [
  { d: "M11.6 44L12 4.6L36.2 4.2L36.6 43.8Z", fill: "info" },
  { d: "M16.6 9.4L31.6 9.2L31.8 39.2", tone: "sub", w: 1.6 },
  { d: "M4.4 11.4L44.6 28.6L42.2 34.4L2.8 17.4Z", fill: "wood" },
  { d: "M43.2 11L45.4 16.8L5.6 35.2L3.4 29.2Z", fill: "wood" },
  { d: `${dot(8.4, 16.4)}${dot(39, 29.6)}${dot(39.6, 15.4)}${dot(9, 30.8)}`, w: 2.8 },
  { d: "M3.6 44.4L44.6 44.2", tone: "sub", w: 1.6 },
]);

/** Over the wall to the crown. */
export const ELEVATION = draw("elevation-of-privilege", [
  { d: "M19.4 44L19.8 19.4L45 18.8L44.8 43.8Z", fill: "wood" },
  {
    d: "M20 27.4L44.6 27M19.8 35.6L44.6 35.4M33.4 19.4L33.6 27M27.4 27.4L27.2 35.4M38.6 27L38.8 35.4M33.4 35.6L33.2 43.6",
    tone: "sub",
    w: 1.6,
  },
  { d: "M31.4 16.4L29.6 6.4L34.4 10.8L37.4 4L40.6 10.6L45 5.8L43.8 16.2Z", fill: "warning" },
  { d: "M3.6 44.2L18.8 7M13 44.4L27.4 9.6", w: 2.8 },
  { d: "M7 36.2L15.8 37M10 28.6L19 29.4M13.2 21.2L22 22M16.4 13.6L25 14.4", w: 2.4 },
]);

const SHIELD =
  "M6.6 8.4Q15.4 10.4 24 4.6Q32.8 10.4 41.4 8.2Q42.4 22 39.4 30.4Q35 40 24 44.6Q13 40 8.6 30.4Q5.6 22 6.6 8.4Z";
/** The same outline in dashes, all of it and its upper half. */
const SKETCHED =
  "M24 4.6Q26.8 6.4 28.8 7.2M32 8.2Q35.1 8.9 37.5 8.8M40.8 8.3Q41.8 9.7 41.6 13.1M41.6 16.5Q41.5 19.8 41.3 22M40.8 25.3Q40.1 28.5 39.3 30.6M37.7 33.6Q36.4 35.7 34.3 37.9M31.7 40.1Q28.7 42.4 27.1 43.1M24.1 44.6Q21.1 43.4 19.2 42.1M16.4 40.2Q14.1 38.4 12.4 36.4M10.4 33.7Q8.9 31.4 8.1 28.8M7.3 25.5Q6.8 22.9 6.5 20M6.4 16.7Q6.3 13.3 6.4 11.2M7.2 8.5Q10.3 9.1 12.7 8.9M16 8.3Q19.1 7.4 21.1 6.3";
const SKETCHED_TOP =
  "M6.5 19.5Q6.6 21.4 7.2 24.9M6.4 16.2Q6.3 13.8 6.5 10.8M7.5 8.6Q10.9 9.1 12.9 8.8M16.2 8.2Q18.9 7.5 21.2 6.3M24.1 4.6Q26.8 6.4 28.8 7.2M32 8.2Q35.2 8.9 37.4 8.8M40.7 8.4Q41.9 9.9 41.6 12.9M41.6 16.2Q41.6 19 41.3 21.6";

const BOLT = "M27.6 11.4L15.4 26.4L22.6 26.6L18 38L33 21.6L25.6 21.2L31.6 11.6Z";

/** Nothing in its way yet. */
export const SHIELD_OPEN = draw("shield-open", [
  { d: SKETCHED, tone: "sub", w: 2 },
  { d: BOLT, fill: "danger", w: 2 },
]);

/** Half of it stands. */
export const SHIELD_RISING = draw("shield-rising", [
  { d: SKETCHED_TOP, tone: "sub", w: 2 },
  {
    d: "M7.2 25.4Q24 23.4 40.8 25.2Q39.8 30.8 34.6 37.4Q30.4 42 24 44.6Q17.4 42 13.2 37.4Q8.4 31.4 7.2 25.4Z",
    fill: "info",
  },
]);

/** It holds. */
export const SHIELD_HOLDS = draw("shield-holds", [
  { d: SHIELD, fill: "success" },
  { d: "M14.4 23.8Q18.6 26 21.6 31.4Q25.4 20.8 34 14.6", w: 3.6 },
]);

/** Known, signed for and left as it is. */
export const SIGNED_FOR = draw("risk-signed-for", [
  { d: "M8.4 4.8L37.4 3.8L39 43L10 44.2Z", fill: "paper" },
  { d: "M14.4 12L31.4 11.4M14.8 18.4L31.8 17.8", tone: "sub", w: 2 },
  { d: "M14 35.2Q17.6 26.6 20 31.6Q21.4 37 24.4 30.4", w: 2.2 },
  { d: ring(33.6, 33.6, 7.4, 7.2, -2.2, 0.3), fill: "warning" },
  { d: "M30.2 33.8L32.8 36.4L37.2 30.6", w: 2.2 },
]);

/** It would hurt. */
export const HARD_HIT = draw("hard-hit", [
  {
    d: "M29.6 2.8L10.4 24.6L20.6 25L13.8 44.6L37.6 19.4L26.6 18.8L36.6 3.2Z",
    fill: "danger",
  },
  { d: "M4 32.6L8.4 31M5.4 41L9.2 37.8M41.4 25.8L45.2 27.6M39 31.8L42.4 35", tone: "sub", w: 1.8 },
]);

/** The machines a service runs on. */
export const SERVERS = draw("servers", [
  { d: "M6.4 5.2L41.4 4.6L41.8 15.2L6.8 15.8Z", fill: "info" },
  { d: "M6.8 18.4L41.6 17.8L41.6 28.6L6.4 29Z", fill: "paper" },
  { d: "M6.4 31.8L41.8 31.2L41.4 42.4L6.8 42.8Z", fill: "info" },
  {
    d: `${dot(12.6, 10.4)}${dot(18, 10.2)}${dot(12.4, 23.6)}${dot(18, 23.4)}${dot(12.6, 37)}${dot(18, 36.8)}`,
    w: 3.4,
  },
  { d: "M25 10.2L36 10M25.2 23.4L35.8 23.2M25 36.8L36 36.6", w: 2 },
]);
