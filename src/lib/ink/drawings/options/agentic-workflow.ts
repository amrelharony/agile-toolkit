import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing, type InkStroke } from "../../types";

/** The kinds of step in an agent's workflow, each a shape of its own on the line. */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

export const AGENT = draw("step-agent", [
  { d: "M24 11.4L24.2 5.6" },
  { d: ring(24.2, 5.4, 1.9, 1.9, -2.2, 0.3), fill: "accent", w: 2 },
  { d: "M8.6 20.4L4.4 20.8L4.2 30.4L8.6 30.6M39.6 20.2L43.6 20.6L43.8 30L39.6 30.4" },
  {
    d: "M14 11.4L34.4 11Q39.8 11.2 40 16.6L40.2 35.4Q39.8 41 34.4 41.2L13.4 41.4Q8 41 8 35.4L8.2 16.8Q8.4 11.8 14 11.4Z",
    fill: "accent",
  },
  { d: ring(17, 22.6, 4.8, 4.8, -2.2, 0.3), fill: "paper", w: 2 },
  { d: ring(31.2, 22.4, 4.8, 4.8, -1.8, 0.3), fill: "paper", w: 2 },
  { d: `${dot(17.6, 23.2)}${dot(31.4, 23)}`, w: 3.8 },
  { d: "M16.6 33.8Q24 35.4 31.6 33.4", w: 2.4 },
]);

export const TOOL = draw("step-tool", [
  {
    d: "M11 6.4L37.6 6Q42.2 6.2 42.4 10.8L42.6 37Q42.2 41.8 37.6 42L10.6 42.4Q5.8 42 5.8 37.2L6 11Q6.2 6.6 11 6.4Z",
    fill: "accent3",
  },
  {
    d: "M36.6 14.6L31.2 20L27.8 16.8L33 11.4Q26 9.4 22.8 14Q20.8 17.4 22.6 21.2L12.4 31.6Q11.2 35.4 14 36.8Q16.2 37.6 18 35.8L27.6 25.6Q32 27 35.6 23.6Q38.6 19.6 36.6 14.6Z",
    fill: "paper",
  },
  { d: dot(15.6, 33), w: 2.6 },
]);

export const HUMAN = draw("step-human", [
  { d: ring(24, 24, 19.4, 19.2, -2.3, 0.3), fill: "moss" },
  {
    d: "M10.8 38Q12 28.4 24 28.2Q36 28.4 37.4 37.8",
    fillD: "M10.8 38Q12 28.4 24 28.2Q36 28.4 37.4 37.8Q24 48.6 10.8 38Z",
    fill: "paper",
  },
  { d: ring(24.2, 18.2, 7, 7.2, -2.1, 0.3), fill: "paper" },
]);

export const BRANCH = draw("step-branch", [
  { d: "M24.2 3.4L44.6 23.8L24 44.6L3.4 24.2Z", fill: "warning" },
  { d: "M24 34.4L24.2 26L14.6 18.4M24.2 26L33.6 18.2", w: 2.6 },
  { d: "M15 25L13.8 17.6L21 17.2M27.2 17L34.4 17.2L33.4 24.6", w: 2.4 },
]);

/** Something fell, and the net has it. */
export const FALLBACK = draw("step-fallback", [
  { d: "M6.4 14.4L6 44M41.8 14L42.2 44", w: 3 },
  {
    d: "M6.4 18.4Q24 41 41.8 18.2",
    fillD: "M6.4 18.4Q24 41 41.8 18.2L42 27Q24 46 6.2 27.2Z",
    fill: "danger",
  },
  { d: "M6.2 27.2Q24 46 42 27" },
  {
    d: "M11.4 23.6L15.6 34.4M17.8 28L20.8 36.4M24 29.6L24 36.6M30.2 28L27.4 36.2M36.6 23.4L32.6 34.2",
    w: 1.6,
  },
  { d: ring(24, 21.4, 7.4, 7.4, -2.2, 0.3), fill: "warning" },
  { d: "M16 9.6L17.6 5M24 8.8L24.2 3.8M32 9.4L30.6 4.8", tone: "sub", w: 1.6 },
]);

export const STEP_ART = {
  agent: AGENT,
  tool: TOOL,
  human: HUMAN,
  branch: BRANCH,
  fallback: FALLBACK,
};
