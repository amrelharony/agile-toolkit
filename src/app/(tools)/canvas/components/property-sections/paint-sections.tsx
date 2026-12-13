"use client";

/**
 * Colour, stroke and line controls: shape fill, the stroke colour of
 * shapes, lines, connectors and pen strokes (one row for all of them),
 * stroke width, dashed, connector routing and arrowheads, and frame fill.
 * Which of them a selection gets is the registry's call (index.tsx); each
 * draws only its controls, never a divider.
 */

import { CornerDownRight, Minus, MoveLeft, MoveRight, Slash, Spline } from "lucide-react";
import type {
  WhiteboardObject,
  WhiteboardShape,
  WhiteboardFrame,
  WhiteboardConnector,
  ConnectorRouting,
} from "@/lib/stores/workspace-types";
import {
  PAINT_COLORS,
  STROKE_WIDTHS,
  PaletteRow,
  patchAll,
  sharedValue,
  type SectionProps,
} from "./shared";
import { Segmented, ToggleButton, useBarLayout, type SegmentedOption } from "./primitives";

/** The selected objects with a stroke: shapes, lines, connectors and pen strokes. */
function stroked(sel: SectionProps["sel"]) {
  return [...sel.shapes, ...sel.lines, ...sel.connectors, ...sel.freehands];
}

/** Shape fill. */
export function ShapeFillSection({ sel, onPatch }: SectionProps) {
  const { shapes } = sel;
  return (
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
  );
}

/**
 * Stroke colour for shapes, lines, arrows, connectors and pen strokes: one
 * row for a mixed selection (it showed one per kind), one undo step.
 */
export function StrokeColorSection({ sel, onPatch }: SectionProps) {
  const targets = stroked(sel);
  return (
    <PaletteRow
      label="Stroke"
      colors={PAINT_COLORS}
      current={sharedValue(targets, (o) => o.stroke)}
      onPick={(c) => patchAll(onPatch, targets, { stroke: c } as Partial<WhiteboardObject>)}
    />
  );
}

/** Stroke width: the pill on the width every stroked object has. */
export function StrokeWidthSection({ sel, onPatch }: SectionProps) {
  const targets = stroked(sel);
  // A shape with no width of its own draws at 1.5.
  const shapeIds = new Set(sel.shapes.map((o) => o.id));
  const current = sharedValue(targets, (o) =>
    String(shapeIds.has(o.id) ? (o.strokeWidth ?? 1.5) : o.strokeWidth)
  );
  return (
    <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label="Stroke width">
      {STROKE_WIDTHS.map((w) => (
        <ToggleButton
          key={w}
          label={`Stroke width ${w}`}
          title={`${w}px`}
          pressed={current === String(w)}
          onClick={() =>
            patchAll(onPatch, targets, { strokeWidth: w } as Partial<WhiteboardObject>)
          }
        >
          <div style={{ width: 14, height: w, background: "currentColor", borderRadius: w / 2 }} />
        </ToggleButton>
      ))}
    </div>
  );
}

/** Dashed: pressed when every dashable object in the selection is. */
export function DashedToggle({ sel, onPatch }: SectionProps) {
  const { lines, connectors, shapes } = sel;
  const targets = [...lines, ...connectors, ...shapes];
  const allDashed = targets.length > 0 && targets.every((o) => o.dashed);
  return (
    <ToggleButton
      label="Toggle dashed stroke"
      title="Dashed"
      pressed={allDashed}
      onClick={() =>
        // Per-object toggle so mixed selections preserve individual
        // dashed state rather than being homogenised to the first
        // object's inverse.
        onPatch(
          targets.map((o) => ({
            id: o.id,
            patch: { dashed: !o.dashed } as Partial<WhiteboardObject>,
          }))
        )
      }
    >
      <Minus className="w-4 h-4" style={{ strokeDasharray: "3 2" }} aria-hidden="true" />
    </ToggleButton>
  );
}

const ROUTING_OPTIONS: readonly SegmentedOption<ConnectorRouting>[] = [
  {
    value: "straight",
    name: "Straight",
    label: <Slash className="h-3.5 w-3.5" aria-hidden="true" />,
  },
  {
    value: "orthogonal",
    name: "Elbow",
    title: "Elbow: right angles",
    label: <CornerDownRight className="h-3.5 w-3.5" aria-hidden="true" />,
  },
  {
    value: "curved",
    name: "Curved",
    label: <Spline className="h-3.5 w-3.5" aria-hidden="true" />,
  },
];

/** Connector routing (one of three, as icons) and arrowheads. */
export function ConnectorSection({ sel, onPatch }: SectionProps) {
  const { connectors } = sel;
  const sheet = useBarLayout() === "sheet";
  const routing = sharedValue(connectors, (c) => c.routing) as ConnectorRouting | null;
  return (
    <div
      className={sheet ? "flex flex-wrap items-center gap-1" : "flex shrink-0 items-center gap-0.5"}
      role="group"
      aria-label="Connector options"
    >
      <Segmented
        label="Routing"
        options={ROUTING_OPTIONS}
        value={routing}
        onChange={(r) =>
          patchAll(onPatch, connectors, { routing: r } as Partial<WhiteboardConnector>)
        }
      />
      <ToggleButton
        label="Arrow at start"
        title="Arrow start"
        pressed={connectors.every((c) => !!c.arrowStart)}
        onClick={() =>
          // Per-object toggle: each connector flips its OWN arrowStart so
          // a mixed selection toggles each independently, rather than all
          // taking the first one's inverse.
          onPatch(
            connectors.map((c) => ({
              id: c.id,
              patch: { arrowStart: !c.arrowStart } as Partial<WhiteboardObject>,
            }))
          )
        }
      >
        <MoveLeft className="w-3.5 h-3.5" aria-hidden="true" />
      </ToggleButton>
      <ToggleButton
        label="Arrow at end"
        title="Arrow end"
        pressed={connectors.every((c) => !!c.arrowEnd)}
        onClick={() =>
          onPatch(
            connectors.map((c) => ({
              id: c.id,
              patch: { arrowEnd: !c.arrowEnd } as Partial<WhiteboardObject>,
            }))
          )
        }
      >
        <MoveRight className="w-3.5 h-3.5" aria-hidden="true" />
      </ToggleButton>
    </div>
  );
}

/** Frame fill — only when every selected object is a frame. */
export function FrameFillSection({ sel, onPatch }: SectionProps) {
  const { frames } = sel;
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
