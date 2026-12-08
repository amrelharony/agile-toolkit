import { SPOT_VIEWBOX, type InkDrawing } from "../../types";

/** Hiring Kit: an upright briefcase with four score boxes along its front, the first three ticked, and a pencil tucked under its handle. */
const art: InkDrawing = {
  name: "hiring-kit",
  viewBox: SPOT_VIEWBOX,
  washes: [{ cx: 48, cy: 56, rx: 42, ry: 32, seed: 4410, tone: "plum" }],
  strokes: [
    { d: "M28.2 27.2L64.2 26.6L64.4 31.2L28.4 31.8Z", fill: "warning", w: 1.8 },
    { d: "M64.2 26.6L71.6 28.8L64.4 31.2Z", fill: "wood", w: 1.8 },
    {
      d: "M28.2 27.2L24.6 27.4Q23.2 29.4 24.6 31.8L28.4 31.8",
      fill: "accent3",
      fillD: "M28.2 27.2L24.6 27.4Q23.2 29.4 24.6 31.8L28.4 31.8Z",
      w: 1.8,
    },
    { d: "M38.4 34.4L38.2 25.6Q38.2 21.8 42 21.8L54 21.6Q57.8 21.6 57.8 25.4L58 34.2", w: 2.6 },
    {
      d: "M18 34.6L78 34Q82.4 34 82.4 38.4L82.8 80.6Q82.8 85 78.4 85L18.4 85.6Q14 85.6 14 81.2L13.6 39Q13.6 34.6 18 34.6Z",
      fill: "wood",
    },
    { d: "M14 47.4L82.6 46.8", w: 1.8 },
    { d: "M44.6 43.6L51.4 43.4L51.6 50.6L44.8 50.8Z", fill: "warning", w: 1.8 },
    {
      d: "M20.4 59.6L29.6 59.4L29.8 69.4L20.6 69.6ZM34.4 59.4L43.6 59.2L43.8 69.2L34.6 69.4ZM48.4 59.2L57.6 59L57.8 69L48.6 69.2ZM62.4 59L71.6 58.8L71.8 68.8L62.6 69Z",
      fill: "paper",
      w: 1.8,
    },
    {
      d: "M22.2 64.2L24.8 67.2L29 60.8M36.2 64L38.8 67L43 60.6M50.2 63.8L52.8 66.8L57 60.4",
      tone: "success",
      w: 2.4,
    },
  ],
};

export default art;
