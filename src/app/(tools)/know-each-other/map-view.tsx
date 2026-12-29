"use client";

/**
 * A personal map drawn in ink: the person's name in the middle and their
 * branches growing out of it, each in its own paint with its lines as leaves.
 * A branch with nothing on it yet is dashed. Decoration only (`aria-hidden`):
 * the branch cards under it hold the same words and are where they're edited.
 */

import { useMemo } from "react";
import { InkBox } from "@/components/ink/diagram";
import { personPaint } from "@/components/ink/person-badge";
import { useBoxWidth } from "@/hooks/use-box-width";
import { draftBox, nib } from "@/lib/ink/draft";
import { ring } from "@/lib/ink/pen";
import { r1, seedFrom } from "@/lib/ink/rng";
import {
  NAME_SIZE,
  layoutMap,
  type MapBranch,
  type PlacedBranch,
  type PlacedMap,
} from "./map-layout";

type At = readonly [number, number];

const at = (p: At) => `${r1(p[0])} ${r1(p[1])}`;

/** On from the first of the points through the rest, with no corners. */
const smooth = (points: readonly At[]) =>
  points
    .slice(1)
    .map((p, i) => {
      const next = points[i + 2];
      return next ? `Q${at(p)} ${at([(p[0] + next[0]) / 2, (p[1] + next[1]) / 2])}` : `L${at(p)}`;
    })
    .join("");

/** A branch along a curve: thick where it leaves the trunk, thin where it ends. */
function boughPath(a: At, b: At, c: At, d: At, from: number, to: number): string {
  const STEPS = 7;
  const left: At[] = [];
  const right: At[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    const u = 1 - t;
    const on = (k: 0 | 1) =>
      u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k];
    const along = (k: 0 | 1) =>
      3 * u * u * (b[k] - a[k]) + 6 * u * t * (c[k] - b[k]) + 3 * t * t * (d[k] - c[k]);
    const len = Math.hypot(along(0), along(1)) || 1;
    const half = (from + (to - from) * Math.sqrt(t)) / 2;
    const [nx, ny] = [(-along(1) / len) * half, (along(0) / len) * half];
    left.push([on(0) + nx, on(1) + ny]);
    right.unshift([on(0) - nx, on(1) - ny]);
  }
  return `M${at(left[0])}${smooth(left)}L${at(right[0])}${smooth(right)}Z`;
}

/** The four points of the curve a branch follows. */
function bough(map: PlacedMap, b: PlacedBranch): [At, At, At, At] {
  const end: At = [b.x, b.y];
  if (map.trunk) {
    const { x } = map.trunk;
    return [[x, b.y - 17], [x + 1, b.y - 4], [b.x - 15, b.y], end];
  }
  const { x, y, rx, ry } = map.name;
  // Out of the oval's edge on the branch's own side, higher or lower as it goes up or down.
  const lean = Math.max(-1, Math.min(1, (b.y - y) / (map.height / 2)));
  const a = lean * 1.15;
  const start: At = [x + b.dir * Math.cos(a) * rx * 0.9, y + Math.sin(a) * ry * 0.9];
  const run = Math.abs(b.x - start[0]);
  return [
    start,
    [start[0] + b.dir * run * 0.4, start[1] + lean * 14],
    [b.x - b.dir * run * 0.55, b.y],
    end,
  ];
}

/** The stem down from a label, with a twig to each leaf. */
function underTag(x: number, from: number, leaves: PlacedBranch["leaves"]): string {
  const last = leaves[leaves.length - 1];
  const twigs = leaves.map(
    (l) => `M${r1(x)} ${r1(l.y - 8)}Q${r1(x)} ${r1(l.y)} ${r1(l.x)} ${r1(l.y)}`
  );
  return `M${r1(x)} ${r1(from)}V${r1(last.y - 8)}${twigs.join("")}`;
}

const LEAF = "M0 0Q3.4 -6.4 12.4 -4.6Q10.4 4.4 0 0Z";

