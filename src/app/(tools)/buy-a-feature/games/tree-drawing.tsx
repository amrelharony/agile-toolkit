"use client";

import { useMemo } from "react";
import type { ProductGame, TreeRing } from "@/lib/stores/workspace-types";

/**
 * The feature tree as a picture: a trunk, its roots, each branch fanning
 * out, and every leaf drawn on its branch at its ring's distance (the
 * nearer the plan, the nearer the trunk); leaves taken off lie on the
 * ground. Decorative only (`aria-hidden`): the board under it is the
 * accessible view, with every leaf and its place in words.
 */

const W = 320;
const H = 200;
const CX = W / 2;
const BASE = 160;

/** How far from the trunk's top a ring's leaves sit. */
const RADIUS: Partial<Record<TreeRing, number>> = { trunk: 22, near: 52, later: 86, someday: 120 };

export function TreeDrawing({ game }: { game: ProductGame }) {
  const shapes = useMemo(() => {
    const branches = game.branches ?? [];
    const count = Math.max(1, branches.length);
    const angleOf = (i: number) => Math.PI - ((i + 1) * Math.PI) / (count + 1);
    const rowIndex = new Map(branches.map((b, i) => [b.id, i]));
    const top = { x: CX, y: BASE - 40 };
    const rays = Array.from({ length: count }, (_, i) => {
      const a = angleOf(i);
      return { x: top.x + Math.cos(a) * 132, y: top.y - Math.sin(a) * 100 };
    });
    const leaves: { x: number; y: number; key: string; off: boolean; roots: boolean }[] = [];
    let ground = 0;
    let roots = 0;
    for (const l of game.leaves ?? []) {
      if (l.col === null) continue;
      if (l.col === "off") {
        leaves.push({
          key: l.id,
          x: 24 + (ground % 9) * 12,
          y: H - 10 - Math.floor(ground / 9) * 6,
          off: true,
          roots: false,
        });
        ground += 1;
        continue;
      }
      if (l.col === "roots") {
        leaves.push({
          key: l.id,
          x: CX - 30 + (roots % 7) * 10,
          y: BASE + 18 + Math.floor(roots / 7) * 6,
          off: false,
          roots: true,
        });
        roots += 1;
        continue;
      }
      const r = RADIUS[l.col as TreeRing] ?? 52;
      const i = typeof l.row === "string" ? (rowIndex.get(l.row) ?? 0) : 0;
      const a = angleOf(i);
      // Leaves in one cell sit side by side across the branch.
      const spread = ((l.order % 5) - 2) * 6;
      leaves.push({
        key: l.id,
        x: top.x + Math.cos(a) * r * 1.1 + Math.sin(a) * spread,
        y: top.y - Math.sin(a) * r * 0.85 + Math.cos(a) * spread,
        off: false,
        roots: false,
      });
    }
    return { top, rays, leaves };
  }, [game.branches, game.leaves]);

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      aria-hidden="true"
      focusable="false"
      className="mx-auto block h-auto w-full max-w-md text-sub"
    >
      {/* Ground, roots and trunk. */}
      <path d={`M8 ${H - 4} H${W - 8}`} stroke="currentColor" strokeWidth="1.5" fill="none" />
      <path
        d={`M${CX} ${BASE} q-18 14 -34 24 M${CX} ${BASE} q0 16 4 28 M${CX} ${BASE} q16 12 32 22`}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d={`M${CX - 7} ${BASE} L${CX - 4} ${shapes.top.y} L${CX + 4} ${shapes.top.y} L${CX + 7} ${BASE} Z`}
        className="fill-current"
      />
      {/* Branches. */}
      {shapes.rays.map((p, i) => (
        <path
          key={i}
          d={`M${shapes.top.x} ${shapes.top.y} Q${(shapes.top.x + p.x) / 2} ${shapes.top.y - 6} ${p.x} ${p.y}`}
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          fill="none"
        />
      ))}
      {/* Leaves. */}
      {shapes.leaves.map((l) => (
        <ellipse
          key={l.key}
          cx={l.x}
          cy={l.y}
          rx={l.off ? 5 : 6}
          ry={l.off ? 2.5 : 4}
          className={
            l.off
              ? "fill-current opacity-40"
              : l.roots
                ? "fill-current"
                : "fill-success stroke-current"
          }
          strokeWidth={l.off || l.roots ? 0 : 0.75}
        />
      ))}
    </svg>
  );
}
