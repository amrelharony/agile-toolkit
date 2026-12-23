import { disc, dot, ring } from "../../pen";
import { r1 } from "../../rng";
import type { InkDrawing, InkPart, InkScene, InkStroke, InkTone } from "../../types";

/**
 * Home's hero: the team room of the comic. Three layers on one 480 × 340 frame,
 * so the room has depth when the page's pointer moves (components/ink/ink-scene):
 * the window over Cairo and the lamp, the sprint board with its loop, and the
 * desk in front. The last note crosses to Done once the board is drawn.
 *
 * It goes to the page as data from the server (app/page.tsx), never in home's
 * JavaScript.
 */

const VIEWBOX = "0 0 480 340";
const PEN = 2.6;

/** A sticky note: four slightly uneven corners, and a line or two of writing. */
function note(
  x: number,
  y: number,
  tone: InkTone,
  {
    w = 40,
    h = 32,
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
      part,
    },
  ];
  if (lines > 0) {
    const rows = Array.from({ length: lines }, (_, i) => {
      const from = 7;
      const to = i % 2 ? w * 0.62 : w - 8;
      const row = 10.5 + i * 8.5;
      return `M${at(from, row)}L${at(to, row - 0.4)}`;
    });
    out.push({ d: rows.join(""), w: 1.8, part });
  }
  return out;
}

const tick = (x: number, y: number): InkStroke => ({
  d: `M${x} ${y}L${x + 7} ${r1(y + 7.4)}L${r1(x + 20.6)} ${r1(y - 8.8)}`,
  tone: "success",
  w: 3.4,
});

/** Behind everything: the wash on the wall, the window over the city, the lamp. */
const ROOM: InkDrawing = {
  name: "home-hero-room",
  viewBox: VIEWBOX,
  pen: PEN,
  bleed: true,
  opaque: true,
  washes: [
    { cx: 230, cy: 150, rx: 208, ry: 124, seed: 512, tone: "accent2" },
    { cx: 428, cy: 96, rx: 58, ry: 66, seed: 540, tone: "warning" },
  ],
  strokes: [
    {
      d: "M27.4 214.6L28.2 96.4Q30.4 38 80.2 36.6Q129.6 38.4 131.8 96.8L132.4 214",
      fill: "paper",
      fillD: "M28 214L28.4 96Q30.4 38.4 80 37Q129.4 38.4 131.6 96L132 214Z",
    },
    // The evening sun behind the city.
    { d: disc(58, 112, 17), fill: "warning", tone: "warning", w: 1.8 },
    // Rooftops, a dome with its minaret, and the tower.
    {
      d: "M30.4 176.4L42 176L42.4 163.6L56 163.4L56.2 172L63.6 171.8",
      fill: "accent",
      fillD:
        "M29.4 176.4L42 176L42.4 163.6L56 163.4L56.2 172L64 172Q65 152 77.4 146Q90 152 91 172L99 172L99.4 158L112 158.2L112.4 170L130.6 170L131 200L29.4 200Z",
      w: 2,
    },
    { d: "M63.6 172Q64.6 152 77.4 146Q90.2 152 91.2 172M77.4 146L77.4 139.4", w: 2 },
    { d: "M91.2 172L99 171.8L99.4 158L112 158.2L112.4 170L130.4 170", w: 2 },
    {
      d: "M102 158L102.8 122.4L101 121.6L101.2 116.4L109.8 116.4L110 121.6L108.2 122.4L109 158M103.6 116L105.6 105.6L107.6 116",
      w: 1.9,
    },
    {
      d: "M120.4 170L121.6 100M123.6 100L125 170M118.2 100.4L127 100M122.6 99.6L122.8 86.6",
      w: 1.7,
    },
    { d: "M29.6 200.4L131 199.8", tone: "sub", w: 1.8 },
    // Glazing bars, sill.
    { d: "M80.2 38L80.6 213.6M29.4 96.4L131 95.8", w: 2.2 },
    {
      d: "M19.4 214.6L141 213.8L140.6 223.4L19.8 224Z",
      fill: "wood",
    },
    // The lamp over the board.
    { d: "M428.4 1L428.2 20.4", w: 2, part: "swing" },
    { d: "M420 45Q428 55.4 437 44.8", fill: "warning", w: 2.2, part: "swing" },
    {
      d: "M401.6 44.6Q404 21.8 428 20.2Q452.6 21.8 455.6 44.2Q428 48.8 401.6 44.6Z",
      fill: "accent",
      part: "swing",
    },
  ],
};

