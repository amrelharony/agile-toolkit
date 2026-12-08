"use client";

/**
 * Floating property panel — Miro/Figma-style contextual property bar.
 *
 * Anchored above the selection bbox (in screen space); auto-positions
 * below the selection when there's no room above. Visible only when:
 *   - selection.length >= 1
 *   - tool === "select"
 *   - no in-flight drag/resize/marquee
 *
 * Shows different controls per selection type, with a "common
 * denominator" set for mixed selections. Every change emits a single
 * upsertMany with version-bumped objects so realtime peers see the
 * update immediately.
 *
 * What's editable per type:
 *   sticky    → color, textColor, fontSize, fontFamily
 *   shape     → fill, stroke, strokeWidth, dashed, contentColor, fontFamily
 *   text      → color, fontSize, fontWeight, align, fontFamily
 *   line/arrow→ stroke, strokeWidth, dashed
 *   connector → stroke, strokeWidth, dashed, routing, arrowStart, arrowEnd
 *   freehand  → stroke, strokeWidth
 *   frame     → fill (label edited via inline-edit)
 *   image     → fit
 *   embed     → (read-only)
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bold,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Minus,
  MoveRight,
  MoveLeft,
  ArrowRightCircle,
  Tag,
  X,
  CopyPlus,
  Trash2,
  Dices,
} from "lucide-react";
import type { Camera, Rect } from "@/lib/geometry/bbox";
import type {
  WhiteboardObject,
  WhiteboardSticky,
  WhiteboardShape,
  WhiteboardText,
  WhiteboardLine,
  WhiteboardConnector,
  WhiteboardFreehand,
  WhiteboardFrame,
  WhiteboardCard,
  WhiteboardTimer,
  WhiteboardVoting,
  WhiteboardKanbanFrame,
  ConnectorRouting,
} from "@/lib/stores/workspace-types";
import { isSprintBoard } from "../lib/live-board-ids";
import type { CanvasObjectActions } from "../hooks/use-canvas-shortcuts";
import { BOARD_Z } from "../lib/layers";

interface PropertyPanelProps {
  selection: readonly WhiteboardObject[];
  selectionBbox: Rect;
  camera: Camera;
  viewportHeight: number;
  /** Stage width in px. When given, the bar is kept inside the stage
   * (the stage clips overflow, so a bar centred on an object near an
   * edge lost its ends). */
  viewportWidth?: number;
  /** Patch the styles of one or more objects. Caller bumps version +
   * upserts. Each entry is a partial of the object that's merged on top
   * of the existing one. */
  onPatch: (updates: { id: string; patch: Partial<WhiteboardObject> }[]) => void;
  /** Open the card detail modal. Surface as a pill on the panel when a
   * single card is selected. */
  onOpenCardDetail?: (cardId: string) => void;
  /** Duplicate / Delete for the selection — the board's own Cmd+D and
   * Delete handlers. Shown as 44 px buttons on coarse pointers only (a
   * phone has no keyboard); omitted in read-only views. */
  objectActions?: Pick<CanvasObjectActions, "duplicate" | "deleteSelected">;
  /** Select one sticky at random from the selection (lib/whiteboard/random-sticky);
   * given only when there are two or more to pick between. */
  onPickRandomSticky?: () => void;
  /** Primary pointer is touch: the bar's touch-size buttons make it
   * taller, so it sits higher above the selection (see anchorScreenY). */
  isCoarse?: boolean;
}

/** Sticky palette — matches templates.ts STICKY_PALETTE. */
const STICKY_COLORS = ["#fde68a", "#fca5a5", "#bef264", "#a5f3fc", "#fbcfe8", "#c4b5fd"];
/** Stroke + fill palette for shapes / text / freehand. */
const PAINT_COLORS = [
  "#e5e7eb",
  "#94a3b8",
  "#0b0f17",
  "#00f0ff",
  "#a78bfa",
  "#34d399",
  "#f59e0b",
  "#f87171",
  "#60a5fa",
];
/** Sans-first font picker — three options is enough to avoid a
 * dropdown library while still giving users an escape hatch from the
 * default. */
const FONT_FAMILIES: { label: string; value: string | undefined }[] = [
  { label: "Sans", value: undefined },
  { label: "Serif", value: "ui-serif, Georgia, serif" },
  { label: "Mono", value: "ui-monospace, SFMono-Regular, monospace" },
];
const FONT_SIZES = [10, 12, 14, 16, 20, 28, 40];
const STROKE_WIDTHS = [1, 2, 4, 6];

/** Room the bar takes above the selection: its height plus a margin. */
const BAR_SPACE_FINE = 56;
/**
 * On touch the bar's 44 px buttons make it about 50 px tall, and it must
 * end above the rotation handle (drawn 24 px over the selection's top
 * edge, above the bar in z): 50 + 24 + its 6 px radius + a 4 px gap.
 * With 56 the handle landed on the middle of the bar and took its taps.
 */
const BAR_SPACE_COARSE = 84;
/** Room the bar needs below the selection on touch (no handle there). */
const BAR_BELOW_COARSE = 58;

/** Gap kept between the bar and the stage's left / right edge, in px.
 * Matches the bar's `calc(100%-1rem)` width cap. */
