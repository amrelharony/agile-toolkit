/**
 * The dependency graph's geometry: where each card of the layered layout
 * (./graph) lies, and the way each arrow runs between two of them.
 *
 * Arrows leave a card's right side and arrive at the next one's left. One that
 * passes a column in between takes a free row or the gap between two cards, so
 * no line runs behind a card it has nothing to do with; several on one side of
 * a card share it out, so no arrow head covers another.
 *
 * Pure: the picture and the tests agree.
 */

import type { DependencyEdge } from "@/lib/stores/workspace-types";
import type { Point } from "@/lib/ink/draft";
import { r1 } from "@/lib/ink/rng";
import { flow, isBlocking, type GraphLayout } from "./graph";

export const NODE_W = 168;
export const NODE_H = 48;
const COL_GAP = 72;
const ROW_GAP = 20;
const PAD = 14;
/** How far short of a card an arrow's tip stops: clear of the longest chain's outline. */
const SHORT = 5;
/** Between two arrows on one side of a card, when there is room for it. */
const PORT = 13;

/** The picture's size, with a spare row gap at the foot for arrows that loop under the cards. */
export function graphSize(layout: GraphLayout): { width: number; height: number } {
  const cols = layout.columns.length;
  const rows = Math.max(1, ...layout.columns.map((c) => c.length));
  return {
    // One column has no gap beside it: room for an arrow round its side.
    width: PAD * 2 + cols * NODE_W + Math.max(0, cols - 1) * COL_GAP + (cols === 1 ? 20 : 0),
    height: PAD * 2 + rows * NODE_H + rows * ROW_GAP,
  };
}

const colX = (col: number) => PAD + col * (NODE_W + COL_GAP);
const rowY = (row: number) => PAD + row * (NODE_H + ROW_GAP);

/** The top left corner of a node's card. */
export function cardAt(layout: GraphLayout, id: string): { x: number; y: number; col: number } {
  const p = layout.position.get(id) ?? { col: 0, row: 0 };
  return { x: colX(p.col), y: rowY(p.row), col: p.col };
}

export interface Route {
  edge: DependencyEdge;
  /** The line, from the side that delivers to the side that waits. */
  d: string;
  /** Where its tip lands, and the way it points there, in radians. */
  tip: Point;
  angle: number;
  /** Where its mark sits, on the line. */
  mark: Point;
  /** The line as a broad band, for a marker drawn along it. */
  band: string;
}

/** One gap crossed: level where it starts and where it ends. */
interface Bend {
  from: Point;
  to: Point;
}

/** A place on a bend, `t` from 0 to 1. */
function onBend({ from, to }: Bend, t: number): Point {
  const c = (to[0] - from[0]) / 2;
  const u = 1 - t;
  return [
    u ** 3 * from[0] + 3 * u * u * t * (from[0] + c) + 3 * u * t * t * (to[0] - c) + t ** 3 * to[0],
    from[1] + (to[1] - from[1]) * (3 * t * t - 2 * t ** 3),
  ];
}

/** The bends as one path, moved down by `dy`; `back` runs it the other way, to close a band. */
function bendsPath(bends: readonly Bend[], dy = 0, back = false): string {
  const at = ([x, y]: Point) => `${r1(x)} ${r1(y + dy)}`;
  const list = back ? bends.map((b) => ({ from: b.to, to: b.from })).reverse() : bends;
  return list
    .map(({ from, to }, i) => {
      const c = (to[0] - from[0]) / 2;
      const start = i === 0 ? (back ? `L${at(from)}` : `M${at(from)}`) : `L${at(from)}`;
      return `${start}C${at([from[0] + c, from[1]])} ${at([to[0] - c, to[1]])} ${at(to)}`;
    })
    .join("");
}

/** Shares `n` arrows out over one side of a card: how far each lies from its middle. */
export function portOffsets(n: number, room = NODE_H - 18): number[] {
  const step = n > 1 ? Math.min(PORT, room / (n - 1)) : 0;
  return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * step);
}

/** Is `y` clear of every card in a column of `cards` cards? */
const isClear = (y: number, cards: number) => {
  if (y >= rowY(cards) - ROW_GAP / 2) return true;
  const within = (((y - PAD) % (NODE_H + ROW_GAP)) + NODE_H + ROW_GAP) % (NODE_H + ROW_GAP);
  return y < PAD - 4 || within >= NODE_H + 4;
};

/** The way past a column: on at `y` if that is clear, else through the gap nearest `want`. */
export function laneAcross(y: number, want: number, cards: number): number {
  if (isClear(y, cards)) return y;
  const gaps = Array.from({ length: cards + 1 }, (_, r) => (r ? rowY(r) - ROW_GAP / 2 : PAD - 8));
  return gaps.reduce((best, g) => (Math.abs(g - want) < Math.abs(best - want) ? g : best));
}

const ends = (e: DependencyEdge) =>
  isBlocking(e) ? flow(e) : { provider: e.from, consumer: e.to };

/** Lines that share a lane lie side by side in it. */
const BESIDE = [0, 4, -4];

