import { disc, dot, ring } from "../../../pen";
import { r1 } from "../../../rng";
import type { InkDrawing, InkScene, InkStroke } from "../../../types";
import { STAGE_PEN, STAGE_VIEWBOX } from "../home-hero";

/** Where things get built and mended: a wall of tools, shelves, a machine with its lamps. */

/** A cog of eight teeth. */
function cog(x: number, y: number, r: number, tone: "accent" | "warning" | "danger"): InkStroke[] {
  const teeth = Array.from({ length: 8 }, (_, i) => {
    const at = (a: number, k: number) =>
      `${r1(x + Math.cos(a) * r * k)} ${r1(y + Math.sin(a) * r * k)}`;
    const a = (i * Math.PI) / 4;
    return `${i ? "L" : "M"}${at(a - 0.24, 1)}L${at(a - 0.17, 1.3)}L${at(a + 0.17, 1.3)}L${at(a + 0.24, 1)}`;
  }).join("");
  return [
    { d: `${teeth}Z`, fill: tone, w: 2 },
    { d: ring(x, y, r * 0.38), fill: "paper", fillD: disc(x, y, r * 0.38), w: 1.8 },
  ];
}

const WALL: InkDrawing = {
  name: "workshop-wall",
  viewBox: STAGE_VIEWBOX,
  pen: STAGE_PEN,
  bleed: true,
  opaque: true,
  washes: [
    { cx: 238, cy: 140, rx: 236, ry: 122, seed: 911, tone: "wood" },
    { cx: 120, cy: 90, rx: 90, ry: 70, seed: 923, tone: "warning" },
    { cx: 240, cy: 296, rx: 250, ry: 34, seed: 941, tone: "accent2" },
  ],
  strokes: [
    { d: "M-4 258.6L484 257.2", w: 2.6 },
    {
      d: "M90 262L50 330M206 262L192 330M322 262L338 330M424 262L470 330M-4 290L78 289.6M262 284L346 283.4",
      tone: "sub",
      w: 1.2,
    },
    // A board of tools, each on its hook.
    { d: "M148 60L336 58.4L336.8 172L148.8 173.6Z", fill: "paper", w: 2.6 },
    {
      d: "M170 74L170 80M204 74L204 80M238 73.6L238 79.6M276 73.4L276 79.4M312 73L312 79",
      tone: "sub",
      w: 2.4,
    },
    // Hammer.
    { d: "M168 92L173 91.8L174 140L167.4 140.2Z", fill: "wood", w: 1.8, part: "tilt" },
    { d: "M158 80L183 79.4L183.6 91.6L158.4 92Z", fill: "accent2", w: 2, part: "tilt" },
    // Spanner.
    {
      d: "M198 80Q192 88 199 96L200 128Q193 135 199 144L204 137L209 143.6Q215 134 208 127.6L207 96Q214 88 208 80L203.6 87Z",
      fill: "accent",
      w: 2,
      part: "sway",
    },
    // Saw.
    { d: "M232 84L246 83.6L252 142L231 142.8Z", fill: "paper", w: 2 },
    {
      d: "M231.6 92L228 95L231.4 99L227.6 103L231.4 107L227.6 111L231.2 115L227.4 119L231 123L227.2 127L231 131L227 135L231 139",
      w: 1.5,
    },
    { d: "M230 142L254 141.4L255 159L231 159.8Z", fill: "danger", w: 2 },
    // Tape, and a level.
    { d: ring(278, 96, 15), fill: "warning", fillD: disc(278, 96, 15), w: 2 },
    { d: ring(278, 96, 6), fill: "paper", fillD: disc(278, 96, 6), w: 1.6 },
    { d: "M262 126L324 125L324.4 138L262.4 139Z", fill: "success", w: 2 },
    { d: "M286 128.4L300 128L300 135.4L286 135.8Z", fill: "paper", w: 1.5 },
    { d: dot(293, 132), tone: "danger", w: 4 },
    { d: "M308 82L316 81.8L316.6 114L307.6 114.4Z", fill: "accent3", w: 1.8 },
    // The clock over it.
    { d: ring(242, 32, 17), fill: "paper", fillD: disc(242, 32, 17) },
    { d: "M242 21L242.4 32.4L250 37", w: 2 },
  ],
};

