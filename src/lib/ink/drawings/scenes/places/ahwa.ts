import { disc, dot, ring } from "../../../pen";
import { r1 } from "../../../rng";
import type { InkDrawing, InkScene, InkStroke } from "../../../types";
import { STAGE_PEN, STAGE_VIEWBOX } from "../home-hero";

/** A coffeehouse by night: an arch onto the street, brass lamps, small round tables. */

/** A brass lantern on its chain. */
function lantern(x: number, y: number, k = 1): InkStroke[] {
  const p = (dx: number, dy: number) => `${r1(x + dx * k)} ${r1(y + dy * k)}`;
  return [
    { d: `M${r1(x)} -4L${p(0, 0)}`, w: 1.4, part: "swing" },
    {
      d: `M${p(-6, 6)}Q${p(-5, 0)} ${p(0, -1)}Q${p(5, 0)} ${p(6, 6)}L${p(13, 15)}Q${p(15, 28)} ${p(6, 36)}L${p(-6, 36)}Q${p(-15, 28)} ${p(-13, 15)}Z`,
      fill: "warning",
      w: 2,
      part: "swing",
    },
    {
      d: `M${p(-13, 15)}Q${p(0, 19)} ${p(13, 15)}M${p(-9, 32)}Q${p(0, 35)} ${p(9, 32)}M${p(-4, 17)}Q${p(-7, 25)} ${p(-4, 33)}M${p(4, 17)}Q${p(7, 25)} ${p(4, 33)}`,
      w: 1.3,
      part: "swing",
    },
    { d: `M${p(0, 36)}L${p(0, 42)}`, w: 1.6, part: "swing" },
  ];
}

/** A round table on one leg, with what stands on it. */
function table(x: number, y: number, floor: number): InkStroke[] {
  return [
    { d: `M${r1(x)} ${r1(y + 5)}L${r1(x + 0.4)} ${r1(floor - 6)}`, w: 3 },
    {
      d: `M${r1(x - 15)} ${r1(floor)}Q${r1(x)} ${r1(floor - 13)} ${r1(x + 15)} ${r1(floor - 0.4)}`,
      w: 2.4,
    },
    { d: ring(x, y, 34, 6), fill: "warning", fillD: disc(x, y, 34, 6) },
  ];
}

const glass = (x: number, y: number): InkStroke[] => [
  {
    d: `M${r1(x - 6)} ${r1(y - 15)}L${r1(x + 6)} ${r1(y - 15.4)}L${r1(x + 4.4)} ${r1(y)}L${r1(x - 4.4)} ${r1(y + 0.4)}Z`,
    fill: "danger",
    w: 1.8,
  },
  {
    d: `M${r1(x - 1)} ${r1(y - 20)}Q${r1(x - 4)} ${r1(y - 25)} ${r1(x)} ${r1(y - 29)}Q${r1(x + 3)} ${r1(y - 33)} ${r1(x)} ${r1(y - 38)}`,
    tone: "sub",
    w: 1.4,
    part: "lift",
  },
];

const STREET: InkDrawing = {
  name: "ahwa-street",
  viewBox: STAGE_VIEWBOX,
  pen: STAGE_PEN,
  bleed: true,
  opaque: true,
  washes: [
    { cx: 236, cy: 140, rx: 236, ry: 124, seed: 611, tone: "warning" },
    { cx: 238, cy: 128, rx: 92, ry: 96, seed: 623, tone: "accent2" },
    { cx: 240, cy: 296, rx: 250, ry: 34, seed: 641, tone: "danger" },
  ],
  strokes: [
    { d: "M-4 258.6L484 257.2", w: 2.6 },
    // A tiled floor.
    {
      d: "M40 258L-8 300M104 258L68 330M168 258L152 330M232 258L234 330M296 258L318 330M360 258L402 330M424 258L486 312M-4 276.4L484 275.2M-4 304L484 302.6",
      tone: "sub",
      w: 1.1,
    },
    // The arch, and the street behind it.
    {
      d: "M146.4 258L146 118Q152 62 192 48Q222 40 237.6 22Q254 40 284 48Q324 62 330 118L329.6 257.6",
      fill: "accent2",
      fillD:
        "M146.4 258L146 118Q152 62 192 48Q222 40 237.6 22Q254 40 284 48Q324 62 330 118L329.6 257.6Z",
      w: 3,
    },
    {
      d: "M156.4 258L156 122Q161 72 197 58Q222 50 237.8 35Q254 50 279 58Q315 72 320 122L319.6 257.6",
      tone: "sub",
      w: 1.5,
    },
    // The moon over the houses, the minaret, a lit window or two.
    { d: disc(284, 92, 12), fill: "paper", w: 1.6 },
    {
      d: "M157 176L176 175.6L176.4 158L196 157.8L196.4 188L212 187.6L212.4 142L215 141.4L215.4 118L213 117L213.2 111L223 111L223.2 117L221 118L221.4 141.4L224 142L224.4 172L250 171.6L250.4 192L268 191.6L268.4 164L292 163.6L292.4 180L319 179.6",
      fill: "accent",
      fillD:
        "M157 176L176 175.6L176.4 158L196 157.8L196.4 188L212 187.6L212.4 142L215 141.4L215.4 118L213 117L213.2 111L223 111L223.2 117L221 118L221.4 141.4L224 142L224.4 172L250 171.6L250.4 192L268 191.6L268.4 164L292 163.6L292.4 180L319 179.6L319.4 257L156.6 257Z",
      w: 1.8,
    },
    { d: "M214.4 110.6Q214 101 218.2 97Q222.4 101 222 110.6M218.2 97L218.2 90", w: 1.6 },
    {
      d: "M182 168L190 168L190 178L182 178.2ZM276 174L284 174L284 184.4L276 184.4ZM300 192L308 192L308 202L300 202ZM166 192L173 192L173 201L166 201Z",
      fill: "warning",
      w: 1.3,
    },
  ],
};

