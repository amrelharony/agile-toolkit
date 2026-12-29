/**
 * A strategy tree as small as a stamp, for the row of trees to pick from: its
 * root's drawing, and growing out of it a box for every part, in the column of
 * its level and in the order the tree itself has them. Decorative: the button
 * says which tree it is.
 */

import { memo, useMemo } from "react";
import { ChosenTick } from "@/components/ink/choice-picture";
import { InkArt } from "@/components/ink/ink-art";
import { levelArt } from "@/components/strategy-map/level-art";
import type { StrategyMap, StrategyMapNode } from "@/lib/stores/workspace-types";
import { LAST_LEVEL } from "@/lib/strategy-map/formats";
import { drawTree } from "@/lib/trees/parent-tree";

const H = 36;
/** A box's width, and the way from one column to the next. */
const BOX = 9;
const STEP = 13;
const FIRST = 7;
/** Rows never stand further apart than this, nor is a box ever taller. */
const ROW_MAX = 10;
const BOX_H = 6;
/** A box flatter than this has no inside left: it is a line. */
const FLAT = 3;

const round = (n: number) => Math.round(n * 100) / 100;

export interface ThumbPart {
  /** The column: its level, 1 to 3. */
  level: number;
  x: number;
  /** Its middle. */
  y: number;
  /** Its height: as much as the parts under it leave it. */
  h: number;
  /** Where the way to it starts; none for a part whose parent is gone. */
  from?: { x: number; y: number };
}

const TRUNK = { x: 0, y: H / 2 };

/** Where each part under the root goes. A part stands level with the first one under it. */
export function thumbLayout(tree: Pick<StrategyMap, "nodes">): ThumbPart[] {
  const drawn = drawTree(tree.nodes);
  const [root, ...strays] = drawn.roots;
  const seen = new Set<string>(root ? [root.id] : []);
  const placed: { level: number; row: number; rows: number; parent: number | "root" | null }[] = [];
  let rows = 0;
  const place = (node: StrategyMapNode, level: number, parent: number | "root" | null) => {
    if (seen.has(node.id)) return;
    seen.add(node.id);
    const first = rows;
    const me = placed.push({ level, row: first, rows: 1, parent }) - 1;
    const under =
      level < LAST_LEVEL ? drawn.childrenOf(node.id).filter((c) => !seen.has(c.id)) : [];
    if (under.length === 0) rows += 1;
    for (const c of under) place(c, level + 1, me);
    placed[me].rows = rows - first;
  };
  for (const c of root ? drawn.childrenOf(root.id) : []) place(c, 1, "root");
  for (const s of strays) place(s, Math.min(Math.max(1, s.level), LAST_LEVEL), null);

  const gap = rows > 1 ? Math.min(ROW_MAX, (H - BOX_H - 2) / (rows - 1)) : ROW_MAX;
  const top = (H - gap * Math.max(0, rows - 1)) / 2;
  const tall = (n: number) => Math.min(BOX_H, n * gap * 0.7);
  const parts = placed.map((p) => {
    const h = tall(p.rows);
    return {
      level: p.level,
      x: FIRST + (p.level - 1) * STEP,
      y: round(top + p.row * gap + (h - tall(1)) / 2),
      h: round(h),
    };
  });
  return parts.map((part, i) => {
    const { parent } = placed[i];
    if (parent === null) return part;
    const from = parent === "root" ? TRUNK : { x: parts[parent].x + BOX, y: parts[parent].y };
    return { ...part, from };
  });
}

const outline = ({ x, y, h }: Pick<ThumbPart, "x" | "y" | "h">) =>
  `M${x} ${round(y - h / 2)}h${BOX}v${h}h-${BOX}z`;

export const TreeThumb = memo(function TreeThumb({
  tree,
  chosen,
}: {
  tree: StrategyMap;
  /** The tree that is open: a tick on its picture's corner. */
  chosen: boolean;
}) {
  const { count, width, open, flat } = useMemo(() => {
    const parts = thumbLayout(tree);
    const deepest = Math.max(1, ...parts.map((p) => p.level));
    const paths = (list: ThumbPart[]) => ({
      boxes: list.map(outline).join(""),
      ways: list
        .map((p) => (p.from ? `M${p.from.x} ${p.from.y}H${p.x - 2.5}V${p.y}H${p.x}` : ""))
        .join(""),
    });
    return {
      count: parts.length,
      width: FIRST + (deepest - 1) * STEP + BOX + 1,
      open: paths(parts.filter((p) => p.h >= FLAT)),
      flat: paths(parts.filter((p) => p.h < FLAT)),
    };
  }, [tree]);
  return (
    <span
      className="pointer-events-none relative flex shrink-0 items-center"
      aria-hidden="true"
      data-thumb={count}
    >
      {/* A button makes every picture in it 16 px: these stand in boxes of their own size. */}
      <span className="ink-slot h-10 w-10">
        <InkArt drawing={levelArt(tree.format, 0)} still rich className="h-full w-full" />
      </span>
      <span className="h-9" style={{ width: `${width / 16}rem` }}>
        <svg viewBox={`0 0 ${width} ${H}`} className="h-full w-full" focusable="false">
          {count === 0 ? (
            // Only its root yet: the first place under it is still empty.
            <path
              className="ink-rule ink-tone-sub"
              d={`M2 ${H / 2}H${FIRST}${outline({ x: FIRST, y: H / 2, h: BOX_H })}`}
              strokeWidth={1.3}
              strokeDasharray="2.4 2"
            />
          ) : (
            <>
              <path className="ink-rule ink-tone-sub" d={flat.ways} strokeWidth={0.4} />
              <path className="ink-rule ink-tone-sub" d={open.ways} strokeWidth={1.2} />
              <path className="ink-fill-ink" d={flat.boxes} />
              <path className="ink-paint ink-fill-paper" d={open.boxes} />
              <path className="ink-rule ink-tone-ink" d={open.boxes} strokeWidth={1.3} />
            </>
          )}
        </svg>
      </span>
      {chosen && (
        <span className="absolute -left-2 -top-1.5 h-5 w-5 print:static print:ml-1.5">
          <ChosenTick className="h-full w-full" />
        </span>
      )}
    </span>
  );
});
