import { disc, dot, ring } from "../../pen";
import { r1 } from "../../rng";
import type { InkDrawing, InkPart, InkScene, InkStroke, InkTone } from "../../types";

/**
 * Home's hero: the team room of the comic, set as a stage. Amr and a friend open the
 * page in it (components/home/opening), so its middle stays clear for them: the window
 * over Cairo on the left, the sprint board behind them, the lamp and the sideboard on the
 * right. The last note crosses to Done once the board is drawn. They stand on the floor
 * at STAGE_FLOOR, and what is in FRONT stands nearer to us than they do.
 *
 * It goes to the page as data from the server (app/page.tsx), never in home's
 * JavaScript. The other places they meet in are beside it (places/).
 */

export const STAGE_VIEWBOX = "0 0 480 328";
export const STAGE_PEN = 2.4;
/** Where the wall meets the floor, and the line they stand on. */
export const STAGE_WALL = 258;
export const STAGE_FLOOR = 300;

/** A sticky note: four slightly uneven corners, and a line or two of writing. */
export function note(
  x: number,
  y: number,
  tone: InkTone,
  {
    w = 30,
    h = 25,
    lean = 0,
    lines = 2,
    part,
  }: Partial<Record<"w" | "h" | "lean" | "lines", number>> & {
    part?: InkPart;
  } = {}
): InkStroke[] {
  const at = (dx: number, dy: number) => `${r1(x + dx)} ${r1(y + dy + dx * lean)}`;
  const out: InkStroke[] = [
    {
      d: `M${at(0, 0.4)}L${at(w, -0.6)}L${at(w - 0.8, h)}L${at(0.8, h + 0.8)}Z`,
      fill: tone,
      w: 2,
      part,
    },
  ];
  if (lines > 0) {
    const rows = Array.from({ length: lines }, (_, i) => {
      const to = i % 2 ? w * 0.6 : w - 6;
      const row = h * 0.34 + i * h * 0.28;
      return `M${at(5, row)}L${at(to, row - 0.4)}`;
    });
    out.push({ d: rows.join(""), w: 1.5, part });
  }
  return out;
}

const tick = (x: number, y: number): InkStroke => ({
  d: `M${x} ${y}L${r1(x + 5.2)} ${r1(y + 5.6)}L${r1(x + 15.4)} ${r1(y - 6.6)}`,
  tone: "success",
  w: 2.8,
});

/** Behind everything: the wash on the wall, the floor, the window over the city, the lamp. */
const ROOM: InkDrawing = {
  name: "home-hero-room",
  viewBox: STAGE_VIEWBOX,
  pen: STAGE_PEN,
  bleed: true,
  opaque: true,
  washes: [
    { cx: 236, cy: 140, rx: 232, ry: 120, seed: 512, tone: "accent2" },
    { cx: 424, cy: 104, rx: 56, ry: 66, seed: 540, tone: "warning" },
    { cx: 240, cy: 296, rx: 250, ry: 34, seed: 566, tone: "wood" },
  ],
  strokes: [
    // Skirting and floorboards.
    { d: "M-4 258.6L484 257.2", w: 2.6 },
    { d: "M-4 266.4L484 265.2", tone: "sub", w: 1.4 },
    {
      d: "M96 267L52 330M206 266.6L190 330M318 266.4L336 330M420 266L466 330",
      tone: "sub",
      w: 1.3,
    },
    { d: "M-4 288.4L74 288M250 283.6L332 283M392 291L484 290.4", tone: "sub", w: 1.1 },
    // The window.
    {
      d: "M22.4 200.6L23.2 86.4Q25.4 30 72.2 28.6Q119.6 30.4 121.8 86.8L122.4 200",
      fill: "paper",
      fillD: "M23 200L23.4 86Q25.4 30.4 72 29Q119.4 30.4 121.6 86L122 200Z",
    },
    // The evening sun behind the city.
    { d: disc(50, 100, 16), fill: "warning", tone: "warning", w: 1.6 },
    // Rooftops, a dome with its minaret, and the tower.
    {
      d: "M25.4 163.4L36 163L36.4 151.6L49 151.4L49.2 159L56 158.8",
      fill: "accent",
      fillD:
        "M24.4 163.4L36 163L36.4 151.6L49 151.4L49.2 159L56.4 159Q57.4 140.6 68.8 135Q80.4 140.6 81.4 159L89 159L89.4 146L101 146.2L101.4 157L120.6 157L121 186L24.4 186Z",
      w: 1.8,
    },
    { d: "M56 159Q57 140.6 68.8 135Q80.6 140.6 81.6 159M68.8 135L68.8 128.8", w: 1.8 },
    { d: "M81.6 159L89 158.8L89.4 146L101 146.2L101.4 157L120.4 157", w: 1.8 },
    {
      d: "M92.4 146L93 113.4L91.4 112.6L91.6 107.8L99.4 107.8L99.6 112.6L98 113.4L98.6 146M94 107.4L95.6 97.6L97.4 107.4",
      w: 1.6,
    },
    {
      d: "M109.6 157L110.8 92M112.8 92L114.2 157M107.6 92.4L116 92M111.8 91.6L112 79.4",
      w: 1.5,
    },
    { d: "M24.6 186.4L121 185.8", tone: "sub", w: 1.6 },
    // Glazing bars, sill.
    { d: "M72.2 30L72.6 199.6M24.4 86.4L121 85.8", w: 2 },
    { d: "M14.4 200.6L131 199.8L130.6 208.4L14.8 209Z", fill: "wood" },
    // The lamp.
    { d: "M424.4 -4L424.2 24.4", w: 1.8, part: "swing" },
    { d: "M417 46Q424 54.6 432 45.8", fill: "warning", w: 2, part: "swing" },
    {
      d: "M401.6 45.6Q403.8 25.8 424 24.2Q445.2 25.8 447.6 45.2Q424 49.4 401.6 45.6Z",
      fill: "accent",
      part: "swing",
    },
  ],
};

