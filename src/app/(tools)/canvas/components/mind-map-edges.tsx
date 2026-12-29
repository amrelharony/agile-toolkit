"use client";

import { memo, useMemo } from "react";
import { mindMapEdges } from "@/lib/whiteboard/mind-map-layout";
import { inkOnLight } from "@/lib/whiteboard/paper-ink";
import type { WhiteboardObject, WhiteboardMindMapNode } from "@/lib/stores/workspace-types";
import { useBoardPaper } from "../hooks/use-board-paper";
import { LIMB, limbPath } from "../lib/object-ink";

/**
 * Renders the parent → child limbs for every mind map on the board, each in
 * its branch's colour and growing thinner towards its topic, the root's own
 * the heaviest.
 *
 * Edges are NOT stored — they're derived from each node's `parentNodeId`
 * (lib/whiteboard/mind-map-layout), so deleting a parent removes its
 * child edges and there's no edge state to keep in sync. Collapsed
 * topics' branches have none: they aren't drawn either.
 */
export const MindMapEdges = memo(function MindMapEdges({
  objects,
}: {
  objects: readonly WhiteboardObject[];
}) {
  // The whole-objects array reference changes on every drag frame, so the
  // derivation is memoised off it.
  const edges = useMemo(
    () =>
      mindMapEdges(objects.filter((o): o is WhiteboardMindMapNode => o.type === "mindMapNode")).map(
        (e) => {
          const [from, to] = e.main ? LIMB.main : LIMB.other;
          return { id: e.id, limb: limbPath(e.d, from, to), color: e.color };
        }
      ),
    [objects]
  );
  const paper = useBoardPaper();

  if (edges.length === 0) return null;
  return (
    <svg
      aria-hidden="true"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: 1,
        height: 1,
        overflow: "visible",
        pointerEvents: "none",
      }}
    >
      {edges.map((e) => {
        const ink = e.color ? (paper === "light" ? inkOnLight(e.color) : e.color) : "var(--border)";
        return (
          <path
            key={e.id}
            data-mind-map-edge={e.id}
            d={e.limb}
            fill={ink}
            stroke={ink}
            strokeWidth={0.6}
            strokeLinejoin="round"
          />
        );
      })}
    </svg>
  );
});
