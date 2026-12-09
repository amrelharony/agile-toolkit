"use client";

/**
 * Colour, stroke and line controls: sticky colour, shape fill and
 * stroke, the stroke colour of lines / connectors / pen strokes, stroke
 * width, dashed, connector routing and arrowheads, and frame fill. Each
 * renders nothing when the selection has nothing it edits.
 */

import { Minus, MoveRight, MoveLeft } from "lucide-react";
import type {
  WhiteboardObject,
  WhiteboardSticky,
  WhiteboardShape,
  WhiteboardLine,
  WhiteboardConnector,
  WhiteboardFreehand,
  WhiteboardFrame,
  ConnectorRouting,
} from "@/lib/stores/workspace-types";
import {
  PAINT_COLORS,
  STICKY_COLORS,
  STROKE_WIDTHS,
  TOUCH,
  PaletteRow,
  SectionDivider,
  Swatch,
  colorName,
  patchAll,
  sharedValue,
  type SectionProps,
} from "./shared";

/** Sticky colour (palette swatches). */
export function StickyColorSection({ sel, onPatch }: SectionProps) {
  const { stickies } = sel;
  if (stickies.length === 0) return null;
  const current = sharedValue(stickies, (o) => o.color)?.toLowerCase() ?? null;
  return (
    <div className="flex items-center gap-0.5 shrink-0" role="group" aria-label="Sticky color">
      {STICKY_COLORS.map((c) => (
        <Swatch
          key={c}
          label={`Sticky color ${colorName(c)}`}
          title={`Sticky color: ${colorName(c)}`}
          color={c}
          pressed={current === c}
          onClick={() => patchAll(onPatch, stickies, { color: c } as Partial<WhiteboardSticky>)}
        />
      ))}
      <SectionDivider />
    </div>
  );
}

/** Shape fill + stroke. */
export function ShapePaintSection({ sel, onPatch }: SectionProps) {
  const { shapes } = sel;
  if (shapes.length === 0) return null;
  return (
    <>
      <PaletteRow
        label="Fill"
        colors={[...PAINT_COLORS, "transparent"]}
        current={sharedValue(shapes, (o) => o.fill ?? "transparent")}
        onPick={(c) =>
          patchAll(onPatch, shapes, {
            fill: c === "transparent" ? undefined : c,
          } as Partial<WhiteboardShape>)
        }
      />
      <PaletteRow
        label="Stroke"
        colors={PAINT_COLORS}
        current={sharedValue(shapes, (o) => o.stroke)}
        onPick={(c) => patchAll(onPatch, shapes, { stroke: c } as Partial<WhiteboardShape>)}
      />
    </>
  );
}

/** Stroke colour for lines, arrows, connectors and pen strokes. */
export function StrokeColorSection({ sel, onPatch }: SectionProps) {
  const { lines, connectors, freehands } = sel;
  if (lines.length === 0 && connectors.length === 0 && freehands.length === 0) return null;
  return (
    <PaletteRow
      label="Stroke"
      colors={PAINT_COLORS}
      current={sharedValue<WhiteboardLine | WhiteboardConnector | WhiteboardFreehand>(
        [...lines, ...connectors, ...freehands],
        (o) => o.stroke
      )}
      onPick={(c) => {
        if (lines.length > 0) patchAll(onPatch, lines, { stroke: c } as Partial<WhiteboardLine>);
        if (connectors.length > 0)
          patchAll(onPatch, connectors, { stroke: c } as Partial<WhiteboardConnector>);
        if (freehands.length > 0)
          patchAll(onPatch, freehands, { stroke: c } as Partial<WhiteboardFreehand>);
      }}
    />
  );
}

/** Stroke width — active pill on the currently-selected width (when
 * uniform across the selection). */
export function StrokeWidthSection({ sel, onPatch }: SectionProps) {
  const { shapes, lines, connectors, freehands } = sel;
  if (
    shapes.length === 0 &&
    lines.length === 0 &&
    connectors.length === 0 &&
    freehands.length === 0
  ) {
    return null;
  }
  return (
    <div className="flex items-center gap-0.5 shrink-0" role="group" aria-label="Stroke width">
      {STROKE_WIDTHS.map((w) => {
        const activeShape = shapes.length > 0 && shapes.every((o) => (o.strokeWidth ?? 1.5) === w);
        const activeLine = lines.length > 0 && lines.every((o) => o.strokeWidth === w);
        const activeConn = connectors.length > 0 && connectors.every((o) => o.strokeWidth === w);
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
                patchAll(onPatch, shapes, { strokeWidth: w } as Partial<WhiteboardShape>);
              if (lines.length > 0)
                patchAll(onPatch, lines, { strokeWidth: w } as Partial<WhiteboardLine>);
              if (connectors.length > 0)
                patchAll(onPatch, connectors, { strokeWidth: w } as Partial<WhiteboardConnector>);
              if (freehands.length > 0)
                patchAll(onPatch, freehands, { strokeWidth: w } as Partial<WhiteboardFreehand>);
            }}
            className={`${TOUCH} w-6 h-6 rounded flex items-center justify-center transition-colors ${
              active ? "bg-accent/20 text-accent" : "text-sub hover:text-text hover:bg-surface-deep"
            }`}
          >
            <div
              style={{ width: 14, height: w, background: "currentColor", borderRadius: w / 2 }}
            />
          </button>
        );
      })}
      <SectionDivider />
    </div>
  );
}

/** Dashed toggle — also gets the active pill so the user sees whether
 * their current selection IS dashed. */
export function DashedToggle({ sel, onPatch }: SectionProps) {
  const { lines, connectors, shapes } = sel;
  if (lines.length === 0 && connectors.length === 0 && shapes.length === 0) return null;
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
        allDashed ? "bg-accent/20 text-accent" : "text-sub hover:text-text hover:bg-surface-deep"
      }`}
    >
      <Minus className="w-4 h-4" style={{ strokeDasharray: "3 2" }} aria-hidden="true" />
    </button>
  );
}

/** Connector routing + arrowheads. */
export function ConnectorSection({ sel, onPatch }: SectionProps) {
  const { connectors } = sel;
  if (connectors.length === 0) return null;
  return (
    <div className="flex items-center gap-0.5" role="group" aria-label="Connector options">
      <SectionDivider />
      {(["straight", "orthogonal", "curved"] as ConnectorRouting[]).map((r) => (
        <button
          key={r}
          type="button"
          aria-label={`Routing ${r}`}
          aria-pressed={connectors.every((c) => c.routing === r)}
          title={r}
          onClick={() =>
            patchAll(onPatch, connectors, { routing: r } as Partial<WhiteboardConnector>)
          }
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
  );
}

/** Frame fill — only when every selected object is a frame. */
export function FrameFillSection({ sel, onPatch }: SectionProps) {
  const { frames, types } = sel;
  if (frames.length === 0 || !(types.size === 1 && types.has("frame"))) return null;
  return (
    <PaletteRow
      label="Background"
      colors={[...PAINT_COLORS, "transparent"]}
      // Stored as the colour at 20% (`${c}33`).
      current={sharedValue(frames, (o) => (o.fill ? o.fill.slice(0, 7) : "transparent"))}
      onPick={(c) =>
        patchAll(onPatch, frames, {
          fill: c === "transparent" ? undefined : `${c}33`,
        } as Partial<WhiteboardFrame>)
      }
    />
  );
}
