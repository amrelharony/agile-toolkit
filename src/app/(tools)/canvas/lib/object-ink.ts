/**
 * The pen a board's objects are drawn with (DNA-SPEC §9): the corners, lines
 * and mixed colours that the board (components/objects) and the SVG file
 * (lib/whiteboard/export) share, so the file looks as the board does.
 *
 * Pure: no page, no React. An object's box never changes for a drawing: a
 * line wavers inside it, and its ends stay where they were.
 */

import type { Vec2 } from "@/lib/geometry/bbox";
import type { RoutedPath } from "@/lib/geometry/path-routing";
import { draftLine } from "@/lib/ink/draft";
import { mulberry32, seedFrom } from "@/lib/ink/rng";
import { parseHexColor } from "@/lib/whiteboard/color-contrast";
import { shapePath, type ShapeKindId } from "@/lib/whiteboard/shape-kinds";
import { HEAD_NOTCH, arrowheadPoints } from "./object-render-utils";

/** A corner's reach along the top or foot, then along the side, px. */
type Corner = readonly [across: number, down: number];

/** A box's four corners. A hand rounds no two alike. */
export interface Corners {
  tl: Corner;
  tr: Corner;
  br: Corner;
  bl: Corner;
}

/** A sheet lying on the board: the site's own drawn box (globals.css, `.ink-box`). */
export const SHEET_CORNERS: Corners = { tl: [9, 7], tr: [6, 10], br: [10, 6], bl: [7, 9] };

/** An index card: cut square, its corners only worn. */
export const CARD_CORNERS: Corners = { tl: [4, 5], tr: [5, 4], br: [4, 5], bl: [5, 4] };

/** A slip of paper on a sheet: an answer, a line of a list. */
export const SLIP_CORNERS: Corners = { tl: [7, 6], tr: [5, 8], br: [8, 5], bl: [6, 7] };

/** A mind map's root: a thought bubble, as round as its height lets it be. */
export const BUBBLE_CORNERS: Corners = { tl: [24, 21], tr: [21, 25], br: [25, 22], bl: [22, 24] };
/** The puffs that trail from under its left end: each one's middle, from the box's bottom-left corner, and size. */
export const PUFFS = [
  { x: 17, y: 7.5, rx: 5, ry: 4.2 },
  { x: 8, y: 15.5, rx: 2.8, ry: 2.4 },
] as const;

/** `corners` as a `border-radius`. */
export function cssCorners({ tl, tr, br, bl }: Corners): string {
  const side = (i: 0 | 1) => [tl, tr, br, bl].map((c) => `${c[i]}px`).join(" ");
  return `${side(0)} / ${side(1)}`;
}

const n = (v: number) => String(Math.round(v * 100) / 100);
const at = (x: number, y: number) => `${n(x)} ${n(y)}`;

/** The box with those corners, as a closed path; they shrink with a box too small for them, as CSS has it. */
export function boxPath(x: number, y: number, w: number, h: number, corners: Corners): string {
  const { tl, tr, br, bl } = corners;
  const k = Math.min(
    1,
    w / Math.max(1, tl[0] + tr[0], bl[0] + br[0]),
    h / Math.max(1, tl[1] + bl[1], tr[1] + br[1])
  );
  const arc = (c: Corner, toX: number, toY: number) =>
    c[0] * c[1] === 0 ? "" : `A${n(c[0] * k)} ${n(c[1] * k)} 0 0 1 ${n(toX)} ${n(toY)}`;
  return (
    `M${n(x + tl[0] * k)} ${n(y)}L${n(x + w - tr[0] * k)} ${n(y)}` +
    `${arc(tr, x + w, y + tr[1] * k)}L${n(x + w)} ${n(y + h - br[1] * k)}` +
    `${arc(br, x + w - br[0] * k, y + h)}L${n(x + bl[0] * k)} ${n(y + h)}` +
    `${arc(bl, x, y + h - bl[1] * k)}L${n(x)} ${n(y + tl[1] * k)}` +
    `${arc(tl, x + tl[0] * k, y)}Z`
  );
}

