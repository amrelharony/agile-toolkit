import { disc, dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The walking skeleton: the four layers a request goes through, and the bones they are. */

const draw = (name: string, strokes: InkStroke[], pen = OPTION_PEN): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen,
  opaque: true,
  strokes,
});

/** What the user sees and clicks: a page in a window, the pointer on its button. */
const window = draw("layer-ui", [
  {
    d: "M4.4 10.8Q4.4 7.6 7.6 7.6L40.2 7.2Q43.4 7.2 43.4 10.4L43.8 36.4Q43.8 39.6 40.6 39.6L8 40Q4.8 40 4.8 36.8Z",
    fill: "paper",
  },
  {
    d: "M4.4 10.8Q4.4 7.6 7.6 7.6L40.2 7.2Q43.4 7.2 43.4 10.4L43.5 15.4L4.6 15.8Z",
    fill: "accent2",
  },
  { d: `${dot(9.4, 11.7)}${dot(14, 11.6)}`, w: 2.6 },
  { d: "M10.6 21.4L28 21.2", tone: "sub", w: 2 },
  { d: "M10.4 26.8L27.4 26.4L27.6 33.6L10.6 34Z", fill: "accent" },
  { d: "M24.4 28.8L40.6 34.4L33.8 37L31.2 43.8Z", fill: "paper" },
]);

/** What the page calls: a serving hatch, the order pinned up, the parcel put through. */
const hatch = draw("layer-api", [
  { d: "M6.6 7.4L41 7L41.4 33.4L7 33.8Z", fill: "moss" },
  { d: "M6.4 4.6L41.4 4.2L41.6 12L6.6 12.4Z", fill: "paper" },
  { d: "M6.8 8.6L41.2 8.2", tone: "sub", w: 1.6 },
  { d: "M10.6 12.6L17 12.4L17.4 21.4L14 20.2L10.8 21.6Z", fill: "paper", w: 1.8 },
  { d: "M12.6 16.4L15.2 16.3", tone: "sub", w: 1.5 },
  { d: "M20.8 19.2L36.6 18.8L36.8 33.4L21 33.8Z", fill: "warning" },
  { d: "M28.6 19L28.9 33.4", w: 1.8 },
  { d: "M20.9 25.6L36.7 25.2", w: 1.8 },
  { d: "M3.4 34L44.6 33.4L44.8 39.8L3.6 40.4Z", fill: "wood" },
]);

/** Where it is kept: a cabinet, its middle drawer out and full. */
const drawers = draw("layer-data", [
  { d: "M8.8 5L38.8 4.6L39.2 42.6L9.2 43Z", fill: "accent3" },
  { d: "M9 17L38.9 16.6M9.2 31L39 30.6", w: 1.8 },
  { d: "M20.6 10.9L27.6 10.8M20.8 37L27.8 36.9", w: 2.8 },
  { d: "M9.8 21.4L10 14.6L17.6 14.4L18.2 17.4L26.8 17.2L27 13.2L36 13L36.4 21Z", fill: "paper" },
  { d: "M4.6 20.4L43.2 20L43.6 31.8L5 32.2Z", fill: "accent3" },
  { d: "M20.4 26.2L28 26.1", w: 2.8 },
]);

