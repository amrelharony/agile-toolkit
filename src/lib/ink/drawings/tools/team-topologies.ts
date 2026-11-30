import { disc, dot, ring } from "../../pen";
import { SPOT_VIEWBOX, type InkDrawing } from "../../types";

/** Team Types: three rounded lane bars over one wide base bar, two arrows along the lanes, and a round badge joined to them by a dotted line. */
const art: InkDrawing = {
  name: "team-topologies",
  viewBox: SPOT_VIEWBOX,
  washes: [{ cx: 48, cy: 52, rx: 42, ry: 34, seed: 4414, tone: "plum" }],
  strokes: [
    {
      d: "M14.6 66.6L83.4 66.2Q88.6 66.2 88.6 71.4L88.8 79Q88.8 84.2 83.6 84.2L14.8 84.6Q9.6 84.6 9.6 79.4L9.4 71.8Q9.4 66.6 14.6 66.6Z",
      fill: "accent2",
    },
    {
      d: "M15 16.2L57.4 15.8Q62 15.8 62 20.4L62.2 23.6Q62.2 28.2 57.6 28.2L15.2 28.6Q10.6 28.6 10.6 24L10.4 20.8Q10.4 16.2 15 16.2ZM15 32.6L57.4 32.2Q62 32.2 62 36.8L62.2 40Q62.2 44.6 57.6 44.6L15.2 45Q10.6 45 10.6 40.4L10.4 37.2Q10.4 32.6 15 32.6ZM15 49L57.4 48.6Q62 48.6 62 53.2L62.2 56.4Q62.2 61 57.6 61L15.2 61.4Q10.6 61.4 10.6 56.8L10.4 53.6Q10.4 49 15 49Z",
      fill: "accent",
    },
    { d: "M66.4 22.2L77.4 22M73.8 18.4L77.6 22L73.8 25.6", w: 2.2 },
    { d: "M66.4 38.6L77.4 38.4M73.8 34.8L77.6 38.4L73.8 42", w: 2.2 },
    { d: `${dot(66.6, 54.8)}${dot(70.4, 54.6)}${dot(74.2, 54.4)}`, tone: "sub", w: 2.6 },
    { d: ring(83.4, 54.4, 6.4, 6.4, -2.3), fill: "accent3", fillD: disc(83.4, 54.4, 6.4) },
    { d: "M80.4 54.6L82.6 57L86.6 51.8", w: 1.8 },
    { d: "M17.6 75.2L80.6 74.8", tone: "sub", w: 1.5 },
  ],
};

export default art;
