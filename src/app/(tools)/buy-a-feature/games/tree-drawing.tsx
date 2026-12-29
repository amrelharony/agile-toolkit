"use client";

import { useMemo } from "react";
import { useBoxWidth } from "@/hooks/use-box-width";
import { TREE_RING_LABELS } from "@/lib/buy-a-feature/product-games";
import { draftBox, draftLine, nib } from "@/lib/ink/draft";
import { mulberry32, r1 } from "@/lib/ink/rng";
import type { ProductGame } from "@/lib/stores/workspace-types";
import { LeafShape } from "./leaf-mark";
import { CROWN_RINGS, PLATE_H, RING_AT, ringLine, treePlan, type TreePlan } from "./tree-map";

/**
 * The feature tree as a picture: roots under the ground, a trunk, a limb for
 * each branch with its name, and every idea on its branch at its ring's distance
 * (the nearer the plan, the nearer the trunk); ideas taken off lie on the ground.
 * Decorative only (`aria-hidden`): the board under it is the accessible view,
 * with every idea in words, its place, and the number it has here.
 */

/** Its width before the page says how much room there is. */
const FIRST_WIDTH = 720;

/** The slip that says how many more ideas a place holds. */
const REST = draftBox(-13.5, -9, 27, 18, { seed: 9, r: 8 });

/** The crown's outline: a cloud of leaves just past the outermost ring. */
function crownLine({ top: [x, y], reach: [rx, ry] }: TreePlan): string {
  const rand = mulberry32(19);
  const bumps = Math.max(9, Math.round((rx + ry) / 34));
  const at = (i: number): [number, number] => {
    const a = Math.PI * 1.03 - (i / bumps) * Math.PI * 1.06;
    const k = 1.09 + (rand() - 0.5) * 0.03;
    return [x + Math.cos(a) * rx * k, y - Math.sin(a) * ry * k];
  };
  const pts = Array.from({ length: bumps + 1 }, (_, i) => at(i));
  let d = `M${r1(pts[0][0])} ${r1(pts[0][1])}`;
  for (let i = 1; i < pts.length; i++) {
    const [[ax, ay], [bx, by]] = [pts[i - 1], pts[i]];
    const r = Math.hypot(bx - ax, by - ay) * (0.56 + rand() * 0.06);
    d += `A${r1(r)} ${r1(r)} 0 0 1 ${r1(bx)} ${r1(by)}`;
  }
  // Home again under the crown, in flatter waves behind the trunk.
  const [ex, ey] = pts[pts.length - 1];
  const [sx, sy] = pts[0];
  const low = 5;
  for (let i = 1; i <= low; i++) {
    const [px, py] = [ex + ((sx - ex) * i) / low, i === low ? sy : y + 24 + (i % 2) * 3];
    const [qx, qy] = [ex + ((sx - ex) * (i - 0.5)) / low, Math.max(ey, y) + 34];
    d += `Q${r1(qx)} ${r1(qy)} ${r1(px)} ${r1(py)}`;
  }
  return `${d}Z`;
}

function wood({ top: [x, y], ground, girth }: TreePlan): string {
  const t = ground - y;
  return [
    [-0.72, 0.12, -0.7, 0.42],
    [0.78, 0.3, 0.8, 0.62],
    [-0.62, 0.62, -0.9, 0.92],
    [0.5, 0.8, 0.86, 0.98],
  ]
    .map(([ax, ay, bx, by], i) =>
      nib(
        draftLine(x + ax * girth, y + ay * t, x + bx * girth, y + by * t, { seed: i + 4, bow: 2 }),
        1.7,
        i + 2
      )
    )
    .join("");
}

