import { dot, ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing } from "../../types";

/** The panes of the draggable 2×2s: what a job in that corner is like. */

export const QUICK_WINS: InkDrawing = {
  name: "quick-wins",
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes: [
    { d: "M28 4.6L12.8 26.4L22.6 26L18.4 43.4L36 19.4L25.6 19.8Z", fill: "warning" },
    {
      d: "M6.4 14.6L11 16.4M4.6 24.2L9 23.6M39 31.4L43 33.6M41.4 22.6L45 21.8",
      tone: "sub",
      w: 1.6,
    },
  ],
};

export const BIG_BETS: InkDrawing = {
  name: "big-bets",
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes: [
    { d: "M22.8 16L22.4 4.4L32.4 7.8L22.6 11.6", fill: "danger" },
    { d: "M25.6 42.4L35.4 22.6L45.4 42.2Z", fill: "accent2" },
    { d: "M2.8 42.6L22.6 15.8L38.4 42.4Z", fill: "accent2" },
    { d: "M15.4 25.8L19.4 29.6L22.8 25.4L26.4 29.4L29 26.8L22.6 15.8Z", fill: "paper" },
  ],
};

export const FILL_INS: InkDrawing = {
  name: "fill-ins",
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes: [
    { d: ring(24, 17.4, 7.6, 5.2, -2.2, 0.3, -6), fill: "moss" },
    { d: ring(23.4, 26.8, 11.4, 5.8, -2, 0.3, 4), fill: "wood" },
    { d: ring(24.6, 37, 15.6, 6.4, -2.4, 0.3, -2), fill: "info" },
    { d: "M5 44.6Q24 46 43.6 44.4", tone: "sub", w: 1.6 },
  ],
};

export const TIME_WASTERS: InkDrawing = {
  name: "time-wasters",
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes: [
    {
      d: "M5 39.6Q18 41.6 33.4 40.2Q41.4 39 41.6 29.6Q42.6 24.4 38 24.6Q34 25.2 34.6 31.4",
      fill: "moss",
    },
    { d: ring(21, 28, 12.4, 12, 0.6, 0.2), fill: "plum" },
    { d: "M21.4 28.4Q24.8 25 26.6 28.6Q26.6 34 20.6 33.6Q13.8 32 15.4 25.4Q18.6 19.4 25.4 21.4" },
    { d: "M39.4 24.6L38 18.6M42 25.8L45 20.4", w: 1.8 },
    { d: `${dot(37.8, 17.6)}${dot(45.4, 19.2)}`, w: 3 },
  ],
};

export const KEEP_SATISFIED: InkDrawing = {
  name: "keep-satisfied",
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes: [
    { d: "M8.4 34.6L5.4 14.6L16 23.4L24 9.4L32 23.4L42.8 14.2L39.8 34.4Z", fill: "warning" },
    { d: "M8.8 39.8Q24 41 39.6 39.4" },
    { d: `${dot(5.2, 11.4)}${dot(24, 6)}${dot(43, 11)}`, tone: "danger", w: 3.6 },
  ],
};

export const MANAGE_CLOSELY: InkDrawing = {
  name: "manage-closely",
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes: [
    { d: "M20.6 17.4L44 17.8L43.6 34L38.6 34.2L38.8 41L31.4 34.2L20.8 34Z", fill: "accent2" },
    { d: "M4.4 5.8L29.2 5.4L29 23.6L16.2 23.8L8.6 30.6L9 23.8L4.6 23.6Z", fill: "paper" },
    { d: "M9.6 11.8L23.8 11.4M9.8 17.2L19 17", tone: "sub", w: 1.8 },
    { d: `${dot(32.8, 26)}${dot(37.4, 26)}`, w: 3 },
  ],
};

export const MONITOR: InkDrawing = {
  name: "monitor",
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes: [
    {
      d: "M3.6 25Q13.6 12 24.2 12.2Q35.2 12.4 44.4 24.6Q35 37.4 24 37.4Q13 37 3.6 25Z",
      fill: "paper",
    },
    { d: ring(24, 24.6, 7.4), fill: "accent2" },
    { d: dot(24, 24.6), w: 5 },
    { d: "M11 10.6L13.6 14M23.6 5.6L23.8 9.6M37 10.2L34.4 13.8", tone: "sub", w: 1.6 },
  ],
};

export const KEEP_INFORMED: InkDrawing = {
  name: "keep-informed",
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  strokes: [
    { d: "M4.6 12.6L43.4 12L43 36.6L5 37Z", fill: "info" },
    { d: "M5 13L24 27.8L43.2 12.6" },
    { d: "M5.2 36.6L18.4 23.6M42.8 36.2L29.6 23.4", tone: "sub", w: 1.6 },
  ],
};
