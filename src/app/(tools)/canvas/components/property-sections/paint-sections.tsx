"use client";

/**
 * Shape, colour, stroke and line controls: which shape it is, shape fill,
 * the opacity of shapes and images, the stroke colour of
 * shapes, lines, connectors and pen strokes (one ring chip for all of
 * them, with None for shapes), a shape's text colour ("A"), stroke width,
 * dashed, connector routing and arrowheads, and frame fill. Which of them
 * a selection gets is the registry's call (index.tsx); each draws only its
 * controls, never a divider.
 */

import { useState } from "react";
import {
  Blend,
  CornerDownRight,
  Minus,
  MoveLeft,
  MoveRight,
  Shapes,
  Slash,
  Spline,
} from "lucide-react";
import {
  SHAPE_KINDS,
  opacityOf,
  shapeKindDef,
  shapeKindFields,
  shapeKindOf,
  type ShapeKindId,
} from "@/lib/whiteboard/shape-kinds";
import type {
  WhiteboardObject,
  WhiteboardShape,
  WhiteboardFrame,
  WhiteboardConnector,
  ConnectorRouting,
} from "@/lib/stores/workspace-types";
import { inkOnLight, SHAPE_STROKE_DEFAULT, SHAPE_TEXT_DEFAULT } from "@/lib/whiteboard/paper-ink";
import { useBoardPaper } from "../../hooks/use-board-paper";
import { isHighlighterStroke } from "../../lib/tool-styles";
import { ShapeIcon } from "../shape-icon";
import {
  HIGHLIGHTER_COLORS,
  HIGHLIGHTER_WIDTHS,
  PAINT_COLORS,
  inksOn,
  STROKE_WIDTHS,
  PaletteRow,
  Swatch,
  SwatchGroup,
  colorName,
  patchAll,
  sharedValue,
  type SectionProps,
} from "./shared";
import {
  BarPopover,
  ChipButton,
  Segmented,
  ToggleButton,
  useBarLayout,
  type SegmentedOption,
} from "./primitives";

/** The selected objects with a stroke: shapes, lines, connectors and pen strokes. */
function stroked(sel: SectionProps["sel"]) {
  return [...sel.shapes, ...sel.lines, ...sel.connectors, ...sel.freehands];
}

/** Every stroked object is a Highlighter's stroke: its own colours and widths show. */
function onlyHighlights(targets: readonly WhiteboardObject[]): boolean {
  return targets.length > 0 && targets.every(isHighlighterStroke);
}

/**
 * Which shape it is: a chip with the shape's own outline that opens them
 * all. Switching keeps the words, the colours, the place and every
 * connector.
 */
export function ShapeKindSection({ sel, onPatch }: SectionProps) {
  const { shapes } = sel;
  const [open, setOpen] = useState(false);
  const sheet = useBarLayout() === "sheet";
  const current = sharedValue(shapes, shapeKindOf) as ShapeKindId | null;
  const pick = (kind: ShapeKindId) => {
    patchAll(
      onPatch,
      shapes.filter((o) => shapeKindOf(o) !== kind),
      shapeKindFields(kind) as Partial<WhiteboardObject>
    );
    setOpen(false);
  };
  const tiles = (
    <div
      role="group"
      aria-label="Shape"
      className={sheet ? "flex flex-wrap gap-1" : "grid grid-cols-4 gap-1"}
    >
      {SHAPE_KINDS.map(({ id, label }) => (
        <ToggleButton
          key={id}
          label={label}
          pressed={current === id}
          onClick={() => pick(id)}
          className={sheet ? undefined : "h-9 w-9"}
        >
          <ShapeIcon kind={id} className="h-5 w-5" />
        </ToggleButton>
      ))}
    </div>
  );
  if (sheet) return tiles;
  return (
    <BarPopover
      label="Change shape"
      open={open}
      onOpenChange={setOpen}
      data-testid="shape-kind-popover"
      trigger={
        <ChipButton
          label={`Change shape: ${current === null ? "Mixed" : shapeKindDef(current).label}`}
        >
          {current === null ? (
            <Shapes className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ShapeIcon kind={current} className="h-4 w-4" />
          )}
        </ChipButton>
      }
    >
      {tiles}
    </BarPopover>
  );
}

