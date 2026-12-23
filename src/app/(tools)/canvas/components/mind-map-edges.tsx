"use client";

import { memo, useMemo } from "react";
import { mindMapEdges } from "@/lib/whiteboard/mind-map-layout";
import type { WhiteboardObject, WhiteboardMindMapNode } from "@/lib/stores/workspace-types";

/**
 * Renders the parent → child curves for every mind map on the board, each
 * in its branch's colour, the root's own a little heavier.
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
    () => mindMapEdges(objects.filter((o): o is WhiteboardMindMapNode => o.type === "mindMapNode")),
    [objects]
  );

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
      {edges.map((e) => (
        <path
          key={e.id}
          data-mind-map-edge={e.id}
          d={e.d}
          fill="none"
          stroke={e.color ?? "rgba(148, 163, 184, 0.7)"}
          strokeWidth={e.main ? 2.5 : 1.75}
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
});
