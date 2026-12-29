"use client";

/**
 * The causal loop as a picture: the things on a circle (a tall oval once
 * there are many) in list order, an arrow for each link with its sign
 * (+ same way, − opposite ways) in a ring and ‖ when it takes time, and
 * each loop's label (R1, B1…) at its centre, or beside it when something is
 * there, in an arrow that turns the way the loop goes when there's room.
 * Arrows curve to their left, so A→B and B→A sit apart, and a circle of
 * arrows is round; one that would run behind another box takes a bend that
 * passes it. What it's drawn with is in loop-art.tsx.
 *
 * Read-only: the lists beside it are where the loop is edited. The figure
 * has a one-sentence summary and the arrows as a table (From | To | Moves
 * | Takes time); the SVG itself is hidden from assistive tech (ChartFigure
 * does that). Theme tokens only, so it follows every theme.
 */

import { useMemo } from "react";
import { ChartFigure } from "@/components/shared/chart-card";
import { useBoxWidth } from "@/hooks/use-box-width";
import type { ChartTable } from "@/lib/charts/chart-text";
import type {
  RootCauseLoop,
  RootCauseLoopLink,
  RootCauseLoopNode,
} from "@/lib/stores/workspace-types";
import {
  LOOP_NODE_BOX,
  LOOP_VIEWBOX,
  loopLayout,
  loopViewBox,
  loopWidth,
  onCircle,
  type LoopsFound,
  type LoopPoint,
} from "@/lib/root-cause/loops";
import { LoopArrow, LoopSign, LoopSlip, LoopTurn } from "./loop-art";

/** The width a line of words has in a thing's box. */
const LINE_WIDTH = LOOP_NODE_BOX.width - 12;

