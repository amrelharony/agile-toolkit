import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* ---- A card's class of service, on its corner. A standard card has none. ---- */

/** Expedite: its light is on, everything else makes way. */
const EXPEDITE = draw("class-expedite", [
  { d: "M24 3.4L24 7.8M9 8.4L12.4 12M39 8.2L35.6 11.8M3.6 21L8.4 21.8M44.4 20.6L39.8 21.6", w: 2 },
  { d: "M12.8 32.6Q12 13 24 12.6Q36 13 35.2 32.4Z", fill: "danger" },
  { d: "M19.4 28.6Q19.2 20.4 23.4 18.6", tone: "paper", w: 2.4 },
  { d: "M7.6 32.8L40.2 32.4L41 43.4L7 43.8Z", fill: "sub" },
]);

/** Fixed date: the day on the calendar it can't miss. */
const FIXED_DATE = draw("class-fixed-date", [
  { d: "M5.6 9.8L42.4 9.2L42.8 43.6L5.2 44.2Z", fill: "paper" },
  { d: "M5.6 9.8L42.4 9.2L42.6 20L5.4 20.4Z", fill: "warning" },
  { d: "M14.6 4.8L14.8 14M33.2 4.4L33.4 13.8", w: 3 },
  { d: "M12.4 26.8L13 26.8M20 26.6L20.6 26.6M12.6 36.8L13.2 36.8", tone: "sub", w: 3.4 },
  { d: ring(29.4, 32, 8, 7.4, -2.3, 0.7, -8), tone: "danger", w: 3 },
  { d: dot(29.2, 32.2), w: 4.6 },
]);

/** Intangible: nothing to show today, worth it once it has grown. */
const INTANGIBLE = draw("class-intangible", [
  { d: "M24 29L24.4 15.8", w: 2.8 },
  { d: "M24.2 20.4Q11 21 6.4 8.4Q20.6 6.6 24.2 20.4Z", fill: "moss" },
  { d: "M24.4 15.6Q27 3.6 41.8 5Q38.6 17.6 24.4 15.6Z", fill: "moss" },
  { d: "M13.4 32L34.8 31.8L31.6 44.2L16.8 44.4Z", fill: "wood" },
  { d: "M10.4 26.4L37.6 26L37.8 32L10.6 32.4Z", fill: "wood" },
]);

export const CLASS_ART = {
  expedite: EXPEDITE,
  fixed_date: FIXED_DATE,
  intangible: INTANGIBLE,
} as const;

/* ---- The two boards ---- */

/** Three lanes, and the sprint going round. */
export const SPRINT_BOARD = draw("board-sprint", [
  { d: "M4 6L44 5.4L44.4 42.4L3.6 43Z", fill: "paper" },
  { d: "M17.4 6L17.2 42.8M30.8 5.8L31 42.6", w: 2 },
  { d: "M7.4 12L13.8 11.8L14 20.6L7.6 20.8Z", fill: "accent", w: 1.9 },
  { d: "M7.4 25L13.8 24.8L14 33.6L7.6 33.8Z", fill: "accent", w: 1.9 },
  { d: "M20.8 12L27.4 11.8L27.6 20.6L21 20.8Z", fill: "warning", w: 1.9 },
  { d: "M33.6 17Q35.4 18.4 36.6 21Q38.4 15.6 41.6 11.8", tone: "success", w: 3 },
]);

/** Cards through a narrow place, one after another. */
export const FLOW_BOARD = draw("board-flow", [
  { d: "M3.6 8.6Q14 9 17.6 16.6L30.4 16.4Q34 9 44.4 8.4", w: 2.6 },
  { d: "M3.6 39.8Q14 39.4 17.6 31.8L30.4 31.6Q34 39.2 44.4 39.8", w: 2.6 },
  { d: "M4.6 15.4L12.4 15.2L12.6 23L4.8 23.2Z", fill: "accent", w: 1.9 },
  { d: "M4.8 26.2L12.6 26L12.8 33.4L5 33.6Z", fill: "warning", w: 1.9 },
  { d: "M20 20.2L28 20L28.2 28L20.2 28.2Z", fill: "accent2", w: 1.9 },
  { d: "M33.4 24.4L44.4 24M39.6 19L44.8 24L40 29", w: 2.6 },
]);

/* ---- The figures over the boards ---- */