export const BAR_EDGE_MARGIN = 8;

/**
 * Horizontal centre for the bar: the selection's centre, moved just far
 * enough that the whole bar stays inside the stage with `margin` to
 * spare. A bar too wide for that is centred on the stage (its width cap
 * keeps it inside). Without a measured width or stage it returns the
 * centre unchanged.
 */
export function clampBarCenterX(
  centerX: number,
  barWidth: number,
  stageWidth: number,
  margin = BAR_EDGE_MARGIN
): number {
  if (!(barWidth > 0) || !(stageWidth > 0)) return centerX;
  const min = margin + barWidth / 2;
  const max = stageWidth - margin - barWidth / 2;
  if (min >= max) return stageWidth / 2;
  return Math.min(max, Math.max(min, centerX));
}

/**
 * Touch size for the bar's small buttons: 44 px on coarse pointers, the
 * dense desktop size unchanged. (Utilities, so they also beat a button's
 * own `min-w-[…]`.)
 */
const TOUCH = "pointer-coarse:min-h-11 pointer-coarse:min-w-11";

/** Live offsetWidth of an element: read on attach and on every resize
 * (a new selection type or tag count changes the bar's controls). */
function useElementWidth(): [(el: HTMLElement | null) => void, number] {
  const [width, setWidth] = useState(0);
  const observerRef = useRef<ResizeObserver | null>(null);
  const attach = useCallback((el: HTMLElement | null) => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    if (!el) return;
    const read = () => {
      const w = el.offsetWidth;
      setWidth((prev) => (prev === w ? prev : w));
    };
    read();
    if (typeof ResizeObserver !== "undefined") {
      observerRef.current = new ResizeObserver(read);
      observerRef.current.observe(el);
    }
  }, []);
  useEffect(() => () => observerRef.current?.disconnect(), []);
  return [attach, width];
}

/** Project a world rect to the screen-anchor point for the panel. */
function anchorScreenY(
  bbox: Rect,
  camera: Camera,
  viewportHeight: number,
  coarse = false
): { top: number; below: boolean } {
  const top = (bbox.y - camera.y) * camera.zoom;
  // Panel height + margin. If above-the-bbox doesn't fit, render below
  // instead.
  const above = top - (coarse ? BAR_SPACE_COARSE : BAR_SPACE_FINE);
  if (above >= 8) return { top: above, below: false };
  const below = top + bbox.h * camera.zoom + 8;
  const belowSpace = coarse ? BAR_BELOW_COARSE : BAR_SPACE_FINE;
  if (below + belowSpace <= viewportHeight) return { top: below, below: true };
  // Last-resort: clamp to viewport top.
  return { top: 8, below: false };
}