/** How wide a letter is at 12 px, on the generous side, so no line runs out of its box. */
function letterWidth(ch: string): number {
  if (/[iljtfrI.,:;'’|!()[\] ]/.test(ch)) return 4;
  if (/[MW@%…]/.test(ch)) return 12;
  // The wide Arabic letters (seen, sheen, sad, dad, tah, zah) too.
  if (/[mw\u0633-\u0638]/.test(ch)) return 10.5;
  if (/[A-Z0-9]/.test(ch)) return 8;
  return (ch.codePointAt(0) ?? 0) >= 0x2e80 ? 15 : 6.6;
}

const lineWidth = (s: string) => Array.from(s).reduce((sum, ch) => sum + letterWidth(ch), 0);

/** As many letters from the start of `s` as a line holds, with `room` px kept free. */
function lineStart(s: string, room = 0): string {
  const chars = Array.from(s);
  while (chars.length > 1 && lineWidth(chars.join("")) + room > LINE_WIDTH) chars.pop();
  return chars.join("");
}

const fitLine = (s: string) =>
  lineWidth(s) > LINE_WIDTH ? `${lineStart(s, letterWidth("…")).trimEnd()}…` : s;

/** A thing's words in at most two lines that fit its box, the second ending in "…" when cut. */
export function boxLines(text: string): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (lineWidth(clean) <= LINE_WIDTH) return [clean];
  const words = clean.split(" ");
  let first = "";
  let i = 0;
  for (; i < words.length; i++) {
    const next = first ? `${first} ${words[i]}` : words[i];
    if (lineWidth(next) > LINE_WIDTH) break;
    first = next;
  }
  // One word longer than a line: cut it across the two.
  if (!first) first = lineStart(clean);
  const rest = i > 0 ? words.slice(i).join(" ") : clean.slice(first.length);
  return rest ? [first, fitLine(rest)] : [first];
}

/** "Same way (+)" or "Opposite ways (−)". */
export const MOVES_LABEL = { same: "Same way (+)", opposite: "Opposite ways (−)" } as const;

/** The arrows as rows, for the figure's "View as table". */
export function loopTable(loop: RootCauseLoop): ChartTable {
  const text = new Map(loop.nodes.map((n) => [n.id, n.text]));
  return {
    caption: "Arrows on the causal loop",
    columns: ["From", "To", "Moves", "Takes time"],
    rows: loop.links.map((l) => [
      text.get(l.from) ?? "?",
      text.get(l.to) ?? "?",
      MOVES_LABEL[l.polarity],
      l.delay ? "Yes" : "No",
    ]),
  };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The figure's one sentence: what's on it and the loops it closes. */
export function loopSummary(loop: RootCauseLoop, found: LoopsFound): string {
  const head = `${plural(loop.nodes.length, "thing")} and ${plural(loop.links.length, "arrow")}`;
  if (found.loops.length === 0) return `${head}; no loop closes yet.`;
  const r = found.loops.filter((l) => l.kind === "reinforcing");
  const b = found.loops.filter((l) => l.kind === "balancing");
  const parts = [
    r.length > 0
      ? `${plural(r.length, "reinforcing loop")} (${r.map((l) => l.label).join(", ")})`
      : "",
    b.length > 0
      ? `${plural(b.length, "balancing loop")} (${b.map((l) => l.label).join(", ")})`
      : "",
  ].filter(Boolean);
  return `${head}: ${parts.join(" and ")}${found.truncated ? ", and maybe more" : ""}.`;
}

/** Where an arrow leaves (or meets) a box centred at `p`, heading towards `to`. */
function boxEdge(p: LoopPoint, to: { x: number; y: number }) {
  const dx = to.x - p.x;
  const dy = to.y - p.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const hw = LOOP_NODE_BOX.width / 2 + 3;
  const hh = LOOP_NODE_BOX.height / 2 + 3;
  const t = Math.min(
    ux === 0 ? Infinity : hw / Math.abs(ux),
    uy === 0 ? Infinity : hh / Math.abs(uy)
  );
  return { x: p.x + ux * t, y: p.y + uy * t };
}

const r1 = (n: number) => Math.round(n * 10) / 10;

interface Spot {
  x: number;
  y: number;
}

/** Room taken on the drawing: a centre, and half its width and height. */
interface Taken extends Spot {
  hw: number;
  hh: number;
}

/** Half the size of an arrow's sign (with its ring), alone and with its ‖, and of a loop's label. */
const SIGN_HALF = { hw: 10, hh: 10 };
const SIGN_DELAY_HALF = { hw: 15, hh: 10 };
const LABEL_HALF = { hw: 11, hh: 8 };
/** Half the size of a label with the arrow that turns round it. */
const TURN_HALF = { hw: 19, hh: 19 };
/** How many of the places around a loop's middle are near enough for that arrow to move to. */
const NEAR = 1 + 8 * 3;
/** With more loops than this, their labels stand alone. */
const TURNS_MAX = 6;

const isFree = (at: Spot, half: { hw: number; hh: number }, taken: readonly Taken[]) =>
  taken.every(
    (t) => Math.abs(t.x - at.x) >= t.hw + half.hw || Math.abs(t.y - at.y) >= t.hh + half.hh
  );

/** Along an arrow, the middle first: where its sign can sit. */
const ALONG = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82];
/** An arrow shorter than this has its sign beside it: on it, the sign would hide it. */
const SHORT = 64;
/** From such an arrow's line to the middle of its sign. */
const BESIDE = 15;

/**
 * The arrows, and where each one's sign and each loop's label go: in the
 * middle of the arrow (beside a short one) and of the loop when that's free, else along the arrow, or around
 * the middle, so no box, sign or label covers another. With no free place
 * near, they stay in the middle. `turns` holds the loops whose label has
 * room for an arrow round it, clear of the other arrows too.
 */
export function placeMarks(
  loop: RootCauseLoop,
  found: LoopsFound,
  points: readonly LoopPoint[],
  wide: number = LOOP_VIEWBOX.width
): {
  arrows: DrawnArrow[];
  signs: Map<string, Spot>;
  labels: Map<string, Spot>;
  turns: Set<string>;
} {
  const at = new Map(points.map((p) => [p.id, p]));
  const taken: Taken[] = points.map((p) => ({
    x: p.x,
    y: p.y,
    hw: LOOP_NODE_BOX.width / 2,
    hh: LOOP_NODE_BOX.height / 2,
  }));
  const { width, height } = loopViewBox(points.length, wide);
  const inside = (s: Spot, half: { hw: number; hh: number }) =>
    s.x >= half.hw && s.x <= width - half.hw && s.y >= half.hh && s.y <= height - half.hh;
  const arrows = drawArrows(loop, points);
  const signs = new Map<string, Spot>();
  const shafts: Spot[] = [];
  for (const { link, on, mid, aside, length } of arrows) {
    shafts.push(...alongIt(on));
    // An arrow that takes time has its ‖ to the right of the sign.
    const shift = link.delay ? 5 : 0;
    const half = link.delay ? SIGN_DELAY_HALF : SIGN_HALF;
    const room = (s: Spot): Spot => ({ x: s.x + shift, y: s.y });
    const beside = [1, -1].map((side) => {
      const to = { x: aside.x * side, y: aside.y * side };
      // Left of the line, its ‖ would lie on it.
      const by = BESIDE + (link.delay && to.x < 0 ? -to.x * 10 : 0);
      return { x: mid.x + to.x * by, y: mid.y + to.y * by };
    });
    const free = (s: Spot) => inside(room(s), half) && isFree(room(s), half, taken);
    const spot = [...(length < SHORT ? beside : []), ...ALONG.map(on)].find(free) ?? mid;
    signs.set(link.id, spot);
    taken.push({ ...room(spot), ...half });
  }
  const labels = new Map<string, Spot>();
  const turns = new Set<string>();
  for (const l of found.loops) {
    const ps = l.nodeIds.flatMap((id) => at.get(id) ?? []);
    if (ps.length === 0) continue;
    const mid = {
      x: ps.reduce((s, p) => s + p.x, 0) / ps.length,
      y: ps.reduce((s, p) => s + p.y, 0) / ps.length,
    };
    const spots = aroundOf(mid);
    const open =
      found.loops.length <= TURNS_MAX
        ? spots
            .slice(0, NEAR)
            .find(
              (s) =>
                inside(s, TURN_HALF) &&
                isFree(s, TURN_HALF, taken) &&
                shafts.every((p) => Math.hypot(p.x - s.x, p.y - s.y) > TURN_HALF.hw)
            )
        : undefined;
    const spot =
      open ?? spots.find((s) => inside(s, LABEL_HALF) && isFree(s, LABEL_HALF, taken)) ?? mid;
    if (open) turns.add(l.key);
    labels.set(l.key, spot);
    taken.push({ ...spot, ...(open ? TURN_HALF : LABEL_HALF) });
  }
  return { arrows, signs, labels, turns };
}

/** Which way a loop goes round on the drawing: 1 clockwise, −1 the other way. */
export function loopWay(nodeIds: readonly string[], points: readonly LoopPoint[]): 1 | -1 {
  const ps = nodeIds.flatMap((id) => points.find((p) => p.id === id) ?? []);
  const area = ps.reduce((sum, p, i) => {
    const q = ps[(i + 1) % ps.length];
    return sum + p.x * q.y - q.x * p.y;
  }, 0);
  // Two things have no area: their arrows, each curving to its left, go round clockwise.
  return area < -0.5 ? -1 : 1;
}

/** The middle itself, then rings of eight places around it, 10 px further out each. */
function aroundOf(mid: Spot): Spot[] {
  const out = [mid];
  for (let ring = 1; ring <= 12; ring++) {
    for (let i = 0; i < 8; i++) {
      const angle = (Math.PI * i) / 4;
      out.push({
        x: mid.x + ring * 10 * Math.cos(angle),
        y: mid.y + ring * 10 * Math.sin(angle),
      });
    }
  }
  return out;
}

/**
 * How far an arrow's middle may be pulled aside, by its length, the first choice first: on a
 * circle enough for the arrows round it to be round too, on the tall oval less, as its last
 * row has little room. Minus is to its right.
 */
const CIRCLE_BENDS = [0.3, 0.22, 0.12, 0.42, -0.12, -0.24];
const OVAL_BENDS = [0.18, 0.1, 0.3, 0.42, -0.12, -0.24, -0.36];

/** An arrow's path, its middle, its tip, the way to its left and the point a share of the way along it. */
function arrowPath(a: LoopPoint, b: LoopPoint, bendBy: number) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const aside = { x: dy / len, y: -dx / len };
  const bend = Math.sign(bendBy) * Math.max(18, len * Math.abs(bendBy));
  const c = { x: (a.x + b.x) / 2 + aside.x * bend, y: (a.y + b.y) / 2 + aside.y * bend };
  const s = boxEdge(a, c);
  const e = boxEdge(b, c);
  const on = (t: number) => ({
    x: (1 - t) * (1 - t) * s.x + 2 * t * (1 - t) * c.x + t * t * e.x,
    y: (1 - t) * (1 - t) * s.y + 2 * t * (1 - t) * c.y + t * t * e.y,
  });
  return {
    d: `M${r1(s.x)} ${r1(s.y)}Q${r1(c.x)} ${r1(c.y)} ${r1(e.x)} ${r1(e.y)}`,
    tip: { x: r1(e.x), y: r1(e.y), angle: Math.atan2(e.y - c.y, e.x - c.x) },
    length: Math.hypot(e.x - s.x, e.y - s.y),
    aside,
    mid: on(0.5),
    on,
  };
}

