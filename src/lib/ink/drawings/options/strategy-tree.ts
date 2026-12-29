import { disc, dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The Strategy Tree: its three shapes, and where a part of it can be sent. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

/** DIBB: four slips, each hanging on the one before. */
export const LINKED_SLIPS = draw("linked-slips", [
  { d: "M17.4 9.2Q23.4 8.6 23 15.4M27.4 19.4Q33.4 18.8 33 25.6M37 29.6Q41.8 29.4 41.4 35.4", w: 2 },
  { d: "M3.4 4.6L17.2 4L17.6 13.6L3.8 14Z", fill: "accent2" },
  { d: "M13.6 15.2L27.2 14.6L27.6 24.2L14 24.6Z", fill: "warning" },
  { d: "M23.4 25.4L37 24.8L37.4 34.4L23.8 34.8Z", fill: "danger" },
  { d: "M31.2 35.4L44.6 34.8L45 44.4L31.6 44.8Z", fill: "accent" },
  { d: "M7.2 9.2L13.6 8.9M17.4 19.8L23.8 19.5M27.2 30L33.6 29.7M35 40L41.2 39.7", w: 1.7 },
]);

/** A Lean Value Tree: what is seen from far off, and what branches from it. */
export const VISION_TREE = draw("vision-tree", [
  {
    d: "M22.4 17L22.4 29M22.4 28Q22 31 10.6 31.2L10.4 36M22.4 28L22.6 36M22.4 28Q23 31 36 31.2L36.2 36",
    w: 2,
  },
  { d: "M8.6 14.4L29.4 4.4L33 12L12.2 21.2Z", fill: "accent" },
  { d: "M28.4 3.2L36.4 3.4Q39.4 8.6 37.4 14.4L31.8 13.4Z", fill: "warning" },
  { d: "M8.6 14.4Q6 18.6 12.2 21.2", w: 2 },
  { d: "M5 36.2L15.6 35.8L15.9 44L5.3 44.3Z", fill: "accent2" },
  { d: "M17.4 36.2L28 35.8L28.3 44L17.7 44.3Z", fill: "danger" },
  { d: "M30.6 36.2L41.4 35.8L41.7 44L30.9 44.3Z", fill: "accent3" },
]);

/** Hoshin Kanri: the peak ahead, and the needle everybody walks by. */
export const NEEDLE_AND_PEAK = draw("needle-and-peak", [
  { d: "M27.4 44.2L36.2 28.4L45 44Z", fill: "accent2" },
  { d: "M3 44.4L19.6 20.4L35 44.2Z", fill: "accent2" },
  { d: ring(27, 16, 12.4, 12.4, -2.2, 0.3), fill: "paper", fillD: disc(27, 16, 12.4) },
  { d: "M27 5.6L27 7.4M27 24.6L27.1 26.4M16.6 16L18.4 16M35.6 16L37.4 15.9", tone: "sub", w: 1.6 },
  { d: "M33.8 8.2L30.4 18.6L24 13.4Z", fill: "danger", w: 1.8 },
  { d: "M20.4 24L24 13.4L30.4 18.6Z", fill: "paper", w: 1.8 },
]);

/** Where a bet is tried. */
export const FLASK = draw("flask", [
  {
    d: "M20 5.6L20.2 18.4L7.2 39.8Q6.2 44.2 10.6 44.2L37.8 43.8Q42 43.6 40.6 39.4L28.2 18.2L28 5.4",
    fill: "info",
    fillD: "M14.8 27.4L33.6 27L40.6 39.4Q42 43.6 37.8 43.8L10.6 44.2Q6.2 44.2 7.2 39.8Z",
    w: 2.8,
  },
  { d: "M16.6 5L31.4 4.6", w: 3.2 },
  { d: "M14.8 27.4L33.6 27", w: 2 },
  { d: `${dot(21, 36)}${dot(29, 34)}`, w: 4 },
]);

/** Where an initiative is planned. */
export const ON_THE_MAP = draw("on-the-map", [
  {
    d: "M4 27.4L16.4 23.4L31 27.6L43.6 23.6L44 40.4L31.4 44.4L16.8 40.2L4.4 44Z",
    fill: "moss",
    w: 2.6,
  },
  { d: "M16.4 23.4L16.8 40.2M31 27.6L31.4 44.4", w: 1.8 },
  {
    d: "M24 34Q13 21.6 13.2 14Q13.8 4 24 3.8Q34.4 4 34.8 14Q35 21.6 24 34Z",
    fill: "danger",
    w: 2.6,
  },
  { d: ring(24, 13.8, 4, 4, -2.2, 0.3), fill: "paper", fillD: disc(24, 13.8, 4) },
]);