function Branch({ map, branch: b }: { map: PlacedMap; branch: PlacedBranch }) {
  const seed = seedFrom(b.id) % 997;
  const curve = bough(map, b);
  const empty = b.leaves.length === 0;
  const last = b.leaves[b.leaves.length - 1];
  return (
    <g data-branch={b.leaves.length}>
      {empty ? (
        <path
          className="ink-rule ink-tone-sub"
          d={`M${at(curve[0])}C${curve.slice(1).map(at).join(" ")}`}
          strokeWidth={1.6}
          strokeDasharray="5 5"
        />
      ) : (
        <Bough d={boughPath(...curve, map.trunk ? 5 : 11, 3)} tone={b.tone} />
      )}
      {empty ? (
        <path
          className="ink-rule ink-tone-sub"
          d={draftBox(b.tag.x, b.tag.y, b.tag.w, b.tag.h, { seed, r: 7 })}
          strokeWidth={1.5}
          strokeDasharray="5 5"
        />
      ) : (
        <InkBox {...b.tag} r={7} seed={seed} paint={b.tone} />
      )}
      <text
        className={empty ? "ink-word ink-word-sub" : "ink-word"}
        x={b.tag.x + b.tag.w / 2}
        y={b.tag.y + b.tag.h / 2}
        textAnchor="middle"
        dominantBaseline="central"
      >
        {b.tag.text}
      </text>
      {last && (
        <path
          className="ink-rule ink-tone-ink"
          strokeWidth={1.6}
          d={
            b.stemX === null
              ? `M${r1(b.tag.x + b.tag.w)} ${r1(b.y)}H${r1(last.x + 2)}`
              : underTag(b.stemX, b.tag.y + b.tag.h, b.leaves)
          }
        />
      )}
      {b.leaves.map((l, i) => (
        <g key={i} data-leaf="">
          <g
            transform={
              l.words
                ? `translate(${r1(l.x)} ${r1(l.y)}) scale(${b.dir} 1)`
                : `translate(${r1(l.x)} ${r1(l.y)}) rotate(${i % 2 ? 42 : -42})`
            }
          >
            <path className="ink-paint ink-fill-paper" d={LEAF} />
            <path className={`ink-paint ink-fill-${b.tone}`} d={LEAF} />
            <path className="ink-rule ink-tone-ink" d={LEAF} strokeWidth={1.4} />
          </g>
          {l.words && (
            <text
              className="ink-word"
              style={{ fontWeight: 400 }}
              x={l.words.x}
              y={l.y}
              textAnchor={b.dir === 1 ? "start" : "end"}
              dominantBaseline="central"
            >
              {l.words.text}
            </text>
          )}
        </g>
      ))}
    </g>
  );
}

/** Wood with a coat of paint: a branch, or the trunk of a phone's map. */
function Bough({ d, tone }: { d: string; tone: PlacedBranch["tone"] }) {
  return (
    <>
      <path className="ink-paint ink-fill-paper" d={d} />
      <path className={`ink-paint ink-fill-${tone}`} d={d} />
      <path className="ink-rule ink-tone-ink" d={d} strokeWidth={1.4} />
    </>
  );
}

export function MapView({ name, branches }: { name: string; branches: readonly MapBranch[] }) {
  const [box, width] = useBoxWidth<HTMLDivElement>();
  const map = useMemo(() => layoutMap(name, branches, width), [name, branches, width]);
  const { name: middle, trunk } = map;
  const paint = personPaint(name);
  const oval = useMemo(
    () => nib(ring(middle.x, middle.y, middle.rx, middle.ry, -2.3, 0.3), 2.8, 5),
    [middle.x, middle.y, middle.rx, middle.ry]
  );
  return (
    <div ref={box} className="w-full max-w-3xl">
      <svg
        viewBox={`0 0 ${map.width} ${map.height}`}
        aria-hidden="true"
        focusable="false"
        className="pointer-events-none block h-auto w-full overflow-visible [&_text]:[unicode-bidi:plaintext]"
        data-map={trunk ? "one-side" : "two-sides"}
      >
        {map.branches.map((b) => (
          <Branch key={b.id} map={map} branch={b} />
        ))}
        {trunk && (
          <Bough
            d={boughPath(
              [trunk.x, trunk.from],
              [trunk.x + 1.4, trunk.from + (trunk.to - trunk.from) * 0.33],
              [trunk.x - 1.4, trunk.from + (trunk.to - trunk.from) * 0.67],
              [trunk.x, trunk.to - 12],
              11,
              7
            )}
            tone="wood"
          />
        )}
        <ellipse
          className="ink-paint ink-fill-paper"
          cx={middle.x}
          cy={middle.y}
          rx={middle.rx}
          ry={middle.ry}
        />
        <ellipse
          className={`ink-tint ink-fill-${paint}`}
          style={{ opacity: 0.45 }}
          cx={middle.x}
          cy={middle.y}
          rx={middle.rx}
          ry={middle.ry}
        />
        <path className="ink-fill-ink" d={oval} />
        <text
          className="ink-word"
          style={{ fontSize: NAME_SIZE }}
          x={middle.x}
          y={middle.y}
          textAnchor="middle"
          dominantBaseline="central"
        >
          {middle.text}
        </text>
      </svg>
    </div>
  );
}