type DrawnArrow = { link: RootCauseLoopLink } & ReturnType<typeof arrowPath>;

/** The points an arrow is looked at in, to keep things clear of it. */
const alongIt = (on: (t: number) => Spot) => Array.from({ length: 21 }, (_, i) => on(i / 20));

/**
 * Every arrow with the bend that keeps it clearest: first of the boxes that aren't its own (behind
 * one, it would seem to end there), then of the arrows already there. The short ones, which make the
 * circle, go first.
 */
function drawArrows(loop: RootCauseLoop, points: readonly LoopPoint[]): DrawnArrow[] {
  const at = new Map(points.map((p) => [p.id, p]));
  const drawn = new Set(loop.links.map((l) => `${l.from}>${l.to}`));
  const bends = onCircle(points.length) ? CIRCLE_BENDS : OVAL_BENDS;
  const hw = LOOP_NODE_BOX.width / 2 + 2;
  const hh = LOOP_NODE_BOX.height / 2 + 2;
  const lines: Spot[] = [];
  const best = new Map<string, DrawnArrow>();
  const ends = loop.links.flatMap((link) => {
    const a = at.get(link.from);
    const b = at.get(link.to);
    return a && b ? [{ link, a, b, far: Math.hypot(b.x - a.x, b.y - a.y) }] : [];
  });
  for (const { link, a, b } of [...ends].sort((x, y) => x.far - y.far)) {
    const others = points.filter((p) => p !== a && p !== b);
    // To its right is where the arrow back would be.
    const hasBack = drawn.has(`${link.to}>${link.from}`);
    let least = Infinity;
    for (const by of bends) {
      if (by < 0 && hasBack) continue;
      const path = arrowPath(a, b, by);
      const line = alongIt(path.on);
      const behind = others.filter((p) =>
        line.some((s) => Math.abs(s.x - p.x) < hw && Math.abs(s.y - p.y) < hh)
      ).length;
      const crowd = line.filter((s) => lines.some((o) => Math.hypot(o.x - s.x, o.y - s.y) < 9));
      const cost = behind * 100 + crowd.length;
      if (cost < least) {
        least = cost;
        best.set(link.id, { link, ...path });
      }
      if (cost === 0) break;
    }
    lines.push(...alongIt(best.get(link.id)!.on));
  }
  return ends.map(({ link }) => best.get(link.id)!);
}

