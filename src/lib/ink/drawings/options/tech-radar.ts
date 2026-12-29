import { dot, ring } from "../../pen";
import {
  OPTION_PEN,
  OPTION_VIEWBOX,
  type InkDrawing,
  type InkStroke,
  type InkTone,
} from "../../types";

/** The tech radar's own signs: its rings, its four quadrants and what a blip does on them. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/* ── The rings, as a quarter of the radar ─────────────────────────────── */

/** The middle of the radar, in the drawing's bottom left corner. */
const [X, Y] = [5, 43];
/** Where each ring ends, from the middle. */
const EDGES = [0, 11, 20, 29, 38];

const arc = (r: number) => `M${X} ${Y - r}A${r} ${r} 0 0 1 ${X + r} ${Y}`;
/** One ring's quarter, closed. */
const band = (i: number) => {
  const [r, q] = [EDGES[i + 1], EDGES[i]];
  const back = q === 0 ? `L${X} ${Y}` : `L${X + q} ${Y}A${q} ${q} 0 0 0 ${X} ${Y - q}`;
  return `${arc(r)}${back}Z`;
};

/** One ring picked out of the four, counted from the middle. */
const pickedRing = (name: string, picked: number, fill: InkTone) =>
  draw(name, [
    ...[4, 3, 2, 1]
      .filter((e) => e !== picked + 1 && e !== picked)
      .map((e): InkStroke => ({ d: arc(EDGES[e]), tone: "sub", w: 1.4 })),
    { d: `M${X} ${Y - 38}L${X} ${Y}L${X + 38} ${Y}`, tone: "sub", w: 1.4 },
    { d: band(picked), fill, w: 2.4 },
  ]);

export const RING_ADOPT = pickedRing("ring-adopt", 0, "success");
export const RING_TRIAL = pickedRing("ring-trial", 1, "info");
export const RING_ASSESS = pickedRing("ring-assess", 2, "accent3");
export const RING_HOLD = pickedRing("ring-hold", 3, "danger");

/** All four rings: how the blips are spread over them. */
export const FOUR_RINGS = draw("four-rings", [
  { d: band(3), fill: "danger", w: 2 },
  { d: band(2), fill: "accent3", w: 2 },
  { d: band(1), fill: "info", w: 2 },
  { d: band(0), fill: "success", w: 2 },
]);

/* ── The figures above the radar ──────────────────────────────────────── */

/** One technology, plotted. */
export const BLIP = draw("radar-blip", [
  { d: "M4.4 30.4A27 27 0 0 1 32 4.6M12.4 44A33 33 0 0 1 44.4 14", tone: "sub", w: 1.6 },
  { d: ring(25, 25.4, 9.6, 9.6, -2.2, 0.3), fill: "accent" },
]);

/** One that changed rings lately: the same dot with its tail, as the radar draws it. */
export const MOVED_BLIP = draw("moved-blip", [
  { d: "M4.4 30.8Q11 27.6 17.8 27.2M8 38.4Q14.6 33.6 20.6 32.6M7.4 21.6Q12.6 20.8 18.2 21.8" },
  { d: ring(31, 23.4, 10.4, 10.4, -2.2, 0.3), fill: "accent" },
]);

/** On hold: a hand held up. */
export const HAND_UP = draw("hand-up", [
  {
    d: "M14.4 27.6L13.6 13.4Q14 10.4 16.4 10.6Q18.6 10.8 18.8 13.4L19.4 21.4L19.8 7.4Q20.2 4.4 22.6 4.6Q24.8 4.8 24.8 7.4L25 20.8L26.8 8.4Q27.4 5.8 29.6 6.2Q31.6 6.6 31.4 9L30.4 21.8L33.4 13.8Q34.4 11.6 36.2 12.4Q38 13.2 37.4 15.4L33.8 31.4Q32 39.2 24.6 39.4Q18.4 39.2 14.8 34L7.6 25.4Q6.2 23 8 21.8Q9.8 20.8 11.4 22.8Z",
    fill: "paper",
  },
  { d: "M16.4 38.4L32.4 38L33 44L16.8 44.4Z", fill: "danger" },
]);

/* ── The quadrants ────────────────────────────────────────────────────── */

/** Languages and frameworks: code between its angle brackets. */
export const ANGLE_BRACKETS = draw("angle-brackets", [
  { d: "M4.4 8.6L43.4 8L43.8 40L4.8 40.6Z", fill: "accent2" },
  { d: "M4.6 15.4L43.4 14.8", w: 1.8 },
  { d: `${dot(9.4, 11.8)}${dot(14.4, 11.7)}`, w: 2.6 },
  { d: "M16.8 20.4L9.6 27.4L17 34.2M31.6 20L38.8 26.8L31.8 33.8M27 19.6L21.4 34.8", w: 2.8 },
]);

/** Tools: a spanner. */
export const SPANNER = draw("spanner", [
  {
    d: "M27.4 18.2Q24.2 10.6 30.4 5.8Q34 3.4 38.2 4.2L32.4 10.4L33.6 14.8L38 15.8L43.8 9.6Q45.2 14.4 42 18.2Q37.6 23 30.6 21.2L14.6 40.6Q11.4 44.2 7.6 41.4Q4 38 7.2 34.4Z",
    fill: "warning",
  },
  { d: ring(11.4, 37.2, 1.8, 1.8, -2, 0.3), w: 1.8 },
]);

/** Platforms: slabs to build on, one on the other. */
export const PLATFORM_STACK = draw("platform-stack", [
  { d: "M4 34.4L23.8 27L44 34L24.2 43.4Z", fill: "info" },
  { d: "M4 25L23.8 17.6L44 24.6L24.2 34Z", fill: "info" },
  { d: "M4 14.8L23.8 6.4L44 14.4L24.2 23.8Z", fill: "moss" },
]);

/** Techniques: a pair of compasses, the way a thing is done. */
export const COMPASSES = draw("compasses", [
  { d: "M9.4 41.4Q24 47 40.6 38.6", tone: "sub", w: 1.8 },
  { d: "M20.8 12.6L9.6 41.2L13.4 37.8L25.2 14.4Z", fill: "accent3" },
  { d: "M27.2 12.4L38.8 38.4L34.8 35.6L22.8 14.4Z", fill: "accent3" },
  { d: "M23.8 7L23.6 3.4", w: 3 },
  { d: ring(24, 11.4, 4.6, 4.6, -2.2, 0.3), fill: "paper" },
  { d: "M16 28.6Q24 31.4 31.6 28.2", w: 2 },
]);
