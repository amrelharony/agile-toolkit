import { disc, dot, ring } from "../../../pen";
import { r1 } from "../../../rng";
import type { InkDrawing, InkScene, InkStroke } from "../../../types";
import { note, STAGE_PEN, STAGE_VIEWBOX } from "../home-hero";

/** Up on the roof: the Nile with its sails, the pyramids far off, notes pegged out to dry. */

/** A felucca, its sail full. */
function sail(x: number, y: number, k: number): InkStroke[] {
  const p = (dx: number, dy: number) => `${r1(x + dx * k)} ${r1(y + dy * k)}`;
  return [
    {
      d: `M${p(2, -4)}Q${p(-3, -30)} ${p(14, -52)}Q${p(24, -26)} ${p(22, -5)}Z`,
      fill: "paper",
      w: 1.7,
    },
    {
      d: `M${p(-14, -3)}L${p(30, -4)}Q${p(24, 6)} ${p(8, 6.4)}Q${p(-8, 6)} ${p(-14, -3)}Z`,
      fill: "wood",
      w: 1.7,
    },
  ];
}

const SKY: InkDrawing = {
  name: "roof-sky",
  viewBox: STAGE_VIEWBOX,
  pen: STAGE_PEN,
  bleed: true,
  opaque: true,
  washes: [
    { cx: 238, cy: 92, rx: 238, ry: 96, seed: 711, tone: "warning" },
    { cx: 250, cy: 190, rx: 240, ry: 40, seed: 733, tone: "accent2" },
    { cx: 240, cy: 298, rx: 250, ry: 32, seed: 751, tone: "wood" },
  ],
  strokes: [
    { d: disc(338, 98, 27), fill: "warning", tone: "warning", w: 2 },
    // Two clouds, birds.
    {
      d: "M52 62Q56 48 72 50Q82 38 96 47Q112 44 114 58Q122 62 116 68L56 68.6Q46 68 52 62Z",
      fill: "paper",
      w: 1.8,
    },
    {
      d: "M402 46Q408 36 419 39Q428 30 438 39Q450 39 449 49L406 50.4Q399 50 402 46Z",
      fill: "paper",
      w: 1.7,
    },
    {
      d: "M236 52Q240 46 244 51.6Q249 45.6 254 51M262 70Q265 65 269 69.4Q273 64.6 277 69M286 48Q289 43.6 292 47.4Q296 43 299.4 47",
      w: 1.8,
    },
    // The pyramids on the far bank.
    { d: "M120 158L166 104L214 158Z", fill: "warning", w: 2 },
    {
      d: "M166 104L182 158M186 126L214.6 95L262 158",
      fill: "wood",
      fillD: "M186 126L214.6 95L262 158L214 158Z",
      w: 2,
    },
    { d: "M214.6 95L230 158", w: 1.6 },
    { d: "M262 148L276 132L292 158", fill: "warning", fillD: "M254 158L276 132L292 158Z", w: 1.7 },
    // Its palms.
    { d: "M88 158Q90 140 87.4 126M104 158Q103 146 105.6 137", w: 1.8 },
    {
      d: "M87.4 126Q78 120 70 126M87.4 126Q84 114 76 112M87.4 126Q90 114 98 113M87.4 126Q97 121 103 128M105.6 137Q98 133 93 138M105.6 137Q106 128 112 126M105.6 137Q113 133 118 139",
      tone: "success",
      w: 2,
    },
    { d: "M-4 158.8L484 157.4", w: 2 },
    // The river.
    {
      d: "M-4 158L484 157L484 214L-4 215Z",
      fill: "accent2",
      w: 1.2,
      tone: "sub",
    },
    {
      d: "M18 176L48 175.6M70 190L112 189.4M196 176.4L222 176M250 194L300 193.4M356 178L392 177.4M420 194L462 193.6M136 200L160 199.6",
      tone: "sub",
      w: 1.5,
    },
    ...sail(76, 186, 0.86),
    ...sail(396, 190, 1.05),
  ],
};