/** The checkerboard that stands for "no colour", as the swatches draw it. */
const NO_COLOR_BG = "repeating-conic-gradient(#374151 0% 25%, transparent 0% 50%) 50% / 6px 6px";

/** Shape fill: on the bar a dot in the fill's colour that opens the swatches. */
export function ShapeFillSection({ sel, onPatch }: SectionProps) {
  const { shapes } = sel;
  const [open, setOpen] = useState(false);
  const sheet = useBarLayout() === "sheet";
  const current = sharedValue(shapes, (o) => o.fill ?? "transparent");
  const row = (
    <PaletteRow
      label="Fill"
      colors={[...PAINT_COLORS, "transparent"]}
      current={current}
      onPick={(c) => {
        if (c !== current)
          patchAll(onPatch, shapes, {
            fill: c === "transparent" ? undefined : c,
          } as Partial<WhiteboardShape>);
        setOpen(false);
      }}
    />
  );
  if (sheet) return row;
  const name =
    current === null
      ? "Mixed"
      : current === "transparent" || PAINT_COLORS.includes(current.toLowerCase())
        ? colorName(current)
        : "Custom";
  return (
    <BarPopover
      label="Fill"
      open={open}
      onOpenChange={setOpen}
      data-testid="fill-popover"
      trigger={
        <ChipButton label={`Fill: ${name}`}>
          <span
            aria-hidden="true"
            data-fill-dot=""
            className="h-3.5 w-3.5 rounded-full border border-sub/60"
            style={{ background: ringBackground(shapes.map((o) => o.fill ?? "transparent")) }}
          />
        </ChipButton>
      }
    >
      {row}
    </BarPopover>
  );
}

const OPACITY_OPTIONS: readonly SegmentedOption<string>[] = [100, 75, 50, 25].map((p) => ({
  value: String(p),
  name: `${p}%`,
  label: `${p}%`,
}));

/** How see-through shapes and images are, words and all: one of four steps. */
export function OpacitySection({ sel, onPatch }: SectionProps) {
  const targets = [...sel.shapes, ...sel.images];
  const [open, setOpen] = useState(false);
  const sheet = useBarLayout() === "sheet";
  const current = sharedValue(targets, (o) => String(Math.round(opacityOf(o) * 100)));
  const steps = (
    <Segmented
      label="Opacity"
      options={OPACITY_OPTIONS}
      value={current}
      onChange={(p) =>
        patchAll(onPatch, targets, {
          opacity: p === "100" ? undefined : Number(p) / 100,
        } as Partial<WhiteboardObject>)
      }
    />
  );
  if (sheet) return steps;
  return (
    <BarPopover
      label="Opacity"
      open={open}
      onOpenChange={setOpen}
      data-testid="opacity-popover"
      trigger={
        <ChipButton
          label={`Opacity: ${current === null ? "Mixed" : `${current}%`}`}
          pressed={current !== "100"}
        >
          <Blend className="h-4 w-4" aria-hidden="true" />
        </ChipButton>
      }
    >
      {steps}
    </BarPopover>
  );
}

/** A ring's colour: the one colour, None's checkerboard, or a split for a mix. */
function ringBackground(colors: readonly string[]): string {
  const distinct = Array.from(new Set(colors.map((c) => c.toLowerCase()))).slice(0, 4);
  if (distinct.length === 1) return distinct[0] === "transparent" ? NO_COLOR_BG : distinct[0];
  const step = 100 / distinct.length;
  return `conic-gradient(${distinct.map((c, i) => `${c} ${i * step}% ${(i + 1) * step}%`).join(", ")})`;
}

/** An object's stroke as drawn: a shape with none of its own has the default grey. */
function drawnStroke(o: WhiteboardObject): string {
  const stroke = (o as { stroke?: string }).stroke;
  return stroke ?? SHAPE_STROKE_DEFAULT;
}

