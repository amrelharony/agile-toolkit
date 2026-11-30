import { SPOT_VIEWBOX, type InkDrawing } from "../../types";

/** Community of Practice Kit: a campfire of three crossed logs under small flames, a curl of smoke, and two mugs on stones beside it. */
const art: InkDrawing = {
  name: "community-of-practice",
  viewBox: SPOT_VIEWBOX,
  washes: [{ cx: 48, cy: 58, rx: 42, ry: 32, seed: 4409, tone: "plum" }],
  strokes: [
    { d: "M14.6 71.4L63.4 71Q66 74 63.4 77L14.6 77.4Q12 74.4 14.6 71.4Z", fill: "wood" },
    {
      d: "M30 70.4Q22.4 60.6 28.8 50.4Q30.4 55.6 34.2 56.6Q31.4 43.4 41.4 32.2Q41.8 43.6 48.2 49.4Q54.6 56.4 51.4 64.6Q49.6 69.4 46 70.6Z",
      fill: "warning",
    },
    {
      d: "M35 70.4Q31.4 63.6 35.6 58.4Q37 61.4 39.2 61.6Q38.4 54.2 43 49.8Q44 56 46.6 59.4Q48.6 64.4 45.6 70.4Z",
      tone: "danger",
      fill: "danger",
      w: 1.8,
    },
    { d: "M15.9 83.2L55.9 67.2Q60.6 69.4 58.1 72.8L18.1 88.8Q13.4 86.6 15.9 83.2Z", fill: "wood" },
    { d: "M22.1 67.2L62.1 83.2Q64.6 86.6 59.9 88.8L19.9 72.8Q17.4 69.4 22.1 67.2Z", fill: "wood" },
    { d: "M42.6 28.4Q36.6 23.6 41.6 18.6Q46.6 13.6 41.4 8.4", tone: "sub", w: 1.8 },
    { d: "M60.4 88.6Q60.6 82.4 68 82.2Q75.4 82.4 75.6 88.4Z", fill: "sub" },
    { d: "M76.4 87Q76.6 80.8 83.4 80.6Q90.2 80.8 90.4 86.8Z", fill: "sub" },
    {
      d: "M62.8 67.6L72.8 67.4L72.6 81Q72.6 82.4 71.2 82.4L64.4 82.4Q63 82.4 63 81Z",
      fill: "accent2",
    },
    { d: "M72.8 70.6Q77.2 70.8 77.2 74.4Q77.2 78 72.6 78.2", w: 2 },
    {
      d: "M78.6 65.8L88.6 65.6L88.4 79.2Q88.4 80.6 87 80.6L80.2 80.6Q78.8 80.6 78.8 79.2Z",
      fill: "accent3",
    },
    { d: "M88.6 68.8Q93 69 93 72.6Q93 76.2 88.4 76.4", w: 2 },
    { d: "M68 62.4Q66 59.4 68.4 56.6M83.6 60.6Q81.6 57.6 84 54.8", tone: "sub", w: 1.4 },
  ],
};

export default art;