/** Every edge's way across the picture, in the order given. */
export function routeEdges(layout: GraphLayout, edges: readonly DependencyEdge[]): Route[] {
  const lanesTaken: Set<string>[] = [];
  const links = edges.map((edge) => {
    const { provider, consumer } = ends(edge);
    const [a, b] = [cardAt(layout, provider), cardAt(layout, consumer)];
    // Its lane past each column in between, worked out from the cards' middles.
    const [from, to] = [a.y + NODE_H / 2, b.y + NODE_H / 2];
    const lanes: number[] = [];
    for (let col = a.col + 1; col < b.col; col++) {
      const want = from + ((to - from) * (col - a.col)) / (b.col - a.col);
      lanes.push(laneAcross(lanes[lanes.length - 1] ?? from, want, layout.columns[col].length));
    }
    const mine = new Set(lanes.map((y, i) => `${a.col + 1 + i}:${y}`));
    const before = lanesTaken.filter((l) => Array.from(mine).some((k) => l.has(k))).length;
    if (lanes.length) lanesTaken.push(mine);
    const beside = BESIDE[before % BESIDE.length];
    return { edge, provider, consumer, a, b, lanes: lanes.map((y) => y + beside) };
  });
  type Link = (typeof links)[number];

  /** Each link's share of the side it uses (and its place there), by the card it touches. */
  const shares = (
    list: readonly Link[],
    card: (l: Link) => string,
    order: (l: Link) => number,
    room?: number
  ) => {
    const byCard = new Map<string, Link[]>();
    for (const l of list) byCard.set(card(l), [...(byCard.get(card(l)) ?? []), l]);
    const out = new Map<Link, { off: number; i: number }>();
    byCard.forEach((group) => {
      const sorted = [...group].sort((p, q) => order(p) - order(q));
      portOffsets(sorted.length, room).forEach((off, i) => out.set(sorted[i], { off, i }));
    });
    return out;
  };
  const onward = links.filter((l) => l.a.col < l.b.col);
  // In the order they come in or go out, so two arrows at one card don't cross there.
  const out = shares(
    onward,
    (l) => l.provider,
    (l) => l.lanes[0] ?? l.b.y + NODE_H / 2
  );
  const into = shares(
    onward,
    (l) => l.consumer,
    (l) => l.lanes[l.lanes.length - 1] ?? l.a.y + NODE_H / 2
  );
  const feet = shares(
    links.filter((l) => l.a.col > l.b.col),
    (l) => l.provider,
    (l) => l.b.x,
    NODE_W - 40
  );
  const last = layout.columns.length - 1;

  return links.map((l): Route => {
    const { a, b } = l;
    if (a.col < b.col) {
      const port = into.get(l) ?? { off: 0, i: 0 };
      const start: Point = [a.x + NODE_W, a.y + NODE_H / 2 + (out.get(l)?.off ?? 0)];
      const end: Point = [b.x - SHORT, b.y + NODE_H / 2 + port.off];
      const bends: Bend[] = [];
      let at = start;
      l.lanes.forEach((y, i) => {
        const x = colX(a.col + 1 + i);
        bends.push({ from: at, to: [x, y] });
        at = [x + NODE_W, y];
      });
      bends.push({ from: at, to: end });
      return {
        edge: l.edge,
        d: bendsPath(bends),
        tip: end,
        angle: 0,
        // Off the middle, where two arrows cross, and by turns: marks of neighbours stay apart.
        mark: onBend(bends[bends.length - 1], port.i % 2 ? 0.42 : 0.6),
        band: `${bendsPath(bends, -9)}${bendsPath(bends, 9, true)}Z`,
      };
    }
    if (a.col === b.col) {
      // Down one side of its column, in the gap beside it.
      const left = a.col === last && last > 0;
      const way = left ? -1 : 1;
      const x = left ? a.x : a.x + NODE_W;
      const same = a.y === b.y;
      const [y1, y2] = [a.y + NODE_H / 2 - (same ? 9 : 0), b.y + NODE_H / 2 + (same ? 9 : 0)];
      const [tipX, out] = [x + way * SHORT, x + way * 36];
      return {
        edge: l.edge,
        d: `M${r1(x)} ${r1(y1)}C${r1(out)} ${r1(y1)} ${r1(out)} ${r1(y2)} ${r1(tipX)} ${r1(y2)}`,
        tip: [tipX, y2],
        angle: left ? 0 : Math.PI,
        mark: [x + way * 27.6, (y1 + y2) / 2],
        band: "",
      };
    }
    // Backwards (a circle, or an "informs" link): below the cards, so it doesn't run through them.
    const x1 = a.x + NODE_W / 2 + (feet.get(l)?.off ?? 0);
    const x2 = b.x + NODE_W / 2;
    const [y1, y2] = [a.y + NODE_H, b.y + NODE_H + SHORT];
    const drop = Math.max(y1, b.y + NODE_H) + ROW_GAP;
    return {
      edge: l.edge,
      d: `M${r1(x1)} ${r1(y1)}C${r1(x1)} ${r1(drop)} ${r1(x2)} ${r1(drop)} ${r1(x2)} ${r1(y2)}`,
      tip: [x2, y2],
      angle: -Math.PI / 2,
      mark: [(x1 + x2) / 2, (y1 + y2 + 6 * drop) / 8],
      band: "",
    };
  });
}
