"use client";

import { memo, useMemo } from "react";
import type { Camera } from "@/lib/geometry/bbox";
import type { ClusterResult } from "@/lib/whiteboard/cluster-bridge";
import { clusterInk, clusterLoop } from "../lib/cluster-ink";
import { BOARD_Z } from "../lib/layers";

interface ClusterOverlayProps {
  clusters: readonly ClusterResult[];
  camera: Camera;
  /** The board's width on screen, px: a label stays inside it. */
  viewW: number;
}

/** A label's text: 12 px, about this wide a character, and its tab's room on both sides. */
const CHAR_W = 6;
const TAB_PAD = 9;

/**
 * A loop of the pen round each cluster and its name on a paper tab, drawn over
 * the canvas while the AI insights panel is open. Each cluster's ink is its
 * id's (lib/cluster-ink), the same as beside its name in the panel's list.
 */
function ClusterOverlayImpl({ clusters, camera, viewW }: ClusterOverlayProps) {
  // Drawn once in the board's own units: the camera only moves and scales them.
  const loops = useMemo(() => clusters.map((c) => clusterLoop(c.bbox, c.id)), [clusters]);
  if (clusters.length === 0) return null;
  return (
    <svg
      aria-hidden="true"
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex: BOARD_Z.clusters,
      }}
    >
      <g
        fill="none"
        strokeLinecap="round"
        transform={`translate(${-camera.x * camera.zoom} ${-camera.y * camera.zoom}) scale(${camera.zoom})`}
      >
        {clusters.map((c, i) => (
          <g key={c.id} data-cluster-loop={c.id}>
            {/* An edge of the board's paper, so the line reads across a note of any colour. */}
            <path
              d={loops[i]}
              stroke="var(--bg)"
              strokeWidth={5.5}
              vectorEffect="non-scaling-stroke"
            />
            <path
              d={loops[i]}
              stroke={clusterInk(c.id)}
              strokeWidth={2.5}
              vectorEffect="non-scaling-stroke"
            />
          </g>
        ))}
      </g>
      {clusters.map((c) => {
        const x = (c.bbox.x - camera.x) * camera.zoom;
        const y = (c.bbox.y - camera.y) * camera.zoom;
        const w = c.bbox.w * camera.zoom;
        const label = `Cluster ${c.id + 1} · ${c.objectIds.length}`;
        const labelW = label.length * CHAR_W + TAB_PAD * 2;
        // Over its box's corner, kept on screen while any of the box is.
        const onScreen = Math.max(x + 8, Math.min(8, x + w - labelW));
        const labelX = Math.min(onScreen, Math.max(x + 8 - w, viewW - labelW));
        const labelY = y - 8;
        return (
          <g key={c.id}>
            <rect
              x={labelX - TAB_PAD}
              y={labelY - 15}
              width={labelW}
              height={21}
              fill="var(--card)"
              stroke={clusterInk(c.id)}
              strokeWidth={2}
              rx={5}
            />
            <text x={labelX} y={labelY} fontSize={12} fontWeight={600} fill="var(--text)">
              {label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export const ClusterOverlay = memo(ClusterOverlayImpl);