/** Start to finish, on the watch. */
export const STOPWATCH = draw("kanban-stopwatch", [
  { d: "M20 3.8L28.2 3.6L28.4 8.6L20.2 8.8ZM24.2 8.8L24.2 12", fill: "warning", w: 2 },
  { d: "M36 9.6L40.6 13.8L37.8 16.8", w: 2.4 },
  { d: ring(24.2, 28.4, 16.8, 16.4, -2.2, 0.24), fill: "paper" },
  { d: "M24.2 28.4L24 16.2Q36.4 17 36.2 29.4Q35 36.6 28.6 39.4Z", fill: "accent", w: 1.9 },
]);

/** Most of the cards are in before the line. */
export const BEFORE_THE_LINE = draw("before-the-line", [
  { d: "M4 8.4L13.4 8.2L13.6 20.4L4.2 20.6Z", fill: "accent", w: 2 },
  { d: "M17.6 8.2L27 8L27.2 20.2L17.8 20.4Z", fill: "accent", w: 2 },
  { d: "M4.2 25.4L13.6 25.2L13.8 37.4L4.4 37.6Z", fill: "accent", w: 2 },
  { d: "M17.8 25.2L27.2 25L27.4 37.2L18 37.4Z", fill: "accent", w: 2 },
  { d: "M32.2 3.4L32.4 44.4", tone: "danger", w: 3.2 },
  { d: "M36.6 25L44.8 24.8L45 37L36.8 37.2Z", fill: "paper", w: 2 },
  { d: "M3 43.6L27.4 43.4", tone: "sub", w: 1.6 },
]);

/** Finished cards, on their pile. */
export const DONE_PILE = draw("done-pile", [
  { d: "M9 34L37 32.6L38.4 43.2L8.4 44.2Z", fill: "accent2" },
  { d: "M10.8 26.4L40.4 27.8L39.6 36L10.2 35.4Z", fill: "warning" },
  { d: "M6.6 8.6L38.4 7.2L39.4 27.8L7.4 29.2Z", fill: "paper" },
  { d: "M15.6 17.6Q19.2 19.6 21.4 24.4Q27.6 11.4 42.8 4", tone: "success", w: 4.2 },
]);

/** A card somebody is at work on. */
export const IN_HAND = draw("card-in-hand", [
  { d: "M4.4 9.4L35.4 8.2L36.2 39.6L5.2 40.8Z", fill: "paper" },
  { d: "M10.4 17L27.4 16.4M10.6 24L21 23.6", w: 2.4 },
  { d: "M10.8 31L15.6 30.8", tone: "sub", w: 2.4 },
  { d: "M39.4 11.2L45.2 16.8L27.4 35.8L19.6 38.6L21.8 30.4Z", fill: "warning" },
  { d: "M35.4 15.6L41.2 21.2", w: 2 },
]);

/** What still waits: cards nobody has ticked. */
export const STILL_OPEN = draw("still-open", [
  { d: "M14.6 5.6L43.6 7L42.4 30.8L13.4 29.4Z", fill: "accent" },
  { d: "M9.4 11.4L38.6 12.2L37.8 36.4L8.6 35.6Z", fill: "accent" },
  { d: "M4.6 17.8L33.6 17.2L34.2 42.4L5 43Z", fill: "paper" },
  { d: "M10.4 25.4L27.6 25M10.6 32.2L20.4 32", tone: "sub", w: 2.4 },
]);

/* ---- Designing the board, in seven steps ---- */

/** What isn't working: it hurts, and somebody has stuck a plaster on it. */
const PLASTER = draw("statik-plaster", [
  {
    d: "M7.8 30.6L30.4 7.8Q36.4 3.8 41 8.2Q45 13 40.6 18.6L18 41.2Q12 45 7.4 40.6Q3.6 36 7.8 30.6Z",
    fill: "wood",
  },
  { d: "M15.4 23L23 15.4L33.2 25.8L25.6 33.4Z", fill: "paper" },
  { d: `${dot(24.2, 20.6)}${dot(28.4, 24.8)}${dot(20.2, 24.4)}${dot(24.4, 28.6)}`, w: 2.8 },
  { d: "M8 8L12.4 13M4.4 17.4L10.4 18.2M17.4 3.8L18.4 9.6", tone: "danger", w: 2.6 },
]);

