import { dot } from "../../pen";
import { SPOT_VIEWBOX, type InkDrawing } from "../../types";

/** Training Planner: an open toolbox with a hammer and a folding ruler sticking out, and a graduation cap perched on its lid, the tassel swinging. */
const art: InkDrawing = {
  name: "training-planner",
  viewBox: SPOT_VIEWBOX,
  washes: [{ cx: 48, cy: 56, rx: 40, ry: 32, seed: 4408, tone: "plum" }],
  strokes: [
    {
      d: "M14.8 52.2L20.6 37.4L77.4 37L83.2 51.8",
      fill: "accent",
      fillD: "M14.8 52.2L20.6 37.4L77.4 37L83.2 51.8Z",
    },
    { d: "M23.4 54.4L12.6 31.4", tone: "wood", w: 3.6 },
    { d: "M5 30.6L17.4 24.8L19.6 29.2L7.2 35Z", fill: "sub", w: 1.8 },
    { d: "M73.4 54.2L79.6 40L84 42L77.8 56.2Z", fill: "warning", w: 1.8 },
    { d: "M79.6 40L88.6 31.4L91.6 35L84 42Z", fill: "warning", w: 1.8 },
    { d: "M75.6 49.4L77.8 50.4M77.6 45L79.8 46M84.4 36.2L86.2 38M87.2 33.4L89 35.2", w: 1.4 },
    {
      d: "M12.4 52.6L83.6 52.2L80.6 86.4Q80.4 88 78.8 88L17.4 88.4Q15.8 88.4 15.6 86.8Z",
      fill: "accent",
    },
    { d: "M13.6 62.6L82.6 62.2", w: 1.8 },
    { d: "M43.6 62.4L43.8 68.6L52.4 68.4L52.2 62.2", w: 1.8 },
    {
      d: "M38.6 31.6L38.8 37.2Q49.8 41 60.6 37L60.6 31.4",
      fill: "ink",
      fillD: "M38.6 31.6L38.8 37.2Q49.8 41 60.6 37L60.6 31.4Z",
    },
    { d: "M30.4 28.8L49.6 21L69 28.4L49.8 35.8Z", fill: "ink" },
    { d: "M49.8 28.4Q60 29.6 66.4 31.4Q68.4 36 67.6 42.2", tone: "warning", w: 1.8 },
    { d: "M65.6 41.8L67.6 47.6L69.8 42Z", tone: "warning", fill: "warning", w: 1.6 },
    { d: "M71.6 40.8Q73.2 43.4 72.4 46.4", tone: "sub", w: 1.4 },
    { d: dot(49.8, 28.4), w: 3.2 },
  ],
};

export default art;
