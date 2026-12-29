"use client";

import { useMemo } from "react";
import { InkArt } from "@/components/ink/ink-art";
import { useBoxWidth } from "@/hooks/use-box-width";
import { linkedTest } from "@/lib/hypotheses/model";
import { TARGET_HIT } from "@/lib/ink/drawings/options/opportunity-tree";
import { nodeTitle } from "@/lib/opportunity-tree/model";
import type { Hypothesis, TreeNode } from "@/lib/stores/workspace-types";
import { cn } from "@/lib/utils";
import { nodeArt } from "./tree-art";
import { planTree, type PlacedNode } from "./tree-map";
import { kindOf, type DrawnTree } from "./view";

/**
 * The whole tree at a glance, from the outcome down to the experiments, with the
 * way to the target opportunity drawn thick. Decorative (`aria-hidden`): the list
 * under it is the tree people read and edit. Names stand on it while there is
 * room for them; a wide tree is drawn in pictures alone, a very wide one in dots.
 */

/** Room for a box with a name beside its picture, for a name under it, and for a picture. */
const BOX = 150;
const NAME = 88;
const PICTURE = 18;

interface Sizes {
  look: "box" | "name" | "picture" | "dot";
  /** A row's height, and the air to the next. */
  row: number;
  gap: number;
  /** A picture's (or dot's) side. */
  side: number;
}

export function treeSizes(place: number, page: number): Sizes {
  if (place >= BOX) return { look: "box", row: 60, gap: 26, side: 32 };
  // On a phone names under every picture would push the list off the screen.
  if (place >= NAME && page >= 560) return { look: "name", row: 86, gap: 20, side: 36 };
  if (place >= PICTURE) {
    const side = Math.round(Math.min(40, place * 0.84));
    return { look: "picture", row: side, gap: Math.max(16, Math.round(side * 0.55)), side };
  }
  return { look: "dot", row: 12, gap: 24, side: Math.max(3, Math.min(12, place * 0.8)) };
}

const DOT: Record<TreeNode["kind"], string> = {
  outcome: "ink-fill-accent",
  opportunity: "ink-fill-info",
  solution: "ink-fill-success",
  experiment: "ink-fill-warning",
};

const r1 = (n: number) => Math.round(n * 10) / 10;

