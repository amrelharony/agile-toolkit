"use client";

/**
 * The causal loop as a picture: the things on a circle (a tall oval once
 * there are many) in list order, an arrow for each link with its sign
 * (+ same way, − opposite ways) in a badge and ‖ when it takes time, and
 * each loop's label (R1, B1…) at its centre, or beside it when something is
 * there. Arrows curve to their left, so A→B and B→A sit apart.
 *
 * Read-only: the lists beside it are where the loop is edited. The figure
 * has a one-sentence summary and the arrows as a table (From | To | Moves
 * | Takes time); the SVG itself is hidden from assistive tech (ChartFigure
 * does that). Theme tokens only, so it follows every theme.
 */

import { useId, useMemo } from "react";
import { ChartFigure } from "@/components/shared/chart-card";
import type { ChartTable } from "@/lib/charts/chart-text";
import type { RootCauseLoop, RootCauseLoopNode } from "@/lib/stores/workspace-types";
import {
  LOOP_NODE_BOX,
  loopLayout,
  loopViewBox,
  type LoopsFound,
  type LoopPoint,
} from "@/lib/root-cause/loops";
import { cn } from "@/lib/utils";

/** The width a line of words has in a thing's box. */
const LINE_WIDTH = LOOP_NODE_BOX.width - 8;