export function LoopDiagram({
  loop,
  found,
  busiest,
  rootText,
}: {
  loop: RootCauseLoop;
  found: LoopsFound;
  /** The thing in the most loops: outlined. */
  busiest: RootCauseLoopNode | null;
  /** The analysis's root cause, when it's a thing on the loop: marked. */
  rootText?: string;
}) {
  const [box, room] = useBoxWidth<SVGSVGElement>();
  const wide = loopWidth(room);
  const points = useMemo(() => loopLayout(loop.nodes, wide), [loop.nodes, wide]);
  const at = new Map(points.map((p) => [p.id, p]));
  const { width, height } = loopViewBox(points.length, wide);
  const marks = useMemo(() => placeMarks(loop, found, points, wide), [loop, found, points, wide]);
  const bw = LOOP_NODE_BOX.width;
  const bh = LOOP_NODE_BOX.height;

  return (
    <ChartFigure
      label="Causal loop diagram"
      summary={loopSummary(loop, found)}
      table={loopTable(loop)}
    >
      {/* A phone gives the picture the card's margins too; it's laid out for the room it gets,
          so its words stay 12 px. */}
      <svg
        ref={box}
        viewBox={`0 0 ${width} ${height}`}
        className="-mx-5 block h-auto w-[calc(100%+2.5rem)] max-w-md sm:mx-auto sm:w-full"
      >
        {marks.arrows.map(({ link, d, tip }, i) => (
          <LoopArrow key={link.id} d={d} tip={tip} polarity={link.polarity} seed={i + 1} />
        ))}

        {found.loops.map((l) => {
          const spot = marks.labels.get(l.key);
          if (!spot) return null;
          return (
            <g key={l.key} transform={`translate(${r1(spot.x)},${r1(spot.y)})`}>
              {marks.turns.has(l.key) && (
                <LoopTurn kind={l.kind} way={loopWay(l.nodeIds, points)} />
              )}
              <text
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={13}
                fontWeight={700}
                className="fill-text stroke-card [paint-order:stroke]"
                strokeWidth={marks.turns.has(l.key) ? 0 : 4}
              >
                {l.label}
              </text>
            </g>
          );
        })}

        {marks.arrows.map(({ link, mid }, i) => {
          const spot = marks.signs.get(link.id) ?? mid;
          return (
            <g key={link.id} transform={`translate(${r1(spot.x)},${r1(spot.y)})`}>
              <LoopSign polarity={link.polarity} delay={link.delay === true} seed={i} />
            </g>
          );
        })}

        {loop.nodes.map((n, index) => {
          const p = at.get(n.id);
          if (!p) return null;
          const lines = boxLines(n.text);
          const isRoot = Boolean(rootText) && n.text.trim() === rootText;
          return (
            <g key={n.id} transform={`translate(${r1(p.x - bw / 2)},${r1(p.y - bh / 2)})`}>
              <LoopSlip
                width={bw}
                height={bh}
                seed={index + 1}
                mark={isRoot ? "root" : busiest?.id === n.id ? "busiest" : undefined}
              />
              {lines.map((line, i) => (
                <text
                  key={i}
                  x={bw / 2}
                  y={lines.length === 1 ? bh / 2 : bh / 2 + (i === 0 ? -8 : 8)}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={12}
                  className="fill-text [unicode-bidi:plaintext]"
                >
                  {line}
                </text>
              ))}
            </g>
          );
        })}
      </svg>
      <p className="mt-2 text-xs text-sub">
        + both move the same way · − they move opposite ways · ‖ takes time · R feeds itself · B
        holds itself back
        {busiest ? " · Outlined: in the most loops" : ""}
      </p>
    </ChartFigure>
  );
}