function PropertyPanelImpl({
  selection,
  selectionBbox,
  camera,
  viewportHeight,
  viewportWidth = 0,
  onPatch,
  onOpenCardDetail,
  objectActions,
  onPickRandomSticky,
  isCoarse = false,
}: PropertyPanelProps) {
  const [barRef, barWidth] = useElementWidth();
  if (selection.length === 0) return null;

  // Project to screen position: centred over the selection, kept inside
  // the stage so neither end is clipped.
  const selectionCenterX =
    (selectionBbox.x - camera.x) * camera.zoom + (selectionBbox.w * camera.zoom) / 2;
  const screenLeft = clampBarCenterX(selectionCenterX, barWidth, viewportWidth);
  const { top: screenTop } = anchorScreenY(selectionBbox, camera, viewportHeight, isCoarse);

  // Compute which control sets to show based on type uniformity.
  const types = new Set(selection.map((o) => o.type));
  const allOfType = (t: WhiteboardObject["type"]) => types.size === 1 && types.has(t);

  const stickies = selection.filter((o): o is WhiteboardSticky => o.type === "sticky");
  const shapes = selection.filter(
    (o): o is WhiteboardShape =>
      o.type === "rect" || o.type === "ellipse" || o.type === "diamond" || o.type === "triangle"
  );
  const texts = selection.filter((o): o is WhiteboardText => o.type === "text");
  const lines = selection.filter(
    (o): o is WhiteboardLine => o.type === "line" || o.type === "arrow"
  );
  const connectors = selection.filter((o): o is WhiteboardConnector => o.type === "connector");
  const freehands = selection.filter((o): o is WhiteboardFreehand => o.type === "freehand");
  const frames = selection.filter((o): o is WhiteboardFrame => o.type === "frame");
  // Phase 25-26 new types — single-edit only (no bulk apply for these).
  const cards = selection.filter((o): o is WhiteboardCard => o.type === "card");
  const timers = selection.filter((o): o is WhiteboardTimer => o.type === "timer");
  const votings = selection.filter((o): o is WhiteboardVoting => o.type === "voting");
  // A Sprint board's columns are the story statuses (its reconcile puts
  // them back), so the column presets are for plain kanbans only.
  const kanbans = selection.filter(
    (o): o is WhiteboardKanbanFrame => o.type === "kanban" && !isSprintBoard(o)
  );

  /** Apply the same patch to every object in `targets`. */
  const patchAll = <T extends WhiteboardObject>(targets: readonly T[], patch: Partial<T>) => {
    if (targets.length === 0) return;
    onPatch(targets.map((o) => ({ id: o.id, patch: patch as Partial<WhiteboardObject> })));
  };

  return (
    <div
      ref={barRef}
      role="toolbar"
      aria-label="Object properties"
      data-canvas-export-ignore="true"
      style={{
        position: "absolute",
        left: screenLeft,
        top: screenTop,
        transform: "translateX(-50%)",
        zIndex: BOARD_Z.propertyPanel,
      }}
      // Single-row scrollable: was `flex-wrap max-w-[680px]` which split
      // a busy selection onto two rows + reserved the orphaned tag chip
      // at the bottom-left. Now: `flex-nowrap overflow-x-auto` keeps
      // everything on one row and scrolls horizontally when content
      // overflows, with a hidden scrollbar for the sleek look. Padding
      // tightened: gap-1 → gap-0.5, px-2 py-1 → px-1.5 py-0.5.
      // Width: its content (`w-max`, so a bar near the stage edge never
      // shrink-wraps), capped at 640 px and at the STAGE width less 8 px
      // a side — the old `95vw` cap was wider than a phone's stage,
      // which clips it. `left` is clamped to match (clampBarCenterX).
      className="flex w-max items-center gap-0.5 bg-surface/95 border border-border rounded-lg px-1.5 py-0.5 shadow-lg backdrop-blur-sm flex-nowrap max-w-[min(calc(100%-1rem),640px)] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {/* ─── Sticky color (palette swatches) ─────────────────── */}
      {stickies.length > 0 && (
        <div className="flex items-center gap-0.5 shrink-0" role="group" aria-label="Sticky color">
          {STICKY_COLORS.map((c) => (
            <Swatch
              key={c}
              label={`Set color ${c}`}
              title={`Sticky color: ${c}`}
              background={c}
              onClick={() => patchAll(stickies, { color: c } as Partial<WhiteboardSticky>)}
            />
          ))}
          <div className="w-px h-4 bg-border/70 mx-1.5" />
        </div>
      )}

      {/* ─── Shape fill + stroke ─────────────────── */}
      {shapes.length > 0 && (
        <>
          <PaletteRow
            label="Fill"
            colors={[...PAINT_COLORS, "transparent"]}
            onPick={(c) =>
              patchAll(shapes, {
                fill: c === "transparent" ? undefined : c,
              } as Partial<WhiteboardShape>)
            }
          />
          <PaletteRow
            label="Stroke"
            colors={PAINT_COLORS}
            onPick={(c) => patchAll(shapes, { stroke: c } as Partial<WhiteboardShape>)}
          />
        </>
      )}

      {/* ─── Line / arrow / freehand / connector: stroke color + width + dashed ─────────────────── */}
      {(lines.length > 0 || connectors.length > 0 || freehands.length > 0) && (
        <PaletteRow
          label="Stroke"
          colors={PAINT_COLORS}
          onPick={(c) => {
            if (lines.length > 0) patchAll(lines, { stroke: c } as Partial<WhiteboardLine>);
            if (connectors.length > 0)
              patchAll(connectors, { stroke: c } as Partial<WhiteboardConnector>);
            if (freehands.length > 0)
              patchAll(freehands, { stroke: c } as Partial<WhiteboardFreehand>);
          }}
        />
      )}

      {/* ─── Stroke width — active pill on the currently-selected
          width (when uniform across the selection). */}
      {(shapes.length > 0 || lines.length > 0 || connectors.length > 0 || freehands.length > 0) && (
        <div className="flex items-center gap-0.5 shrink-0" role="group" aria-label="Stroke width">
          {STROKE_WIDTHS.map((w) => {
            const activeShape =
              shapes.length > 0 && shapes.every((o) => (o.strokeWidth ?? 1.5) === w);
            const activeLine = lines.length > 0 && lines.every((o) => o.strokeWidth === w);
            const activeConn =
              connectors.length > 0 && connectors.every((o) => o.strokeWidth === w);
            const activeFree = freehands.length > 0 && freehands.every((o) => o.strokeWidth === w);
            const active = activeShape || activeLine || activeConn || activeFree;
            return (
              <button
                key={w}
                type="button"
                aria-label={`Stroke width ${w}`}
                aria-pressed={active}
                title={`${w}px`}
                onClick={() => {
                  if (shapes.length > 0)
                    patchAll(shapes, { strokeWidth: w } as Partial<WhiteboardShape>);
                  if (lines.length > 0)
                    patchAll(lines, { strokeWidth: w } as Partial<WhiteboardLine>);
                  if (connectors.length > 0)
                    patchAll(connectors, { strokeWidth: w } as Partial<WhiteboardConnector>);
                  if (freehands.length > 0)
                    patchAll(freehands, { strokeWidth: w } as Partial<WhiteboardFreehand>);
                }}
                className={`${TOUCH} w-6 h-6 rounded flex items-center justify-center transition-colors ${
                  active
                    ? "bg-accent/20 text-accent"
                    : "text-sub hover:text-text hover:bg-surface-deep"
                }`}
              >
                <div
                  style={{ width: 14, height: w, background: "currentColor", borderRadius: w / 2 }}
                />
              </button>
            );
          })}
          <div className="w-px h-4 bg-border/70 mx-1.5" />
        </div>
      )}

      {/* ─── Dashed toggle — also gets the active pill so the user
          sees whether their current selection IS dashed. */}
      {(lines.length > 0 || connectors.length > 0 || shapes.length > 0) &&
        (() => {
          const allDashed =
            (lines.length === 0 || lines.every((o) => o.dashed)) &&
            (connectors.length === 0 || connectors.every((o) => o.dashed)) &&
            (shapes.length === 0 || shapes.every((o) => o.dashed)) &&
            lines.length + connectors.length + shapes.length > 0;
          return (
            <button
              type="button"
              aria-label="Toggle dashed stroke"
              aria-pressed={allDashed}
              title="Dashed"
              onClick={() => {
                // Per-object toggle so mixed selections preserve individual
                // dashed state rather than being homogenised to the first
                // object's inverse.
                const entries: { id: string; patch: Partial<WhiteboardObject> }[] = [];
                for (const c of lines)
                  entries.push({
                    id: c.id,
                    patch: { dashed: !c.dashed } as Partial<WhiteboardObject>,
                  });
                for (const c of connectors)
                  entries.push({
                    id: c.id,
                    patch: { dashed: !c.dashed } as Partial<WhiteboardObject>,
                  });
                for (const c of shapes)
                  entries.push({
                    id: c.id,
                    patch: { dashed: !c.dashed } as Partial<WhiteboardObject>,
                  });
                onPatch(entries);
              }}
              className={`${TOUCH} w-6 h-6 rounded flex items-center justify-center shrink-0 transition-colors ${
                allDashed
                  ? "bg-accent/20 text-accent"
                  : "text-sub hover:text-text hover:bg-surface-deep"
              }`}
            >
              <Minus className="w-4 h-4" style={{ strokeDasharray: "3 2" }} aria-hidden="true" />
            </button>
          );
        })()}

      {/* ─── Connector routing + arrowheads ─────────────────── */}
      {connectors.length > 0 && (
        <div className="flex items-center gap-0.5" role="group" aria-label="Connector options">
          <div className="w-px h-4 bg-border/70 mx-1.5" />
          {(["straight", "orthogonal", "curved"] as ConnectorRouting[]).map((r) => (
            <button
              key={r}
              type="button"
              aria-label={`Routing ${r}`}
              aria-pressed={connectors.every((c) => c.routing === r)}
              title={r}
              onClick={() => patchAll(connectors, { routing: r } as Partial<WhiteboardConnector>)}
              className={`${TOUCH} text-xs uppercase font-mono px-1.5 py-1 rounded text-sub hover:text-text hover:bg-surface-deep`}
            >
              {r[0]}
            </button>
          ))}
          <button
            type="button"
            aria-label="Arrow at start"
            aria-pressed={connectors.every((c) => !!c.arrowStart)}
            title="Arrow start"
            onClick={() => {
              // Per-object toggle: each connector flips its OWN
              // arrowStart so a mixed selection toggles each
              // independently. Previous behaviour was to read the
              // first connector's value and apply its inverse to all
              // (homogenising the selection unexpectedly).
              onPatch(
                connectors.map((c) => ({
                  id: c.id,
                  patch: { arrowStart: !c.arrowStart } as Partial<WhiteboardObject>,
                }))
              );
            }}
            className={`${TOUCH} w-6 h-6 rounded flex items-center justify-center text-sub hover:text-text hover:bg-surface-deep`}
          >
            <MoveLeft className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Arrow at end"
            aria-pressed={connectors.every((c) => !!c.arrowEnd)}
            title="Arrow end"
            onClick={() => {
              onPatch(
                connectors.map((c) => ({
                  id: c.id,
                  patch: { arrowEnd: !c.arrowEnd } as Partial<WhiteboardObject>,
                }))
              );
            }}
            className={`${TOUCH} w-6 h-6 rounded flex items-center justify-center text-sub hover:text-text hover:bg-surface-deep`}
          >
            <MoveRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* ─── Text color ─────────────────── */}
      {texts.length > 0 && (
        <PaletteRow
          label="Color"
          colors={PAINT_COLORS}
          onPick={(c) => patchAll(texts, { color: c } as Partial<WhiteboardText>)}
        />
      )}
      {stickies.length > 0 && (
        <PaletteRow
          label="Text"
          colors={PAINT_COLORS}
          onPick={(c) => patchAll(stickies, { textColor: c } as Partial<WhiteboardSticky>)}
        />
      )}

      {/* ─── Font size — tighter button rhythm. Each size compares to
          the current selected fontSize: active size gets the accent
          pill, others stay sub. Without the active indicator, the
          previous 7 plain numbers looked like decoration rather than
          a state picker. */}
      {(stickies.length > 0 || texts.length > 0) && (
        <div className="flex items-center gap-0.5 shrink-0" role="group" aria-label="Font size">
          {FONT_SIZES.map((s) => {
            const activeSticky =
              stickies.length > 0 && stickies.every((o) => (o.fontSize ?? 16) === s);
            const activeText = texts.length > 0 && texts.every((o) => o.fontSize === s);
            const active = activeSticky || activeText;
            return (
              <button
                key={s}
                type="button"
                aria-label={`Font size ${s}`}
                aria-pressed={active}
                title={`${s}px`}
                onClick={() => {
                  if (stickies.length > 0)
                    patchAll(stickies, { fontSize: s } as Partial<WhiteboardSticky>);
                  if (texts.length > 0) patchAll(texts, { fontSize: s } as Partial<WhiteboardText>);
                }}
                className={`${TOUCH} min-w-[22px] h-6 px-1 rounded text-xs font-mono transition-colors ${
                  active
                    ? "bg-accent/20 text-accent"
                    : "text-sub hover:text-text hover:bg-surface-deep"
                }`}
              >
                {s}
              </button>
            );
          })}
          <div className="w-px h-4 bg-border/70 mx-1.5" />
        </div>
      )}

      {/* ─── Font family — same active-pill treatment for consistency. */}
      {(stickies.length > 0 || texts.length > 0) && (
        <div className="flex items-center gap-0.5 shrink-0" role="group" aria-label="Font family">
          {FONT_FAMILIES.map((f) => {
            const activeSticky =
              stickies.length > 0 && stickies.every((o) => (o.fontFamily ?? undefined) === f.value);
            const activeText =
              texts.length > 0 && texts.every((o) => (o.fontFamily ?? undefined) === f.value);
            const active = activeSticky || activeText;
            return (
              <button
                key={f.label}
                type="button"
                aria-label={`Font ${f.label}`}
                aria-pressed={active}
                title={f.label}
                onClick={() => {
                  if (stickies.length > 0)
                    patchAll(stickies, { fontFamily: f.value } as Partial<WhiteboardSticky>);
                  if (texts.length > 0)
                    patchAll(texts, { fontFamily: f.value } as Partial<WhiteboardText>);
                }}
                className={`${TOUCH} h-6 px-1.5 rounded text-xs transition-colors ${
                  active
                    ? "bg-accent/20 text-accent"
                    : "text-sub hover:text-text hover:bg-surface-deep"
                }`}
                style={{ fontFamily: f.value }}
              >
                {f.label}
              </button>
            );
          })}
          <div className="w-px h-4 bg-border/70 mx-1.5" />
        </div>
      )}

      {/* ─── Text bold + alignment ─────────────────── */}
      {texts.length > 0 && (
        <div className="flex items-center gap-0.5" role="group" aria-label="Text style">
          <button
            type="button"
            aria-label="Bold"
            aria-pressed={texts.every((t) => (t.fontWeight ?? 400) >= 600)}
            title="Bold"
            onClick={() => {
              // Per-text toggle so mixed bold/regular selections flip
              // each independently rather than homogenising.
              onPatch(
                texts.map((t) => ({
                  id: t.id,
                  patch: {
                    fontWeight: (t.fontWeight ?? 400) >= 600 ? 400 : 700,
                  } as Partial<WhiteboardObject>,
                }))
              );
            }}
            className={`${TOUCH} w-6 h-6 rounded flex items-center justify-center shrink-0 text-sub hover:text-text hover:bg-surface-deep transition-colors`}
          >
            <Bold className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Align left"
            aria-pressed={texts.every((t) => (t.align ?? "left") === "left")}
            title="Align left"
            onClick={() => patchAll(texts, { align: "left" } as Partial<WhiteboardText>)}
            className={`${TOUCH} w-6 h-6 rounded flex items-center justify-center shrink-0 text-sub hover:text-text hover:bg-surface-deep transition-colors`}
          >
            <AlignLeft className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Align center"
            aria-pressed={texts.every((t) => (t.align ?? "left") === "center")}
            title="Align center"
            onClick={() => patchAll(texts, { align: "center" } as Partial<WhiteboardText>)}
            className={`${TOUCH} w-6 h-6 rounded flex items-center justify-center shrink-0 text-sub hover:text-text hover:bg-surface-deep transition-colors`}
          >
            <AlignCenter className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Align right"
            aria-pressed={texts.every((t) => (t.align ?? "left") === "right")}
            title="Align right"
            onClick={() => patchAll(texts, { align: "right" } as Partial<WhiteboardText>)}
            className={`${TOUCH} w-6 h-6 rounded flex items-center justify-center shrink-0 text-sub hover:text-text hover:bg-surface-deep transition-colors`}
          >
            <AlignRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* ─── Frame fill ─────────────────── */}
      {frames.length > 0 && allOfType("frame") && (
        <PaletteRow
          label="Background"
          colors={[...PAINT_COLORS, "transparent"]}
          onPick={(c) =>
            patchAll(frames, {
              fill: c === "transparent" ? undefined : `${c}33`,
            } as Partial<WhiteboardFrame>)
          }
        />
      )}

      {/* ─── Card accent colour + edit-details pill (Phase 26) ──── */}
      {cards.length > 0 && (
        <PaletteRow
          label="Accent"
          colors={PAINT_COLORS}
          onPick={(c) => patchAll(cards, { color: c } as Partial<WhiteboardCard>)}
        />
      )}
      {cards.length === 1 && onOpenCardDetail && (
        <button
          type="button"
          onClick={() => onOpenCardDetail(cards[0].id)}
          title="Open full card details (Cmd+E)"
          className={`${TOUCH} text-xs uppercase font-mono px-2 py-1 rounded border border-accent/40 text-accent hover:bg-accent/10 transition-colors`}
        >
          Details
        </button>
      )}

      {/* ─── Timer presets (Phase 25) ─────────────────── */}
      {timers.length > 0 && (
        <div className="flex items-center gap-0.5" role="group" aria-label="Timer duration">
          {[60, 180, 300, 600, 1200].map((sec) => (
            <button
              key={sec}
              type="button"
              aria-label={`Set ${sec} seconds`}
              title={`${Math.round(sec / 60)} min`}
              onClick={() =>
                patchAll(timers, {
                  durationSec: sec,
                  remainingSec: sec,
                  running: false,
                  startedAt: undefined,
                } as Partial<WhiteboardTimer>)
              }
              className={`${TOUCH} px-1.5 py-1 rounded text-xs font-mono text-sub hover:text-text hover:bg-surface-deep transition-colors`}
            >
              {Math.round(sec / 60)}m
            </button>
          ))}
          <div className="w-px h-4 bg-border/70 mx-1.5" />
        </div>
      )}

      {/* ─── Voting reveal toggle + option presets (Phase 27) ──── */}
      {votings.length > 0 && (
        <div className="flex items-center gap-0.5" role="group" aria-label="Voting options">
          <button
            type="button"
            aria-label="Fibonacci scale"
            title="Fibonacci: 1, 2, 3, 5, 8, 13, ?, ☕"
            onClick={() =>
              patchAll(votings, {
                options: ["1", "2", "3", "5", "8", "13", "?", "☕"],
                votes: {},
                revealed: false,
              } as Partial<WhiteboardVoting>)
            }
            className={`${TOUCH} px-1.5 py-1 rounded text-xs font-mono text-sub hover:text-text hover:bg-surface-deep transition-colors`}
          >
            Fib
          </button>
          <button
            type="button"
            aria-label="T-shirt sizes"
            title="T-shirt: XS, S, M, L, XL"
            onClick={() =>
              patchAll(votings, {
                options: ["XS", "S", "M", "L", "XL"],
                votes: {},
                revealed: false,
              } as Partial<WhiteboardVoting>)
            }
            className={`${TOUCH} px-1.5 py-1 rounded text-xs font-mono text-sub hover:text-text hover:bg-surface-deep transition-colors`}
          >
            T-shirt
          </button>
          <button
            type="button"
            aria-label="Dot vote"
            title="Dot vote: +1, +2, +3"
            onClick={() =>
              patchAll(votings, {
                options: ["+1", "+2", "+3"],
                votes: {},
                revealed: false,
              } as Partial<WhiteboardVoting>)
            }
            className={`${TOUCH} px-1.5 py-1 rounded text-xs font-mono text-sub hover:text-text hover:bg-surface-deep transition-colors`}
          >
            Dots
          </button>
          <div className="w-px h-4 bg-border/70 mx-1.5" />
        </div>
      )}

      {/* ─── Kanban column count presets (Phase 26) ─────────── */}
      {kanbans.length > 0 && (
        <div className="flex items-center gap-0.5" role="group" aria-label="Kanban columns">
          <button
            type="button"
            aria-label="3 columns"
            title="To do / In progress / Done"
            onClick={() =>
              patchAll(kanbans, {
                columns: ["todo", "in_progress", "done"],
                columnLabels: ["To do", "In progress", "Done"],
              } as Partial<WhiteboardKanbanFrame>)
            }
            className={`${TOUCH} px-1.5 py-1 rounded text-xs font-mono text-sub hover:text-text hover:bg-surface-deep transition-colors`}
          >
            3
          </button>
          <button
            type="button"
            aria-label="4 columns"
            title="Backlog / To do / In progress / Done"
            onClick={() =>
              patchAll(kanbans, {
                columns: ["backlog", "todo", "in_progress", "done"],
                columnLabels: ["Backlog", "To do", "In progress", "Done"],
              } as Partial<WhiteboardKanbanFrame>)
            }
            className={`${TOUCH} px-1.5 py-1 rounded text-xs font-mono text-sub hover:text-text hover:bg-surface-deep transition-colors`}
          >
            4
          </button>
          <button
            type="button"
            aria-label="5 columns"
            title="Backlog / To do / In progress / Review / Done"
            onClick={() =>
              patchAll(kanbans, {
                columns: ["backlog", "todo", "in_progress", "review", "done"],
                columnLabels: ["Backlog", "To do", "In progress", "Review", "Done"],
              } as Partial<WhiteboardKanbanFrame>)
            }
            className={`${TOUCH} px-1.5 py-1 rounded text-xs font-mono text-sub hover:text-text hover:bg-surface-deep transition-colors`}
          >
            5
          </button>
          <div className="w-px h-4 bg-border/70 mx-1.5" />
        </div>
      )}
      {/* Embed has no styling — keep panel empty for embed-only selections. */}
      {types.size === 1 && types.has("embed") && (
        <span className="text-xs text-sub italic px-2">
          <ArrowRightCircle className="w-3 h-3 inline-block mr-1" />
          embed (no style)
        </span>
      )}

      {/* ─── Tags (Phase 26) — common to all object types ────────────
       * Tags are read across the union of selected objects' tags. When
       * a single object is selected we show its tags; when multiple
       * objects with mixed tag sets are selected, we still show the
       * full union and each add/remove fans out across all of them.
       * The same tag namespace is shared with Story.tags / Risk.tags
       * so a sticky tagged "blocker" surfaces in the same filter. */}
      {selection.length > 0 && !types.has("embed") && (
        <TagsEditor selection={selection} onPatch={onPatch} />
      )}

      {onPickRandomSticky && (
        <button
          type="button"
          onClick={onPickRandomSticky}
          aria-label="Pick a random sticky"
          title="Pick a random sticky"
          className="w-7 h-7 pointer-coarse:w-11 pointer-coarse:h-11 shrink-0 rounded flex items-center justify-center text-sub hover:text-text hover:bg-surface-deep transition-colors"
        >
          <Dices className="w-4 h-4" aria-hidden="true" />
        </button>
      )}

      {/* ─── Object actions (touch only) ─────────────────────────────
       * A phone can't press Delete or Cmd+D, so coarse pointers get both
       * as buttons. Pinned to the bar's right edge (sticky) so they stay
       * in view when a busy selection makes the row scroll sideways. */}
      {objectActions && (
        <div
          role="group"
          aria-label="Object actions"
          className="sticky right-0 hidden shrink-0 items-center gap-0.5 bg-surface pointer-coarse:flex"
        >
          <div className="w-px h-5 bg-border mx-1" />
          <button
            type="button"
            onClick={objectActions.duplicate}
            aria-label="Duplicate selection"
            title="Duplicate (Cmd+D)"
            className="w-11 h-11 rounded flex items-center justify-center text-sub hover:text-text hover:bg-surface-deep transition-colors"
          >
            <CopyPlus className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={objectActions.deleteSelected}
            aria-label="Delete selection"
            title="Delete (Del)"
            className="w-11 h-11 rounded flex items-center justify-center text-danger hover:bg-danger/10 transition-colors"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

/** Inline tag chip editor. Shows union of selected objects' tags as
 * removable chips, plus an inline input for adding a new tag.
 *
 * Add behaviour: appends to every selected object's tags array
 * (deduped). Remove behaviour: strips the tag from every object that
 * has it. */
function TagsEditor({
  selection,
  onPatch,
}: {
  selection: readonly WhiteboardObject[];
  onPatch: (updates: { id: string; patch: Partial<WhiteboardObject> }[]) => void;
}) {
  const [input, setInput] = useState("");
  const [open, setOpen] = useState(false);
  const [capWarning, setCapWarning] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // Union of all tags currently on the selection — sorted for stable
  // chip order regardless of selection order. Memoised so we don't
  // rebuild the Set on every parent re-render.
  const tags = useMemo(() => {
    const set = new Set<string>();
    for (const o of selection) for (const t of o.tags ?? []) set.add(t);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [selection]);

  // Close dropdown on outside click. setTimeout defers binding so the
  // same click that opened the dropdown doesn't immediately close it.
  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const h = setTimeout(() => document.addEventListener("click", onDocClick), 0);
    return () => {
      clearTimeout(h);
      document.removeEventListener("click", onDocClick);
    };
  }, [open]);

  // Manual focus on initial open — replaces autoFocus so the input
  // doesn't steal focus on every re-render while typing.
  useEffect(() => {
    if (open && inputRef.current) inputRef.current.focus();
  }, [open]);

  // Auto-clear cap warning after 3 s.
  useEffect(() => {
    if (!capWarning) return;
    const h = setTimeout(() => setCapWarning(false), 3000);
    return () => clearTimeout(h);
  }, [capWarning]);

  const addTag = (raw: string) => {
    // Strip zero-width / invisible chars before normalisation so users
    // can't bypass dedupe by pasting "blocker​" as a "new" tag. Covers
    // ZWSP, ZWNJ, ZWJ, Word Joiner (U+2060), ZWNBSP/BOM, soft hyphen,
    // and emoji Variation Selector-16 (U+FE0F).
    const t = raw
      .trim()
      .toLowerCase()
      .replace(/[​-‍⁠﻿­️]/g, "")
      .slice(0, 24);
    if (!t) return;
    const updates: { id: string; patch: Partial<WhiteboardObject> }[] = [];
    let anyAtCap = false;
    for (const o of selection) {
      const existing = o.tags ?? [];
      if (existing.includes(t)) continue;
      // Cap at 8 tags per object — keeps chip overflow predictable.
      if (existing.length >= 8) {
        anyAtCap = true;
        continue;
      }
      updates.push({ id: o.id, patch: { tags: [...existing, t] } });
    }
    if (updates.length > 0) {
      onPatch(updates);
      setCapWarning(false);
    } else if (anyAtCap) {
      // Nothing got added AND at least one object was at the cap —
      // surface a visible notice so users don't think the add silently
      // succeeded.
      setCapWarning(true);
    }
    setInput("");
  };

  const removeTag = (t: string) => {
    const updates: { id: string; patch: Partial<WhiteboardObject> }[] = [];
    for (const o of selection) {
      if (!o.tags?.includes(t)) continue;
      updates.push({ id: o.id, patch: { tags: o.tags.filter((x) => x !== t) } });
    }
    if (updates.length > 0) onPatch(updates);
  };

  return (
    <div ref={containerRef} className="flex items-center gap-1 relative">
      <div className="w-px h-5 bg-border mx-1" />
      <button
        ref={triggerRef}
        type="button"
        aria-label="Tags"
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Tags"
        onClick={() => setOpen((v) => !v)}
        className={`${TOUCH} w-7 h-7 rounded flex items-center justify-center transition-colors ${
          tags.length > 0 || open
            ? "text-accent bg-accent/10"
            : "text-sub hover:text-text hover:bg-surface-deep"
        }`}
      >
        <Tag className="w-3.5 h-3.5" aria-hidden="true" />
        {tags.length > 0 && <span className="text-xs font-mono ml-0.5">{tags.length}</span>}
      </button>
      {open && (
        // Click isolation keeps the popover open; Esc from any control in
        // it closes and returns focus to the Tags button (WCAG 2.4.3).
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
        <div
          role="dialog"
          aria-label="Tags"
          className={`absolute top-full right-0 mt-1 bg-surface border border-border rounded-lg shadow-lg p-2 w-[min(17.5rem,calc(100vw-1.5rem))] ${BOARD_Z.tagsPopover}`}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            // Keep the board's Esc (clear selection) from also firing —
            // it would unmount this panel and drop focus to <body>.
            // preventDefault marks it handled for the panels' document
            // listeners (Find, the comment drawer), which stopPropagation
            // can't reach: the app's React root is document itself.
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
            triggerRef.current?.focus();
          }}
        >
          {tags.length > 0 ? (
            <div className="flex flex-wrap gap-1 mb-2">
              {tags.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center gap-1 bg-accent/15 text-accent border border-accent/30 rounded-full px-2 py-0.5 text-xs font-mono"
                >
                  {t}
                  <button
                    type="button"
                    aria-label={`Remove tag ${t}`}
                    onClick={() => removeTag(t)}
                    className="min-touch-coarse -m-1 p-1 text-accent hover:text-accent"
                  >
                    <X className="w-2.5 h-2.5" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-sub italic mb-2">No tags yet.</p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addTag(input);
            }}
            className="flex items-center gap-1"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                // Comma also commits — Miro / Linear convention.
                if (e.key === ",") {
                  e.preventDefault();
                  addTag(input);
                }
              }}
              maxLength={24}
              placeholder="Add tag…"
              aria-label="Add tag"
              className="flex-1 bg-surface-deep border border-border rounded px-2 py-1 text-xs text-text focus:outline-none focus:border-accent"
            />
            <button
              type="submit"
              disabled={!input.trim()}
              className={`${TOUCH} text-xs uppercase font-mono text-sub hover:text-accent px-2 py-1 disabled:opacity-30`}
            >
              Add
            </button>
            {capWarning && (
              <span role="status" className="text-xs font-mono text-warning ml-1">
                ⚠ Some objects at 8-tag limit
              </span>
            )}
          </form>
        </div>
      )}
    </div>
  );
}

/** Compact swatch row reused for fill / stroke / text-color pickers.
 *
 * Sleek redesign: dropped the inline "FILL"/"STROKE"/"TEXT" labels —
 * they were taking horizontal space and the colour clusters speak for
 * themselves with tooltip-aware swatches. The aria-label on the wrapper
 * still announces the role for screen readers, and each swatch's
 * title/aria carries the colour value. */
function PaletteRow({
  label,
  colors,
  onPick,
}: {
  label: string;
  colors: readonly string[];
  onPick: (c: string) => void;
}) {
  return (
    <div className="flex items-center gap-0.5" role="group" aria-label={label} title={label}>
      {colors.map((c) => (
        <Swatch
          key={c}
          label={`${label} ${c}`}
          title={`${label}: ${c}`}
          background={
            c === "transparent"
              ? "repeating-conic-gradient(#374151 0% 25%, transparent 0% 50%) 50% / 6px 6px"
              : c
          }
          onClick={() => onPick(c)}
        />
      ))}
      <div className="w-px h-4 bg-border/70 mx-1.5" />
    </div>
  );
}

/**
 * One colour swatch. The visible dot is 14 px with a mouse (full
 * circles, a hover ring instead of scale so neighbours don't jitter);
 * on touch the button grows to a 44 px target around a 20 px dot, so a
 * fingertip doesn't land on the next colour 2 px away. The bar scrolls
 * sideways, so it can take the extra width.
 */
function Swatch({
  label,
  title,
  background,
  onClick,
}: {
  label: string;
  title: string;
  background: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={title}
      onClick={onClick}
      // Named group: a plain `group` would also light up from any
      // ancestor `.group` being hovered.
      className="group/swatch flex shrink-0 items-center justify-center rounded-full pointer-coarse:h-11 pointer-coarse:w-11"
    >
      <span
        aria-hidden="true"
        className="block w-3.5 h-3.5 rounded-full border border-black/20 transition-shadow group-hover/swatch:ring-2 group-hover/swatch:ring-accent/50 pointer-coarse:w-5 pointer-coarse:h-5"
        style={{ background }}
      />
    </button>
  );
}

export const PropertyPanel = memo(PropertyPanelImpl);