/** What comes in: cards dropping into the tray. */
const IN_TRAY = draw("statik-in-tray", [
  { d: "M17 3.6L37.4 6.4L35.4 21.4L15 18.6Z", fill: "warning" },
  { d: "M9.4 15.6L30.4 13.8L31.8 29.4L10.6 31Z", fill: "paper" },
  { d: "M15 20.4L25.4 19.6M15.4 25.2L21.4 24.8", tone: "sub", w: 2 },
  {
    d: "M3.6 26.4L9.4 26.2L12.6 32.4L35.4 32L38.4 25.8L44.4 25.6L43 43.4L5 43.8Z",
    fill: "accent2",
  },
]);

/** How work moves: from one place to the next, to done. */
const THREE_STOPS = draw("statik-stops", [
  { d: "M3.4 6.4L18.6 6L18.8 18.4L3.6 18.8Z", fill: "paper" },
  { d: "M22.4 12.2Q35.4 11.4 35.8 17.4M31.8 14.4L36 18.6L39.8 14", w: 2.4 },
  { d: "M28.4 21.6L43.6 21.2L43.8 32L28.6 32.4Z", fill: "warning" },
  { d: "M24.4 27Q11.4 26.6 11 30.4M7.4 27.4L11 31.6L15 27.8", w: 2.4 },
  { d: "M3.6 34.4L18.8 34L19 44.4L3.8 44.8Z", fill: "success" },
  { d: "M7.6 39.4L10.4 42L16.6 35.4", w: 2.6 },
]);

/** Classes of service: cards that are treated differently, in the board's own papers. */
const THREE_PAPERS = draw("statik-papers", [
  { d: "M4.4 13.4L19.8 8.6L28 34.6L12.4 39.6Z", fill: "plum" },
  { d: "M28.8 8.4L44 13.8L35.4 39.6L20.2 34.4Z", fill: "warning" },
  { d: "M15.4 13.8L32.4 13.4L33 43L16 43.4Z", fill: "danger" },
  { d: "M24 20L24.2 30.4M24.2 36.2L24.4 36.6", w: 3.6 },
]);

/** The board itself: its lanes, a card in each, and a number over one. */
const WHITEBOARD = draw("statik-whiteboard", [
  { d: "M13.6 38L9.6 45M34.4 37.8L38.8 44.8", w: 2.8 },
  { d: "M3.4 4.6L44.4 4L44.8 38L3 38.6Z", fill: "paper" },
  { d: "M16.8 4.6L16.6 38.2M30.6 4.4L30.8 38.2M3.4 13L44.6 12.4", w: 2 },
  { d: "M6.4 17L13.6 16.8L13.8 24.6L6.6 24.8Z", fill: "accent2", w: 1.8 },
  { d: "M20 17L27.2 16.8L27.4 24.6L20.2 24.8Z", fill: "warning", w: 1.8 },
  { d: "M20.2 27.6L27.4 27.4L27.6 34.8L20.4 35Z", fill: "warning", w: 1.8 },
  { d: "M34 17L41.2 16.8L41.4 24.6L34.2 24.8Z", fill: "success", w: 1.8 },
  { d: "M23.6 6.6L23.8 10.6", w: 2.2 },
]);

/** Trying it out: the day comes round again. */
const ROUND_AGAIN = draw("statik-round-again", [
  { d: "M11.6 14L36.4 13.6L36.8 36.4L11.2 36.8Z", fill: "paper" },
  { d: "M11.6 14L36.4 13.6L36.6 20.6L11.4 21Z", fill: "accent" },
  { d: "M18 10.4L18.2 16.6M30 10.2L30.2 16.4", w: 2.4 },
  { d: "M18.6 28.4Q21 29.6 22.6 32.6Q25.4 26.4 30.4 24", tone: "success", w: 3 },
  { d: "M5.4 30.4Q1.8 16 13.6 7.4Q27.4 0.8 38.6 9.4M39.6 3.6L39.4 10.2L32.6 10", w: 2.6 },
  { d: "M43 18.4Q45.6 32.6 33.8 41.2Q20.6 47.4 9.4 39.4M8.4 45L8.8 38.6L15.4 38.8", w: 2.6 },
]);

/** The pictures of the seven steps, by the step's own id. */
export const STEP_ART: Record<string, InkDrawing> = {
  pain: PLASTER,
  demand: IN_TRAY,
  capability: DONE_PILE,
  workflow: THREE_STOPS,
  classes: THREE_PAPERS,
  design: WHITEBOARD,
  rollout: ROUND_AGAIN,
};
