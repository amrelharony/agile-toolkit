import { dot, ring } from "../../pen";
import {
  OPTION_PEN,
  OPTION_VIEWBOX,
  type InkDrawing,
  type InkStroke,
  type InkTone,
} from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* ── Delegation: what the leader does at each of the seven levels ─────────── */

/** Tell: said to everybody, not asked. */
export const MEGAPHONE = draw("megaphone", [
  { d: "M14.8 28.4L18 42.4Q21.8 43.8 24.6 41L21.8 30Z", fill: "wood" },
  { d: "M9.4 17.8L30.4 7.4L33.2 36.6L11 29.4Z", fill: "accent2" },
  { d: "M9.4 17.8Q3.8 18.6 4.2 24.2Q5 30 11 29.4Z", fill: "paper" },
  { d: ring(31.8, 22, 3.8, 14.8, -2.3, 0.3, -5), fill: "paper" },
  { d: "M39 13.4L43.8 10.2M40.6 21.6L45 21.4M39.6 29.8L44.2 32.6", tone: "sub", w: 1.9 },
]);

/** Sell: decided, and here is why. */
export const REASONS = draw("reasons", [
  {
    d: "M9.6 4.8Q24 3.4 38.6 4.6Q44.6 5.2 44.2 11.2L43.8 27.6Q43.4 33 37.6 33.2L22.4 33.4L12 43.8L13 33.4L9.6 33.2Q4.2 32.8 4.2 27.4L3.8 11Q4 5.4 9.6 4.8Z",
    fill: "accent3",
  },
  { d: "M10 12.4L12 14.4L15.4 10.2M10 19.8L12 21.8L15.4 17.6M10 27L12 29L15.4 25", w: 1.9 },
  { d: "M20.4 12.6L37 12.2M20.4 19.8L34 19.6M20.4 27L30.4 26.8", w: 2 },
]);

/** Consult: listens first, then decides. */
export const EAR = draw("ear", [
  {
    d: "M16.8 21.8Q14.6 6 28.4 4.6Q42.4 5 42 19Q41.4 26.4 36 31Q32.6 34.2 32.2 38.6Q30.8 45 24.6 44.4Q18.8 43 19.4 36.6Q19.6 31.6 17.8 27.4Z",
    fill: "plum",
  },
  {
    d: "M23.2 18.8Q23 11 29.4 10.4Q36.2 11 35.8 18.4Q35 23.4 30.6 26Q27.4 28.2 28.2 32.4Q28 37 24.2 37",
    w: 2,
  },
  { d: "M26 21Q29.8 18.6 30.8 22.2", w: 1.9 },
  { d: "M11 13.4Q8.2 18.4 10.4 24M6 9.8Q2.4 18 5.4 27.4", tone: "sub", w: 1.9 },
]);

/** Agree: both hands on the same decision. */
export const HANDSHAKE = draw("handshake", [
  {
    d: "M36.8 17.4L27.4 14.4Q23.6 14 20.8 17L16 22.8Q16.2 27 20.4 25.8L26 22.6L35.6 31Z",
    fill: "paper",
  },
  {
    d: "M11 16.8L19 17.6M26 22.6L35.4 31.2Q36 35 32.2 34.8Q31.4 38 28 37Q26 39.8 22.8 37.8L11.6 30.4Z",
    fill: "paper",
    fillD:
      "M11 16.8L19 17.6L16 22.8Q16.2 27 20.4 25.8L26 22.6L35.4 31.2Q36 35 32.2 34.8Q31.4 38 28 37Q26 39.8 22.8 37.8L11.6 30.4Z",
  },
  { d: "M32.2 34.8L26.6 29.6M28 37L22.6 32", w: 1.9 },
  { d: "M3.4 14.8L11.6 13L13.6 32.4L5 33.8Z", fill: "accent2" },
  { d: "M44.8 14.8L36.6 13L34.8 32.6L43.2 34Z", fill: "wood" },
  { d: "M24 8.6L24 4M17.6 9.8L15.8 6M30.4 9.8L32.4 6", tone: "sub", w: 1.8 },
]);

