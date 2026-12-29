/**
 * How the scope moved since day 0, as two piles on one scale: what the sprint
 * started with, and what it holds now, with the points that joined in amber on
 * top and the ones taken out as a dashed place over them. Decorative: the
 * sentence beside it has the numbers.
 */

import { InkArrow, Nib } from "@/components/ink/diagram";
import { draftBox } from "@/lib/ink/draft";

const BASE = 41;
const TALL = 37;
const WIDE = 19;

export interface PilePart {
  kind: "kept" | "added" | "removed";
  /** Its top edge and height, in the drawing's units. */
  top: number;
  height: number;
}

/** The piles' parts, bottom up. A part too thin to see gets two units. */
export function scopePiles(initial: number, now: number, added: number, removed: number) {
  const fresh = Math.min(added, now);
  const most = Math.max(initial, now + removed);
  const stack = (parts: [PilePart["kind"], number][]) => {
    let top = BASE;
    return parts.flatMap(([kind, points]): PilePart[] => {
      if (points <= 0 || most <= 0) return [];
      const height = Math.max(2, (points / most) * TALL);
      top -= height;
      return [{ kind, top, height }];
    });
  };
  return {
    before: stack([["kept", initial]]),
    after: stack([
      ["kept", now - fresh],
      ["added", fresh],
      ["removed", removed],
    ]),
  };
}

function Pile({ x, parts, seed }: { x: number; parts: PilePart[]; seed: number }) {
  return (
    <>
      {parts.map((p, i) => {
        const d = draftBox(x, p.top, WIDE, p.height, { seed: seed + i, r: 1.6, bow: 0.4 });
        return p.kind === "removed" ? (
          <path
            key={p.kind}
            className="ink-rule ink-tone-sub"
            d={d}
            strokeWidth={1.3}
            strokeDasharray="2.4 2.4"
          />
        ) : (
          <g key={p.kind}>
            <path className="ink-paint ink-fill-paper" d={d} />
            <path
              className={p.kind === "added" ? "ink-paint ink-fill-warning" : "ink-paint"}
              d={d}
              style={
                p.kind === "added"
                  ? { opacity: 0.9 }
                  : { fill: "var(--tool-pigment, var(--pigment-accent))" }
              }
            />
            <Nib d={d} width={1.7} seed={seed + i} />
          </g>
        );
      })}
    </>
  );
}

export function ScopePiles(props: {
  initial: number;
  now: number;
  added: number;
  removed: number;
}) {
  const { before, after } = scopePiles(props.initial, props.now, props.added, props.removed);
  return (
    <svg
      viewBox="0 0 72 44"
      className="pointer-events-none h-11 w-[4.5rem] shrink-0"
      aria-hidden="true"
      focusable="false"
      data-scope-piles=""
    >
      <Pile x={3} parts={before} seed={3} />
      <InkArrow from={[27, 32]} to={[44, 32]} width={1.7} head={6} seed={5} />
      <Pile x={49} parts={after} seed={11} />
      <Nib d="M1 41.6Q36 42.6 71 41.4" width={1.5} seed={6} />
    </svg>
  );
}
