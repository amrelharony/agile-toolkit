"use client";

import { memo, useEffect, useState } from "react";
import type { Camera } from "@/lib/geometry/bbox";
import { BOARD_Z } from "../lib/layers";
import { laserSegments } from "../lib/laser-trail";
import { laserNow, useLaserStore } from "../hooks/use-laser";

/** The trail's width on screen where it was just drawn, and where it ends, px, at any zoom. */
const LASER_WIDTH = 7;
const LASER_TAIL = 2;
/** The share of it that is the ink line down its middle. */
const CORE = 0.36;

/**
 * Every laser trail on the board (lib/laser-trail, hooks/use-laser): this
 * person's and their teammates', each in its pointer's presence colour,
 * over the board and the presentation's lightbox, under the board's chrome.
 * A broad stroke with an ink line down its middle, thinner as it fades, so
 * it shows on a note of any colour. Drawn in screen space, so a trail is as thick at
 * any zoom. It redraws
 * on each animation frame only while a trail shows; with reduced motion
 * nothing fades, and a trail goes at once when its pointing stops.
 */
function LaserLayerImpl({ camera, reduced }: { camera: Camera; reduced: boolean }) {
  const trails = useLaserStore((s) => s.trails);
  const [now, setNow] = useState(laserNow);
  const showing = Object.keys(trails).length > 0;

  useEffect(() => {
    if (!showing || typeof requestAnimationFrame === "undefined") return;
    let frame = 0;
    const tick = () => {
      const t = laserNow();
      setNow(t);
      useLaserStore.getState().prune(t, reduced);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [showing, reduced]);

  if (!showing) return null;
  // A new point is newer than the last frame's clock: it shows whole.
  const at = Math.max(now, laserNow());
  return (
    <svg
      aria-hidden="true"
      data-laser-layer=""
      data-canvas-export-ignore="true"
      width="100%"
      height="100%"
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        overflow: "visible",
        zIndex: BOARD_Z.laser,
      }}
    >
      {Object.entries(trails).map(([id, trail]) => {
        const segments = laserSegments(trail, at, reduced);
        const sx = (x: number) => (x - camera.x) * camera.zoom;
        const sy = (y: number) => (y - camera.y) * camera.zoom;
        const width = (s: { opacity: number }) =>
          LASER_TAIL + (LASER_WIDTH - LASER_TAIL) * s.opacity;
        return (
          <g key={id} data-laser-trail={id} stroke={trail.color} strokeLinecap="round">
            {segments.map((s, i) => (
              <line
                key={i}
                x1={sx(s.x1)}
                y1={sy(s.y1)}
                x2={sx(s.x2)}
                y2={sy(s.y2)}
                strokeWidth={width(s)}
                strokeOpacity={s.opacity}
              />
            ))}
            <path
              // Only while it is fresh: a faded stretch is all colour.
              d={segments
                .filter((s) => s.opacity > 0.5)
                .map((s) => `M${sx(s.x1)} ${sy(s.y1)}L${sx(s.x2)} ${sy(s.y2)}`)
                .join("")}
              fill="none"
              stroke="var(--text)"
              strokeWidth={LASER_WIDTH * CORE}
            />
          </g>
        );
      })}
    </svg>
  );
}

export const LaserLayer = memo(LaserLayerImpl);
