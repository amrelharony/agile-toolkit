"use client";

import React, { memo } from "react";
import type { Vec2 } from "@/lib/geometry/bbox";
import type { ClockChange } from "../lib/widget-use";
import type {
  WhiteboardObject,
  WhiteboardTimer,
  WhiteboardVoting,
  WhiteboardCard,
} from "@/lib/stores/workspace-types";
import { TimerObject } from "./objects/timer-object";
import { VotingObject } from "./objects/voting-object";
import { CardObject } from "./objects/card-object";
import { TableObject } from "./objects/table-object";
import type {
  WhiteboardTable,
  WhiteboardMindMapNode,
  WhiteboardDiagramShape,
} from "@/lib/stores/workspace-types";
import { MindMapNode } from "./objects/mind-map-node";
import { DiagramShape } from "./objects/diagram-shape";
import { StickyObject } from "./objects/sticky-object";
import { ShapeObject } from "./objects/shape-object";
import { TextObject } from "./objects/text-object";
import { FrameObject } from "./objects/frame-object";
import { LineObject } from "./objects/line-object";
import { FreehandObject } from "./objects/freehand-object";
import { ImageObject } from "./objects/image-object";
import { EmbedObject } from "./objects/embed-object";
import { KanbanObject } from "./objects/kanban-object";

/**
 * Render a rich-text content string for read-only display. Sanitizes
 * defensively — even if the local editor produced clean HTML, peer
 * patches over realtime might carry unsanitized strings, and this is
 * the only barrier between them and `dangerouslySetInnerHTML`.
 *
 * Returns an empty fragment when the HTML is effectively empty so
 * the caller can fall back to placeholder text.
 */
interface ObjectRendererProps {
  object: WhiteboardObject;
  selected: boolean;
  /** True when this object is currently being inline-edited (textarea
   * overlays the static content). Only stickies, text, and shapes with
   * inner content respond to this flag. */
  editing?: boolean;
  onPointerDown?: (e: React.PointerEvent, id: string) => void;
  /** Called on double-click — viewport handles deciding which types are
   * editable and sets editingObjectId in the canvas store. `world` is the
   * board point it was on, when that says what to edit (a kanban's column). */
  onDoubleClick?: (id: string, world?: Vec2) => void;
  /** Commit the new text. Called on textarea blur, on Enter (without
   * Shift), or on Esc (treated as commit; users expect their typing to
   * stick rather than disappear on accidental Esc). */
  onCommitEdit?: (id: string, text: string) => void;
  /** Stateful object mutators (timer / voting / card) — version-bumps
   * + persists via the canvas's diff-sync upstream. */
  onMutate?: (id: string, patch: Partial<WhiteboardObject>) => void;
  /** A widget's own buttons (a timer's clock, a vote's ballots): the
   * board's onObjectUse, which a locked one still takes (lib/widget-use);
   * `change` says whether a clock's change is an undo step. Falls back to
   * onMutate. */
  onUse?: (id: string, patch: Partial<WhiteboardObject>, change?: ClockChange) => void;
  /** A plain kanban column's "+ Add card". */
  onAddCard?: (kanbanId: string, col: number) => void;
  /** Current user id — passed to voting widget so it knows which
   * vote belongs to "me". */
  selfId?: string;
  /** A viewer's board, where nothing changes (onMutate is still passed,
   * and does nothing): a table opens no cell editor, draws no edit
   * buttons, and scrolls its rows under a finger once selected. */
  readOnly?: boolean;
  /** Mind-map structural action from inside the node editor. Only
   * wired for `mindMapNode` objects; other types ignore. */
  onMindMapStructural?: (
    id: string,
    action: "child" | "sibling" | "promote",
    committedText: string
  ) => void;
  /** Whether this mind-map node has at least one child, which decides
   * whether the collapse/expand toggle renders. Precomputed upstream
   * (CanvasWorldLayer) so ObjectRenderer doesn't walk the whole object
   * list per node, and handed as a boolean, not the shared Set, so the
   * memo holds while the board around it changes. */
  hasChildren?: boolean;
  /** A topic's branch's colour, and how many topics it hides while collapsed. */
  branchColor?: string;
  foldedCount?: number;
  /** The next one from a sticky's or a shape's editor (Tab, Shift+Tab, Mod+Enter, Next). */
  onStickyNext?: (id: string, text: string, dir: "right" | "below") => boolean;
  /** Whether a sticky has no next while it's blank (a new one). */
  stickyNextNeedsText?: (id: string) => boolean;
  /** Saves a text box's measured height as its `h`, and an auto box's width as its `w` (lib/text-height, lib/text-width). Text only. */
  onTextMeasured?: (id: string, h: number, w?: number) => void;
  /**
   * Zoomed out past 25%, its text too small to read: a sticky draws its
   * colour and first line only. A boolean, so a zoom draws a note again
   * only as it crosses (canvas-world-layer, lib/sticky-font).
   */
  lowDetail?: boolean;
  /**
   * How many things a frame holds, for its tab ("Glad · 7"), and whether
   * a drag is taking objects into it (its highlight). Frames only, worked
   * out upstream (canvas-world-layer, lib/frame-membership) and handed as
   * a number and a boolean, so the memo holds.
   */
  childCount?: number;
  dropTarget?: boolean;
  /** An Eraser's drag has crossed this pen stroke: it fades until the drag ends. */
  erasing?: boolean;
  /**
   * A dot vote on a sticky (hooks/use-dot-vote): this person's dots on it
   * while they place dots, and the count it shows while a vote covers it.
   * Numbers, worked out upstream (canvas-world-layer), so the memo holds.
   */
  dotsMine?: number;
  dotsCount?: number;
  /** A card's column's name, for its tag: a string, worked out upstream too. */
  statusLabel?: string;
}

