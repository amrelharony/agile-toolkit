import { ring, turn } from "../../pen";
import { r1 } from "../../rng";
import {
  OPTION_PEN,
  OPTION_VIEWBOX,
  type InkDrawing,
  type InkStroke,
  type InkTone,
} from "../../types";

/**
 * A vulnerability is a hole in the wall: the worse it is, the larger the hole.
 * One that is being exploited has something coming through it, and a fixed one
 * is bricked up again.
 */

const draw = (name: string, strokes: InkStroke[]): InkDrawing => ({
  name,
  viewBox: OPTION_VIEWBOX,
  pen: OPTION_PEN,
  opaque: true,
  strokes,
});

const GROUND: InkStroke = { d: "M2.8 44.2Q24 45.4 45.2 44", tone: "sub", w: 1.6 };
const WALL: InkStroke = { d: "M5.4 6.2L42.4 5.4L43 43.4L5 43.8Z", fill: "wood" };
/** Four courses of bricks, every second one shifted by half a brick. */
const COURSES: InkStroke = {
  d: "M5.6 15.4L42.4 14.8M5.4 24.8L42.6 24.4M5.2 34.4L42.8 34M17.6 6.4L17.8 15M30.4 6L30.6 14.8M11.8 15.4L11.6 24.6M24.2 15.2L24.2 24.6M36.6 15L36.8 24.4M17.6 24.8L17.6 34.2M30.4 24.6L30.6 34M11.6 34.6L11.6 43.6M24.2 34.4L24.2 43.4M36.8 34.2L37 43.2",
  w: 1.5,
};
const wall = (name: string, ...strokes: InkStroke[]) =>
  draw(name, [WALL, COURSES, ...strokes, GROUND]);

export const WALL_SOUND = wall("wall-sound");

export const HOLE_LOW = wall("hole-low", {
  d: "M29.6 5.8L26 12.4L30.2 17.4L23.4 23.6L27 29L22.6 33.4",
  w: 3.2,
});

export const HOLE_MEDIUM = wall(
  "hole-medium",
  { d: "M27.4 5.8L25 10.6L28.4 16M20.4 31.4L17 36.2L19.4 40", w: 2.2 },
  { d: "M17.4 18.8L23.6 15.6L31 17.4L32.4 24.2L29.6 30.6L22 32L16 27.4Z", fill: "paper", w: 2.6 }
);

export const HOLE_HIGH = wall(
  "hole-high",
  { d: "M31.4 5.8L30 11.4M11.6 34L8.4 38.2M37.4 31.6L40.4 35.4", w: 2.2 },
  {
    d: "M12 17.4L18.6 11.2L25.4 12.6L33 10.8L37.6 18.4L35.6 25L38 32L30.6 36L23.6 34.4L15.4 37L10.6 29.8L13.4 24Z",
    fill: "paper",
    w: 2.6,
  }
);

export const HOLE_CRITICAL = wall(
  "hole-critical",
  {
    d: "M8.6 43.8L9.4 34.6L7.8 27L11.4 21.4L9.6 14.6L16.8 12.4L20.6 5.8L33.4 5.6L32.8 11.4L39.4 15.4L37.4 22.6L40.4 29.4L37.6 36.4L39.6 43.4Z",
    fill: "paper",
    w: 2.6,
  },
  { d: "M27.8 38.4L37.6 36.8L38.8 42.8L29 44.2Z", fill: "wood", w: 2 },
  { d: "M12.6 39.6L20.8 38.4L21.8 43.4L13.4 44.4Z", fill: "wood", w: 2 }
);

/** What comes through a hole somebody is using already. */
function beetle(x: number, y: number, size: number, deg: number, fill: InkTone): InkStroke[] {
  const at = (d: string) =>
    turn(d, deg, 0, 0).replace(
      /(-?[\d.]+) (-?[\d.]+)/g,
      (_, a: string, b: string) => `${r1(Number(a) * size + x)} ${r1(Number(b) * size + y)}`
    );
  return [
    {
      d: at(
        "M-6 -3L-11 -6M-7 2L-12 2.4M-6 7L-10 11M6 -3L11 -6M7 2L12 2.4M6 7L10 11M-2 -8L-5 -12.4M2 -8L5 -12.4"
      ),
      w: 2,
    },
    { d: at("M-4.4 -4Q-4.4 -9 0 -9Q4.4 -9 4.4 -4Z"), fill },
    { d: at("M-6 -4Q0 -5.6 6 -4Q8.6 2 6 7Q3 11 0 11Q-3 11 -6 7Q-8.6 2 -6 -4Z"), fill },
    { d: at("M0 -4.6L0 10.4"), w: 1.8 },
  ];
}