export function TreeDrawing({ game }: { game: ProductGame }) {
  const [box, width] = useBoxWidth<HTMLDivElement>();
  const { branches, leaves } = game;
  const plan = useMemo(
    () => treePlan({ branches, leaves }, width || FIRST_WIDTH),
    [branches, leaves, width]
  );
  // The tree itself changes with its branches only; a leaf that moves leaves it alone.
  const { w, h, top, reach, ground, girth } = plan;
  const [x, y] = top;
  const still = useMemo(() => {
    const crown = crownLine(plan);
    return {
      crown,
      rim: nib(crown, 1.5, 3),
      bark: wood(plan),
      grass: nib(draftLine(3, ground, w - 3, ground - 1, { seed: 6, bow: 2.4 }), 2.2, 6),
      soil: `M3 ${ground}H${w - 3}L${w - 7} ${h - 5}Q${r1(w * 0.74)} ${h} ${r1(w * 0.5)} ${h - 4}Q${r1(w * 0.26)} ${h - 8} 8 ${h - 2}Z`,
      solid: [plan.trunk, ...plan.limbs, ...plan.roots],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, branches?.length ?? 0]);
  const small = w < 560;
  const off = plan.marks.some((m) => m.ring === "off");

  return (
    <div ref={box}>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        width={w}
        height={h}
        aria-hidden="true"
        focusable="false"
        className="mx-auto block h-auto max-w-full"
        data-tree-picture=""
      >
        <path className="ink-paint ink-fill-paper" d={still.crown} />
        <path className="ink-tint ink-fill-moss" d={still.crown} />
        <path className="ink-fill-sub" d={still.rim} />
        {CROWN_RINGS.map((ring) => (
          <path
            key={ring}
            className="ink-rule ink-tone-sub"
            d={ringLine(plan, ring)}
            strokeWidth={1.4}
            strokeDasharray="5 6"
          />
        ))}
        <path className="ink-tint ink-fill-wood" d={still.soil} />

        {plan.plates.map((p) => (
          <path
            key={p.id}
            className="ink-rule ink-tone-ink"
            d={`M${r1(p.tip[0])} ${r1(p.tip[1])}L${p.x} ${p.y}`}
            strokeWidth={1.4}
          />
        ))}
        {plan.marks.map(
          (m) =>
            m.from && (
              <path
                key={m.id}
                className="ink-rule ink-tone-ink"
                d={`M${r1(m.from[0])} ${r1(m.from[1])}L${m.x} ${m.y}`}
                strokeWidth={1.5}
              />
            )
        )}

        {/* One tree: every outline first, then all the wood over it, so no line runs through a joint. */}
        {still.solid.map((d, i) => (
          <path key={i} className="ink-rule ink-tone-ink" d={d} strokeWidth={3.6} />
        ))}
        {still.solid.map((d, i) => (
          <path key={i} className="ink-paint ink-fill-paper" d={d} />
        ))}
        <path className="ink-paint ink-fill-wood" d={still.solid.join("")} />
        <path className="ink-fill-ink" d={still.bark} />
        <path className="ink-fill-ink" d={still.grass} />

        {CROWN_RINGS.map((ring, i) => (
          <text
            key={ring}
            // A phone has no room for three names side by side: Later goes to the other end of its ring.
            x={r1(
              x +
                reach[0] * RING_AT[ring] * (small && i === 1 ? -1 : 1) -
                (small && i === 2 ? 15 : 0)
            )}
            y={y + 15}
            textAnchor="middle"
            className="ink-word ink-word-sub"
          >
            {TREE_RING_LABELS[ring]}
          </text>
        ))}
        <text x={x + girth * 1.5} y={ground - 34} className="ink-word ink-word-sub">
          {TREE_RING_LABELS.trunk}
        </text>
        <text x={w - 12} y={h - 10} textAnchor="end" className="ink-word ink-word-sub">
          {TREE_RING_LABELS.roots}
        </text>
        {off && (
          <text x={12} y={ground + 18} className="ink-word ink-word-sub">
            {TREE_RING_LABELS.off}
          </text>
        )}

        {plan.marks.map((m) => (
          <g key={m.id} transform={`translate(${m.x} ${m.y})`} data-ring={m.ring}>
            <LeafShape ring={m.ring} n={m.n} turn={m.turn} />
          </g>
        ))}
        {plan.more.map((m) => (
          <g key={`${m.x}/${m.y}`} transform={`translate(${m.x} ${m.y})`}>
            <path className="ink-paint ink-fill-paper" d={REST} />
            <path className="ink-rule ink-tone-sub" d={REST} strokeWidth={1.2} />
            <text y={4.3} textAnchor="middle" className="ink-word">
              +{m.n}
            </text>
          </g>
        ))}
        {plan.plates.map((p, i) => {
          const d = draftBox(p.x - p.w / 2, p.y - PLATE_H / 2, p.w, PLATE_H, { seed: i + 2, r: 4 });
          return (
            <g key={p.id}>
              <path className="ink-paint ink-fill-paper" d={d} />
              <path className="ink-fill-ink" d={nib(d, 1.7, i + 2)} />
              <text x={p.x} y={p.y + 4.3} textAnchor="middle" className="ink-word">
                {p.text}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