const INSIDE: InkDrawing = {
  name: "ahwa-inside",
  viewBox: STAGE_VIEWBOX,
  pen: STAGE_PEN,
  opaque: true,
  strokes: [
    // A string of bulbs from wall to wall.
    { d: "M-4 30Q66 62 142 34M334 34Q404 62 484 28", w: 1.5 },
    {
      d: `${disc(26, 47, 4.4)}${disc(66, 53.6, 4.4)}${disc(106, 50.4, 4.4)}${disc(370, 50.6, 4.4)}${disc(410, 53, 4.4)}${disc(450, 45.4, 4.4)}`,
      fill: "warning",
      w: 1.5,
    },
    // The mirror in its frame.
    { d: "M36 92L104 91L104.6 178L36.6 179Z", fill: "wood", w: 2.6 },
    { d: "M45 101L95.4 100.2L95.8 169L45.6 169.8Z", fill: "paper", w: 1.8 },
    { d: "M54 124L74 104M58 142L88 111", tone: "sub", w: 1.5 },
    { d: "M36 92Q70 72 104 91", fill: "wood", fillD: "M36 92Q70 72 104 91Z", w: 2.2 },
    // The shelf with the pots for the coffee.
    { d: "M356 128L468 126.8L468.4 133.6L356.4 134.6Z", fill: "wood", w: 2 },
    { d: "M368 134L368.4 146M456 133L456.4 145", w: 2 },
    {
      d: "M366 127.6L367.4 112.4L364.4 103.6L385 103L382.4 112L384 127.2Z",
      fill: "warning",
      w: 1.8,
    },
    { d: "M385 107Q396 104 403 97.6", w: 2.6 },
    { d: "M414 127.2L415 113.4L412.4 106L429 105.6L427 113L428 127Z", fill: "danger", w: 1.8 },
    { d: "M412.6 109.4Q404 108 400 112", w: 2.4 },
    { d: "M442 126.8L442.4 112L456.4 111.6L456 126.6Z", fill: "accent", w: 1.8 },
    { d: "M441 111.8L457.6 111.2M449 111L449 107", w: 2 },
    ...lantern(196, 8, 0.86),
    ...lantern(238, -8, 1.1),
    ...lantern(282, 8, 0.86),
    ...table(74, 222, 274),
    ...glass(62, 220),
    ...table(424, 222, 274),
    ...glass(438, 220),
  ],
};

const NEAR: InkDrawing = {
  name: "ahwa-near",
  viewBox: STAGE_VIEWBOX,
  pen: STAGE_PEN,
  opaque: true,
  strokes: [
    // The back of a cane chair, and a tray in the other corner.
    {
      d: "M2 332L4 262Q6 236 34 234.6Q60 236 61.6 262L64 332",
      fill: "wood",
      fillD:
        "M2 332L4 262Q6 236 34 234.6Q60 236 61.6 262L64 332L55 332L53.6 266Q52 245 34 244Q14 245 12.6 266L11 332Z",
      w: 2.4,
    },
    {
      d: "M20 248L24 296M33 244.4L33.4 296M47 248L43 296M12 270L54.6 269.4M12 296.6L55 296",
      w: 1.6,
    },
    { d: ring(438, 322, 42, 9), fill: "warning", fillD: disc(438, 322, 42, 9) },
    ...glass(422, 320),
    ...glass(452, 322),
    { d: `${dot(110, 318)}${dot(118, 322)}`, tone: "sub", w: 3 },
  ],
};

export const AHWA: InkScene = {
  name: "ahwa",
  viewBox: STAGE_VIEWBOX,
  layers: [
    { drawing: STREET, depth: -1, delay: 0, pace: 700 },
    { drawing: INSIDE, depth: 0.35, delay: 200, pace: 1000 },
    { drawing: NEAR, depth: 1.4, delay: 500, pace: 500 },
  ],
};
