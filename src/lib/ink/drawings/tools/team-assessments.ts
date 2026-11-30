import { disc, dot, ring } from "../../pen";
import { SPOT_VIEWBOX, type InkDrawing } from "../../types";

/** Team Assessments: a hand mirror held up by its handle, three teammates' heads in its glass, and a row of five answer dots, three filled. */
const art: InkDrawing = {
  name: "team-assessments",
  viewBox: SPOT_VIEWBOX,
  washes: [{ cx: 48, cy: 52, rx: 40, ry: 34, seed: 4401, tone: "plum" }],
  strokes: [
    {
      d: "M36.4 58.2L35.6 84.6Q35.6 88.6 40 88.6Q44.4 88.6 44.4 84.6L43.6 58.2Z",
      fill: "wood",
    },
    { d: "M34.8 62.6L45.2 62.4", w: 2 },
    { d: ring(40, 34, 22, 25, -2.3), w: 2.6, fill: "wood", fillD: disc(40, 34, 22, 25) },
    { d: ring(40, 34, 17.4, 20.4, -2), w: 1.6, fill: "paper", fillD: disc(40, 34, 17.4, 20.4) },
    { d: "M27.4 26.6Q29.6 19.8 35 16.8", tone: "sub", w: 1.6 },
    {
      d: "M34 38.8Q40 31.6 46 38.8",
      w: 1.8,
      fill: "accent2",
      fillD: "M34 38.8Q40 31.6 46 38.8Z",
    },
    { d: ring(40, 27, 4, 4, -2.3), w: 1.8, fill: "paper", fillD: disc(40, 27, 4) },
    {
      d: "M26 46Q32 38.4 38 46",
      w: 1.8,
      fill: "accent",
      fillD: "M26 46Q32 38.4 38 46Z",
    },
    { d: ring(32, 33.6, 4.2, 4.2, -2.1), w: 1.8, fill: "paper", fillD: disc(32, 33.6, 4.2) },
    {
      d: "M42 46Q48 38.4 54 46",
      w: 1.8,
      fill: "accent3",
      fillD: "M42 46Q48 38.4 54 46Z",
    },
    { d: ring(48, 33.6, 4.2, 4.2, -2.4), w: 1.8, fill: "paper", fillD: disc(48, 33.6, 4.2) },
    {
      d: `${ring(56.4, 82, 3.2)}${ring(64.6, 82.2, 3.2)}${ring(72.8, 81.8, 3.2)}${ring(81, 82, 3.2)}${ring(89.2, 82.2, 3.2)}`,
      w: 1.8,
    },
    { d: `${dot(56.4, 82)}${dot(64.6, 82.2)}${dot(72.8, 81.8)}`, tone: "plum", w: 4.4 },
  ],
};

export default art;