/** How wide a letter is at 12 px, on the generous side, so no line runs out of its box. */
function letterWidth(ch: string): number {
  if (/[iljtfrI.,:;'’|!()[\] ]/.test(ch)) return 4;
  if (/[MW@%]/.test(ch)) return 12;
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

const isFree = (at: Spot, half: { hw: number; hh: number }, taken: readonly Taken[]) =>
  taken.every(
    (t) => Math.abs(t.x - at.x) >= t.hw + half.hw || Math.abs(t.y - at.y) >= t.hh + half.hh
  );

/** Along an arrow, the middle first: where its sign can sit. */
const ALONG = [0.5, 0.42, 0.58, 0.34, 0.66, 0.26, 0.74, 0.18, 0.82];

/**
 * Where each arrow's sign and each loop's label go: in the middle of the
 * arrow and of the loop when that's free, else along the arrow, or around
 * the middle, so no box, sign or label covers another. With no free place
 * near, they stay in the middle.
 */
export function placeMarks(
  loop: RootCauseLoop,
  found: LoopsFound,
  points: readonly LoopPoint[]
): { signs: Map<string, Spot>; labels: Map<string, Spot> } {
  const at = new Map(points.map((p) => [p.id, p]));
  const taken: Taken[] = points.map((p) => ({
    x: p.x,
    y: p.y,
    hw: LOOP_NODE_BOX.width / 2,
    hh: LOOP_NODE_BOX.height / 2,
  }));
  const signs = new Map<string, Spot>();
  for (const l of loop.links) {
    const a = at.get(l.from);
    const b = at.get(l.to);
    if (!a || !b) continue;
    const { on, mid } = arrowPath(a, b);
    // An arrow that takes time has its ‖ to the right of the sign.
    const shift = l.delay ? 5 : 0;
    const half = l.delay ? SIGN_DELAY_HALF : SIGN_HALF;
    const room = (s: Spot): Spot => ({ x: s.x + shift, y: s.y });
    const spot = ALONG.map(on).find((s) => isFree(room(s), half, taken)) ?? mid;
    signs.set(l.id, spot);
    taken.push({ ...room(spot), ...half });
  }
  const { width, height } = loopViewBox(points.length);
  const labels = new Map<string, Spot>();
  for (const l of found.loops) {
    const ps = l.nodeIds.flatMap((id) => at.get(id) ?? []);
    if (ps.length === 0) continue;
    const mid = {
      x: ps.reduce((s, p) => s + p.x, 0) / ps.length,
      y: ps.reduce((s, p) => s + p.y, 0) / ps.length,
    };
    const spot =
      aroundOf(mid).find(
        (s) =>
          s.x >= LABEL_HALF.hw &&
          s.x <= width - LABEL_HALF.hw &&
          s.y >= LABEL_HALF.hh &&
          s.y <= height - LABEL_HALF.hh &&
          isFree(s, LABEL_HALF, taken)
      ) ?? mid;
    labels.set(l.key, spot);
    taken.push({ ...spot, ...LABEL_HALF });
  }
  return { signs, labels };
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

/** An arrow's path, its middle and the point a share of the way along it: curving to the left of its way. */
export function arrowPath(a: LoopPoint, b: LoopPoint) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const bend = Math.max(18, len * 0.18);
  const c = { x: (a.x + b.x) / 2 + (dy / len) * bend, y: (a.y + b.y) / 2 - (dx / len) * bend };
  const s = boxEdge(a, c);
  const e = boxEdge(b, c);
  const on = (t: number) => ({
    x: (1 - t) * (1 - t) * s.x + 2 * t * (1 - t) * c.x + t * t * e.x,
    y: (1 - t) * (1 - t) * s.y + 2 * t * (1 - t) * c.y + t * t * e.y,
  });
  return {
    d: `M${r1(s.x)},${r1(s.y)} Q${r1(c.x)},${r1(c.y)} ${r1(e.x)},${r1(e.y)}`,
    mid: on(0.5),
    on,
  };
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
  const uid = useId().replace(/:/g, "");
  const points = useMemo(() => loopLayout(loop.nodes), [loop.nodes]);
  const at = new Map(points.map((p) => [p.id, p]));
  const { width, height } = loopViewBox(points.length);
  const marks = useMemo(() => placeMarks(loop, found, points), [loop, found, points]);
  const bw = LOOP_NODE_BOX.width;
  const bh = LOOP_NODE_BOX.height;

  return (
    <ChartFigure
      label="Causal loop diagram"
      summary={loopSummary(loop, found)}
      table={loopTable(loop)}
    >
      <svg viewBox={`0 0 ${width} ${height}`} className="mx-auto block h-auto w-full max-w-md">
        <defs>
          {(["same", "opposite"] as const).map((sign) => (
            <marker
              key={sign}
              id={`${uid}-${sign}`}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path
                d="M0,0 L10,5 L0,10 z"
                className={sign === "same" ? "fill-accent" : "fill-warning"}
              />
            </marker>
          ))}
        </defs>

        {loop.links.map((l) => {
          const a = at.get(l.from);
          const b = at.get(l.to);
          if (!a || !b) return null;
          const { d, mid } = arrowPath(a, b);
          const sign = marks.signs.get(l.id) ?? mid;
          return (
            <g key={l.id}>
              <path
                d={d}
                fill="none"
                strokeWidth={1.75}
                className={l.polarity === "same" ? "stroke-accent" : "stroke-warning"}
                markerEnd={`url(#${uid}-${l.polarity})`}
              />
              <g transform={`translate(${r1(sign.x)},${r1(sign.y)})`}>
                <circle r={9} className="fill-card stroke-border" strokeWidth={1} />
                <text
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={13}
                  fontWeight={700}
                  className="fill-text"
                >
                  {l.polarity === "same" ? "+" : "−"}
                </text>
                {l.delay && (
                  <text
                    x={14}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={13}
                    fontWeight={700}
                    className="fill-sub"
                  >
                    ‖
                  </text>
                )}
              </g>
            </g>
          );
        })}

        {found.loops.map((l) => {
          const spot = marks.labels.get(l.key);
          if (!spot) return null;
          return (
            <text
              key={l.key}
              x={r1(spot.x)}
              y={r1(spot.y)}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={13}
              fontWeight={700}
              className="fill-sub"
            >
              {l.label}
            </text>
          );
        })}

        {loop.nodes.map((n) => {
          const p = at.get(n.id);
          if (!p) return null;
          const lines = boxLines(n.text);
          const isBusiest = busiest?.id === n.id;
          const isRoot = Boolean(rootText) && n.text.trim() === rootText;
          return (
            <g key={n.id} transform={`translate(${r1(p.x - bw / 2)},${r1(p.y - bh / 2)})`}>
              <rect
                width={bw}
                height={bh}
                rx={8}
                className={cn(
                  "fill-card",
                  isRoot ? "stroke-accent" : isBusiest ? "stroke-warning" : "stroke-border"
                )}
                strokeWidth={isRoot || isBusiest ? 2 : 1}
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
