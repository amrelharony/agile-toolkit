"use client";

import { memo, useDeferredValue, useMemo, useRef } from "react";
import { normalizedRect, type Camera } from "@/lib/geometry/bbox";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { BOARD_Z } from "../lib/layers";
import { SHEET_CORNERS, cssCorners } from "../lib/object-ink";
import { HARD_SHADE, PEN } from "./objects/drawn-parts";

interface MiniMapProps {
  objects: readonly WhiteboardObject[];
  camera: Camera;
  viewportSize: { w: number; h: number };
  onPan?: (worldX: number, worldY: number) => void;
}

const MINIMAP_W = 200;
const MINIMAP_H = 140;
/** Its border. The page is border-box, so the map draws in the 198x138 inside it. */
const MINIMAP_BORDER = 1;

/**
 * Above the bottom-right bar, which ends 58 px up with a mouse and 66 px on
 * touch; and no taller than a short board leaves between that and the top
 * bars, keeping its own 10:7 shape as it shrinks (MINI_MAP_SIZE).
 */
export const MINI_MAP_PLACE =
  "right-3 bottom-[4.125rem] h-[min(140px,calc(100%-8.75rem))] pointer-coarse:bottom-[4.625rem] pointer-coarse:h-[min(140px,calc(100%-9.75rem))]";
export const MINI_MAP_SIZE = "h-full w-auto aspect-[10/7]";

const seeThrough = (color: string, share: number) =>
  `color-mix(in srgb, ${color} ${share}%, transparent)`;
const SHEET = { fill: seeThrough("var(--text)", 7), line: PEN };
const WRITING = { fill: seeThrough("var(--sub)", 55), line: undefined };
const PAPER = { fill: "var(--card)", line: PEN };
const PAINT = seeThrough("var(--pigment-accent2)", 75);

/** How an object looks from this far: a note in its colour, a sheet as its edge, writing as a grey line. */
function lookOf(o: WhiteboardObject): { fill: string; line?: string } {
  switch (o.type) {
    case "sticky":
      return { fill: o.color };
    case "frame":
      return o.fill ? { fill: o.fill, line: PEN } : SHEET;
    case "kanban":
      return SHEET;
    case "text":
    case "freehand":
      return WRITING;
    case "card":
    case "table":
    case "timer":
    case "voting":
    case "embed":
      return PAPER;
    default:
      return { fill: ("color" in o && o.color) || PAINT };
  }
}

/**
 * Bottom-right minimap. Renders every object's bbox as a tiny rect plus
 * the current viewport's world rectangle in the accent. Click /
 * drag the minimap to recenter the camera on that world point.
 */