/**
 * Stroke colour for shapes, lines, arrows, connectors and pen strokes: one
 * control for a mixed selection, one undo step. On the bar it's a ring
 * chip in the stroke's colour that opens the swatches (nine swatches were
 * nine tab stops); in the phone's Style sheet the swatches show in place.
 * None (no outline) is a shape's only: a line, a connector or a pen
 * stroke with none would vanish.
 */
export function StrokeColorSection({ sel, onPatch }: SectionProps) {
  const targets = stroked(sel);
  const [open, setOpen] = useState(false);
  const sheet = useBarLayout() === "sheet";
  const paper = useBoardPaper();
  const onlyShapes = targets.length === sel.shapes.length;
  const colors = onlyShapes
    ? [...PAINT_COLORS, "transparent"]
    : onlyHighlights(targets)
      ? HIGHLIGHTER_COLORS
      : PAINT_COLORS;
  const current = sharedValue(targets, drawnStroke);
  const pick = (c: string) => {
    if (c !== current) patchAll(onPatch, targets, { stroke: c } as Partial<WhiteboardObject>);
    setOpen(false);
  };
  const highlights = colors === HIGHLIGHTER_COLORS;
  const row = (
    <PaletteRow label="Stroke" ink={!highlights} colors={colors} current={current} onPick={pick} />
  );
  if (sheet) return row;
  const shown = (c: string) => (paper === "light" && !highlights ? inkOnLight(c) : c);
  const name =
    current === null ? "Mixed" : (inksOn(paper, [current])[0]?.name ?? colorName(current));
  return (
    <BarPopover
      label="Stroke"
      open={open}
      onOpenChange={setOpen}
      data-testid="stroke-popover"
      trigger={
        <ChipButton label={`Stroke: ${name}`}>
          <span
            aria-hidden="true"
            data-stroke-ring=""
            className="flex h-3.5 w-3.5 items-center justify-center rounded-full"
            style={{ background: ringBackground(targets.map((o) => shown(drawnStroke(o)))) }}
          >
            {/* The hole that makes it a ring, in the bar's own colour. */}
            <span className="h-2 w-2 rounded-full bg-surface" />
          </span>
        </ChipButton>
      }
    >
      {row}
    </BarPopover>
  );
}

/**
 * The colours a shape's text can take: Auto (no colour of its own: the
 * light grey that reads on the dark board, drawn dark on a light one), then white, black and the
 * paint colours, for text on a light or bright fill.
 */
export const SHAPE_INKS = [
  "#ffffff",
  "#0b0f17",
  ...PAINT_COLORS.filter((c) => c !== SHAPE_TEXT_DEFAULT && c !== "#0b0f17"),
];

/** Auto, then the inks, then a pressed Custom swatch for any other colour. */
function ShapeInkSwatches({
  shapes,
  label,
  onPick,
}: {
  shapes: readonly WhiteboardShape[];
  label: string;
  /** A colour, or undefined for Auto. */
  onPick: (ink: string | undefined) => void;
}) {
  const current = sharedValue(shapes, (o) => o.contentColor?.toLowerCase() ?? "auto");
  const custom =
    current !== null && current !== "auto" && !SHAPE_INKS.includes(current) ? current : null;
  return (
    <SwatchGroup label={label}>
      <ToggleButton
        label={`${label} Auto`}
        title="Auto: light on a dark board, dark on a light one"
        pressed={current === "auto"}
        onClick={() => onPick(undefined)}
        className="rounded-full"
      >
        Auto
      </ToggleButton>
      {SHAPE_INKS.map((c) => (
        <Swatch
          key={c}
          label={`${label} ${colorName(c)}`}
          title={`${label}: ${colorName(c)}`}
          color={c}
          pressed={current === c}
          onClick={() => onPick(c)}
        />
      ))}
      {custom && (
        <Swatch
          label={`${label} Custom`}
          title={`Custom: ${colorName(custom)}`}
          color={custom}
          pressed
          onClick={() => onPick(custom)}
        />
      )}
    </SwatchGroup>
  );
}

