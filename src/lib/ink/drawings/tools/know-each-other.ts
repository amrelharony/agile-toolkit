import { disc, dot, ring } from "../../pen";
import { SPOT_VIEWBOX, type InkDrawing } from "../../types";

/** Know Each Other: an open booklet with a face on one page and lines on the other, a "?" tag on its corner, and a personal map's dot and spokes below. */
const art: InkDrawing = {
  name: "know-each-other",
  viewBox: SPOT_VIEWBOX,
  washes: [{ cx: 50, cy: 50, rx: 40, ry: 34, seed: 4404, tone: "plum" }],
  strokes: [
    {
      d: "M22.6 26.2L22.8 65.4Q38 62.2 52 68.4Q66 62.2 81.2 65.2L81.4 26",
      tone: "accent3",
      fill: "accent3",
      fillD: "M22.8 26.2L22.8 65.4Q38 62.2 52 68.4Q66 62.2 81.2 65.2L81.2 26Z",
    },
    {
      d: "M52 26.4Q42 20.4 26.4 23.2L26.6 61.6Q42 58.4 52 64.6",
      fill: "paper",
      fillD: "M52 26.4Q42 20.4 26.4 23.2L26.6 61.6Q42 58.4 52 64.6Z",
    },
    {
      d: "M52 26.4Q62 20.4 77.6 23.2L77.4 61.6Q62 58.4 52 64.6",
      fill: "paper",
      fillD: "M52 26.4Q62 20.4 77.6 23.2L77.4 61.6Q62 58.4 52 64.6Z",
    },
    { d: "M52 26.6L52 64.4", w: 1.8 },
    { d: ring(39.2, 39.6, 7.6, 7.6, -2.3), w: 1.8 },
    { d: `${dot(36.6, 38.2)}${dot(41.8, 38.2)}`, w: 2.6 },
    { d: "M35.8 42.4Q39.2 45.6 42.6 42.4", w: 1.6 },
    {
      d: "M57.2 32.6Q65 30.6 72.4 32M57.2 39.6Q65 37.6 72.4 39M57.2 46.6Q63 45 68.6 46",
      tone: "sub",
      w: 1.5,
    },
    { d: "M77.4 23.6Q84.2 18.8 86.8 29.6", tone: "sub", w: 1.4 },
    {
      d: "M86.8 26L92.4 31.6L92 47.2Q92 48.8 90.4 48.8L83.4 49Q81.8 49 81.8 47.4L81.4 31.6Z",
      fill: "accent2",
      w: 1.8,
    },
    {
      d: "M84.4 37.4Q84.4 34.8 86.8 34.8Q89.2 34.8 89.2 37Q89.2 38.8 86.8 39.6L86.8 41.4",
      w: 1.6,
    },
    { d: dot(86.8, 44.6), w: 2.4 },
    { d: "M20 78.6L10.2 71.2M20 78.6L11.4 88.4M20 78.6L31.6 86.6", w: 1.8 },
    { d: dot(20, 78.6), w: 5.2 },
    {
      d: `${ring(8.6, 70, 2.6)}${ring(9.8, 89.6, 2.6)}${ring(33.6, 88, 2.6)}`,
      w: 1.6,
      fill: "accent",
      fillD: `${disc(8.6, 70, 2.6)}${disc(9.8, 89.6, 2.6)}${disc(33.6, 88, 2.6)}`,
    },
  ],
};

export default art;