const SHELVES: InkDrawing = {
  name: "workshop-shelves",
  viewBox: STAGE_VIEWBOX,
  pen: STAGE_PEN,
  opaque: true,
  strokes: [
    ...cog(48, 60, 24, "accent"),
    ...cog(92, 86, 16, "warning"),
    ...cog(124, 58, 12, "danger"),
    // Shelves with boxes on the left.
    { d: "M-4 168L118 166.4L118.4 174L-4 175.4Z", fill: "wood", w: 2.2 },
    { d: "M14 128L52 127L52.6 167L14.6 168Z", fill: "warning", w: 2 },
    { d: "M14.4 138L52.6 137M28 127.8L28.4 137.6", w: 1.5 },
    { d: "M60 140L88 139.4L88.4 166.6L60.4 167Z", fill: "accent2", w: 2 },
    { d: "M95 124L112 123.6L112.4 166.4L95.4 166.8Z", fill: "danger", w: 2 },
    // The bench under them.
    { d: "M-4 214L122 212.4L122.4 222L-4 223.4Z", fill: "wood" },
    { d: "M22 223.4L22.4 258M106 222.4L106.4 257.6M-4 242L106 241", w: 2.4 },
    { d: "M34 213.4L36 199L64 198.4L66 213Z", fill: "danger", w: 2 },
    { d: "M50 198.6L50 188M41 188L59 187.6", w: 2.6 },
    // The machine, its lamps, its pipe up the wall.
    { d: "M416 96L416.4 40Q417 28 430 27.6L484 27", w: 7, tone: "sub" },
    { d: "M362 98L476 96.6L477 256.4L363 257.8Z", fill: "accent2", w: 2.8 },
    { d: "M374 112L464 111L464.4 142L374.4 143Z", fill: "paper", w: 2 },
    { d: "M380 134L396 126L410 131L424 118L438 125L457 116.6", tone: "danger", w: 2.4 },
    { d: disc(384, 160, 6), fill: "success", w: 1.8, part: "pulse" },
    { d: disc(404, 160, 6), fill: "warning", w: 1.8, part: "pulse" },
    { d: disc(424, 159.6, 6), fill: "danger", w: 1.8, part: "pulse" },
    { d: "M442 153L464 152.6L464.4 167L442.4 167.4Z", fill: "paper", w: 1.8 },
    { d: "M450 152.8L450.4 144.6", w: 3.2 },
    {
      d: "M376 184L464 183M376 196L464.4 195M376.4 208L464.6 207M376.6 220L465 219",
      tone: "sub",
      w: 2,
    },
    { d: "M364 238L476.6 237", w: 1.8 },
  ],
};

const NEAR: InkDrawing = {
  name: "workshop-near",
  viewBox: STAGE_VIEWBOX,
  pen: STAGE_PEN,
  opaque: true,
  strokes: [
    // A toolbox and a coil of cable.
    { d: "M-6 292L72 290.4L74 332L-6 333Z", fill: "danger" },
    { d: "M14 291.4L15 278Q34 268 52 277.4L53 290.4", w: 3.2 },
    { d: "M-6 306L73 304.6", w: 1.8 },
    { d: "M28 301L42 300.6L42.4 310L28.4 310.4Z", fill: "warning", w: 1.8 },
    { d: ring(438, 318, 30, 10), w: 3.4, tone: "accent" },
    { d: ring(438, 313, 26, 8.4, -1), w: 3.4, tone: "accent" },
    { d: "M462 308Q478 296 490 300", w: 3.4, tone: "accent" },
  ],
};

export const WORKSHOP: InkScene = {
  name: "workshop",
  viewBox: STAGE_VIEWBOX,
  layers: [
    { drawing: WALL, depth: -1, delay: 0, pace: 800 },
    { drawing: SHELVES, depth: 0.35, delay: 250, pace: 1000 },
    { drawing: NEAR, depth: 1.4, delay: 500, pace: 500 },
  ],
};
