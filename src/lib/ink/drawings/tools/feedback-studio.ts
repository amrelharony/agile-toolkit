import { turn } from "../../pen";
import { SPOT_VIEWBOX, type InkDrawing } from "../../types";

/** Feedback Studio: a boomerang in flight on a dashed curve back towards a notecard of five scale marks, three filled, with a pencil leaning on it. */
const art: InkDrawing = {
  name: "feedback-studio",
  viewBox: SPOT_VIEWBOX,
  washes: [{ cx: 48, cy: 50, rx: 40, ry: 36, seed: 4403, tone: "plum" }],
  strokes: [
    {
      d: "M30 46L27.5 40.4M26.2 36.1L25.2 31.3M25.1 27.7L25.5 23.7M26.4 20.7L28 17.6M29.7 15.4L32.3 13.1M34.7 11.5L38 10.1M41 9.3L44.8 8.7M48.2 8.6L52.4 8.9M56 9.5L60.4 10.7",
      tone: "sub",
      w: 1.8,
    },
    {
      d: turn(
        "M61.8 31.4L73.2 14.6Q75 12.4 77 14.4L90.6 27.4Q91.4 30.6 87.8 31.2L75.4 20.4L66.2 34Q62.8 35 61.8 31.4Z",
        -14,
        76,
        23
      ),
      fill: "wood",
    },
    { d: "M84.4 12.4Q88.6 14 90.6 17.8M86.6 8.2Q91.4 10 93.4 14.4", tone: "sub", w: 1.6 },
    { d: "M82 34L80.7 37.5M78.9 40L75.7 42.7M72.2 44.7L67 46.7", tone: "sub", w: 1.8 },
    {
      d: "M11.6 49.4L46.4 48.6Q48.6 48.6 48.6 50.8L49 82.2Q49 84.4 46.8 84.4L12 85Q9.8 85 9.8 82.8L9.4 51.6Q9.4 49.4 11.6 49.4Z",
      fill: "paper",
    },
    { d: "M14.4 56.2L34.6 55.8M14.4 77L36.6 76.6", tone: "sub", w: 1.6 },
    {
      d: "M12.6 63.2L18.2 63L18.4 69.4L12.8 69.6ZM19.8 63L25.4 62.8L25.6 69.2L20 69.4ZM27 62.8L32.6 62.6L32.8 69L27.2 69.2Z",
      w: 1.8,
      fill: "accent",
    },
    { d: "M34.2 62.6L39.8 62.4L40 68.8L34.4 69ZM41.4 62.4L47 62.2L47.2 68.6L41.6 68.8Z", w: 1.8 },
    { d: "M45.4 77.6L59.6 58.3L63.8 61.3L49.6 80.7Z", fill: "warning" },
    { d: "M44 84L45.4 77.6L49.6 80.7Z", fill: "wood", w: 1.8 },
    { d: "M57.2 61.5L61.4 64.5", w: 1.6 },
  ],
};

export default art;
