import { disc, ring } from "../../../pen";
import { r1 } from "../../../rng";
import type { InkDrawing, InkScene, InkStroke } from "../../../types";
import { STAGE_PEN, STAGE_VIEWBOX } from "../home-hero";

/** The sprint review as it feels: a painted backcloth, red curtains, footlights. */

const CLOTH: InkDrawing = {
  name: "theatre-cloth",
  viewBox: STAGE_VIEWBOX,
  pen: STAGE_PEN,
  bleed: true,
  opaque: true,
  washes: [
    { cx: 240, cy: 140, rx: 214, ry: 122, seed: 811, tone: "accent2" },
    { cx: 240, cy: 296, rx: 250, ry: 34, seed: 833, tone: "wood" },
  ],
  strokes: [
    { d: "M60 40L420 38L420.6 250L60.6 252Z", fill: "paper", w: 2 },
    // Painted on it: hills, a road that goes up them, a sun with a face of its own.
    { d: disc(338, 92, 25), fill: "warning", w: 2 },
    {
      d: "M338 58L338 50M338 126L338 134M304 92L296 92M372 92L380 92M314 68L308.4 62.4M362 116L367.6 121.6M362 68L367.6 62.4M314 116L308.4 121.6",
      tone: "warning",
      w: 2.6,
    },
    {
      d: "M60.6 196Q118 140 186 186Q236 136 310 176Q360 142 420 178",
      fill: "moss",
      fillD: "M60.6 196Q118 140 186 186Q236 136 310 176Q360 142 420 178L420.6 250L60.6 252Z",
      w: 2,
    },
    {
      d: "M60.6 226Q150 186 240 222Q330 192 420.6 220",
      fill: "success",
      fillD: "M60.6 226Q150 186 240 222Q330 192 420.6 220L420.6 250L60.6 252Z",
      w: 2,
    },
    { d: "M206 250Q226 230 196 214Q170 200 196 184Q212 174 204 164", tone: "warning", w: 5 },
    {
      d: "M204 164L204 140M204 141L224 147L204.4 154",
      fill: "danger",
      fillD: "M204 141L224 147L204.4 154Z",
      w: 2,
    },
    {
      d: "M96 84Q100 72 114 74Q124 62 137 71Q152 69 153 82Q160 86 154 91L100 91.6Q90 91 96 84Z",
      fill: "accent2",
      w: 1.8,
    },
    // The boards.
    { d: "M-4 258.6L484 257.2", w: 2.6 },
    {
      d: "M74 262L20 330M130 262L98 330M186 261.6L174 330M242 261.4L244 330M298 261.2L314 330M354 261L386 330M410 260.6L460 330",
      tone: "sub",
      w: 1.4,
    },
  ],
};

/** One half of the curtain, gathered to its side: `to` 1 for the left, -1 for the right. */
function curtain(side: 1 | -1): InkStroke[] {
  const x = (v: number) => r1(side === 1 ? v : 480 - v);
  const m = (...pts: [number, number][]) => pts.map(([a, b]) => `${x(a)} ${b}`).join(" ");
  return [
    {
      d: `M${m([-6, 20])}L${m([-6, 262])}L${m([48, 261])}Q${m([40, 222], [27, 190])}Q${m([74, 132], [98, 26])}Z`,
      fill: "danger",
      part: "sway",
    },
    {
      d: `M${m([14, 26])}Q${m([12, 130], [6, 188])}M${m([36, 28])}Q${m([30, 130], [14, 188])}M${m([60, 28])}Q${m([48, 130], [22, 188])}M${m([10, 200])}Q${m([16, 232], [14, 260])}M${m([20, 199])}Q${m([32, 232], [32, 260])}`,
      w: 1.6,
      part: "sway",
    },
    { d: `M${m([-6, 190])}Q${m([12, 200], [30, 190])}`, tone: "warning", w: 5, part: "sway" },
  ];
}

const CURTAIN: InkDrawing = {
  name: "theatre-curtain",
  viewBox: STAGE_VIEWBOX,
  pen: STAGE_PEN,
  opaque: true,
  strokes: [
    ...curtain(1),
    ...curtain(-1),
    {
      d: "M-6 -6L486 -8L486 26Q456 46 426 27Q395 47 364 27.6Q333 47.6 302 28Q271 48 240 28.4Q209 48 178 28.6Q147 48 116 29Q85 48 54 29Q24 48 -6 28Z",
      fill: "danger",
    },
    {
      d: "M426 27L425 -6M364 27.6L364 -6M302 28L302 -6M240 28.4L240 -6M178 28.6L178 -6M116 29L116 -6M54 29L55 -6",
      w: 1.5,
    },
    {
      d: "M486 26Q456 46 426 27Q395 47 364 27.6Q333 47.6 302 28Q271 48 240 28.4Q209 48 178 28.6Q147 48 116 29Q85 48 54 29Q24 48 -6 28",
      tone: "warning",
      w: 3.4,
    },
  ],
};

const lamp = (x: number): InkStroke[] => [
  {
    d: `M${r1(x - 15)} 330Q${r1(x - 14)} 311 ${r1(x)} 310Q${r1(x + 14)} 311 ${r1(x + 15)} 330Z`,
    fill: "warning",
  },
];

const FOOTLIGHTS: InkDrawing = {
  name: "theatre-footlights",
  viewBox: STAGE_VIEWBOX,
  pen: STAGE_PEN,
  opaque: true,
  strokes: [
    ...[36, 104, 172, 240, 308, 376, 444].flatMap(lamp),
    { d: ring(240, 320, 4, 4, -2.3), tone: "sub", w: 1.4 },
  ],
};

export const THEATRE: InkScene = {
  name: "theatre",
  viewBox: STAGE_VIEWBOX,
  layers: [
    { drawing: CLOTH, depth: -1, delay: 0, pace: 700 },
    { drawing: CURTAIN, depth: 0.35, delay: 200, pace: 800 },
    { drawing: FOOTLIGHTS, depth: 1.4, delay: 600, pace: 400 },
  ],
};
