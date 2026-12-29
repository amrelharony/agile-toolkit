import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* The two ways to look at the roadmap. */

/** Timeline: the map unfolded, a panel to a quarter, the way across it and the flag at its end. */
export const VIEW_TIMELINE = draw("view-timeline", [
  { d: "M3.4 16.6L16.8 11.8L17 38.8L3.6 43.6Z", fill: "paper" },
  { d: "M16.8 11.8L31 16.4L31.2 43.4L17 38.8Z", fill: "accent" },
  { d: "M31 16.4L44.4 11.6L44.6 38.6L31.2 43.4Z", fill: "paper" },
  {
    d: `${dot(8, 36)}${dot(11.2, 32)}${dot(16, 30.2)}${dot(21, 31)}${dot(25.8, 30.8)}${dot(29.4, 27.8)}${dot(33.8, 26.6)}`,
    w: 2.9,
  },
  { d: "M37.8 28L37.4 4", w: 2.6 },
  { d: "M37.4 4.4L25.6 7.8L37.6 13Z", fill: "danger" },
]);

/** Now, Next, Later: the way ahead, a flag close by and one further on, mountains far off. */
export const VIEW_HORIZONS = draw("view-horizons", [
  { d: "M4.6 23.6L14.4 11.4L20.6 18.4L28.8 8.6L43.4 23.4", fill: "paper", w: 1.9 },
  {
    d: "M3 24.4Q24 20.6 45 24",
    fillD: "M3 24.4Q24 20.6 45 24Q46 35 40.6 40.6Q24 47.4 8 41Q2.4 35 3 24.4Z",
    fill: "moss",
  },
  {
    d: "M8 41.4Q14 36.6 24.6 35.2Q34 33.8 30.6 30.8Q23.6 27.6 27.4 22.6M31 22.6Q28.6 26 33 27.4Q41.6 30 40 34.6Q37.4 39 28 40Q23.6 41 21.6 44",
    fillD:
      "M8 41.4Q14 36.6 24.6 35.2Q34 33.8 30.6 30.8Q23.6 27.6 27.4 22.6L31 22.6Q28.6 26 33 27.4Q41.6 30 40 34.6Q37.4 39 28 40Q23.6 41 21.6 44Q14 43.6 8 41.4Z",
    fill: "paper",
    w: 1.9,
  },
  { d: "M9.4 36.4L9 14.4", w: 2.8 },
  { d: "M9 15L20.6 18.8L9.2 23.8Z", fill: "danger" },
  { d: "M37.6 30L37.4 18.4", w: 2.2 },
  { d: "M37.4 18.8L44.8 21.2L37.6 24.2Z", fill: "danger", w: 1.8 },
]);

/** Where the team stands: at the start of the way. */
export const BOOTS = draw("boots", [
  {
    d: "M20.4 5L33 4.4L33.4 16.4Q34.6 21.6 40.4 23.8Q45 25.8 45 32L21 32.6Z",
    fill: "warning",
  },
  { d: "M20.6 31.8L45.2 31.2L44.8 36L20.6 36.6Z", fill: "wood" },
  { d: "M27.4 10.6L33.2 10.4M27.6 15.6L33.4 15.4", w: 1.8 },
  {
    d: "M5 13L18.4 12.4L18.8 24.6Q20 30 26.6 32.4Q32 34.4 32.2 40L4.4 40.6Q6.8 26.6 5 13Z",
    fill: "warning",
  },
  { d: "M3.4 40.2L32.6 39.6L32.2 44.4L3.6 45Z", fill: "wood" },
  { d: "M11.8 18.8L18.6 18.6M12 23.8L18.8 23.6M13.8 29.2L20.6 27.8", w: 1.9 },
]);

/* A story's card, by how far it is. */

const CARD = "M9.4 5L38.2 4.4L38.8 43.2L9 43.8Z";

export const STORY_BACKLOG = draw("story-backlog", [
  {
    d: "M9.4 12L9.4 5L15.6 4.9M21 4.8L27 4.6M32.4 4.5L38.2 4.4L38.3 11M38.4 17L38.5 23.6M38.6 29.6L38.7 36M38.8 41L38.8 43.2L32 43.4M26 43.5L20 43.6M14.4 43.7L9 43.8L9.1 37M9.2 31L9.2 24.6M9.3 18.6L9.4 16",
    tone: "sub",
  },
]);

export const STORY_TODO = draw("story-todo", [
  { d: CARD, fill: "paper" },
  { d: "M16 14.6L32 14.2M16 22.4L27 22.2", tone: "sub", w: 2.4 },
]);

export const STORY_DOING = draw("story-doing", [
  { d: CARD, fill: "paper" },
  { d: "M9.2 24.8L38.5 24.2L38.8 43.2L9 43.8Z", fill: "accent" },
  { d: "M16 14.6L32 14.2", tone: "sub", w: 2.4 },
]);

export const STORY_REVIEW = draw("story-review", [
  { d: CARD, fill: "accent" },
  { d: "M33.8 34.6L41.4 43.4", w: 3.6 },
  { d: ring(26.6, 26.6, 9.4, 9.2, -2.2, 0.3), fill: "paper" },
]);

export const STORY_DONE = draw("story-done", [
  { d: CARD, fill: "success" },
  { d: "M14.6 25.4Q18.8 28.6 21.4 33.8Q26 21 34 14.6", w: 4.4 },
]);

/** What stands by the way on the near hill. */
export const PINES = draw("pines", [
  { d: "M33.2 34L33.4 43.6", w: 2.6 },
  { d: "M33.4 12.6L42 34.6L24.8 35Z", fill: "moss" },
  { d: "M16.4 34.6L16.6 44", w: 3 },
  { d: "M16.6 4.4L24.4 18L21 18L28 34.6L5 35L12.2 18.4L8.8 18.4Z", fill: "moss" },
  { d: `${dot(9.6, 43.8)}${dot(24, 43.8)}${dot(39.6, 43.6)}`, tone: "sub", w: 2.2 },
]);