/**
 * Stateless render of a single whiteboard object. All interactivity is
 * delegated up via `onPointerDown` — the viewport decides whether to
 * start a drag, open an editor, etc.
 *
 * The renderer is split per-type via a switch, each branch kept simple
 * so future tweaks land cleanly. Memoised so a 100-object board doesn't
 * re-render every object on every camera tick or drag frame: every prop
 * is the object itself, a primitive, or a callback that keeps its
 * identity (hooks/use-stable-callbacks). A new prop must be one of those
 * too, or test/canvas/render-isolation fails.
 */
function ObjectRendererImpl({
  object: o,
  selected,
  editing,
  onPointerDown,
  onDoubleClick,
  onCommitEdit,
  onMutate,
  onUse,
  onAddCard,
  selfId,
  readOnly = false,
  onMindMapStructural,
  hasChildren = false,
  branchColor,
  foldedCount,
  onStickyNext,
  stickyNextNeedsText,
  onTextMeasured,
  lowDetail = false,
  childCount = 0,
  dropTarget = false,
  erasing = false,
  dotsMine,
  dotsCount,
  statusLabel,
}: ObjectRendererProps) {
  const handle = (e: React.PointerEvent) => onPointerDown?.(e, o.id);
  const use = (patch: Partial<WhiteboardObject>, change?: ClockChange) =>
    onUse ? onUse(o.id, patch, change) : onMutate?.(o.id, patch);

  switch (o.type) {
    case "sticky":
      return (
        <StickyObject
          object={o}
          selected={selected}
          editing={editing}
          onPointerDown={onPointerDown}
          onDoubleClick={onDoubleClick}
          onCommitEdit={onCommitEdit}
          onStickyNext={readOnly ? undefined : onStickyNext}
          stickyNextNeedsText={stickyNextNeedsText}
          lowDetail={lowDetail}
          dotsMine={dotsMine}
          dotsCount={dotsCount}
          selfId={selfId}
        />
      );

    case "rect":
    case "ellipse":
    case "diamond":
    case "triangle":
      return (
        <ShapeObject
          object={o}
          selected={selected}
          editing={editing}
          onPointerDown={onPointerDown}
          onDoubleClick={onDoubleClick}
          onCommitEdit={onCommitEdit}
          onShapeNext={readOnly ? undefined : onStickyNext}
        />
      );

    case "text":
      return (
        <TextObject
          object={o}
          selected={selected}
          editing={editing}
          onPointerDown={onPointerDown}
          onDoubleClick={onDoubleClick}
          onCommitEdit={onCommitEdit}
          onMeasured={readOnly ? undefined : onTextMeasured}
        />
      );

    case "frame":
      return (
        <FrameObject
          object={o}
          selected={selected}
          editing={editing}
          onPointerDown={onPointerDown}
          onDoubleClick={onDoubleClick}
          onCommitEdit={onCommitEdit}
          onMutate={onMutate}
          childCount={childCount}
          dropTarget={dropTarget}
        />
      );

    case "line":
    case "arrow":
      return (
        <LineObject
          object={o}
          selected={selected}
          editing={editing}
          onPointerDown={onPointerDown}
          onDoubleClick={onDoubleClick}
          onCommitEdit={onCommitEdit}
        />
      );

    case "freehand":
      return (
        <FreehandObject
          object={o}
          selected={selected}
          onPointerDown={onPointerDown}
          erasing={erasing}
        />
      );

    case "image":
      return (
        <ImageObject
          object={o}
          selected={selected}
          cropping={editing ?? false}
          onPointerDown={onPointerDown}
          onDoubleClick={() => onDoubleClick?.(o.id)}
        />
      );

    case "embed":
      return <EmbedObject object={o} selected={selected} onPointerDown={onPointerDown} />;

    case "timer":
      return (
        <TimerObject
          object={o as WhiteboardTimer}
          selected={selected}
          editing={editing ?? false}
          onPointerDown={handle}
          onDoubleClick={() => onDoubleClick?.(o.id)}
          onCommitEdit={(text) => onCommitEdit?.(o.id, text)}
          onUse={(patch, change) => use(patch as Partial<WhiteboardObject>, change)}
        />
      );

    case "voting":
      return (
        <VotingObject
          object={o as WhiteboardVoting}
          selected={selected}
          selfId={selfId ?? "anonymous"}
          editing={editing ?? false}
          onPointerDown={handle}
          onDoubleClick={() => onDoubleClick?.(o.id)}
          onCommitEdit={(text) => onCommitEdit?.(o.id, text)}
          onUse={(patch) => use(patch as Partial<WhiteboardObject>)}
        />
      );

    case "card":
      return (
        <CardObject
          object={o as WhiteboardCard}
          statusLabel={statusLabel}
          selected={selected}
          editing={editing ?? false}
          onPointerDown={handle}
          onDoubleClick={() => onDoubleClick?.(o.id)}
          onCommitEdit={(text) => onCommitEdit?.(o.id, text)}
        />
      );

    case "table":
      return (
        <TableObject
          object={o as WhiteboardTable}
          selected={selected}
          readOnly={readOnly || !onMutate}
          editing={editing ?? false}
          // A table has no single text field, so committing "" only
          // clears the board's editing flag (the cells save via onMutate).
          onEditEnd={() => onCommitEdit?.(o.id, "")}
          onPointerDown={handle}
          onMutate={(id, patch) => onMutate?.(id, patch)}
        />
      );

    case "diagramShape":
      return (
        <DiagramShape
          object={o as WhiteboardDiagramShape}
          selected={selected}
          editing={editing ?? false}
          onPointerDown={handle}
          onDoubleClick={() => onDoubleClick?.(o.id)}
          onCommitEdit={(text) => onCommitEdit?.(o.id, text)}
          onShapeNext={
            readOnly || !onStickyNext ? undefined : (text, dir) => onStickyNext(o.id, text, dir)
          }
        />
      );

    case "mindMapNode":
      return (
        <MindMapNode
          object={o as WhiteboardMindMapNode}
          selected={selected}
          editing={editing ?? false}
          // hasChildren is precomputed upstream so we don't walk the
          // full object list per render (CanvasWorldLayer).
          hasChildren={hasChildren}
          onPointerDown={handle}
          onDoubleClick={() => onDoubleClick?.(o.id)}
          onCommitEdit={(text) => onCommitEdit?.(o.id, text)}
          branchColor={branchColor}
          foldedCount={foldedCount}
          onMutate={
            readOnly ? undefined : (patch) => onMutate?.(o.id, patch as Partial<WhiteboardObject>)
          }
          onStructuralAction={
            onMindMapStructural
              ? (action, text) => onMindMapStructural(o.id, action, text)
              : undefined
          }
        />
      );

    case "kanban":
      return (
        <KanbanObject
          object={o}
          selected={selected}
          editing={editing ?? false}
          readOnly={readOnly}
          onPointerDown={onPointerDown}
          onDoubleClick={onDoubleClick}
          onCommitEdit={onCommitEdit}
          onMutate={onMutate}
          onAddCard={onAddCard}
        />
      );

    default:
      // `connector` is rendered separately in a single SVG layer covering
      // the whole canvas — connectors reference other objects' positions,
      // so it's easier to draw them once with all positions known.
      return null;
  }
}

export const ObjectRenderer = memo(ObjectRendererImpl);