// ── A frame and a kanban ────────────────────────────────────────────────

/** The folder's tab a frame's or a kanban's name stands on. */
export const FOLDER_CORNERS: Corners = { tl: [6, 7], tr: [11, 13], br: [0, 0], bl: [0, 0] };

/** That tab as an open path: it has no line at its foot, where it hides the sheet's own. */
export function folderPath(x: number, y: number, w: number, h: number): string {
  const { tl, tr } = FOLDER_CORNERS;
  return (
    `M${at(x, y + h)}L${at(x, y + tl[1])}A${tl[0]} ${tl[1]} 0 0 1 ${at(x + tl[0], y)}` +
    `L${at(x + w - tr[0], y)}A${tr[0]} ${tr[1]} 0 0 1 ${at(x + w, y + tr[1])}L${at(x + w, y + h)}`
  );
}

/** The strips of tape a frame is held by: their size and slant, and how far one stands out past the corner it's on. */
export const TAPE = { w: 38, h: 13, turn: -41, side: 16, over: 5 } as const;

/** A strip of that tape with its middle at (cx, cy). */
export function tapePath(cx: number, cy: number): string {
  const turn = (TAPE.turn * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  const [a, b] = [TAPE.w / 2, TAPE.h / 2];
  const corners = [
    [-a, -b],
    [a, -b],
    [a, b],
    [-a, b],
  ].map(([x, y]) => at(cx + x * cos - y * sin, cy + x * sin + y * cos));
  return `M${corners.join("L")}Z`;
}

/** Three lanes with a card or two in each, 17 by 14: what stands before a kanban's name. */
export const LANES = {
  paper: "M1.3 1.5L15.6 1.2L15.8 12.6L1.4 12.8Z",
  cards:
    "M2.8 3.6L5 3.5V5.6L2.8 5.7ZM2.8 7L5 6.9V9L2.8 9.1ZM7.4 3.5L9.6 3.4V5.5L7.4 5.6ZM12 3.4L14.2 3.3V5.4L12 5.5Z",
  lines: "M1.3 1.5L15.6 1.2L15.8 12.6L1.4 12.8ZM6.2 1.4V12.6M10.8 1.3V12.6",
} as const;

// ── A sticky note ───────────────────────────────────────────────────────

/** How much of a note's own ink goes into its outline. */
export const NOTE_INK = 0.58;
/** And into the back of its turned corner. */
export const NOTE_BACK = 0.2;

/** The size of a note's turned corner: small enough for the note's padding, smaller still on a tiny note. */
export function foldSize(w: number, h: number): number {
  return Math.round(Math.min(12, Math.min(w, h) * 0.2));
}

/** A note's corners, one of them turned up by `fold`: at the left, or at the right for a note lying face down. */
export function noteCorners(fold: number, faceDown = false): Corners {
  const plain: Corner = [4, 5];
  const turned: Corner = [fold + 1, fold];
  return {
    tl: [3, 4],
    tr: [5, 3],
    br: faceDown ? turned : plain,
    bl: faceDown ? plain : turned,
  };
}

// ── Lines ───────────────────────────────────────────────────────────────

/** An arrow's head for a line `width` px wide. */
const headSize = (width: number) => Math.max(8, width * 3);

/** A dashed line as short pen strokes: their round ends stand in the gaps, so the gap is longer than it looks. */
export function penDashes(width: number): string {
  const [dash, gap] = [Math.max(6, width * 2.2), Math.max(4, width * 1.6)];
  return `${n(dash - width)} ${n(gap + width)}`;
}

/** What a line is drawn with: its shaft, which stops inside its heads, and the points of each head. */
export interface LineInk {
  shaft: string;
  heads: string[];
}

/** A straight line or arrow from `start` to `end`, ruled by hand: its ends are exact, its middle strays by a px. */
export function lineInk(
  start: Vec2,
  end: Vec2,
  {
    width,
    headStart,
    headEnd,
    id,
  }: { width: number; headStart: boolean; headEnd: boolean; id: string }
): LineInk {
  const len = Math.hypot(end.x - start.x, end.y - start.y);
  const size = headSize(width);
  const back = len === 0 ? 0 : Math.min(size * HEAD_NOTCH, len * 0.45) / len;
  const [dx, dy] = [(end.x - start.x) * back, (end.y - start.y) * back];
  const [s, e] = [headStart ? 1 : 0, headEnd ? 1 : 0];
  return {
    shaft: draftLine(start.x + dx * s, start.y + dy * s, end.x - dx * e, end.y - dy * e, {
      seed: seedFrom(id),
    }),
    heads: [
      ...(headEnd ? [arrowheadPoints(end, { x: end.x - start.x, y: end.y - start.y }, size)] : []),
      ...(headStart
        ? [arrowheadPoints(start, { x: start.x - end.x, y: start.y - end.y }, size)]
        : []),
    ],
  };
}

/** A colour nothing shows through: a hex without alpha, or a name. */
const OPAQUE = /^(#[0-9a-f]{3}|#[0-9a-f]{6}|[a-z]+)$/i;

/**
 * Whether a mouse's or a finger's stroke has drawn-out ends. A highlighter's
 * band is even to its ends, and tips laid over a line of see-through colour
 * would show where the two meet.
 */
export const strokeHasTips = (stroke: { stroke: string; opacity?: number }): boolean =>
  !(typeof stroke.opacity === "number" && stroke.opacity >= 0.1 && stroke.opacity < 1) &&
  OPAQUE.test(stroke.stroke);

/** How far a pen stroke's ends are drawn out: five times its width, 20 px at the most, to a third of its width. */
const TIP = { reach: 5, most: 20, share: 0.34, steps: 7 } as const;

/** What a mouse's or a finger's stroke is drawn with: a line of its own width, and its two tips, filled. */
export interface StrokeInk {
  body: string;
  tips: string;
}

/**
 * A stroke through `flat` (x, y, x, y …), `width` px wide, whose ends are drawn
 * out thin as a pen leaves them. One too short for that stays a plain line.
 */
export function strokeInk(flat: readonly number[], width: number): StrokeInk {
  const points: Vec2[] = [];
  let length = 0;
  for (let i = 0; i + 1 < flat.length; i += 2) {
    const p = { x: flat[i], y: flat[i + 1] };
    const last = points[points.length - 1];
    const leg = last ? Math.hypot(p.x - last.x, p.y - last.y) : Infinity;
    if (leg < 0.01) continue;
    if (last) length += leg;
    points.push(p);
  }
  const line = (way: readonly Vec2[]) =>
    way.map((p, i) => `${i ? "L" : "M"}${at(p.x, p.y)}`).join("");
  const reach = Math.min(width * TIP.reach, TIP.most, length * 0.4);
  if (reach < width)
    return { body: line(points.length > 1 ? points : points.concat(points)), tips: "" };
  const first = tipInk(points, reach, width);
  const last = tipInk([...points].reverse(), reach, width);
  return {
    body: line([first.end, ...points.slice(first.used, points.length - last.used), last.end]),
    tips: first.d + last.d,
  };
}

/** The first `reach` px of a stroke, from thin to its full width: its outline, where it ends, and how many of `points` it took. */
function tipInk(points: readonly Vec2[], reach: number, width: number) {
  const legs: { from: Vec2; to: Vec2; start: number; len: number }[] = [];
  let start = 0;
  for (let i = 1; i < points.length && start <= reach; i++) {
    const [from, to] = [points[i - 1], points[i]];
    const len = Math.hypot(to.x - from.x, to.y - from.y);
    legs.push({ from, to, start, len });
    start += len;
  }
  const place = (s: number): Vec2 => {
    const leg = legs.find((l) => s <= l.start + l.len) ?? legs[legs.length - 1];
    const t = Math.max(0, Math.min(1, (s - leg.start) / leg.len));
    return {
      x: leg.from.x + (leg.to.x - leg.from.x) * t,
      y: leg.from.y + (leg.to.y - leg.from.y) * t,
    };
  };
  const step = reach / TIP.steps;
  const [left, right]: [Vec2[], Vec2[]] = [[], []];
  for (let i = 0; i <= TIP.steps; i++) {
    const [p, a, b] = [place(i * step), place(Math.max(0, i - 1) * step), place((i + 1) * step)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const rest = 1 - i / TIP.steps;
    const half = (width / 2) * (1 - (1 - TIP.share) * rest * rest);
    const [ox, oy] = [(-(b.y - a.y) / len) * half, ((b.x - a.x) / len) * half];
    left.push({ x: p.x + ox, y: p.y + oy });
    right.push({ x: p.x - ox, y: p.y - oy });
  }
  const nose = n((width / 2) * TIP.share);
  const side = [...left, ...right.reverse()]
    .map((p, i) => `${i ? "L" : "M"}${at(p.x, p.y)}`)
    .join("");
  return {
    d: `${side}A${nose} ${nose} 0 0 0 ${at(left[0].x, left[0].y)}Z`,
    end: place(reach),
    used: 1 + legs.filter((l) => l.start + l.len <= reach).length,
  };
}

/** How far a pen rounds a right-angled corner, px. */
const EASE = 9;

/** The line through `points` with each corner between them rounded. */
function easedLine(points: readonly Vec2[]): string {
  let d = `M${at(points[0].x, points[0].y)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [a, p, b] = [points[i - 1], points[i], points[i + 1]];
    const [la, lb] = [Math.hypot(p.x - a.x, p.y - a.y), Math.hypot(b.x - p.x, b.y - p.y)];
    const r = Math.min(EASE, la / 2, lb / 2);
    if (r < 0.5) {
      d += `L${at(p.x, p.y)}`;
      continue;
    }
    d +=
      `L${at(p.x - ((p.x - a.x) / la) * r, p.y - ((p.y - a.y) / la) * r)}` +
      `Q${at(p.x, p.y)} ${at(p.x + ((b.x - p.x) / lb) * r, p.y + ((b.y - p.y) / lb) * r)}`;
  }
  const last = points[points.length - 1];
  return `${d}L${at(last.x, last.y)}`;
}

/**
 * A connector as the pen draws it along its route (lib/geometry/path-routing):
 * its corners eased, a head at each end that points and an ink dot at each that
 * doesn't, where there's room for one. The route itself is what's pressed and
 * snapped to.
 */
export function connectorInk(
  path: RoutedPath,
  { width, headStart, headEnd }: { width: number; headStart: boolean; headEnd: boolean }
): LineInk & { dots: Vec2[]; dot: number } {
  const v = (path.d.match(/-?\d[\d.]*(?:e-?\d+)?/g) ?? []).map(Number);
  const points: Vec2[] = [];
  for (let i = 0; i + 1 < v.length; i += 2) points.push({ x: v[i], y: v[i + 1] });
  const dot = width * 0.9 + 1.2;
  if (points.length < 2) return { shaft: "", heads: [], dots: [], dot };

  const size = headSize(width);
  // Drawn back from a head's tip to its notch, but never past the leg it stands on.
  const drawnBack = (tip: Vec2, next: Vec2, way: Vec2): Vec2 => {
    const by = Math.min(size * HEAD_NOTCH, Math.hypot(tip.x - next.x, tip.y - next.y) * 0.45);
    return { x: tip.x - way.x * by, y: tip.y - way.y * by };
  };
  const last = points.length - 1;
  const line = [...points];
  if (headStart) line[0] = drawnBack(points[0], points[1], path.startTangent);
  if (headEnd) line[last] = drawnBack(points[last], points[last - 1], path.endTangent);
  const curved = path.d.includes("C");
  return {
    shaft: curved
      ? `M${at(line[0].x, line[0].y)}C${line
          .slice(1)
          .map((p) => at(p.x, p.y))
          .join(" ")}`
      : easedLine(line),
    heads: [
      ...(headEnd ? [arrowheadPoints(path.end, path.endTangent, size)] : []),
      ...(headStart ? [arrowheadPoints(path.start, path.startTangent, size)] : []),
    ],
    dots:
      Math.hypot(path.end.x - path.start.x, path.end.y - path.start.y) < size * 1.5
        ? []
        : [...(headStart ? [] : [path.start]), ...(headEnd ? [] : [path.end])],
    dot,
  };
}

/** The room round a label's words on its paper tab, px: the tab stands on its line and leaves it in sight. */
const TAB = { x: 6, above: 12.5, below: 3.5 };
const TAB_CORNERS: Corners = { tl: [5, 6], tr: [6, 4], br: [4, 5], bl: [6, 5] };

/** The paper tab behind a line's label `width` px wide, whose middle and baseline are (cx, y). */
export function labelTab(cx: number, y: number, width: number): string {
  const w = width + TAB.x * 2;
  return boxPath(cx - w / 2, y - TAB.above, w, TAB.above + TAB.below, TAB_CORNERS);
}

/**
 * A mind map's branch as a limb: its curve `d` (one cubic, absolute) drawn
 * `from` px thick where it leaves its parent and `to` px where it reaches its
 * topic. Each side is one cubic through where the limb's edge is at its ends
 * and at each third, so a limb costs what its curve did.
 */
export function limbPath(d: string, from: number, to: number): string {
  const v = (d.match(/-?\d[\d.]*(?:e-?\d+)?/g) ?? []).map(Number);
  if (v.length !== 8) return d;
  const cubic = (i: 0 | 1, t: number) => {
    const u = 1 - t;
    return (
      u * u * u * v[i] + 3 * u * u * t * v[i + 2] + 3 * u * t * t * v[i + 4] + t * t * t * v[i + 6]
    );
  };
  const slope = (i: 0 | 1, t: number) => {
    const u = 1 - t;
    return (
      3 * u * u * (v[i + 2] - v[i]) +
      6 * u * t * (v[i + 4] - v[i + 2]) +
      3 * t * t * (v[i + 6] - v[i + 4])
    );
  };
  const edge = (side: 1 | -1): Vec2[] =>
    [0, 1 / 3, 2 / 3, 1].map((t) => {
      let [sx, sy] = [slope(0, t), slope(1, t)];
      let len = Math.hypot(sx, sy);
      if (len < 1e-6) [sx, sy, len] = [1, 0, 1];
      const half = ((from + (to - from) * t) / 2) * side;
      return { x: cubic(0, t) - (sy / len) * half, y: cubic(1, t) + (sx / len) * half };
    });
  /** The controls of the cubic through four points at 0, a third, two thirds and 1. */
  const through = ([a, b, c, e]: Vec2[]) => {
    const one = (i: "x" | "y") => (-5 * a[i] + 18 * b[i] - 9 * c[i] + 2 * e[i]) / 6;
    const two = (i: "x" | "y") => (2 * a[i] - 9 * b[i] + 18 * c[i] - 5 * e[i]) / 6;
    return `C${at(one("x"), one("y"))} ${at(two("x"), two("y"))} ${at(e.x, e.y)}`;
  };
  const [left, right] = [edge(1), edge(-1).reverse()];
  return (
    `M${at(left[0].x, left[0].y)}${through(left)}` +
    `L${at(right[0].x, right[0].y)}${through(right)}Z`
  );
}

/** How thick a limb is where it leaves its parent, and where it ends: the root's own are the heaviest. */
export const LIMB = { main: [8, 2.6], other: [4.4, 1.7] } as const;

// ── Shapes ──────────────────────────────────────────────────────────────

/** What a shape is drawn with: the area its colour fills, and the pen's way round it. */
export interface ShapeInk {
  area: string;
  line: string;
}

/** A line wider than this is one a pen can't cross at a corner, px. */
const BROAD = 3;

/** One side of an outline: a straight one with its two controls, or a curve as `shapePath` wrote it. */
type Side = { from: Vec2; to: Vec2 } & ({ a: Vec2; b: Vec2 } | { curve: string });

/** The sides of an outline from `shapePath`, its straight ones each straying by up to a px. */
function sidesOf(d: string, rand: () => number): Side[] {
  const sides: Side[] = [];
  let from: Vec2 = { x: 0, y: 0 };
  let start = from;
  const straight = (to: Vec2) => {
    const len = Math.hypot(to.x - from.x, to.y - from.y);
    if (len < 0.01) return;
    const reach = Math.min(1.1, len * 0.02);
    // Into the shape (its outline runs clockwise), or out of it by half that.
    const control = (t: number): Vec2 => {
      const off = (rand() * 1.5 - 0.5) * reach;
      return {
        x: from.x + (to.x - from.x) * t - ((to.y - from.y) / len) * off,
        y: from.y + (to.y - from.y) * t + ((to.x - from.x) / len) * off,
      };
    };
    sides.push({ from, to, a: control(0.33), b: control(0.67) });
    from = to;
  };
  for (const [, command, rest] of Array.from(d.matchAll(/([MHVLAQZ])([^MHVLAQZ]*)/g))) {
    const v = rest.trim().split(/\s+/).map(Number);
    const to: Vec2 = { x: v[v.length - 2], y: v[v.length - 1] };
    if (command === "M") start = from = to;
    else if (command === "H") straight({ x: v[0], y: from.y });
    else if (command === "V") straight({ x: from.x, y: v[0] });
    else if (command === "Z") straight(start);
    else if (command === "L" || (command === "A" && v[0] * v[1] === 0)) straight(to);
    else {
      sides.push({ from, to, curve: `${command}${rest.trim()}` });
      from = to;
    }
  }
  return sides;
}

/**
 * A `kind` of shape in a box, gone over with a pen `width` px wide: its sides
 * stray a little, cross at a square corner by no more than the line is wide,
 * and a round one ends a little inside where it began. A broad pen does
 * neither: it would only leave knobs. Both paths stay in the box but for that
 * crossing.
 */
export function shapeInk(
  kind: ShapeKindId,
  box: { x: number; y: number; w: number; h: number },
  { width, dashed, id }: { width: number; dashed?: boolean; id: string }
): ShapeInk {
  const rand = mulberry32(seedFrom(id));
  const [x, y] = [box.x + width / 2, box.y + width / 2];
  const [w, h] = [Math.max(0, box.w - width), Math.max(0, box.h - width)];
  const broad = width > BROAD;
  if (kind === "ellipse") {
    return ringInk(x + w / 2, y + h / 2, w / 2, h / 2, rand, !dashed && !broad);
  }

  const sides = sidesOf(shapePath(kind, x, y, w, h), rand);
  if (sides.length === 0) return { area: "", line: "" };
  const over = Math.min(1.5, width, Math.min(w, h) * 0.03);
  const lifted = (side: Side) => !broad && "a" in side;
  let [area, line] = ["", ""];
  sides.forEach((side, i) => {
    const { from, to } = side;
    const last = sides[(i + sides.length - 1) % sides.length];
    const next = sides[(i + 1) % sides.length];
    if (i === 0) area = `M${at(from.x, from.y)}`;
    if (!("a" in side)) {
      area += side.curve;
      line += `${i === 0 ? `M${at(from.x, from.y)}` : ""}${side.curve}`;
      return;
    }
    const controls = `C${at(side.a.x, side.a.y)} ${at(side.b.x, side.b.y)} `;
    area += `${controls}${at(to.x, to.y)}`;
    // Where two straight sides meet, the pen is lifted: each runs a little past the corner.
    const len = Math.hypot(to.x - from.x, to.y - from.y);
    const [ox, oy] = [((to.x - from.x) / len) * over, ((to.y - from.y) / len) * over];
    const [lifts, runs] = [lifted(last) ? 1 : 0, lifted(next) ? 1 : 0];
    if (lifts || i === 0) line += `M${at(from.x - ox * lifts, from.y - oy * lifts)}`;
    line += `${controls}${at(to.x + ox * runs, to.y + oy * runs)}`;
  });
  return { area: `${area}Z`, line: broad ? `${line}Z` : line };
}

/** An ellipse as one turn of the pen; `runsOn`: past where it began, a little inside it. */
function ringInk(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  rand: () => number,
  runsOn: boolean
): ShapeInk {
  const stray = Math.min(0.9, Math.min(rx, ry) * 0.03);
  const point = (angle: number, inside: number) => {
    const [a, b] = [Math.max(0, rx - inside), Math.max(0, ry - inside)];
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    return { x: cx + a * cos, y: cy + b * sin, dx: -a * sin, dy: b * cos };
  };
  type Point = ReturnType<typeof point>;
  const arc = (p: Point, q: Point, turn: number) => {
    const k = (4 / 3) * Math.tan(turn / 4);
    return `C${at(p.x + p.dx * k, p.y + p.dy * k)} ${at(q.x - q.dx * k, q.y - q.dy * k)} ${at(q.x, q.y)}`;
  };
  const first = -2.5 + rand() * 0.5;
  const quarter = Math.PI / 2;
  const points = [0, 1, 2, 3].map((i) => point(first + i * quarter, rand() * stray));
  let d = `M${at(points[0].x, points[0].y)}`;
  for (let i = 0; i < 4; i++) d += arc(points[i], points[(i + 1) % 4], quarter);
  const on = Math.max(0.12, Math.min(0.5, 26 / Math.max(1, (rx + ry) / 2)));
  const end = point(first + on, Math.min(2.4, Math.min(rx, ry) * 0.08));
  return { area: `${d}Z`, line: runsOn ? d + arc(points[0], end, on) : `${d}Z` };
}

// ── A timer ─────────────────────────────────────────────────────────────

/** The groove inside a timer's edge that its time runs out in: how far in its middle is, and how wide it is, px. */
export const DIAL = { inset: 4.4, width: 3.4, radius: 7 } as const;

/** The seconds between a dial's ticks: a minute each while they fit, never more than fifteen. */
function tickStep(seconds: number): number {
  return [10, 60, 300, 600, 900, 1800, 3600].find((step) => seconds / step <= 15) ?? 7200;
}

/**
 * A timer's edge as a stopwatch's dial: the groove round its box, from the
 * middle of the top clockwise, and a tick across it for each minute of its
 * length (of ten seconds, or of five minutes, for a much shorter or longer one).
 */
export function timerDial(
  w: number,
  h: number,
  durationSec: number
): { track: string; length: number; ticks: string; tickShares: number[] } {
  const [x0, y0, x1, y1] = [DIAL.inset, DIAL.inset, w - DIAL.inset, h - DIAL.inset];
  const r = Math.max(0, Math.min(DIAL.radius, (x1 - x0) / 2, (y1 - y0) / 2));
  const cx = w / 2;
  const top = Math.max(0, (x1 - x0) / 2 - r);
  const side = Math.max(0, y1 - y0 - 2 * r);
  const bend = (Math.PI / 2) * r;
  /** Each leg of the way round: how long it is, and the place and the way in at `s` px along it. */
  type Place = { x: number; y: number; nx: number; ny: number };
  const straight = (len: number, x: number, y: number, dx: number, dy: number) => ({
    len,
    at: (s: number): Place => ({ x: x + dx * s, y: y + dy * s, nx: -dy, ny: dx }),
  });
  const corner = (px: number, py: number, from: number) => ({
    len: bend,
    at: (s: number): Place => {
      const a = from + s / Math.max(r, 1e-6);
      return {
        x: px + r * Math.cos(a),
        y: py + r * Math.sin(a),
        nx: -Math.cos(a),
        ny: -Math.sin(a),
      };
    },
  });
  const legs = [
    straight(top, cx, y0, 1, 0),
    corner(x1 - r, y0 + r, -Math.PI / 2),
    straight(side, x1, y0 + r, 0, 1),
    corner(x1 - r, y1 - r, 0),
    straight(top * 2, x1 - r, y1, -1, 0),
    corner(x0 + r, y1 - r, Math.PI / 2),
    straight(side, x0, y1 - r, 0, -1),
    corner(x0 + r, y0 + r, Math.PI),
    straight(top, x0 + r, y0, 1, 0),
  ];
  const around = legs.reduce((sum, leg) => sum + leg.len, 0);
  const place = (share: number): Place => {
    let s = share * around;
    for (const leg of legs) {
      if (s <= leg.len) return leg.at(s);
      s -= leg.len;
    }
    return legs[0].at(0);
  };
  const arc = (x: number, y: number) => `A${n(r)} ${n(r)} 0 0 1 ${at(x, y)}`;
  const tickShares: number[] = [];
  const step = tickStep(durationSec);
  for (let s = step; s < durationSec; s += step) tickShares.push(s / durationSec);
  return {
    track:
      `M${at(cx, y0)}L${at(x1 - r, y0)}${arc(x1, y0 + r)}L${at(x1, y1 - r)}${arc(x1 - r, y1)}` +
      `L${at(x0 + r, y1)}${arc(x0, y1 - r)}L${at(x0, y0 + r)}${arc(x0 + r, y0)}Z`,
    length: around,
    ticks: [0, ...tickShares]
      .map((share) => {
        const p = place(share);
        const [out, into] = [DIAL.width / 2, DIAL.width / 2 + 1.2];
        return `M${at(p.x - p.nx * out, p.y - p.ny * out)}L${at(p.x + p.nx * into, p.y + p.ny * into)}`;
      })
      .join(""),
    tickShares,
  };
}

/** One digit's width to its height, in the monospace a timer's time is set in. */
const DIGIT_RATIO = 0.62;

/** The time as large as its box takes: a timer made bigger is read from further away. */
export function timeFontPx(o: { w: number; h: number; durationSec: number }): number {
  const digits = o.durationSec >= 3600 ? 7 : 5;
  return Math.max(16, Math.min(o.h * 0.36, (o.w - 24) / (digits * DIGIT_RATIO)));
}

/** A timer's winder on its neck, standing on the middle of its top edge, and the button at its corner. */
export function timerCrown(w: number): {
  cap: string;
  neck: string;
  button: string;
  ringing: string;
} {
  const c = w / 2;
  return {
    neck: `M${at(c - 3.6, 0.6)}L${at(c - 3.4, -3.6)}L${at(c + 3.5, -3.7)}L${at(c + 3.6, 0.6)}`,
    cap: boxPath(c - 8.5, -9.2, 17, 5.6, {
      tl: [2, 2.4],
      tr: [2.6, 2],
      br: [1.6, 1.8],
      bl: [2, 1.4],
    }),
    button: `M${at(w - 1.8, 0.6)}L${at(w + 0.7, -1.9)}`,
    ringing:
      `M${at(c - 14.4, -3.4)}Q${at(c - 17.4, -6.8)} ${at(c - 14.8, -11)}` +
      `M${at(c + 14.6, -3.4)}Q${at(c + 17.6, -6.8)} ${at(c + 14.9, -11)}`,
  };
}

// ── A vote's cards ──────────────────────────────────────────────────────

/** One value of an estimate's scale, on a small playing card. */
export const VALUE_CORNERS: Corners = { tl: [5, 4], tr: [4, 6], br: [6, 5], bl: [5, 5] };

/** How many of the card grid's columns `value` needs in a vote `w` px wide. */
export function cardColumns(value: string, w: number): number {
  const most = Math.max(1, Math.floor((w - 20) / 48));
  return Math.max(1, Math.min(most, Math.ceil((Array.from(value).length * 8.8 + 10) / 40)));
}

// ── Colours ─────────────────────────────────────────────────────────────

/** `share` of colour `a` in colour `b`, for the board. */
export const inkMix = (a: string, b: string, share: number): string =>
  `color-mix(in srgb, ${a} ${Math.round(share * 100)}%, ${b})`;

/**
 * The same mix written out as a hex, for a file whose viewer may not know
 * color-mix. A colour that isn't a hex can't be mixed here: `or` then.
 */
export function inkMixHex(a: string, b: string, share: number, or = a): string {
  const [from, to] = [parseHexColor(a), parseHexColor(b)];
  if (!from || !to) return or;
  return `#${from
    .map((v, i) =>
      Math.round(v * share + to[i] * (1 - share))
        .toString(16)
        .padStart(2, "0")
    )
    .join("")}`;
}
