import { disc, dot, ring } from "../../pen";
import { SPOT_VIEWBOX, type InkDrawing } from "../../types";

/** Reteaming: one ring of four people splitting into two smaller rings along a forked arrow, one person mid-hop between them on a dashed arc. */
const art: InkDrawing = {
  name: "reteaming",
  viewBox: SPOT_VIEWBOX,
  washes: [{ cx: 50, cy: 48, rx: 42, ry: 36, seed: 4415, tone: "plum" }],
  strokes: [
    { d: ring(24, 48, 15, 15, -2.3), fill: "accent2", fillD: disc(24, 48, 15) },
    { d: `${dot(18.6, 42.6)}${dot(29.4, 42.6)}${dot(18.6, 53.4)}${dot(29.4, 53.4)}`, w: 5 },
    { d: "M40.4 48L50.4 48", w: 2.4 },
    { d: "M50.4 48Q57 46.6 64.4 31M50.4 48Q57 49.4 64.4 65", w: 2.4 },
    { d: "M59.2 33.6L64.6 30.6L65.8 36.8M59.2 62.4L64.6 65.4L65.8 59.2", w: 2.4 },
    { d: ring(77, 22, 9.6, 9.6, -2.1), fill: "accent", fillD: disc(77, 22, 9.6) },
    { d: `${dot(73.2, 22)}${dot(80.8, 22)}`, w: 5 },
    { d: ring(77, 74, 9.6, 9.6, -2.5), fill: "accent3", fillD: disc(77, 74, 9.6) },
    { d: dot(77, 74), w: 5 },
    {
      d: "M86.4 27L88.6 31.5M89.8 34.6L91.2 39.1M91.7 53.9L90.8 58.4M89.8 61.4L88 66",
      tone: "sub",
      w: 1.8,
    },
    { d: dot(92, 47.6), w: 5 },
  ],
};

export default art;