/** Advise: a tip behind the hand; the other one decides. */
export const WHISPER = draw("whisper", [
  { d: "M4 45Q4.4 36.4 13 35.2L21.4 35.4Q28 36.8 28.6 45Z", fill: "accent2" },
  {
    d: "M8.4 21.4Q8 8.8 19 8.4Q29.4 8.6 29.4 18.6L32 23.4L29.4 24.8Q29.6 33.8 19.6 34Q9.4 33 8.4 21.4Z",
    fill: "paper",
  },
  {
    d: "M8.2 21.6Q3.4 6.4 18 4.6Q28.6 3.4 30.4 12.8Q23.8 16.8 17 14.4Q14.6 19.6 11.6 18.8Q9.4 19 8.2 21.6Z",
    fill: "wood",
  },
  { d: dot(24.4, 19.6), w: 3 },
  { d: "M27.4 38Q27.6 29.4 33.6 24.8Q37 24 36 28Q35 33.4 33.6 40.2Z", fill: "paper" },
  { d: `${dot(39, 20.4)}${dot(42.6, 15.4)}${dot(43.4, 23)}`, tone: "sub", w: 2.8 },
]);

/** Inquire: the team has decided, and hands the news up. */
export const NOTE_UP = draw("note-up", [
  { d: "M16.6 36.6L31.8 36L34 45L14.4 45Z", fill: "accent2" },
  { d: "M10.2 4.6L36.6 3.6L37.6 28.8L11 29.8Z", fill: "paper" },
  { d: "M17 15.6L22 20.6L31 9.8", tone: "success", w: 3 },
  {
    d: "M15.8 37.4Q12.2 31 13.4 26.4Q15.6 24 17.6 27Q18.6 23 21.4 25.6Q23.4 22.6 25.4 25.6Q28 23.4 29.4 26.4Q34 27 33.4 32L31.8 37Z",
    fill: "paper",
  },
  { d: "M17.6 27L18 31M21.6 26L22 30.6M25.6 26L25.8 30.6", w: 1.7 },
]);

/** Delegate: the key goes to the team. */
export const KEY_GIVEN = draw("key-given", [
  {
    d: "M21.8 14.6L42.6 24.4L40.8 28.2L36.8 26.4L35.4 29.6L31 27.6L32.2 24.4L20 18.8Z",
    fill: "warning",
  },
  { d: ring(14, 12.6, 9.6, 9.4, -2.3, 0.3), fill: "warning" },
  { d: ring(12, 11.8, 3.4, 3.2, -2.3, 0.3), fill: "paper", w: 1.9 },
  {
    d: "M3.6 35.6Q9.6 31.4 15.6 34.8L24.6 35.4Q29.6 36 28.4 39.4L36.6 34.8Q41.4 33 42.2 36.2Q38 41.8 30.2 44.6L13.4 44.4L3.8 45Z",
    fill: "paper",
  },
  { d: "M28.4 39.4Q25.4 41 19.4 39.8", w: 1.9 },
]);

/** The seven levels' pictures, 1 to 7. */
export const LEVEL_ART: readonly InkDrawing[] = [
  MEGAPHONE,
  REASONS,
  EAR,
  HANDSHAKE,
  WHISPER,
  NOTE_UP,
  KEY_GIVEN,
];

/* ── The ten motivators ───────────────────────────────────────────────────── */

const CURIOSITY = draw("beetle-under-glass", [
  { d: "M31 30.4L34.4 27.2L45 39Q45.2 43.6 40.8 44.4Z", fill: "wood" },
  { d: ring(20, 19.8, 16.6, 16.4, -2.3, 0.3), fill: "paper", w: 2.8 },
  {
    d: "M12.6 16.4L16 18.6M11.6 22.6L15.6 22.6M13.4 28.6L16.4 26M27.4 16L24.2 18.6M28.6 22.4L24.6 22.6M27 28.6L24 26",
    w: 1.8,
  },
  { d: ring(20, 23, 5, 6.4, -2, 0.3), fill: "danger" },
  { d: ring(20, 14.6, 2.8, 2.4, -2, 0.3), fill: "ink", w: 1.8 },
  { d: "M20 17L20.2 29", w: 1.8 },
]);

const HONOUR = draw("upright-shield", [
  {
    d: "M24 3.8Q32.6 8.6 41.4 7.8Q43.4 31.4 24.2 44.8Q5 31.6 6.4 8Q15.6 8.6 24 3.8Z",
    fill: "accent2",
  },
  {
    d: "M24 11Q29.6 14 35 13.6Q35.6 28.4 24.2 37.2Q12.6 28.6 13 13.8Q18.6 14 24 11Z",
    fill: "paper",
    w: 1.9,
  },
  { d: "M24 11L24.2 37", w: 1.8 },
  { d: "M24 11Q29.6 14 35 13.6Q35.6 28.4 24.2 37.2Z", fill: "accent2", w: 1.8 },
]);

