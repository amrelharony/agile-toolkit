import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The four steps of the plan, and what is put aside or brought along while planning. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Step 1, capacity: the team, and a jug to measure what it can take on. */
export const MEASURED = draw("measured", [
  { d: "M3.6 43.8Q3.8 32 12.2 31.4Q20.8 31.8 21.2 43.6Z", fill: "accent2" },
  { d: ring(12.4, 23.6, 6, 6, -2.2, 0.3), fill: "accent2" },
  { d: "M41.6 17.6Q46.6 17.8 45.8 25.4Q45.2 32.4 39.8 33.6", w: 2.6 },
  { d: "M17.4 8.4L42.2 7.6L39.8 43.4L20.6 44L19.2 16.4Z", fill: "paper" },
  { d: "M19.8 25.6Q25.4 23.6 30.4 25.6T41 24.8L39.8 43.4L20.6 44Z", fill: "accent", w: 1.9 },
  { d: "M33.8 14.4L41.4 14.2M36 20L41.2 19.8M35.4 30.6L40.6 30.4M33.4 36.6L40.2 36.4", w: 1.8 },
]);

/** Step 2, the goal: one flag for the sprint, with the sentence on it. */
export const SPRINT_FLAG = draw("sprint-flag", [
  { d: "M10.6 44L11.4 4.4", w: 2.8 },
  {
    d: "M11.6 6.4Q19.4 2.8 27.2 6Q34.8 9 44 5.6L39.6 16.4L44.2 27Q35 30.2 27.2 27.2Q19.2 24.2 11 27.6Z",
    fill: "accent",
  },
  { d: "M17.6 13.6Q23.4 11.8 31.4 14.6M17.4 20Q22 18.4 27.6 20.2", w: 1.9 },
  { d: "M3.4 44.2Q14 42.4 26.4 44", tone: "sub", w: 1.6 },
]);

/** Step 3, the stories: slips going into the sprint's box. */
export const INTO_THE_BOX = draw("into-the-box", [
  { d: "M8.6 22.4L14.8 17.4L42.4 17L39.8 22.2Z", fill: "wood" },
  { d: "M13.6 7.8L25.2 5.2L28 22.4L16.2 25Z", fill: "paper" },
  { d: "M17.4 12L23.6 10.6M18.2 16.2L22.6 15.2", w: 1.7 },
  { d: "M28.4 10.6L38.6 12.4L36.2 26L26 24.4Z", fill: "accent2" },
  { d: "M5.4 22.8L39.6 22.2L39.4 43.6L6.2 44Z", fill: "wood" },
  { d: "M39.6 22.2L45 17.2L44.6 38.2L39.4 43.6Z", fill: "wood", w: 2 },
  { d: "M16.4 31.2L28.6 31", w: 2.4 },
  { d: "M4 4.4Q8.6 6.2 9.4 12.6M5.8 10.4L9.6 13.8L12 9", tone: "sub", w: 1.8 },
]);

/** Step 4, the commitment: a stamp put on the plan. */
export const STAMPED = draw("stamped", [
  { d: "M5 33.2L40.8 28.8L44.4 41.6L8.4 45.2Z", fill: "paper" },
  { d: "M13.6 38.6L19 41.4L28.8 34.6", tone: "success", w: 3 },
  { d: "M13.6 24.4L34 22.2L34.8 28.8L14.4 31.2Z", fill: "accent" },
  { d: "M20.6 23.4Q21.8 17.6 19.4 13.4L27 12.6Q25.4 17 28 22.6Z", fill: "wood" },
  { d: ring(22.8, 8.6, 6.6, 5.4, -2.2, 0.3), fill: "wood" },
  { d: "M38.4 17.6L42 14.8M39.8 23.4L44.4 22.6", tone: "sub", w: 1.7 },
]);

/** The interrupt buffer: a wall of sandbags against what comes in from the side. */
export const SANDBAGS = draw("sandbags", [
  { d: "M4.4 43.6Q2.8 36.6 8.4 35.8L20.2 35.4Q25 36.2 23.8 43.4Z", fill: "wood" },
  { d: "M25.2 43.4Q23.8 36.4 29.2 35.6L41 35.4Q46 36.4 44.6 43.2Z", fill: "wood" },
  { d: "M14.4 34.6Q12.8 27.4 18.4 26.6L30.4 26.4Q35.2 27.4 33.8 34.4Z", fill: "wood" },
  { d: "M9.4 39.8L18.6 39.4M30.4 39.6L39.6 39.2M19.6 30.8L28.8 30.4", tone: "sub", w: 1.7 },
  { d: "M27.8 4.2L20.6 14.4L26.2 14.2L22 22.6L33 11.6L27 11.8L31.6 4.4Z", fill: "warning", w: 2 },
]);

/** An action from the retro: a note on its way into this sprint. */
export const NOTE_BROUGHT = draw("note-brought", [
  { d: "M4.6 7.4L30.4 5.8L32 31.8L6.2 33.6Z", fill: "warning" },
  { d: "M11 14.8L24.6 14M11.6 20.8L25 20M12 26.8L19.6 26.4", w: 1.9 },
  { d: `${dot(18, 5.4)}`, w: 4 },
  { d: "M19.4 41.8Q34.6 43.4 40.8 31.6M34.4 32.6L41.4 30.2L44 37.2", w: 2.6 },
]);