const used = (hole: InkDrawing, bug: InkStroke[]): InkDrawing => ({
  ...hole,
  name: `${hole.name}-used`,
  strokes: [...hole.strokes, ...bug],
});

export type HoleSize = "low" | "medium" | "high" | "critical";

export const HOLES: Record<HoleSize, InkDrawing> = {
  low: HOLE_LOW,
  medium: HOLE_MEDIUM,
  high: HOLE_HIGH,
  critical: HOLE_CRITICAL,
};

export const HOLES_USED: Record<HoleSize, InkDrawing> = {
  low: used(HOLE_LOW, beetle(26, 25, 0.72, 20, "danger")),
  medium: used(HOLE_MEDIUM, beetle(25, 25.4, 0.7, 20, "danger")),
  high: used(HOLE_HIGH, beetle(24.4, 24.6, 0.96, 16, "danger")),
  critical: used(HOLE_CRITICAL, beetle(24, 24, 1.1, 12, "danger")),
};

/** Fixed: the hole is bricked up, and the new bricks show. */
export const PATCHED = wall(
  "wall-patched",
  {
    d: "M11.6 15.6L36.4 14.8L36.8 24.4L42 24.4L42.2 34L30.8 34.2L30.8 24.8L11.6 24.8Z",
    fill: "success",
    w: 2.4,
  },
  { d: "M24.2 15.4L24.2 24.6", w: 1.6 },
  { d: "M30.6 24.6L17.6 25L17.8 34.4L30.6 34.2Z", fill: "success", w: 2.4 }
);

/** Overdue: the fuse has burnt down. */
export const BURST = draw("fuse-burst", [
  {
    d: "M24 3L28.6 13L37.8 6.6L36.2 17.4L46 19.4L37.8 26.2L44 35.4L33 34.6L31.4 45L24 37L16 45L14.8 34.6L4 35.8L10.2 26.4L2.6 19.2L12.6 17.4L10.4 6.8L19.6 12.8Z",
    fill: "danger",
  },
  {
    d: "M24.2 14L27 20.2L33.6 19.8L29.6 25L31.8 31.4L24.8 28.8L18.8 32.4L19 25.4L14.4 20.8L21 20Z",
    fill: "warning",
    w: 1.9,
  },
]);

/** Nothing overdue: the fuse still has a way to go. */
export const FUSE_LONG = draw("fuse-long", [
  { d: "M23.2 15.8Q24 5.4 33.4 7Q41.6 9 42.8 3.8", w: 2.6 },
  { d: "M16.4 18L29.4 16.6L30 21.4L17 22.6Z", fill: "paper" },
  { d: ring(23.4, 31.4, 13, 12.6, -2.2, 0.3), fill: "accent2" },
  { d: "M14.6 30Q16 23.6 21.4 22.6", tone: "paper", w: 2.6 },
  { d: "M7.4 44.8Q22 46 40 44.6", tone: "sub", w: 1.6 },
]);

/** How long a fix takes: a brick, its mortar and the trowel. */
export const TROWEL = draw("trowel", [
  { d: "M4.4 32.6L30.4 31.8L30.8 43.4L4.8 44Z", fill: "wood" },
  { d: "M4.4 32.6Q6 27 11.4 28.4Q15.6 24.4 20.4 27.8Q27.4 25.6 30.4 31.8Z", fill: "paper" },
  { d: "M14.8 26.4L32.4 8.8L40.4 25.4Z", fill: "accent2" },
  { d: "M35.4 16.8L39.6 12.8L38.4 8.4", w: 2.6 },
  { d: "M36.4 8.6L41.6 2.8L45 5.8L39.8 11.4Z", fill: "danger", w: 2 },
]);

/** Reachable from the internet, for a word's height. */
export const GLOBE_MARK: InkDrawing = {
  ...draw("globe-mark", [
    { d: ring(24, 24, 19, 19, -2.2, 0.3), fill: "info" },
    { d: "M5.6 24L42.4 24M24 5.4Q10.6 24 24 42.6M24 5.4Q37.4 24 24 42.6", w: 3 },
  ]),
  pen: 3.6,
};