/** The sprint board, with the loop that runs over it. */
const BOARD: InkDrawing = {
  name: "home-hero-board",
  viewBox: VIEWBOX,
  pen: PEN,
  opaque: true,
  strokes: [
    {
      d: "M143.6 74.4L444.4 71.8L445.6 237.8L144.8 240.2Z",
      fill: "paper",
      w: 3.4,
    },
    { d: "M243.2 83Q244.6 158 242.4 230M343.4 82Q342.2 156 344.4 229", tone: "sub", w: 2 },
    // Drawn before the rest, so it is whole when it crosses; its tick is the last stroke.
    ...note(392, 146.6, "success", { w: 41, h: 35, lean: -0.03, lines: 0, part: "travel" }),
    // To do, doing, done.
    { d: "M163 92.4L199.6 91.8", tone: "sub", w: 3 },
    { d: "M264.6 91.6L309 91", tone: "sub", w: 3 },
    { d: "M364.4 90.8L397 90.4", tone: "sub", w: 3 },
    ...note(155, 105, "warning", { w: 41, h: 35, lean: -0.03 }),
    ...note(192.4, 148.6, "accent2", { w: 41, h: 34, lean: 0.04 }),
    ...note(156.6, 190, "plum", { w: 40, h: 34, lean: 0.03, lines: 1 }),
    ...note(255.6, 105.4, "accent", { w: 42, h: 35, lean: 0.03 }),
    ...note(290.4, 188, "accent3", { w: 41, h: 34, lean: -0.04, lines: 1 }),
    ...note(355.4, 104.6, "success", { w: 41, h: 35, lean: 0.03, lines: 0 }),
    tick(365.4, 123.4),
    // The sprint's loop, from the backlog to done.
    { d: "M186.4 60.4Q272 17.6 351.6 49.4", tone: "accent", w: 4 },
    { d: "M336 34.4L353.6 50.4L331.8 58", tone: "accent", w: 4 },
    tick(402, 163.8),
  ],
};

