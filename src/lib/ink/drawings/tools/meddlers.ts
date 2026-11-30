import { disc, ring, turn } from "../../pen";
import { SPOT_VIEWBOX, type InkDrawing } from "../../types";

/** Team Structure Game: a 3×3 board with four tokens on it, and a playing card showing a "?" leaning on its corner. */
const art: InkDrawing = {
  name: "meddlers",
  viewBox: SPOT_VIEWBOX,
  washes: [{ cx: 46, cy: 52, rx: 42, ry: 34, seed: 4416, tone: "plum" }],
  strokes: [
    {
      d: "M13.6 18.4L64.4 17.8Q66.6 17.8 66.6 20L67 72Q67 74.2 64.8 74.2L14 74.8Q11.8 74.8 11.8 72.6L11.4 20.6Q11.4 18.4 13.6 18.4Z",
      fill: "paper",
      w: 2.4,
    },
    { d: "M29.8 18.2L30.2 74.6M48.6 18L49 74.4M11.6 37.2L66.8 36.6M11.8 55.8L66.8 55.4", w: 1.8 },
    { d: ring(20.8, 27.6, 5, 5, -2.3), fill: "accent", fillD: disc(20.8, 27.6, 5) },
    { d: ring(57.8, 27.2, 5, 5, -2), fill: "accent2", fillD: disc(57.8, 27.2, 5) },
    { d: ring(39.4, 46, 5, 5, -2.5), fill: "accent3", fillD: disc(39.4, 46, 5) },
    { d: ring(21, 65, 5, 5, -2.2), fill: "success", fillD: disc(21, 65, 5) },
    {
      d: turn(
        "M64.6 52.4L84.6 52Q87 52 87 54.4L87.4 86Q87.4 88.4 85 88.4L65 88.8Q62.6 88.8 62.6 86.4L62.2 54.8Q62.2 52.4 64.6 52.4Z",
        -12,
        74.8,
        70.4
      ),
      fill: "paper",
    },
    {
      d: turn(
        "M70.4 64.8Q70.4 60 75 60Q79.6 60 79.6 64.4Q79.6 67.8 75.2 69.2L75.2 73",
        -12,
        74.8,
        70.4
      ),
      tone: "danger",
      w: 2.6,
    },
    { d: turn("M75.2 78.4L75.6 78.5", -12, 74.8, 70.4), tone: "danger", w: 3.6 },
  ],
};

export default art;