/** The sprint board, with the loop that runs over it, and the sideboard. */
const BOARD: InkDrawing = {
  name: "home-hero-board",
  viewBox: STAGE_VIEWBOX,
  pen: STAGE_PEN,
  opaque: true,
  strokes: [
    { d: "M146.6 70.4L388.4 68.2L389.4 200.8L147.8 202.8Z", fill: "paper", w: 3 },
    { d: "M227.2 77Q228.4 138 226.6 195M308.4 76Q307.4 136 309.2 194", tone: "sub", w: 1.7 },
    // Drawn before the rest, so it is whole when it crosses; its tick is the last stroke.
    ...note(347, 132.6, "success", { w: 32, h: 27, lean: -0.03, lines: 0, part: "travel" }),
    { d: "M162 84.4L192.6 83.8", tone: "sub", w: 2.4 },
    { d: "M243.6 83.6L280 83", tone: "sub", w: 2.4 },
    { d: "M325.4 82.8L352 82.4", tone: "sub", w: 2.4 },
    ...note(156, 96, "warning", { w: 32, h: 27, lean: -0.03 }),
    ...note(187.4, 132, "accent2", { w: 32, h: 26, lean: 0.04 }),
    ...note(157.6, 166, "plum", { w: 31, h: 26, lean: 0.03, lines: 1 }),
    ...note(238.6, 96.4, "accent", { w: 33, h: 27, lean: 0.03 }),
    ...note(266.4, 160, "accent3", { w: 32, h: 26, lean: -0.04, lines: 1 }),
    ...note(318.4, 96.6, "success", { w: 32, h: 27, lean: 0.03, lines: 0 }),
    tick(326.4, 111.4),
    // The sprint's loop, from the backlog to done.
    { d: "M182.4 58.4Q250 22.6 316.6 48.4", tone: "accent", w: 3.6 },
    { d: "M303.6 35.4L318.6 49.4L299.8 56.4", tone: "accent", w: 3.6 },
    tick(355, 146.8),
    // The sideboard: two books, the cards, a mug.
    { d: "M398.6 215.6L486 214.6L486 222.4L399 223.2Z", fill: "wood" },
    { d: "M406 223.4L406.4 257.6M486 252L407 252.8", w: 2.2 },
    { d: "M404.4 205.4L450.4 204.6L450.8 215L404.8 215.6Z", fill: "warning", w: 2 },
    { d: "M409.6 195.4L446.4 194.2L446.8 204.6L410 205.4Z", fill: "accent", w: 2 },
    { d: "M417 195.6L417.4 205M438.6 194.8L439 204.4", w: 1.5 },
    {
      d: "M458 190Q467 192 476.6 189.6L475 210.4Q474.6 214.6 471 214.6L463.4 214.8Q460 214.6 459.6 210.8Z",
      fill: "danger",
      w: 2,
    },
    {
      d: "M464.4 184Q461 179.4 465 175Q468.4 170.6 465 165.6M472 184Q469 179.6 472.4 175.6",
      tone: "sub",
      w: 1.6,
      part: "lift",
    },
  ],
};

/** Nearer than they are: the plant in the corner, and the timer on a stool. */
export const HERO_FRONT: InkDrawing = {
  name: "home-hero-front",
  viewBox: STAGE_VIEWBOX,
  pen: STAGE_PEN,
  opaque: true,
  strokes: [
    {
      d: "M34.6 292.4Q26.4 254.6 -1.4 236.8Q-6 274 30.6 294",
      fill: "success",
      fillD: "M34.6 292.4Q26.4 254.6 -1.4 236.8Q-6 274 30.6 294Z",
      part: "sway",
    },
    {
      d: "M37 292Q27.8 246.8 45.4 212.4Q66.4 246 42.6 292.8",
      fill: "moss",
      fillD: "M37 292Q27.8 246.8 45.4 212.4Q66.4 246 42.6 292.8Z",
      part: "sway",
    },
    {
      d: "M45.4 293Q50.4 258.4 80.6 245.4Q82.8 276.4 48.6 294",
      fill: "success",
      fillD: "M45.4 293Q50.4 258.4 80.6 245.4Q82.8 276.4 48.6 294Z",
      part: "sway",
    },
    {
      d: "M39.8 289Q37 256 44.6 228M28 285Q20 262 8 249M50 288Q57 268 71 255",
      tone: "success",
      w: 1.5,
      part: "sway",
    },
    { d: "M13.4 294.6L68.6 293.8L63 330L19.6 330.4Z", fill: "danger" },
    { d: "M10.6 294.8L71.6 293.6", w: 3.4 },
    { d: `${dot(92, 316)}${dot(100, 322)}`, tone: "sub", w: 3 },
    { d: ring(446, 318, 5, 5), fill: "danger", fillD: disc(446, 318, 5), w: 2 },
  ],
};

export const HOME_HERO: InkScene = {
  name: "home-hero",
  viewBox: STAGE_VIEWBOX,
  layers: [
    { drawing: ROOM, depth: -1, delay: 0, pace: 800 },
    { drawing: BOARD, depth: 0.35, delay: 250, pace: 1500 },
    { drawing: HERO_FRONT, depth: 1.4, delay: 600, pace: 700 },
  ],
};