export function TreePicture({
  tree,
  hypotheses,
}: {
  tree: DrawnTree;
  hypotheses: readonly Pick<Hypothesis, "id" | "status">[];
}) {
  const [box, width] = useBoxWidth<HTMLDivElement>();
  const plan = useMemo(() => planTree(tree), [tree]);
  const place = width / plan.places;
  const { look, row, gap, side } = treeSizes(place, width);
  const height = plan.levels * row + (plan.levels - 1) * gap;
  const top = (n: PlacedNode) => n.depth * (row + gap);

  const twigs = useMemo(() => {
    if (width === 0) return null;
    // A dot sits in the middle of its row, everything else fills it.
    const inset = look === "dot" ? (row - side) / 2 : 0;
    const x = (n: PlacedNode) => n.at * place;
    return (
      plan.nodes
        .filter((n) => n.parent !== null)
        // The way to the target last, over the others.
        .sort((a, b) => Number(a.onPath) - Number(b.onPath))
        .map((n) => {
          const p = n.parent as PlacedNode;
          const from = p.depth * (row + gap) + row - inset;
          const to = n.depth * (row + gap) + inset;
          const mid = (from + to) / 2;
          return (
            <path
              key={n.node.id}
              className={cn("ink-rule", n.onPath ? "ink-tone-accent" : "ink-tone-sub")}
              strokeWidth={n.onPath ? 4 : look === "dot" ? 1 : 1.75}
              d={`M${r1(x(p))} ${r1(from)}C${r1(x(p))} ${r1(mid)} ${r1(x(n))} ${r1(mid)} ${r1(x(n))} ${r1(to)}`}
            />
          );
        })
    );
  }, [plan, width, place, look, row, gap, side]);

  return (
    <div className="panel p-3 sm:p-4 print:break-inside-avoid" aria-hidden="true">
      <div ref={box} className="relative" style={{ height }}>
        {width > 0 && (
          <>
            {/* It stretches with its box: a sheet of paper is narrower than the screen. */}
            <svg
              viewBox={`0 0 ${width} ${height}`}
              preserveAspectRatio="none"
              className="absolute inset-0 h-full w-full overflow-visible"
              focusable="false"
            >
              {twigs}
              {look === "dot" &&
                plan.nodes.map((n) => (
                  <circle
                    key={n.node.id}
                    className={DOT[kindOf(n.node)]}
                    cx={r1(n.at * place)}
                    cy={top(n) + row / 2}
                    r={side / 2}
                  />
                ))}
              {plan.nodes
                .filter((n) => n.more)
                .map((n) => (
                  <path
                    key={n.node.id}
                    className="ink-rule ink-tone-sub"
                    strokeWidth={2.4}
                    d={`M${r1(n.at * place)} ${top(n) + row + 4}v0M${r1(n.at * place)} ${top(n) + row + 10}v0`}
                  />
                ))}
            </svg>
            {look !== "dot" &&
              plan.nodes.map((n) => (
                <NodeMark
                  key={n.node.id}
                  placed={n}
                  look={look}
                  side={side}
                  room={`${(n.places / plan.places) * 100}%`}
                  top={top(n)}
                  row={row}
                  left={`${(n.at / plan.places) * 100}%`}
                  art={nodeArt(kindOf(n.node), linkedTest(n.node.sentTo, hypotheses).state)}
                />
              ))}
          </>
        )}
      </div>
    </div>
  );
}

function NodeMark({
  placed: { node, onPath },
  look,
  side,
  room,
  top,
  row,
  left,
  art,
}: {
  placed: PlacedNode;
  look: Sizes["look"];
  side: number;
  /** Its share of the picture's width, so it gets narrower with the page on paper. */
  room: string;
  top: number;
  row: number;
  left: string;
  art: ReturnType<typeof nodeArt>;
}) {
  const target = node.kind === "opportunity" && Boolean(node.target);
  const picture = <InkArt drawing={target ? TARGET_HIT : art} still prints className="shrink-0" />;
  const size = { width: side, height: side };
  if (look === "box")
    return (
      <div
        className={cn(
          "ink-box absolute flex -translate-x-1/2 items-center gap-2 px-2",
          target && "border-accent bg-accent/10"
        )}
        style={{ left, top, height: row, width: `calc(${room} - 12px)`, maxWidth: 224 }}
      >
        <span className="flex shrink-0 [&>svg]:h-full [&>svg]:w-full" style={size}>
          {picture}
        </span>
        <span
          className={cn(
            "line-clamp-3 min-w-0 text-xs leading-tight text-text [overflow-wrap:anywhere]",
            onPath && "font-semibold"
          )}
        >
          {nodeTitle(node)}
        </span>
      </div>
    );
  return (
    <div
      className="absolute flex -translate-x-1/2 flex-col items-center gap-0.5 text-center"
      style={{
        left,
        top,
        ...(look === "name" ? { width: `calc(${room} - 8px)`, maxWidth: 152 } : { width: side }),
      }}
    >
      <span className="flex shrink-0 bg-card [&>svg]:h-full [&>svg]:w-full" style={size}>
        {picture}
      </span>
      {look === "name" && (
        <span
          className={cn(
            "line-clamp-3 bg-card text-xs leading-tight text-text [overflow-wrap:anywhere]",
            onPath && "font-semibold"
          )}
        >
          {nodeTitle(node)}
        </span>
      )}
    </div>
  );
}

/** Whether there is a tree to see: at least one node under another. */
export const hasBranches = (tree: DrawnTree): boolean =>
  tree.roots.some((r) => tree.childrenOf(r.id).length > 0);