const PARAPET: InkDrawing = {
  name: "roof-parapet",
  viewBox: STAGE_VIEWBOX,
  pen: STAGE_PEN,
  opaque: true,
  strokes: [
    // The wall round the roof, pierced with a pattern.
    { d: "M-4 214L484 212.6L484 258L-4 259.4Z", fill: "paper", w: 2.4 },
    { d: "M-4 206.4L484 205L484 213.4L-4 214.6Z", fill: "wood", w: 2.2 },
    {
      d: "M20 250L20 232Q30 221 40 232L40 250ZM64 250L64 232Q74 221 84 232L84 250ZM108 249.6L108 231.6Q118 220.6 128 231.6L128 249.6ZM152 249.6L152 231.6Q162 220.6 172 231.6L172 249.6ZM196 249.4L196 231.4Q206 220.4 216 231.4L216 249.4ZM240 249.4L240 231.4Q250 220.4 260 231.4L260 249.4ZM284 249L284 231Q294 220 304 231L304 249ZM328 249L328 231Q338 220 348 231L348 249ZM372 248.8L372 230.8Q382 219.8 392 230.8L392 248.8ZM416 248.6L416 230.6Q426 219.6 436 230.6L436 248.6ZM458 248.4L458 230.4Q468 219.4 478 230.4L478 248.4Z",
      fill: "accent2",
      w: 1.6,
    },
    { d: "M-4 259L484 257.6", w: 2.4 },
    {
      d: "M84 262L44 330M206 262L192 330M322 262L338 330M424 262L470 330M-4 290L78 289.6M262 284L346 283.4",
      tone: "sub",
      w: 1.2,
    },
    // The washing line: this sprint's notes, pegged out.
    { d: "M24 206L24.6 76M20 82L30 81.6", w: 3.2 },
    { d: "M458 205L457.6 74M452 79.6L463 79.4", w: 3.2 },
    { d: "M24.6 84Q240 124 457.6 81.6", w: 1.6 },
    ...note(56, 94, "accent", { w: 28, h: 26, lean: 0.09 }),
    ...note(98, 99.4, "warning", { w: 28, h: 26, lean: 0.07, part: "sway" }),
    ...note(142, 103, "plum", { w: 28, h: 26, lean: 0.03 }),
    ...note(322, 104, "success", { w: 28, h: 26, lean: -0.04, part: "sway" }),
    ...note(368, 100, "accent3", { w: 28, h: 26, lean: -0.08 }),
    ...note(410, 94.6, "warning", { w: 28, h: 26, lean: -0.11 }),
    {
      d: "M62 91L62.4 99M78 93L78.4 101M104 97L104.4 105M120 99L120.4 107M148 101L148.4 109M164 102L164.4 109M328 102L328.4 109M344 101L344.4 108M374 98L374.4 106M390 96L390.4 104M416 92L416.4 100M432 90L432.4 98",
      tone: "wood",
      w: 2.6,
    },
  ],
};

const POTS: InkDrawing = {
  name: "roof-pots",
  viewBox: STAGE_VIEWBOX,
  pen: STAGE_PEN,
  opaque: true,
  strokes: [
    {
      d: "M452 292Q440 262 418 254Q420 284 446 294M456 292Q450 256 466 232Q482 260 462 293M464 293Q472 268 492 260",
      fill: "success",
      fillD:
        "M452 292Q440 262 418 254Q420 284 446 294ZM456 292Q450 256 466 232Q482 260 462 293ZM464 293Q472 268 492 260L488 290Z",
      part: "sway",
    },
    { d: "M426 294.4L486 293.4L484 330L434 330.4Z", fill: "danger" },
    { d: "M423 294.6L486 293.2", w: 3.4 },
    // Yesterday's paper boat.
    { d: "M16 316L64 315L54 330L26 330.4Z", fill: "paper" },
    { d: "M28 315.6L40.4 296L52 315", fill: "paper", fillD: "M28 315.6L40.4 296L52 315Z" },
    { d: `${dot(82, 322)}${dot(404, 320)}`, tone: "sub", w: 3 },
    { d: ring(396, 312, 3.4, 3.4), w: 1.4, tone: "sub" },
  ],
};

export const ROOF: InkScene = {
  name: "roof",
  viewBox: STAGE_VIEWBOX,
  layers: [
    { drawing: SKY, depth: -1, delay: 0, pace: 800 },
    { drawing: PARAPET, depth: 0.35, delay: 250, pace: 1000 },
    { drawing: POTS, depth: 1.4, delay: 500, pace: 500 },
  ],
};
