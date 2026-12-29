import { ring, turn } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* ---- A gate on the way out ---- */

const GROUND: InkStroke = { d: "M2.8 44Q24 45.2 45.4 43.8", tone: "sub", w: 1.6 };

/** Not passed yet: the arm is down. */
export const GATE_HOLDS = draw("release-gate-holds", [
  { d: "M14 20.8L45 20L45.2 28.6L14.2 29.6Z", fill: "paper" },
  { d: "M21.4 20.6L28.4 20.4L24.6 29.2L17.8 29.4Z", fill: "warning", w: 1.7 },
  { d: "M35.4 20.2L42.2 20L38.6 28.8L31.8 29Z", fill: "warning", w: 1.7 },
  { d: "M5.4 43.4L5.6 19.6Q5.8 16.8 8.4 16.8L12 16.8Q14.4 17 14.4 19.6L14.8 43.4Z", fill: "wood" },
  { d: ring(10.1, 11, 4, 4, -2, 0.3), fill: "warning", w: 2 },
  GROUND,
]);

/** Passed: the arm is up. */
export const GATE_PASSED = draw("release-gate-passed", [
  { d: "M10 21.6L27.4 2.6L33.4 8L15.6 27.4Z", fill: "paper" },
  { d: "M15.2 16L20 10.8L25.8 16.2L20.8 21.6Z", fill: "success", w: 1.7 },
  { d: "M24 6.4L27.4 2.6L33.4 8L29.8 12Z", fill: "success", w: 1.7 },
  { d: "M5.4 43.4L5.6 25Q5.8 22.2 8.4 22.2L12 22.2Q14.4 22.4 14.4 25L14.8 43.4Z", fill: "wood" },
  { d: "M23.6 31.4Q26.6 34 28.8 38Q34 28.4 42.6 21.4", tone: "success", w: 4.2 },
  GROUND,
]);

/* ---- The release itself ---- */

const BODY = "M24 3.4Q32.4 11.6 31.8 24.6L30.6 35.4L17.6 35.6L16.4 24.8Q15.8 11.6 24 3.4Z";
const NOSE = "M24 3.4Q29.2 8.6 31 15.6L17.2 15.8Q18.9 8.6 24 3.4Z";
const FINS = [
  "M16.5 24.8L9 33.4L9.4 40.4L17.6 35.2Z",
  "M31.8 24.6L39.2 33L38.9 40L30.6 35Z",
] as const;
const NOZZLE = "M20 35.6L28.4 35.4L29.4 39.4L19 39.6Z";

/** On its pad, before it goes. */
export const ROCKET_READY = draw("release-ready", [
  { d: "M13.4 44.4L15.6 38M34.8 44.2L32.8 37.8", tone: "sub", w: 2.2 },
  { d: FINS[0], fill: "accent" },
  { d: FINS[1], fill: "accent" },
  { d: NOZZLE, fill: "sub" },
  { d: BODY, fill: "paper" },
  { d: NOSE, fill: "danger" },
  { d: ring(24.1, 22.4, 3.5, 3.5, -2, 0.3), fill: "info", w: 2 },
  { d: "M4.6 44.6Q24 45.6 43.6 44.2", w: 2.8 },
]);

const LEAN = 38;
const flying = (d: string) => turn(d, LEAN, 24, 22);

/** Out: it is on its way. */
export const ROCKET_AWAY = draw("release-away", [
  { d: flying("M19.4 39.8Q17 45 24.2 51Q31.4 45 29 39.6Z"), fill: "warning" },
  { d: flying(FINS[0]), fill: "accent" },
  { d: flying(FINS[1]), fill: "accent" },
  { d: flying(NOZZLE), fill: "sub" },
  { d: flying(BODY), fill: "paper" },
  { d: flying(NOSE), fill: "danger" },
  { d: ring(24, 22.4, 3.5, 3.5, -2, 0.3), fill: "info", w: 2 },
  { d: "M20.6 43.6L16.6 45.6M5 30.8L3.2 34.6", tone: "sub", w: 2.2 },
]);

/** Taken back: it comes down under its parachute. */
export const ROCKET_BACK = draw("release-back", [
  { d: "M8.4 16.4L20.8 27M39.6 16L27.4 26.8M18.6 16.6L22.6 24.4M29.4 16.4L25.6 24.4", w: 1.7 },
  {
    d: "M8 16.6Q9 3.4 24 3Q39 3.2 40 16.2Q34.6 13.2 29.4 16.6Q24 13 18.6 16.8Q13.2 13.4 8 16.6Z",
    fill: "danger",
  },
  { d: "M18.6 16.6Q19.4 8 24 3Q28.8 8 29.4 16.4", w: 1.7 },
  { d: "M19.6 33.4L15.2 37.6L15.6 42L20.4 39.4Z", fill: "accent" },
  { d: "M28.4 33.2L32.8 37.4L32.4 41.8L27.8 39.2Z", fill: "accent" },
  { d: "M24 23.4Q28.8 28 28.4 34.2L27.8 40L20.4 40.2L19.6 34.4Q19.4 28 24 23.4Z", fill: "paper" },
  { d: ring(24, 32, 2.2, 2.2, -2, 0.3), fill: "info", w: 1.8 },
  { d: "M4.6 45.2Q24 46 43.6 44.8", tone: "sub", w: 1.8 },
]);

/* ---- The figures ---- */

/** Out by the day it was planned for. */
export const DAY_KEPT = draw("release-day-kept", [
  { d: "M5.6 9.4L41.6 8.8L42 41.6L5.8 42.4Z", fill: "paper" },
  { d: "M5.6 9.4L41.6 8.8L41.7 17.8L5.7 18.6Z", fill: "info" },
  { d: "M14.4 5L14.6 12.4M33 4.6L33.2 12", w: 2.8 },
  { d: "M14.6 29.4Q18.4 32.4 20.8 37.2Q26.4 26.8 36.4 20.4", tone: "success", w: 4.2 },
]);

/** What was still to tick when it went. */
export const ONE_LEFT = draw("release-one-left", [
  { d: "M8 8.6L40 8L40.6 44L7.6 44.6Z", fill: "wood" },
  { d: "M12.6 13L35.6 12.6L36 39.6L12.4 40Z", fill: "paper" },
  { d: "M17.6 4.6L30.6 4.4L31.4 11.6L17 11.8Z", fill: "sub" },
  { d: "M15.8 20.2L18 23L22.4 16.8M15.8 28L18 30.8L22.4 24.6", tone: "success", w: 2.8 },
  { d: "M25.6 21L32.4 20.8M25.6 28.6L32.4 28.4", tone: "sub", w: 2.2 },
  { d: "M16.4 33.4L21 33.2L21.2 37.4L16.6 37.6Z", tone: "warning", w: 2 },
  { d: "M25.6 35.8L32.4 35.6", tone: "warning", w: 2.2 },
]);