/**
 * A shape's text colour: the "A" chip on the bar, drawn in the text's
 * colour on the shape's fill (a preview), or the swatches in the sheet.
 * Shape text was always light grey, unreadable on a light fill.
 */
export function ShapeInkSection({ sel, onPatch }: SectionProps) {
  const { shapes } = sel;
  const [open, setOpen] = useState(false);
  const sheet = useBarLayout() === "sheet";
  // Beside a sticky's own "A", this one says whose it is.
  const label = sel.stickies.length > 0 ? "Shape text colour" : "Text colour";
  const current = sharedValue(shapes, (o) => o.contentColor?.toLowerCase() ?? "auto");
  const pick = (ink: string | undefined) => {
    if ((ink ?? "auto") !== current)
      patchAll(onPatch, shapes, { contentColor: ink } as Partial<WhiteboardShape>);
    setOpen(false);
  };
  const swatches = <ShapeInkSwatches shapes={shapes} label={label} onPick={pick} />;
  if (sheet) return swatches;
  const name =
    current === null
      ? "Mixed"
      : current === "auto"
        ? "Auto"
        : SHAPE_INKS.includes(current)
          ? colorName(current)
          : "Custom";
  const first = shapes[0];
  return (
    <BarPopover
      label={label}
      open={open}
      onOpenChange={setOpen}
      data-testid="shape-ink-popover"
      trigger={
        <ChipButton label={`${label}: ${name}`}>
          <span
            aria-hidden="true"
            className="flex h-4 w-4 items-center justify-center rounded-sm border border-black/20 font-serif text-xs font-bold leading-none"
            style={{
              background: first?.fill ?? "transparent",
              color:
                current === null ? SHAPE_TEXT_DEFAULT : (first?.contentColor ?? SHAPE_TEXT_DEFAULT),
            }}
          >
            A
          </span>
        </ChipButton>
      }
    >
      {swatches}
    </BarPopover>
  );
}

/**
 * Stroke width: the pill on the width every stroked object has. Highlighter
 * strokes alone get the Highlighter's widths, each drawn a third as thick.
 */
