"use client";

import { memo, useEffect, useState } from "react";
import type { Camera } from "@/lib/geometry/bbox";
import { BOARD_Z } from "../lib/layers";
import { laserSegments } from "../lib/laser-trail";
import { laserNow, useLaserStore } from "../hooks/use-laser";

/** The trail's width on screen, px, at any zoom. */
const LASER_WIDTH = 4;

/**
 * Every laser trail on the board (lib/laser-trail, hooks/use-laser): this
 * person's and their teammates', each in its pointer's presence colour,
 * over the board and the presentation's lightbox, under the board's chrome.
 * Drawn in screen space, so a trail is as thick at any zoom. It redraws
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
      {Object.entries(trails).map(([id, trail]) => (
        <g
          key={id}
          data-laser-trail={id}
          stroke={trail.color}
          strokeLinecap="round"
          // A glow in its own colour (a peer's is the presence whitelist's).
          style={{ filter: `drop-shadow(0 0 3px ${trail.color})` }}
        >
          {laserSegments(trail, at, reduced).map((s, i) => (
            <line
              key={i}
              x1={(s.x1 - camera.x) * camera.zoom}
              y1={(s.y1 - camera.y) * camera.zoom}
              x2={(s.x2 - camera.x) * camera.zoom}
              y2={(s.y2 - camera.y) * camera.zoom}
              strokeWidth={LASER_WIDTH}
              strokeOpacity={s.opacity}
            />
          ))}
        </g>
      ))}
    </svg>
  );
}

export const LaserLayer = memo(LaserLayerImpl);