const ACCEPTANCE = draw("open-door", [
  { d: "M12.4 40.6L12 4.6L37.6 4.4L37.8 40.6Z", fill: "warning" },
  { d: "M12 4.6L25.6 9.8L26 45L12.4 40.6Z", fill: "wood" },
  { d: dot(22.4, 27), w: 3.4 },
  { d: "M30.2 40.6L34 45L44.6 45L37.8 40.6Z", fill: "danger" },
  { d: "M4 40.8L12.2 40.6M37.8 40.6L45 40.6", tone: "sub", w: 1.8 },
]);

const MASTERY = draw("last-arrow-in", [
  { d: "M10.4 38L6.4 45M31 38L35.4 45", w: 2.6 },
  { d: ring(20.6, 24, 17, 17, -2.2, 0.3), fill: "danger" },
  { d: ring(20.6, 24, 11, 11, -2, 0.3), fill: "paper", w: 1.9 },
  { d: ring(20.6, 24, 5, 5, -2.4, 0.3), fill: "danger", w: 1.9 },
  { d: "M20.8 23.8L38 6.6", w: 2.6 },
  { d: "M35 9.4L35.4 4.4L40.2 3.2L40.8 6.4L44.8 7.2L42.6 11.4L37.6 12Z", fill: "accent" },
]);

const POWER = draw("ships-wheel", [
  {
    d: "M24 9.4L24 3.4M24 38.6L24 44.6M9.4 24L3.4 24M38.6 24L44.6 24M13.6 13.6L9.4 9.4M34.4 34.4L38.6 38.6M34.4 13.6L38.6 9.4M13.6 34.4L9.4 38.6",
    w: 4,
  },
  { d: ring(24, 24, 15.4, 15.4, -2.2, 0.3), fill: "wood" },
  { d: ring(24, 24, 10, 10, -2, 0.3), fill: "paper", w: 1.9 },
  { d: "M24 14L24 34M14 24L34 24M17 17L31 31M31 17L17 31", w: 1.9 },
  { d: ring(24, 24, 4.2, 4.2, -2.4, 0.3), fill: "warning" },
]);

const FREEDOM = draw("bird-away", [
  { d: "M20.6 27.4Q12.4 25.2 8.4 13Q19.6 13.4 27.4 21.4Z", fill: "info" },
  {
    d: "M4 33.6L13.4 30.4Q21.6 20.4 31.4 21.4Q36.8 19 39.6 22.6L45 24.2L39.8 27Q36.4 36.4 23.8 36.2L9.4 38.6Z",
    fill: "accent2",
  },
  { d: "M22.4 28.4Q22.6 14.4 34.6 5.4Q38.8 16.6 31.6 27.6Z", fill: "info" },
  { d: dot(37, 23.6), w: 2.8 },
  { d: "M4.6 20.4L8.6 22.6M6 43.6Q12 45 17 42.8", tone: "sub", w: 1.7 },
]);

const RELATEDNESS = draw("arm-in-arm", [
  { d: "M3.8 45Q3.4 30.6 12 29.6Q19.6 30.4 20 45Z", fill: "accent2" },
  { d: "M28 45Q28.4 30.4 36 29.6Q44.6 30.6 44.4 45Z", fill: "plum" },
  { d: "M14.8 45Q14.8 28.8 24 28.2Q33.4 28.8 33.2 45Z", fill: "accent" },
  { d: ring(11.4, 21.4, 6, 6.2, -2.2, 0.3), fill: "paper" },
  { d: ring(36.8, 21.4, 6, 6.2, -2.2, 0.3), fill: "paper" },
  { d: ring(24, 16.6, 6.8, 7, -2.2, 0.3), fill: "paper" },
  { d: "M8.4 36.4Q15.4 42 21.4 36M27 36Q33 42 39.8 36.4", w: 2.6 },
  {
    d: "M9 23.6Q11.4 25.4 13.6 23.4M21.2 19Q24 21.4 26.8 18.8M34.6 23.4Q36.8 25.4 39.2 23.4",
    w: 1.7,
  },
]);

const ORDER = draw("boxes-in-a-row", [
  { d: "M4.4 21.4L15.2 21.2L15.4 36.2L4.6 36.4Z", fill: "accent2" },
  { d: "M18.6 21.2L29.4 21L29.6 36.2L18.8 36.2Z", fill: "accent2" },
  { d: "M32.8 21L43.6 20.8L43.8 36L33 36.2Z", fill: "accent2" },
  {
    d: "M7.6 25.4L12.2 25.2L12.2 29.4L7.6 29.4ZM21.8 25.2L26.4 25L26.4 29.2L21.8 29.4ZM36 25L40.6 24.8L40.6 29L36 29.2Z",
    fill: "paper",
    w: 1.6,
  },
  { d: "M3 38.4L45 38L45 42L3 42.4Z", fill: "wood" },
  { d: "M4.6 8.6L4.6 15M43.6 8.2L43.6 14.6M4.8 11.8L43.4 11.4", tone: "sub", w: 1.7 },
  { d: "M18.4 9.8L18.6 13.4M29.8 9.6L30 13.2", tone: "sub", w: 1.7 },
]);

