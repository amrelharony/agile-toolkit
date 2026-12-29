import { pressPath } from "./press";
import { mulberry32, r1 } from "./rng";

/**
 * Drafting tools: the pen for diagrams worked out from data (DNA-SPEC §9,
 * "Inside a tool"). The spot drawings in lib/ink/drawings are drawn once, by
 * hand; a fishbone, a loop or a map has as many lines as the team typed, so its
 * lines are ruled here instead, each with the slight bow and overshoot of a
 * hand on a ruler.
 *
 * A place in a diagram means something, so the ends of a line land where they
 * were asked to: only the middle strays, by a unit or two. Everything is seeded
 * and pure: the server and the browser draw the same line.
 */

export type Point = [number, number];

export interface DraftOptions {
  /** Two lines with different seeds stray differently. */
  seed?: number;
  /** How far the middle may stray from the ruler, in the drawing's units. */
  bow?: number;
  /** How far the pen runs past each end. */
  over?: number;
}

const at = (x: number, y: number) => `${r1(x)} ${r1(y)}`;

/** A straight line ruled by hand. */
export function draftLine(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  { seed = 1, bow = 1.2, over = 0 }: DraftOptions = {}
): string {
  const rand = mulberry32(seed);
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 0.01) return `M${at(x1, y1)}`;
  const ux = (x2 - x1) / len;
  const uy = (y2 - y1) / len;
  // A short line has no room to stray.
  const reach = Math.min(bow, len * 0.03);
  const k1 = (rand() * 2 - 1) * reach;
  const k2 = (rand() * 2 - 1) * reach;
  const [ax, ay] = [x1 - ux * over, y1 - uy * over];
  const [zx, zy] = [x2 + ux * over, y2 + uy * over];
  const along = (t: number, off: number) =>
    at(ax + (zx - ax) * t - uy * off, ay + (zy - ay) * t + ux * off);
  return `M${at(ax, ay)}C${along(0.33, k1)} ${along(0.67, k2)} ${at(zx, zy)}`;
}

export interface BoxOptions {
  seed?: number;
  /** Corner radius; each corner takes its own share of it. */
  r?: number;
  /** How far a side may bow. */
  bow?: number;
}

/** A closed box with four uneven corners: the outline and the shape of its paint. */
export function draftBox(
  x: number,
  y: number,
  w: number,
  h: number,
  { seed = 1, r = 5, bow = 0.8 }: BoxOptions = {}
): string {
  const rand = mulberry32(seed);
  const top = Math.min(r, w / 2, h / 2);
  const corner = () => top * (0.7 + rand() * 0.6);
  const [a, b, c, d] = [corner(), corner(), corner(), corner()].map((v) =>
    Math.min(v, w / 2, h / 2)
  );
  const lean = () => (rand() * 2 - 1) * Math.min(bow, Math.min(w, h) * 0.04);
  const [t, e, s, l] = [lean(), lean(), lean(), lean()];
  const [x2, y2] = [x + w, y + h];
  return (
    `M${at(x + a, y)}Q${at(x + w / 2, y + t)} ${at(x2 - b, y)}` +
    `Q${at(x2, y)} ${at(x2, y + b)}Q${at(x2 + e, y + h / 2)} ${at(x2, y2 - c)}` +
    `Q${at(x2, y2)} ${at(x2 - c, y2)}Q${at(x + w / 2, y2 + s)} ${at(x + d, y2)}` +
    `Q${at(x, y2)} ${at(x, y2 - d)}Q${at(x + l, y + h / 2)} ${at(x, y + a)}` +
    `Q${at(x, y)} ${at(x + a, y)}Z`
  );
}

