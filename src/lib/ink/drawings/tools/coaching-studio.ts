import { turn } from "../../pen";
import { SPOT_VIEWBOX, type InkDrawing } from "../../types";

/** Coaching Studio: a potted sprout whose top curls into a question mark, and a small watering can tipped towards the pot. */
const art: InkDrawing = {
  name: "coaching-studio",
  viewBox: SPOT_VIEWBOX,
  washes: [{ cx: 48, cy: 54, rx: 40, ry: 34, seed: 4402, tone: "plum" }],
  strokes: [
    { d: "M35.6 56.4Q35 46 35.8 34.4" },
    {
      d: "M35.8 34.4Q36 28 40.6 25.4Q46 22.4 45 16.8Q44 11.6 38.6 11.4Q33.2 11.4 32 16.4",
      w: 2,
    },
    { d: "M35.4 48.4Q26.4 50 21.6 42.2Q29.4 38.2 35.4 48.4Z", fill: "success", w: 1.8 },
    { d: "M35.6 41Q40.6 32.4 50.4 33Q48.2 42.4 35.6 41Z", fill: "success", w: 1.8 },
    {
      d: "M18.6 63.8L22.8 87.4Q23 88.6 24.2 88.6L47.8 88.4Q49 88.4 49.2 87.2L53.6 63.6",
      fill: "accent",
      fillD: "M18.6 63.8L22.8 87.4Q23 88.6 24.2 88.6L47.8 88.4Q49 88.4 49.2 87.2L53.6 63.6Z",
    },
    { d: "M15.8 56.6L56.2 56.2L56.4 63.8L16 64.2Z", fill: "accent" },
    {
      d: turn(
        "M67 30L85 29.6Q87 29.6 87 31.6L87.2 45Q87.2 47 85.2 47L67.2 47.4Q65.2 47.4 65.2 45.4L65 32Q65 30 67 30Z",
        -24,
        76,
        38
      ),
      fill: "accent2",
    },
    { d: turn("M87 33.4Q93.4 34 93.4 39Q93.4 44 87.2 44.4", -24, 76, 38) },
    { d: turn("M65.4 43L54.6 32.6", -24, 76, 38), w: 2.4 },
    { d: turn("M51.8 35L57.2 29.8", -24, 76, 38), w: 2.6 },
    { d: "M50.6 47.6L50 50.6M54.2 49.6L53.6 52.6M47.4 51.4L46.8 54", tone: "accent2", w: 1.8 },
  ],
};

export default art;