function MiniMapImpl({ objects, camera, viewportSize, onPan }: MiniMapProps) {
  // R11-fix: defer object updates. The mini-map re-renders on every
  // drag frame (1000 SVG rects redrawn @ 60Hz on busy boards). Wrapping
  // `objects` with useDeferredValue lets React deprioritise the mini-
  // map redraw under input-handler load — the viewport rect (which
  // depends on `camera`, NOT `objects`) still updates immediately for
  // the user's pan/zoom feedback, but the object dot field can lag a
  // frame or two without anyone noticing.
  const deferredObjects = useDeferredValue(objects);
  const { worldBbox, scale } = useMemo(() => {
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const o of deferredObjects) {
      // A connector is stored at 0,0 with no size, and an up-left line has
      // negative w/h (lib/selection-box's contentRects, one at a time).
      if (o.type === "connector") continue;
      const box = normalizedRect(o);
      if (box.x < minX) minX = box.x;
      if (box.y < minY) minY = box.y;
      if (box.x + box.w > maxX) maxX = box.x + box.w;
      if (box.y + box.h > maxY) maxY = box.y + box.h;
    }
    // Include the current viewport so the user can always see "where they are."
    const vpX = camera.x;
    const vpY = camera.y;
    const vpW = viewportSize.w / camera.zoom;
    const vpH = viewportSize.h / camera.zoom;
    if (vpX < minX) minX = vpX;
    if (vpY < minY) minY = vpY;
    if (vpX + vpW > maxX) maxX = vpX + vpW;
    if (vpY + vpH > maxY) maxY = vpY + vpH;
    const padding = 40;
    minX -= padding;
    minY -= padding;
    maxX += padding;
    maxY += padding;
    const bbW = maxX - minX || 1;
    const bbH = maxY - minY || 1;
    const s = Math.min(MINIMAP_W / bbW, MINIMAP_H / bbH);
    return { worldBbox: { x: minX, y: minY, w: bbW, h: bbH }, scale: s };
  }, [deferredObjects, camera, viewportSize]);

  const toMini = (wx: number, wy: number) => ({
    x: (wx - worldBbox.x) * scale,
    y: (wy - worldBbox.y) * scale,
  });

  const vpRect = (() => {
    const tl = toMini(camera.x, camera.y);
    return {
      x: tl.x,
      y: tl.y,
      w: (viewportSize.w / camera.zoom) * scale,
      h: (viewportSize.h / camera.zoom) * scale,
    };
  })();

  // A press pans there, and the drag goes on panning while it holds the
  // pointer (captured, so a finger sliding off the small map keeps going).
  const dragging = useRef<number | null>(null);
  const panTo = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!onPan) return;
    const rect = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
    // A short board draws the map smaller (MINI_MAP_SIZE):
    // bring the press back to its 200x140 units.
    const k = rect.width > 0 ? MINIMAP_W / rect.width : 1;
    const mx = (e.clientX - rect.left) * k;
    const my = (e.clientY - rect.top) * k;
    const worldX = mx / scale + worldBbox.x;
    const worldY = my / scale + worldBbox.y;
    onPan(worldX, worldY);
  };
  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!onPan || (e.pointerType === "mouse" && e.button !== 0)) return;
    // The board under the map mustn't start a pan or a marquee of its own.
    e.stopPropagation();
    dragging.current = e.pointerId;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    panTo(e);
  };
  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragging.current === e.pointerId) panTo(e);
  };
  const endDrag = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragging.current !== e.pointerId) return;
    dragging.current = null;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <div
      // A compact board has no mini-map: its dock has the board's
      // bottom edge.
      className={`absolute ${MINI_MAP_PLACE} ${BOARD_Z.miniMap} select-none compact-board:!hidden`}
      data-canvas-export-ignore="true"
    >
      <svg
        width={MINIMAP_W}
        height={MINIMAP_H}
        // The drawing area inside the border: at full size one unit is one
        // pixel; on a short board the drawing scales with the map.
        viewBox={`0 0 ${MINIMAP_W - 2 * MINIMAP_BORDER} ${MINIMAP_H - 2 * MINIMAP_BORDER}`}
        className={MINI_MAP_SIZE}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        role="img"
        aria-label="Mini-map — click to pan the camera"
        style={{
          background: "var(--bg)",
          border: `${MINIMAP_BORDER}px solid ${PEN}`,
          borderRadius: cssCorners(SHEET_CORNERS),
          // The rest of the pen's line is outside, where it moves nothing.
          boxShadow: `0 0 0 0.5px ${PEN}, 3px 3px 0 ${HARD_SHADE}`,
          cursor: "pointer",
          // The drag pans the map's camera, not the page.
          touchAction: "none",
        }}
      >
        {deferredObjects.map((o) => {
          if (o.type === "connector" || o.type === "line" || o.type === "arrow") return null;
          // R11-fix: cull rects that project to <1.5 px on the mini-map.
          // These contribute no visible information but each is a
          // separate SVG node burning paint time. On a 1000-object
          // board at typical zoom, ~40% of objects fall below this
          // threshold.
          const w = o.w * scale;
          const h = o.h * scale;
          if (w < 1.5 && h < 1.5) return null;
          const tl = toMini(o.x, o.y);
          const look = lookOf(o);
          return (
            <rect
              key={o.id}
              x={tl.x}
              y={tl.y}
              width={Math.max(1, w)}
              height={Math.max(1, h)}
              fill={look.fill}
              stroke={look.line}
              strokeWidth={look.line && 0.9}
              rx={1}
            />
          );
        })}
        <rect
          x={vpRect.x}
          y={vpRect.y}
          width={vpRect.w}
          height={vpRect.h}
          fill="color-mix(in srgb, var(--accent) 6%, transparent)"
          stroke="var(--accent)"
          strokeWidth={2}
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

export const MiniMap = memo(MiniMapImpl);