/** A smooth open line through every point (Catmull-Rom as cubic Béziers). */
export function draftCurve(points: readonly Point[], tension = 1): string {
  if (points.length < 2) return "";
  let d = `M${at(points[0][0], points[0][1])}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const k = tension / 6;
    d += `C${at(p1[0] + (p2[0] - p0[0]) * k, p1[1] + (p2[1] - p0[1]) * k)} ${at(
      p2[0] - (p3[0] - p1[0]) * k,
      p2[1] - (p3[1] - p1[1]) * k
    )} ${at(p2[0], p2[1])}`;
  }
  return d;
}

/**
 * An arrow's head: two strokes that meet at the tip (x, y). `angle` is the way
 * it points, in radians; a hand makes one barb a little longer than the other.
 */
export function draftHead(x: number, y: number, angle: number, size = 8, seed = 1): string {
  const rand = mulberry32(seed + 11);
  const barb = (spread: number, long: number): Point => [
    x - Math.cos(angle + spread) * size * long,
    y - Math.sin(angle + spread) * size * long,
  ];
  const a = barb(0.5 + rand() * 0.08, 1);
  const b = barb(-0.5 - rand() * 0.08, 0.9 + rand() * 0.12);
  return `M${at(a[0], a[1])}L${at(x, y)}L${at(b[0], b[1])}`;
}

/** A straight arrow: its shaft and its head, as two pen strokes. */
export function draftArrow(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  { seed = 1, bow = 1.2, over = 0, head = 8 }: DraftOptions & { head?: number } = {}
): { shaft: string; head: string } {
  return {
    shaft: draftLine(x1, y1, x2, y2, { seed, bow, over }),
    head: draftHead(x2, y2, Math.atan2(y2 - y1, x2 - x1), head, seed),
  };
}

/** Where the web below puts a point: spoke `i` of `n`, straight up first, then clockwise. */
export function webPoint(cx: number, cy: number, r: number, i: number, n: number): Point {
  const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
}

/**
 * The web a radar's scores are plotted on: `rings` (shares of the radius) and
 * `n` spokes, each side its own pen stroke. The rim comes apart from the rest,
 * so it can be ruled heavier.
 */
export function draftWeb(
  cx: number,
  cy: number,
  radius: number,
  n: number,
  rings: readonly number[],
  seed = 1
): { rim: string; web: string } {
  const ring = (share: number, k: number) => {
    let d = "";
    for (let i = 0; i < n; i++) {
      const [x1, y1] = webPoint(cx, cy, radius * share, i, n);
      const [x2, y2] = webPoint(cx, cy, radius * share, i + 1, n);
      d += draftLine(x1, y1, x2, y2, { seed: seed + k * 17 + i });
    }
    return d;
  };
  let web = "";
  for (let i = 0; i < n; i++) {
    const [x, y] = webPoint(cx, cy, radius, i, n);
    web += draftLine(cx, cy, x, y, { seed: seed + 400 + i });
  }
  rings.forEach((share, k) => {
    if (share > 0 && share < 1) web += ring(share, k + 1);
  });
  return { rim: ring(1, 0), web };
}

/**
 * Slanted pen strokes across a box, for a part that is not there yet: a
 * forecast, what is left, a day off. Never under words.
 */
export function draftHatch(
  x: number,
  y: number,
  w: number,
  h: number,
  { gap = 7, seed = 1 }: { gap?: number; seed?: number } = {}
): string {
  const rand = mulberry32(seed + 23);
  let d = "";
  // Each stroke climbs from the left or bottom edge to the top or right one.
  for (let s = gap * 0.7; s < w + h; s += gap) {
    const o = s + (rand() - 0.5) * gap * 0.24;
    const from: Point = o <= h ? [x, y + o] : [x + o - h, y + h];
    const to: Point = o <= w ? [x + o, y] : [x + w, y + o - w];
    if (Math.hypot(to[0] - from[0], to[1] - from[1]) > gap * 0.5) {
      d += `M${at(from[0], from[1])}L${at(to[0], to[1])}`;
    }
  }
  return d;
}

/**
 * The line a nib leaves along `d`, as a shape to fill: fine where it starts,
 * full under the hand. For the lines a diagram hangs on; a hundred thin links
 * stay plain strokes.
 */
export function nib(d: string, width = 2.4, seed = 1): string {
  return pressPath(d, { width, seed });
}
