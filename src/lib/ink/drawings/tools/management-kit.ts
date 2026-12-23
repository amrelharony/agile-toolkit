import { SPOT_VIEWBOX, type InkDrawing } from "../../types";

/** Management Kit: a paper crown passed from one open hand to another along a short dashed arc, and seven tally ticks along the bottom. */
const art: InkDrawing = {
  name: "management-kit",
  viewBox: SPOT_VIEWBOX,
  washes: [{ cx: 48, cy: 52, rx: 42, ry: 32, seed: 4411, tone: "plum" }],
  strokes: [
    {
      d: "M3.4 62.6L12.6 61.2Q15.4 55.4 20.6 54Q22.8 54 21.6 56.6L19.4 60.2L33.8 60.6Q36.6 61.2 35.8 63.6Q35 65.6 32 65.8L25.4 66.4Q20.2 72 12.6 72.2L3.6 72.6",
      fill: "paper",
      fillD:
        "M3.4 62.6L12.6 61.2Q15.4 55.4 20.6 54Q22.8 54 21.6 56.6L19.4 60.2L33.8 60.6Q36.6 61.2 35.8 63.6Q35 65.6 32 65.8L25.4 66.4Q20.2 72 12.6 72.2L3.6 72.6Z",
    },
    { d: "M5.6 61.6L6 72.8", tone: "sub", w: 1.6 },
    {
      d: "M92.6 62.6L83.4 61.2Q80.6 55.4 75.4 54Q73.2 54 74.4 56.6L76.6 60.2L62.2 60.6Q59.4 61.2 60.2 63.6Q61 65.6 64 65.8L70.6 66.4Q75.8 72 83.4 72.2L92.4 72.6",
      fill: "paper",
      cut: true,
      fillD:
        "M92.6 62.6L83.4 61.2Q80.6 55.4 75.4 54Q73.2 54 74.4 56.6L76.6 60.2L62.2 60.6Q59.4 61.2 60.2 63.6Q61 65.6 64 65.8L70.6 66.4Q75.8 72 83.4 72.2L92.4 72.6Z",
    },
    { d: "M90.4 61.6L90 72.8", tone: "sub", w: 1.6 },
    {
      d: "M30.8 50.8L31.7 47.7M32.5 45.5L33.5 42.9M34.4 41.1L35.5 39.1M36.4 37.6L37.6 36.2",
      tone: "sub",
      w: 1.8,
    },
    { d: "M39.6 44.2L38.2 28.6L44.8 34.6L51 24.8L57.2 34.6L64 28.6L62.6 44.2Z", fill: "warning" },
    { d: "M39.2 39.8L63 39.6", w: 1.6 },
    { d: "M45.2 32.6Q46.6 30.6 47.6 28.4", tone: "paper", w: 1.4 },
    {
      d: "M33 82.6L33.2 90.2M38 82.4L38.2 90M43 82.6L43.2 90.2M48 82.4L48.2 90M53 82.6L53.2 90.2M58 82.4L58.2 90M63 82.6L63.2 90.2",
      tone: "sub",
      w: 1.8,
    },
  ],
};

export default art;
