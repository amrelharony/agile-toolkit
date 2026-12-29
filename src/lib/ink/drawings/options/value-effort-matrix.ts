import { ring } from "../../pen";
import { OPTION_PEN, OPTION_VIEWBOX, type InkDrawing } from "../../types";

/** What the Value vs Effort Matrix's two scales ask about. */

/** Value: what it is worth. */
export const GEM: InkDrawing = {
  name: "gem",
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes: [
    { d: "M13.4 9.6L34.8 9.2L43.6 19.6L24.2 42.4L4.6 20Z", fill: "accent2" },
    { d: "M16.4 20L24.2 42.4L32 19.8L24.2 9.4Z", fill: "paper", w: 1.8 },
    { d: "M4.6 20Q24 18.8 43.6 19.6", w: 1.8 },
    { d: "M40.6 5.4L42.8 3M44.8 10.4L47 9.8M7.2 6.6L4.8 4.4", tone: "sub", w: 1.8 },
  ],
};

/** Effort: what it takes to lift. */
export const DUMBBELL: InkDrawing = {
  name: "dumbbell",
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes: [
    { d: "M15 22.2L33.2 21.8L33 26.4L15.2 26.6Z", fill: "paper", w: 1.8 },
    { d: "M9.2 12.4L15.2 12.2L15.6 36.2L9.4 36.4Z", fill: "wood" },
    { d: "M32.8 12.2L38.8 12.4L38.8 36.2L32.6 36.4Z", fill: "wood" },
    { d: "M4.4 17.6L9.2 17.4L9.4 31.2L4.6 31.4Z", fill: "plum" },
    { d: "M38.8 17.4L43.6 17.6L43.4 31.2L38.8 31.4Z", fill: "plum" },
    { d: `${ring(24, 24.2, 1.4, 1.6, -2, 0.3)}M6 42.6Q24 44.4 42 42.4`, tone: "sub", w: 1.6 },
  ],
};
