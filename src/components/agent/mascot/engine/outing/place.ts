/**
 * Where on the page a scene fits: which of the parts on the screen has an edge long
 * enough for it, with nothing but blank paper where the figures would be. Boxes in, a
 * place out; nothing here looks at the page itself (spots.ts does that).
 *
 * A film's shape is in units (one px of the live sheet's cell), counted from the point
 * that goes onto the part: the edge he stands on or hangs from, the wall he climbs, the
 * corner of the small thing he stands beside.
 */

import {
  heightOf,
  touches,
  widthOf,
  type PageView,
  type Part,
  type Rect,
  type Taken,
} from "./spots";

/** How a scene uses the part: on its top edge, under its lower one, hidden behind its top
 *  edge, on the wall of its side, on a floor of its own beside something small, or not at all. */
export type Use = "top" | "under" | "behind" | "side" | "beside" | "air" | "through";

export interface Shape {
  use: Use;
  /** What the figures cover, picture by picture, from the anchor. */
  boxes: readonly Rect[];
  /** The stretch of the edge they need under them (down the wall, for a side). */
  on: readonly [number, number];
  /** The side of the figures the wall or the small thing is on. */
  wall?: "left" | "right";
  /** The small thing's size as drawn: a real one much smaller or bigger won't do. */
  block?: { w: number; h: number };
}

export interface Spot {
  part: Part;
  /** The anchor on the screen, px. */
  x: number;
  y: number;
  /** Px a unit. */
  scale: number;
  /** How much of what's taken they'd stand in front of, px². */
  cover: number;
}

export interface PlaceOptions {
  /** Px a unit at his usual size. */
  scale: number;
  /** Only these parts, best first; none for any. */
  parts?: readonly Part[];
  /** What must stay free besides what the page has: his corner, the cursor. */
  avoid?: readonly Rect[];
  /** The place nearest to here is the best one. */
  near?: { x: number; y: number } | null;
  /** Somebody asked for it: it may stand in front of something, the less the better. */
  anywhere?: boolean;
  random?: () => number;
  /** Out of time for looking: what's found by then has to do. */
  late?: () => boolean;
}

/** He gets a little smaller where the page is narrow, but no smaller than this. */
export const SIZES = [1, 0.88, 0.76] as const;
/** This much of a figure's box is air: hair, elbows. */
const SOFT = { side: 0.1, top: 0.03 } as const;
/** Standing on an edge his shoes come over it by this much, px. */
const OVER = 7;
/** He may brush a word's corner: this many px² are nothing. */
const BRUSH = 40;
/** The step between two places tried along an edge, px. */
const STEP = 10;
/** Up to so wide a part is only itself, with no words of its own for them to stand in front of. */
const SMALL = 58;
/** How far inside a rounded corner he keeps, px. */
const inset = (part: Part): number => (widthOf(part.rect) > 160 ? 12 : 3);

const at = (b: Rect, x: number, y: number, k: number): Rect => ({
  left: x + b.left * k,
  top: y + b.top * k,
  right: x + b.right * k,
  bottom: y + b.bottom * k,
});

/** All the figures ever cover, as one box. */
export function whole(boxes: readonly Rect[]): Rect {
  return boxes.reduce((a, b) => ({
    left: Math.min(a.left, b.left),
    top: Math.min(a.top, b.top),
    right: Math.max(a.right, b.right),
    bottom: Math.max(a.bottom, b.bottom),
  }));
}

const grown = (r: Rect, by: number): Rect => ({
  left: r.left - by,
  top: r.top - by,
  right: r.right + by,
  bottom: r.bottom + by,
});

