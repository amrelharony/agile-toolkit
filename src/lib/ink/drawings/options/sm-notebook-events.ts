import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";
import { person } from "../people";

/** Where a note was noticed. Shown at 32 px beside the event's name, so each is one big thing. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Sprint Planning: the goal's flag stands on the work chosen for it. */
const PLANNING = draw("notebook-planning", [
  { d: "M3.8 30.4L22.6 30L22.8 44L4 44.4Z", fill: "paper", w: 2.6 },
  { d: "M25.2 30L44 29.8L44.2 43.8L25.4 44.2Z", fill: "accent3", w: 2.6 },
  { d: "M14 30L13.6 4", w: 3.2 },
  { d: "M14 4.8Q27 7.4 39.6 12Q27 16.8 14.2 20.6Z", fill: "success", w: 2.6 },
]);

/** Daily Scrum: the team standing together. */
const DAILY = draw("notebook-daily", [
  ...person(11, 18.6, 1.12, "accent2", 2.6),
  ...person(37, 18.6, 1.12, "accent3", 2.6),
  ...person(24, 20.8, 1.52, "accent", 2.6),
]);

/** Refinement: one big item, torn into smaller ones. */
const REFINEMENT = draw("notebook-refinement", [
  { d: "M4 5L44 4.4L44 22.4L4.2 23Z", fill: "accent2", w: 2.6 },
  { d: "M11 13.8L30.6 13.4", w: 2.6 },
  { d: "M4 29.8L20.6 29.4L20.8 43.8L4.2 44.2Z", fill: "paper", w: 2.6 },
  { d: "M27.4 29.4L44 29.2L44.2 43.4L27.6 43.8Z", fill: "paper", w: 2.6 },
]);

/** Sprint Review: what is done, up on the screen. */
const REVIEW = draw("notebook-review", [
  { d: "M17.4 31L9.6 44.4M30.6 31L38.4 44.2", w: 3 },
  { d: "M4.4 4.6L43.6 4.2L43.8 31.4L4.6 31.8Z", fill: "paper", w: 2.8 },
  { d: "M14.4 17.8L21.4 25L34.4 10.6", tone: "success", w: 4.6 },
]);

/** Retrospective: the team looks at itself. */
const RETRO = draw("notebook-retro", [
  { d: "M20.4 31L19.8 42.6Q24 46 28.2 42.6L27.6 31Z", fill: "wood", w: 2.6 },
  { d: ring(24, 18, 14.6, 14.6, -2.3, 0.3), fill: "wood", w: 2.6 },
  { d: ring(24, 18, 10.4, 10.6, -2, 0.3), fill: "info", w: 2 },
  { d: `${dot(20.4, 16)}${dot(27.8, 15.8)}`, w: 3.6 },
  { d: "M19 20.8Q23.8 25.6 29.2 20.6", w: 2.6 },
]);

/** 1:1: two chairs turned to each other. */
const ONE_ON_ONE = draw("notebook-one-on-one", [
  { d: "M3.8 6Q6.6 4 9.4 5.8L11.4 25.4L20.4 25.2L20.8 32L5.8 32.6Z", fill: "accent", w: 2.6 },
  { d: "M8 32.6L6.4 44M18.8 32L20 43.8", w: 3 },
  { d: "M44.2 6Q41.4 4 38.6 5.8L36.6 25.4L27.6 25.2L27.2 32L42.2 32.6Z", fill: "wood", w: 2.6 },
  { d: "M40 32.6L41.6 44M29.2 32L28 43.8", w: 3 },
]);

/** Day to day: the desk, with the screen open and a mug by it. */
const DESK = draw("notebook-desk", [
  { d: "M4.4 10L26.6 9.6L27 32.4L4.6 32.8Z", fill: "info", w: 2.8 },
  { d: "M9.6 17L21 16.8M9.6 23.6L17 23.4", w: 2.6 },
  { d: "M40 22.8Q45 22.6 44.6 26.4Q44 29.6 39.6 29.2", w: 2.6 },
  { d: "M30.8 19.6L40.6 19.4L40 32.8L31.6 33Z", fill: "accent2", w: 2.6 },
  { d: "M36 15Q34.2 12.4 36 9.8Q37.6 7.4 36 4.8", tone: "sub", w: 2.4 },
  { d: "M3.4 34.4L44.8 34", w: 3.6 },
  { d: "M8.4 34.6L8 44M40.2 34.4L40.6 43.8", w: 3 },
]);

/** By the event's id, as notes store it. */
export const EVENT_ART: Readonly<Record<string, InkDrawing | undefined>> = {
  "sprint-planning": PLANNING,
  "daily-scrum": DAILY,
  refinement: REFINEMENT,
  "sprint-review": REVIEW,
  retro: RETRO,
  "one-on-one": ONE_ON_ONE,
  "day-to-day": DESK,
};
