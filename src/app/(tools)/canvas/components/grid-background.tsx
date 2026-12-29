"use client";

/**
 * Background grid layer for the whiteboard viewport.
 *
 * Wrapped in React.memo so the grid only re-renders when camera or
 * viewport size *content* changes — not just because the parent
 * WhiteboardCanvas re-rendered (e.g. on a selection change). The grid
 * is cheap but the inline style object is large; saving the reconcile
 * is worth the memo. Drawn via CSS background-image (major + minor
 * lines sized to zoom) so it's free in React reconciliation terms.
 */

import { memo } from "react";

export const GridBackground = memo(function GridBackgroundImpl({
  camera,
  viewportSize,
}: {
  camera: { x: number; y: number; zoom: number };
  viewportSize: { w: number; h: number };
}) {
  // Major + minor grid, sized to current zoom. We draw via a CSS background
  // so it's free in terms of React reconciliation cost. From far off, where
  // its lines would run into a grey, the squares are five times as large.
  let minor = 20 * camera.zoom;
  while (minor < 7 && minor > 0) minor *= 5;
  const major = minor * 5;
  const offsetX = (-camera.x * camera.zoom) % major;
  const offsetY = (-camera.y * camera.zoom) % major;
  if (viewportSize.w === 0) return null;
  return (
    <div
      aria-hidden="true"
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        // The last is a dot of ink where the heavier lines cross.
        backgroundImage: `
          linear-gradient(color-mix(in srgb, var(--sub) 10%, transparent) 1px, transparent 1px),
          linear-gradient(90deg, color-mix(in srgb, var(--sub) 10%, transparent) 1px, transparent 1px),
          linear-gradient(color-mix(in srgb, var(--sub) 20%, transparent) 1px, transparent 1px),
          linear-gradient(90deg, color-mix(in srgb, var(--sub) 20%, transparent) 1px, transparent 1px),
          radial-gradient(circle, color-mix(in srgb, var(--sub) 50%, transparent) 1.5px, transparent 1.9px)
        `,
        backgroundSize: `${minor}px ${minor}px, ${minor}px ${minor}px, ${major}px ${major}px, ${major}px ${major}px, ${major}px ${major}px`,
        backgroundPosition: `${offsetX}px ${offsetY}px, ${offsetX}px ${offsetY}px, ${offsetX}px ${offsetY}px, ${offsetX}px ${offsetY}px, ${offsetX + 0.5 - major / 2}px ${offsetY + 0.5 - major / 2}px`,
      }}
    />
  );
});
