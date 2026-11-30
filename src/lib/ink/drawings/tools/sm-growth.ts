import { turn } from "../../pen";
import { SPOT_VIEWBOX, type InkDrawing } from "../../types";

/** Scrum Master Growth: a door-frame height chart with two dated marks, then and now, joined by an upward arrow, and a checklist card leaning at its foot. */
const art: InkDrawing = {
  name: "sm-growth",
  viewBox: SPOT_VIEWBOX,
  washes: [{ cx: 48, cy: 52, rx: 38, ry: 36, seed: 4407, tone: "plum" }],
  strokes: [
    { d: "M30.6 6.4L43.4 6.2L43.8 90.4L31 90.6Z", fill: "wood" },
    {
      d: "M35.2 12L43.2 12M38.6 18L43.2 18M38.6 24L43.2 24M35.2 30L43.2 30M38.6 36L43.2 36M38.6 42L43.2 42M35.2 48L43.2 48M38.6 54L43.2 54M38.6 60L43.2 60M35.2 66L43.2 66M38.6 72L43.2 72M38.6 78L43.2 78M35.2 84L43.2 84",
      tone: "sub",
      w: 1.4,
    },
    { d: "M10.4 58.6L21.6 58.4L21.8 66.2L10.6 66.4Z", fill: "paper", w: 1.8 },
    { d: "M13 62.4L19.2 62.3", tone: "sub", w: 1.4 },
    { d: "M21.8 62.6L47.4 62.2", tone: "accent", w: 2.6 },
    { d: "M10.4 26.6L21.6 26.4L21.8 34.2L10.6 34.4Z", fill: "paper", w: 1.8 },
    { d: "M13 30.4L19.2 30.3", tone: "sub", w: 1.4 },
    { d: "M21.8 30.6L47.4 30.2", tone: "success", w: 2.6 },
    { d: "M52.6 57.6L52.4 36.4M48.6 40.2L52.4 35.6L56.2 40.2", tone: "success", w: 2.4 },
    {
      d: turn(
        "M50 64L74.8 63.6Q77 63.6 77 65.8L77.4 87Q77.4 89.2 75.2 89.2L50.4 89.6Q48.2 89.6 48.2 87.4L47.8 66.2Q47.8 64 50 64Z",
        -9,
        62,
        77
      ),
      fill: "paper",
    },
    {
      d: turn("M51.6 70L53.6 72.4L57.2 67.6M51.6 77.6L53.6 80L57.2 75.2", -9, 62, 77),
      tone: "success",
      w: 2.2,
    },
    { d: turn("M51.8 82.6L56 86.8M56 82.6L51.8 86.8", -9, 62, 77), tone: "danger", w: 2.2 },
    {
      d: turn("M60.4 70.2L72.4 70M60.4 77.8L71 77.6M60.4 85L69.4 84.8", -9, 62, 77),
      tone: "sub",
      w: 1.5,
    },
  ],
};

export default art;