const overlap = (a: Rect, b: Rect): number =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/** What a figure hides: its box without its air, and without what's meant to lie on the part. */
function solid(box: Rect, shape: Shape, x: number, y: number, rim: number, on: Rect): Rect[] {
  const air = widthOf(box) * SOFT.side;
  const b = {
    left: box.left + air,
    right: box.right - air,
    top: box.top + heightOf(box) * SOFT.top,
    bottom: box.bottom,
  };
  // The hand or the shoe on the edge is meant to be there.
  if (shape.use === "top" && b.bottom < y + Math.min(OVER * 1.6, rim))
    b.bottom = Math.min(b.bottom, y);
  // Of who's behind the edge there's only what hangs over it: a chin, two arms.
  if (shape.use === "behind" && b.bottom < y + rim) b.bottom = Math.min(b.bottom, y);
  if (shape.use === "under" && b.top > y - Math.min(OVER * 2.4, rim)) b.top = Math.max(b.top, y);
  if (shape.use === "side") {
    if (shape.wall === "right") b.right = Math.min(b.right, x);
    else b.left = Math.max(b.left, x);
  }
  // The small thing itself is what they lean on or step into; what's round it isn't.
  return shape.use === "beside" && widthOf(on) <= SMALL ? without(b, on) : [b];
}

/** What's left of a box where another is taken out of it. */
function without(b: Rect, hole: Rect): Rect[] {
  const left = Math.max(b.left, hole.left);
  const right = Math.min(b.right, hole.right);
  return [
    { ...b, right: Math.min(b.right, hole.left) },
    { ...b, left: Math.max(b.left, hole.right) },
    { ...b, left, right, bottom: Math.min(b.bottom, hole.top) },
    { ...b, left, right, top: Math.max(b.top, hole.bottom) },
  ].filter((r) => r.right > r.left && r.bottom > r.top);
}

interface Around {
  /** What's taken as far as this part goes: not the part itself, nor what it's inside of. */
  taken: readonly Taken[];
  /** How far a hand or a shoe may reach over its lower or its upper edge before it's on a word. */
  under: number;
  over: number;
}
const known = new WeakMap<PageView, Map<Part, Around>>();
function around(part: Part, view: PageView): Around {
  let parts = known.get(view);
  if (!parts) known.set(view, (parts = new Map()));
  let is = parts.get(part);
  if (!is) {
    const r = part.rect;
    const taken = allBut(part, view.taken);
    const inside = taken.filter(
      (t) => t.top >= r.top && t.bottom <= r.bottom && t.left >= r.left && t.right <= r.right
    );
    is = {
      taken,
      under: Math.min(...inside.map((t) => r.bottom - t.bottom)) + 4,
      over: Math.min(...inside.map((t) => t.top - r.top)) + 4,
    };
    parts.set(part, is);
  }
  return is;
}
function allBut({ el, rect }: Part, taken: readonly Taken[]): Taken[] {
  return taken.filter((t) => {
    if (sameRect(t, rect)) return false;
    if (!t.of || !el) return true;
    // A card that's one big link: its own ground isn't in the way, the words in it are.
    return !(t.of.contains(el) && sameRect(t, boxOf(t.of)));
  });
}
const boxOf = (el: Element): Rect => {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
};
const sameRect = (a: Rect, b: Rect): boolean =>
  Math.abs(a.left - b.left) < 2 &&
  Math.abs(a.top - b.top) < 2 &&
  Math.abs(a.right - b.right) < 2 &&
  Math.abs(a.bottom - b.bottom) < 2;

/** How much the figures would stand in front of, at a place; more than `most` isn't counted on. */
function covered(
  shape: Shape,
  x: number,
  y: number,
  k: number,
  taken: readonly Taken[],
  most: number,
  rim: number,
  on: Rect
): number {
  let worst = 0;
  for (const box of shape.boxes) {
    let sum = 0;
    for (const b of solid(at(box, x, y, k), shape, x, y, rim, on))
      for (const t of taken) sum += overlap(b, t);
    if (sum > worst) worst = sum;
    if (worst > most) return worst;
  }
  return worst;
}

