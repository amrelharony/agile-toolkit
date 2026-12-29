import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** What a team brings to the Scrum of Scrums; a blocker is the barrier every tool has (`signs.ts`). */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** Dependency: two rings through each other. */
export const LINKED_RINGS = draw("sos-rings", [
  {
    d: "M29.8 24A13.4 13.4 0 1 1 3 24A13.4 13.4 0 1 1 29.8 24ZM23.4 24A7 7 0 1 0 9.4 24A7 7 0 1 0 23.4 24Z",
    fill: "accent2",
  },
  {
    d: "M45 24A13.4 13.4 0 1 1 18.2 24A13.4 13.4 0 1 1 45 24ZM38.6 24A7 7 0 1 0 24.6 24A7 7 0 1 0 38.6 24Z",
    fill: "warning",
  },
  // The first again where it lies over the second.
  {
    d: "M19.2 10.9A13.4 13.4 0 0 1 29.5 21.2M17.9 17.2A7 7 0 0 1 23.2 22.5",
    fill: "accent2",
    fillD: "M19.2 10.9A13.4 13.4 0 0 1 29.5 21.2L23.2 22.5A7 7 0 0 0 17.9 17.2Z",
  },
]);

/** Decision: the post points one way. */
export const ONE_WAY = draw("sos-one-way", [
  { d: "M18.6 45L19.2 4.6L24 4.4L24.2 45Z", fill: "wood" },
  { d: "M6 10.6L35.4 9.8L45 18.6L35.8 27.6L6.4 27.4Z", fill: "accent3" },
  { d: "M14.4 18.8Q18 20.4 20.4 24Q24.2 15.6 31.6 12.8", w: 3 },
  { d: "M8 45Q22 46.4 37 44.8", tone: "sub", w: 1.6 },
]);

/** Update: a megaphone. */
export const MEGAPHONE = draw("sos-megaphone", [
  { d: "M13.4 28.6L20.4 28.8L23.8 41.6L17.2 42.6Z", fill: "sub", w: 2 },
  { d: "M4.6 19.4Q4.4 16.8 7 16.6L15.6 16L16.4 29.6L8 29.6Q5.2 29.4 5 26.8Z", fill: "accent" },
  { d: "M15.6 16L33.6 6.4L35.4 38L16.4 29.6Z", fill: "paper" },
  { d: ring(34.4, 22.2, 3.4, 15.8, -2.2, 0.3, -3), fill: "accent" },
  { d: "M41.4 16.6L45 14M42.4 23L46.4 22.8M41.6 29.2L45 31.6", w: 2.4 },
]);

/** A blocker nobody has moved: the sand is nearly through. */
export const SAND_RUNNING = draw("sos-sand", [
  {
    d: "M12.4 8.8Q12.6 17.8 21.8 23.8Q12.8 30.4 12.4 39.2L35.8 39Q35.4 30 26 23.8Q35.6 17.6 35.8 8.6Z",
    fill: "paper",
  },
  { d: "M18.8 18.4L29.6 18.2Q27.4 20.8 24 22.8Q20.8 21 18.8 18.4Z", fill: "danger", w: 1.4 },
  { d: "M13.6 38.8Q15.2 30.2 24 28.6Q33 30 34.6 38.6Z", fill: "danger", w: 1.4 },
  { d: "M8.6 4.6L39.2 4.2L39.4 9.2L8.8 9.4Z", fill: "wood" },
  { d: "M8.6 39L39.2 38.6L39.4 43.6L8.8 43.8Z", fill: "wood" },
]);

/** A meeting: its day ringed on the calendar. */
export const MEETING_DAY = draw("sos-meeting", [
  { d: "M5.2 9L42.6 8.2L43.2 43.4Q36.6 42 30.4 43.8T16.6 43.6T5 43.8Z", fill: "paper" },
  { d: "M5.2 9L42.6 8.2L42.8 17L5.2 17.6Z", fill: "accent", w: 1.8 },
  { d: "M14.6 4.4L14.8 12M33 4L33.2 11.6", w: 3 },
  {
    d: `${dot(13, 24)}${dot(23, 23.8)}${dot(33.6, 23.6)}${dot(12.8, 34.4)}${dot(34, 34)}`,
    tone: "sub",
    w: 3,
  },
  { d: ring(23.2, 33.4, 6.4, 5.8, -2.2, 0.5), tone: "danger", w: 2.6 },
  { d: dot(23, 33.4), w: 3.6 },
]);