const GOAL = draw("flag-on-the-peak", [
  { d: "M26.6 43.2L36.2 24.4L45 42.8Z", fill: "accent2" },
  { d: "M3.2 43.4L20.4 17.8L36.4 43Z", fill: "accent" },
  { d: "M13.8 27.6L17.6 31L21 26.8L24.4 30.6L27.4 28.4L20.4 17.8Z", fill: "paper", w: 1.9 },
  { d: "M20.4 18L20 3.6", w: 2.4 },
  { d: "M20.2 4.2Q26 2.8 33.2 7Q27.4 9.2 20.4 12.4Z", fill: "danger" },
]);

const STATUS = draw("rosette", [
  { d: "M15.6 27.4L9 43.4L16.4 41L20.4 45L25 31Z", fill: "danger" },
  { d: "M32 27.4L39 43.2L31.6 41L27.8 45L23 31Z", fill: "danger" },
  {
    d: "M24 3.6L28.4 6.4L33.6 5.8L35.6 10.6L40.2 13.2L39.2 18.4L41 23.4L36.6 26.2L34.4 31L29.2 30.6L24.6 33.4L20 30.6L14.6 31.2L12.4 26.4L7.8 23.6L9.2 18.6L7.6 13.4L12.4 10.8L14.4 5.8L19.8 6.4Z",
    fill: "warning",
  },
  { d: ring(24.2, 18.4, 8.8, 8.8, -2.2, 0.3), fill: "paper", w: 2 },
  {
    d: "M24.2 12.8L25.9 16.6L30 17L27 19.7L27.8 23.6L24.2 21.6L20.6 23.6L21.4 19.7L18.4 17L22.5 16.6Z",
    fill: "warning",
    w: 1.6,
  },
]);

/** Each motivator's picture, by its id in the deck. */
export const MOTIVATOR_ART: Readonly<Record<string, InkDrawing>> = {
  curiosity: CURIOSITY,
  honour: HONOUR,
  acceptance: ACCEPTANCE,
  mastery: MASTERY,
  power: POWER,
  freedom: FREEDOM,
  relatedness: RELATEDNESS,
  order: ORDER,
  goal: GOAL,
  status: STATUS,
};

/* ── The three piles of values ────────────────────────────────────────────── */

const HEART =
  "M24.4 42.6Q3.6 28.4 5.2 16.4Q7.4 6.2 16.4 7Q21.8 8 24.2 14.4Q27.4 7.2 33.4 6.8Q42.6 7 43 17Q42.8 29.6 24.4 42.6Z";

// The shine tells it from the empty one where a theme leaves the paint out.
const HEART_FULL = draw("heart-full", [
  { d: HEART, fill: "danger", w: 2.6 },
  { d: "M12 20.4Q10.8 14 16.4 12.8", w: 1.9 },
]);
const HEART_HALF = draw("heart-half", [
  { d: HEART, fill: "paper", w: 2.6 },
  {
    d: "M6.2 24.4Q15 21.8 24.4 24.2Q33 26.4 41.2 24.2",
    fill: "danger",
    fillD: "M6.2 24.4Q15 21.8 24.4 24.2Q33 26.4 41.2 24.2Q36.4 34 24.4 42.6Q10.4 33.4 6.2 24.4Z",
    w: 1.8,
  },
]);
const HEART_EMPTY = draw("heart-empty", [{ d: HEART, fill: "paper", w: 2.6 }]);

/** A pile's heart, by its column's id. */
export const PILE_ART: Readonly<Record<string, InkDrawing>> = {
  most: HEART_FULL,
  some: HEART_HALF,
  less: HEART_EMPTY,
};

/** The ribbon on the five values Scrum names itself. */
export const SCRUM_RIBBON = draw("scrum-ribbon", [
  { d: "M14 4.4L34.4 4L34.8 44L24.4 34.6L14.4 44.4Z", fill: "warning" },
  { d: "M31 14.8A7.4 7.4 0 1 0 31.6 22.4", w: 2.2 },
  { d: "M31.8 9.4L31.4 15.6L25.4 15.2", w: 2 },
]);