/** The anchors to try on a part at one size: all the places along its edge it fits on. */
function anchors(shape: Shape, part: Part, k: number, slack: boolean): Array<[number, number]> {
  const r = part.rect;
  const pad = inset(part);
  const [a, b] = [shape.on[0] * k, shape.on[1] * k];
  if (shape.use === "beside") {
    const h = (shape.block?.h ?? 0) * k;
    if (heightOf(r) < h * 0.5 || heightOf(r) > h * 1.9) return [];
    return [[shape.wall === "right" ? r.left : r.right, r.bottom]];
  }
  if (shape.use === "side") {
    const from = r.top + pad - a;
    const to = r.bottom - pad - b;
    if (to < from) return [];
    const x = shape.wall === "right" ? r.left : r.right;
    return along(from, to).map((y) => [x, y]);
  }
  const y = shape.use === "under" ? r.bottom : r.top;
  let from = r.left + pad - a;
  let to = r.right - pad - b;
  // A foot over the end of a small button is no matter.
  if (to < from && slack && from - to < (b - a) * 0.35) from = to = (from + to) / 2;
  return to < from ? [] : along(from, to).map((x) => [x, y]);
}

function along(from: number, to: number): number[] {
  const n = Math.max(1, Math.ceil((to - from) / STEP));
  return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
}

/** Something has come where they are: more than a corner of a word is behind them now. */
export function inFront(
  shape: Shape,
  part: Part,
  at: { x: number; y: number; scale: number },
  view: PageView
): boolean {
  const { taken, under, over } = around(part, view);
  const rim = shape.use === "under" ? under : over;
  return covered(shape, at.x, at.y, at.scale, taken, BRUSH * 4, rim, part.rect) > BRUSH * 4;
}

/** The point of the part they touch, a few px inside it; the middle of a small thing. */
export function touching(
  shape: Shape,
  at: { x: number; y: number; scale: number },
  part: Part
): { x: number; y: number } {
  const r = part.rect;
  if (shape.use === "beside" || widthOf(r) < 120)
    return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
  const along = ((shape.on[0] + shape.on[1]) / 2) * at.scale;
  if (shape.use === "side") return { x: at.x + (shape.wall === "right" ? 3 : -3), y: at.y + along };
  return { x: at.x + along, y: at.y + (shape.use === "under" ? -3 : 3) };
}

/** Every part this shape fits on, each with its best place there. */
export function placesFor(shape: Shape, view: PageView, opts: PlaceOptions): Spot[] {
  const random = opts.random ?? Math.random;
  const room: Rect = {
    left: view.left + 2,
    top: view.top + 2,
    right: view.w - 2,
    bottom: view.h + 1,
  };
  const all = whole(shape.boxes);
  // As far as they ever are from the part, wherever along it they stand.
  const reach = Math.max(...[...shape.on, ...Object.values(all)].map(Math.abs)) * 2 * opts.scale;
  const out: Spot[] = [];
  for (const part of opts.parts ?? view.parts) {
    if (opts.late?.()) break;
    const { taken, under, over } = around(part, view);
    const about = grown(part.rect, reach);
    const blocked = [...taken, ...(opts.avoid ?? [])].filter((t) => touches(about, t));
    const rim = shape.use === "under" ? under : over;
    // Who hangs from the header has his hands on it.
    const above = shape.use === "under" && part.kind === "header" ? 30 * opts.scale : 0;
    let best: { spot: Spot; far: number } | null = null;
    for (const size of SIZES) {
      const k = opts.scale * size;
      for (const [x, y] of anchors(shape, part, k, widthOf(part.rect) < 120)) {
        const box = at(all, x, y, k);
        if (box.left < room.left || box.right > room.right || box.top < room.top - above) continue;
        if (box.bottom > room.bottom && shape.use !== "behind") continue;
        const near = blocked.filter((t) => touches(box, t));
        const most = opts.anywhere ? Infinity : BRUSH;
        const cover = covered(shape, x, y, k, near, most, rim, part.rect);
        if (cover > most) continue;
        const far =
          (opts.near ? Math.hypot(x - opts.near.x, y - opts.near.y) : random() * 400) +
          (opts.anywhere ? cover : 0);
        if (!best || far < best.far) best = { spot: { part, x, y, scale: k, cover }, far };
      }
      // Bigger is better: a smaller size is only for where the bigger doesn't go.
      if (best && best.spot.cover <= BRUSH) break;
    }
    if (best) out.push(best.spot);
  }
  return out;
}