export function StrokeWidthSection({ sel, onPatch }: SectionProps) {
  const targets = stroked(sel);
  const highlights = onlyHighlights(targets);
  const widths = highlights ? HIGHLIGHTER_WIDTHS : STROKE_WIDTHS;
  // A shape with no width of its own draws at 1.5.
  const shapeIds = new Set(sel.shapes.map((o) => o.id));
  const current = sharedValue(targets, (o) =>
    String(shapeIds.has(o.id) ? (o.strokeWidth ?? 1.5) : o.strokeWidth)
  );
  return (
    <Segmented
      label="Stroke width"
      options={widths.map((w) => {
        const line = highlights ? Math.round(w / 3) : w;
        return {
          value: String(w),
          name: `Stroke width ${w}`,
          title: `${w}px`,
          label: (
            <span
              style={{
                width: 14,
                height: line,
                background: "currentColor",
                borderRadius: line / 2,
              }}
            />
          ),
        };
      })}
      value={current}
      onChange={(w) =>
        patchAll(onPatch, targets, { strokeWidth: Number(w) } as Partial<WhiteboardObject>)
      }
    />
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

/** A connector's routing: one of three, as icons. */
export function ConnectorSection({ sel, onPatch }: SectionProps) {
  const { connectors } = sel;
  return (
    <Segmented
      label="Routing"
      options={ROUTING_OPTIONS}
      value={sharedValue(connectors, (c) => c.routing) as ConnectorRouting | null}
      onChange={(r) =>
        // Another route starts unbent: a bend is a place on the one it had.
        patchAll(onPatch, connectors, {
          routing: r,
          bend: undefined,
        } as Partial<WhiteboardConnector>)
      }
    />
  );
}

/**
 * An arrowhead at either end of a line or a connector. A line with one at
 * its end is an arrow: that is its type, so an older client draws it too.
 */
export function ArrowheadSection({ sel, onPatch }: SectionProps) {
  const targets = [...sel.lines, ...sel.connectors];
  const sheet = useBarLayout() === "sheet";
  const atEnd = (o: (typeof targets)[number]) =>
    o.type === "connector" ? !!o.arrowEnd : o.type === "arrow";
  // Each flips its own, so a mixed selection isn't all given the first's.
  const flip = (patchOf: (o: (typeof targets)[number]) => object) =>
    onPatch(targets.map((o) => ({ id: o.id, patch: patchOf(o) as Partial<WhiteboardObject> })));
  return (
    <div
      className={sheet ? "flex flex-wrap items-center gap-1" : "flex shrink-0 items-center gap-0.5"}
      role="group"
      aria-label="Arrowheads"
    >
      <ToggleButton
        label="Arrow at start"
        title="Arrow start"
        pressed={targets.every((o) => !!o.arrowStart)}
        onClick={() => flip((o) => ({ arrowStart: !o.arrowStart }))}
      >
        <MoveLeft className="w-3.5 h-3.5" aria-hidden="true" />
      </ToggleButton>
      <ToggleButton
        label="Arrow at end"
        title="Arrow end"
        pressed={targets.every(atEnd)}
        onClick={() =>
          flip((o) =>
            o.type === "connector"
              ? { arrowEnd: !o.arrowEnd }
              : { type: o.type === "arrow" ? "line" : "arrow" }
          )
        }
      >
        <MoveRight className="w-3.5 h-3.5" aria-hidden="true" />
      </ToggleButton>
    </div>
  );
}

/** The shapes a frame can be put in: a slide's, an older projector's, a page's. */
const FRAME_SHAPES = [
  { id: "16:9", name: "16:9 slide", ratio: 9 / 16 },
  { id: "4:3", name: "4:3 slide", ratio: 3 / 4 },
  { id: "A4", name: "A4 page", ratio: 297 / 210 },
] as const;

const frameShapeOf = (o: WhiteboardFrame) =>
  FRAME_SHAPES.find((s) => Math.abs(o.h - o.w * s.ratio) <= 1)?.id ?? "free";

/** A frame's shape: 16:9, 4:3 or an A4 page, at the width it has. */
export function FrameSizeSection({ sel, onPatch }: SectionProps) {
  const { frames } = sel;
  return (
    <Segmented
      label="Frame shape"
      options={FRAME_SHAPES.map(({ id, name }) => ({ value: id as string, name, label: id }))}
      value={sharedValue(frames, frameShapeOf)}
      onChange={(id) => {
        const shape = FRAME_SHAPES.find((s) => s.id === id);
        if (shape) onPatch(frames.map((o) => ({ id: o.id, patch: { h: o.w * shape.ratio } })));
      }}
    />
  );
}

/** Frame fill — only when every selected object is a frame. */
export function FrameFillSection({ sel, onPatch }: SectionProps) {
  const { frames } = sel;
  const [open, setOpen] = useState(false);
  const sheet = useBarLayout() === "sheet";
  // Stored as the colour at 20% (`${c}33`).
  const fillOf = (o: WhiteboardFrame) => (o.fill ? o.fill.slice(0, 7) : "transparent");
  const current = sharedValue(frames, fillOf);
  const row = (
    <PaletteRow
      label="Background"
      colors={[...PAINT_COLORS, "transparent"]}
      current={current}
      onPick={(c) => {
        patchAll(onPatch, frames, {
          fill: c === "transparent" ? undefined : `${c}33`,
        } as Partial<WhiteboardFrame>);
        setOpen(false);
      }}
    />
  );
  if (sheet) return row;
  return (
    <BarPopover
      label="Background"
      open={open}
      onOpenChange={setOpen}
      data-testid="frame-fill-popover"
      trigger={
        <ChipButton label={`Background: ${current === null ? "Mixed" : colorName(current)}`}>
          <span
            aria-hidden="true"
            className="h-3.5 w-3.5 rounded-full border border-sub/60"
            style={{ background: ringBackground(frames.map(fillOf)) }}
          />
        </ChipButton>
      }
    >
      {row}
    </BarPopover>
  );
}