/** The desk in front: a plant, the two books, the timer, the cards and a mug. */
const DESK: InkDrawing = {
  name: "home-hero-desk",
  viewBox: VIEWBOX,
  pen: PEN,
  opaque: true,
  strokes: [
    {
      d: "M7.6 288.6L472.8 286.8L472.2 303.4L8.2 304.8Z",
      fill: "wood",
      fillD: "M8 288.8L472.6 287L472 303.4L8.4 304.8Z",
    },
    { d: "M34.6 305L31.4 337M446.4 303.8L450.2 336", w: 3 },
    { d: "M70 296.6L148 296M208 295.8L330 295", tone: "sub", w: 1.4 },
    // Plant.
    {
      d: "M56.6 252.4Q50.4 222.6 28.6 206.8Q22.4 236 53.6 254",
      fill: "success",
      fillD: "M56.6 252.4Q50.4 222.6 28.6 206.8Q22.4 236 53.6 254Z",
      part: "sway",
    },
    {
      d: "M60 252.6Q50.8 214.8 66.4 187.4Q85.4 214 63.6 252.8",
      fill: "moss",
      fillD: "M60 252.6Q50.8 214.8 66.4 187.4Q85.4 214 63.6 252.8Z",
      part: "sway",
    },
    {
      d: "M66.4 253Q70.4 224.4 97.6 213.4Q99.8 240.4 69.6 254",
      fill: "success",
      fillD: "M66.4 253Q70.4 224.4 97.6 213.4Q99.8 240.4 69.6 254Z",
      part: "sway",
    },
    {
      d: "M61.8 250Q59.4 222 65.6 201M52 246Q45 228 35 216M70.6 248.6Q77 232 90 221.6",
      tone: "success",
      w: 1.6,
      part: "sway",
    },
    {
      d: "M39.4 254.6L85.6 253.8L80 288L45.6 288.4Z",
      fill: "danger",
    },
    { d: "M36.6 254.8L88.6 253.6", w: 3.6 },
    // Two books, a spine each.
    {
      d: "M112.4 270.4L196.4 269.6L196.8 287.4L112.8 288Z",
      fill: "warning",
    },
    { d: "M124.6 270.4L124.8 287.8M184.2 270L184.6 287.4", w: 1.8 },
    { d: "M136.6 279.4L172.6 279", w: 2.2 },
    {
      d: "M119.6 253.4L190.4 251.4L191 269.2L120.2 270.6Z",
      fill: "accent",
    },
    { d: "M131 253.2L131.4 270.2M179 251.8L179.6 269.4", w: 1.8 },
    { d: "M142 262.2L168.6 261.6", w: 2.2 },
    // Hourglass.
    {
      d: "M228.4 246.6Q229 262 241 267.4Q229.4 272.6 228.8 285.4L258 285Q257.2 272.6 245.6 267.2Q257.4 261.6 257.8 246Z",
      fill: "paper",
    },
    {
      d: "M232.4 257Q242 254.4 253.8 256.6Q250.6 263.6 243.4 266.4Q235.4 263.6 232.4 257Z",
      fill: "warning",
      w: 1.6,
    },
    { d: "M232 284.8Q234.4 276.6 243.4 275.4Q252.4 276.4 254.6 284.6Z", fill: "warning", w: 1.6 },
    { d: "M224 245.6L262.4 244.8M224.4 287L262.6 286.2", w: 4 },
    // Planning poker, fanned.
    {
      d: "M298.6 247.8L322.4 240.6L333.6 280.4L310 287Z",
      fill: "accent2",
      part: "tilt",
    },
    {
      d: "M322.6 238.4L348.8 237.6L350 280.2L323.8 281Z",
      fill: "paper",
      part: "lift",
    },
    {
      d: "M342.4 247.6L332.6 248L331.8 258Q341.6 254.4 342.4 262.4Q342 270.6 331 268.6",
      tone: "accent",
      w: 2.8,
      part: "lift",
    },
    // Mug.
    {
      d: "M384 248Q405 251.8 426.6 247.4L423.6 281Q422.6 287 416.4 287.2L394.4 287.6Q388.4 287.4 387.4 281.6Z",
      fill: "paper",
    },
    {
      d: "M386 262Q405.6 266.4 425.4 261.4L424.6 271.2Q405.6 275.6 386.8 271.8Z",
      fill: "danger",
      w: 1.8,
    },
    { d: "M425.8 254.6Q443.6 252.4 441.4 266.4Q439 278 424.2 276.8", w: 3 },
    {
      d: "M397.4 239Q391.4 231.4 398 224.2Q404 217 398.4 208.6M412.4 239Q406.4 231.6 412.8 225Q418 219.4 414 212.4",
      tone: "sub",
      w: 2,
      part: "lift",
    },
    { d: `${dot(18, 268)}${dot(462, 262)}${dot(456.4, 252)}`, tone: "warning", w: 4 },
    { d: ring(286, 281.4, 4.4), fill: "danger", fillD: disc(286, 281.4, 4.4), w: 2 },
  ],
};

export const HOME_HERO: InkScene = {
  name: "home-hero",
  viewBox: VIEWBOX,
  layers: [
    { drawing: ROOM, depth: -1, delay: 0, pace: 800 },
    { drawing: BOARD, depth: 0.35, delay: 250, pace: 1700 },
    { drawing: DESK, depth: 1.4, delay: 600, pace: 1000 },
  ],
};