/** How it runs: the boiler in the cellar, its gauge, its fire, the pipe that leaves it. */
const boiler = draw("layer-infra", [
  {
    d: "M23 13.6L34.6 13.4Q41.6 13.6 41.8 20.4L42 42.6L35.6 42.7L35.4 21.4Q35.4 19.6 33.6 19.6L23 19.8Z",
    fill: "info",
  },
  { d: "M9.4 38L9 43.6M22.6 38L23 43.4", w: 2.6 },
  {
    d: "M5.4 15.4Q5.6 6.4 16 6.2Q26.4 6.2 26.6 15.2L26.8 38.4L5.6 38.8Z",
    fill: "wood",
  },
  { d: ring(16, 16.4, 5.2, 5.2, -2.2, 0.3), fill: "paper", fillD: disc(16, 16.4, 5.2) },
  { d: "M16 16.8L18.8 13.8", tone: "danger", w: 2 },
  { d: "M10.4 26L21.8 25.8L22 34.4L10.6 34.6Z", fill: "paper" },
  {
    d: "M13 34.2Q11.8 30.6 16.2 27.4Q16.6 29.8 18.8 30.6Q20.2 32.4 19 34.2Z",
    fill: "danger",
    w: 1.6,
  },
  { d: ring(38.6, 30.4, 4.4, 4.4, -2, 0.3), fill: "warning", fillD: disc(38.6, 30.4, 4.4) },
  { d: "M38.6 27.6L38.7 33.2M35.8 30.5L41.4 30.4", w: 1.6 },
]);

export const LAYER_ART = { ui: window, api: hatch, data: drawers, infra: boiler } as const;

/**
 * One walking skeleton in four parts, a layer each, that lie over one another on
 * the same square. Its pen is finer: it is shown twice as large as a choice.
 */
const BONE_PEN = 1.3;
const bone = (name: string, strokes: InkStroke[]) => draw(name, strokes, BONE_PEN);

const skull = bone("skull", [
  {
    d: "M17.2 8.4Q16.8 3.2 24 3.2Q31.2 3.2 30.8 8.4Q30.8 10.6 29 11.3L28.6 13.8Q24 14.7 19.4 13.8L19 11.3Q17.2 10.6 17.2 8.4Z",
    fill: "accent",
  },
  { d: `${dot(21, 8.4)}${dot(27, 8.4)}`, w: 3.2 },
  { d: "M22.4 12.3L22.4 13.9M24 12.4L24 14M25.6 12.3L25.6 13.9", w: 0.8 },
]);

const ribs = bone("ribs", [
  { d: "M18.4 17.8L13.4 22.4L10.8 27.2", w: 2 },
  { d: "M29.6 17.8L34.4 22.4L39.8 20.4", w: 2 },
  { d: `${dot(10.6, 27.6)}${dot(40.2, 20.2)}`, w: 3.4 },
  { d: "M24 14.4L24 28", w: 2 },
  {
    d: "M18.2 17.4Q24 15.4 29.8 17.4Q31.4 21.4 29 25.4Q24 26.9 19 25.4Q16.6 21.4 18.2 17.4Z",
    fill: "moss",
  },
  { d: "M17.6 20Q24 21.9 30.4 20M18 22.9Q24 24.7 30 22.9", w: 1.5 },
]);

const hips = bone("hips", [
  {
    d: "M16.4 28.2Q19.6 26.6 22.4 29.4L24 30.6L25.6 29.4Q28.4 26.6 31.6 28.2Q32.4 31.2 29.6 32.2Q29.8 35 26.8 35.2Q24.8 35.2 24 33.8Q23.2 35.2 21.2 35.2Q18.2 35 18.4 32.2Q15.6 31.2 16.4 28.2Z",
    fill: "accent3",
  },
  { d: `${dot(21.3, 32.8)}${dot(26.7, 32.8)}`, tone: "paper", w: 2 },
]);

const feet = bone("feet", [
  { d: "M20 35L20.2 38.4L15 40.8", w: 2 },
  { d: "M28.2 35L31.8 38L31.8 41", w: 2 },
  { d: `${dot(20.2, 38.4)}${dot(31.8, 38)}`, w: 2.8 },
  { d: "M12.6 39L16.8 41Q19.2 43 18 44.6L12.4 44.6Q10.6 42.6 12.6 39Z", fill: "warning" },
  { d: "M29.8 40.4L34 40.2Q34.4 41.8 37.6 42.3Q39.6 42.9 39.2 44.6L29.6 44.8Z", fill: "warning" },
]);

export const BONES = { ui: skull, api: ribs, data: hips, infra: feet } as const;