/* ── The values a team agreed ─────────────────────────────────────────────── */

const pennant = (fill: InkTone) =>
  draw(`pennant-${fill}`, [
    { d: "M9.6 8.8L38.8 8.4L38.4 44.4L24.2 35.8L10 44.8Z", fill },
    { d: "M3.8 8.8L44.4 8", w: 3.4 },
    {
      d: "M24.4 29.4Q14.6 22.8 15.4 17.6Q16.4 13.4 20.4 13.8Q23.2 14.4 24.2 17Q25.8 14 28.6 13.8Q32.8 14 33 18Q32.8 23.4 24.4 29.4Z",
      fill: "paper",
      w: 1.9,
    },
  ]);

/** A pennant for each agreed value, in the team's own order: seven values at most. */
export const PENNANT_ART: readonly InkDrawing[] = (
  ["accent2", "wood", "plum", "moss", "accent3", "accent", "info"] as const
).map(pennant);

/* ── Merit slips ──────────────────────────────────────────────────────────── */

/** One pile to give away, and the smaller ones it makes. */
export const POINTS_SPLIT = draw("points-split", [
  { d: "M4 12.4L4.2 34.6Q12 39.4 19.8 34.4L19.6 12.4Z", fill: "warning" },
  { d: "M4.2 18Q12 22.4 19.6 17.8M4.2 23.6Q12 28 19.6 23.4M4.2 29Q12 33.6 19.8 28.8", w: 1.9 },
  { d: ring(11.8, 12, 7.8, 4, -2.2, 0.3), fill: "warning" },
  { d: "M23 20.4L29.6 12M23.2 24.6L30 24.8M23 29L29.4 37.4", tone: "sub", w: 2 },
  { d: ring(38.6, 9.6, 5.8, 5.6, -2.2, 0.3), fill: "warning" },
  { d: ring(38.8, 24.4, 5.8, 5.6, -1.8, 0.3), fill: "warning" },
  { d: ring(38.6, 39, 5.8, 5.6, -2.4, 0.3), fill: "warning" },
]);

/* ── The five practices, on their tabs ────────────────────────────────────── */

const LEVEL_CARD = draw("tab-delegation", [
  { d: "M17.4 5L40.6 8.4L36.6 41.4L13.4 38.2Z", fill: "paper" },
  { d: "M8 7.4L30.8 5.6L33.8 41L10.8 43Z", fill: "accent2" },
  { d: "M17 13.6L26.8 12.8L20.4 35.8", w: 3.2 },
]);

const CARD_FAN = draw("tab-motivators", [
  { d: "M4 15L18.8 8.6L30 36.6L15.6 42.6Z", fill: "wood" },
  { d: "M44 15.6L29.6 9L17.8 36.8L32.4 43.2Z", fill: "accent2" },
  { d: "M15.8 5.4L32.4 5.2L32.6 35.8L15.8 36Z", fill: "paper" },
  {
    d: "M24.2 13L26.2 17.8L31 18.2L27.2 21.4L28.4 26.2L24.2 23.6L20 26.2L21.2 21.4L17.6 18.2L22.4 17.8Z",
    fill: "warning",
    w: 1.8,
  },
]);

const GRID_CELLS = draw("tab-grid", [
  { d: "M4.6 9L43.4 8.4L43.8 39.4L4.4 39.8Z", fill: "paper" },
  { d: "M17.6 8.8L17.8 23.8L4.6 24L4.6 9Z", fill: "danger", w: 1.9 },
  { d: "M17.8 23.8L30.6 23.6L30.6 39.4L17.8 39.6Z", fill: "accent2", w: 1.9 },
  { d: "M30.4 8.6L43.4 8.4L43.6 23.6L30.6 23.6Z", fill: "accent", w: 1.9 },
  { d: "M17.6 8.8L17.8 39.6M30.4 8.6L30.6 39.4M4.6 24L43.6 23.6", w: 1.9 },
]);

/** Each practice's picture, by its tab. */
export const PRACTICE_ART: Readonly<Record<string, InkDrawing>> = {
  delegation: LEVEL_CARD,
  motivators: CARD_FAN,
  // The pile being split, not a medal: nobody comes first in merit money.
  merit: POINTS_SPLIT,
  values: draw("tab-values", [
    { d: HEART, fill: "danger", w: 2.8 },
    { d: "M11.4 18.4Q11 13.6 15.4 12.6", tone: "paper", w: 2.4 },
  ]),
  grid: GRID_CELLS,
};
