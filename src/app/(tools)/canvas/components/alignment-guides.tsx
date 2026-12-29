"use client";

import { memo } from "react";
import type { Camera } from "@/lib/geometry/bbox";
import type { AlignmentGuide } from "@/lib/whiteboard/snap";
import { BOARD_Z } from "../lib/layers";

interface AlignmentGuidesProps {
  guides: readonly AlignmentGuide[];
  camera: Camera;
}

/**
 * Accent guide lines extending across the canvas during drag — drawn at
 * the moment the dragged object's edge / center aligns with another
 * object's edge / center. The snap engine returns these in world
 * coordinates; we project to screen here so the lines stay a hair wide at any
 * zoom and naturally clip to the viewport. An equal gap (`gap`) is drawn
 * as a measure across it.
 */
function AlignmentGuidesImpl({ guides, camera }: AlignmentGuidesProps) {
  if (guides.length === 0) return null;
  return (
    <svg
      aria-hidden="true"
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex: BOARD_Z.alignGuides,
      }}
    >
      {guides.map((g, i) => {
        if (g.gap !== undefined) return <GapMeasure key={i} guide={g} camera={camera} />;
        if (g.orientation === "vertical") {
          const x = (g.position - camera.x) * camera.zoom;
          const y1 = (g.rangeMin - camera.y) * camera.zoom;
          const y2 = (g.rangeMax - camera.y) * camera.zoom;
          return (
            <line
              key={i}
              x1={x}
              y1={y1}
              x2={x}
              y2={y2}
              stroke="var(--accent)"
              strokeWidth={1.25}
              strokeLinecap="round"
              strokeDasharray="5 4"
            />
          );
        }
        const y = (g.position - camera.y) * camera.zoom;
        const x1 = (g.rangeMin - camera.x) * camera.zoom;
        const x2 = (g.rangeMax - camera.x) * camera.zoom;
        return (
          <line
            key={i}
            x1={x1}
            y1={y}
            x2={x2}
            y2={y}
            stroke="var(--accent)"
            strokeWidth={1.25}
            strokeLinecap="round"
            strokeDasharray="5 4"
          />
        );
      })}
    </svg>
  );
}

/** An equal gap: a line across it with a tick at each end, and its size. */
function GapMeasure({ guide: g, camera }: { guide: AlignmentGuide; camera: Camera }) {
  const across = g.orientation === "horizontal";
  const along = (n: number) => (n - (across ? camera.x : camera.y)) * camera.zoom;
  const at = (g.position - (across ? camera.y : camera.x)) * camera.zoom;
  const [a, b] = [along(g.rangeMin), along(g.rangeMax)];
  const seg = (p1: number, c1: number, p2: number, c2: number) =>
    across ? `M ${p1} ${c1} L ${p2} ${c2}` : `M ${c1} ${p1} L ${c2} ${p2}`;
  const mid = (a + b) / 2;
  return (
    <g data-gap-guide={g.gap}>
      <path
        d={[seg(a, at, b, at), seg(a, at - 4, a, at + 4), seg(b, at - 4, b, at + 4)].join(" ")}
        fill="none"
        stroke="var(--accent)"
        strokeWidth={1.75}
        strokeLinecap="round"
      />
      <text
        x={across ? mid : at + 6}
        y={across ? at - 6 : mid + 4}
        textAnchor={across ? "middle" : "start"}
        fontSize={12}
        fontWeight={600}
        fill="var(--accent)"
        style={{
          paintOrder: "stroke",
          stroke: "var(--bg)",
          strokeWidth: 4,
          strokeLinejoin: "round",
        }}
      >
        {g.gap}
      </text>
    </g>
  );
}

export const AlignmentGuides = memo(AlignmentGuidesImpl);
