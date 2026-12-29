"use client";

import { memo, useMemo, type CSSProperties, type ReactNode } from "react";
import type { Camera, Rect, Vec2 } from "@/lib/geometry/bbox";
import type {
  WhiteboardMindMapNode,
  WhiteboardObject,
  WhiteboardSticky,
} from "@/lib/stores/workspace-types";
import { branchColors, hiddenTopics } from "@/lib/whiteboard/mind-map-layout";
import { onLightPaper } from "@/lib/whiteboard/paper-ink";
import type { StampEmoji } from "@/lib/whiteboard/stamps";
import { useBoardPaper } from "../hooks/use-board-paper";
import type { ClockChange } from "../lib/widget-use";
import { ConnectorLayer } from "./connector-layer";
import { ObjectRenderer } from "./object-renderer";
import { MindMapEdges } from "./mind-map-edges";
import { BOARD_ZOOM_VAR } from "../lib/thin-stroke-hit";
import { drawnTurn } from "../lib/turn";
import { stickyDrawnTextTooSmall } from "../lib/fit-text";
import { connectorTargetAt } from "../lib/connector-pick";
import { dropTargets, frameCounts, isHoldingFrame } from "../lib/frame-membership";
import { cardStatusLabel } from "../lib/kanban-columns";
import type { Side } from "../lib/next-shape";
import { NOTE_INK, inkMix } from "../lib/object-ink";
import type { DotVoteView } from "../hooks/use-dot-vote";
import { PEN_PX } from "./objects/drawn-parts";
import { DotVoteContext, type DotVoteKeys } from "./objects/sticky-dot-vote";
import { StampBadges } from "./stamp-badges";

// Module-scope dimmed-wrapper style for tag-filter dimming. Hoisted
// out of the render path so a 1000-object board doesn't allocate
// 1000 fresh inline-style objects per render — React's shallow
// style-diff reconciliation depends on referential stability to
// skip style writes.
const DIMMED_WRAPPER_STYLE: CSSProperties = {
  opacity: 0.25,
  transition: "opacity 120ms",
};

const BOARD_POSTMARK: CSSProperties = {
  background: "var(--card)",
  color: "var(--text)",
  border: `${PEN_PX}px solid var(--text)`,
};

/** A postmark on a sticky is in the note's own ink, on its own paper. */
function notePostmark(o: WhiteboardSticky): CSSProperties {
  const words = o.textColor ?? "#0b0f17";
  const paper = o.color || "var(--card)";
  return {
    background: inkMix("white", paper, 0.45),
    color: words,
    border: `${PEN_PX}px solid ${inkMix(words, paper, NOTE_INK)}`,
  };
}

/**
 * The badge of an object sent on with Send to… ("→ Backlog"): a postmark on
 * its bottom edge at the right, in the note's own ink or the board's, in a
 * box laid over it as the object is (its place, size and turn), one z above it. Half of it hangs
 * below the edge and half lies in the object's own padding (a card's 8 px
 * and border, a sticky's 10 px), so it never covers what the object says:
 * a card's chips (owner, due day, points) run to the right along its foot.
 * Shows through to the object under it (no pointer), and stays out of an
 * export. Memoised as the objects are: a drag frame draws only the badge
 * of what moved.
 */
const SentBadge = memo(function SentBadge({
  object: o,
  label,
}: {
  object: WhiteboardObject;
  label: string;
}) {
  return (
    <div
      data-canvas-export-ignore="true"
      data-sent-badge={o.id}
      className="pointer-events-none"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: Math.abs(o.w),
        height: Math.abs(o.h),
        transform: `translate3d(${o.x}px, ${o.y}px, 0)${drawnTurn(o) ? ` rotate(${drawnTurn(o)}deg)` : ""}`,
        zIndex: o.z,
      }}
    >
      <span
        role="img"
        aria-label={`Sent ${label.replace(/^→\s*/, "to ")}`}
        style={{
          ...(o.type === "sticky" ? notePostmark(o) : BOARD_POSTMARK),
          position: "absolute",
          right: 6,
          bottom: 0,
          // 18 px tall (15 px line and its border): 9 px either side of the edge.
          transform: "translateY(50%)",
          rotate: "-2deg",
          maxWidth: "calc(100% - 12px)",
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
          padding: "0 6px",
          borderRadius: "7px 5px 8px 4px / 5px 8px 4px 7px",
          fontSize: 12,
          fontWeight: 600,
          lineHeight: "15px",
        }}
      >
        {label}
      </span>
    </div>
  );
});

/**
 * The world-space rendering layer.
 *
 * Everything inside is positioned in world coords (the parent applies
 * the camera transform). Renders, in z-order:
 *
 *   1. `<ConnectorLayer>` — drawn first so connectors sit BEHIND
 *      sticky / shape objects rather than over them.
 *   2. `visibleObjects.map(...)` — every object whose AABB intersects
 *      the viewport (selected/editing objects are always included
 *      regardless of position). Tag-filter dimming wraps non-matching
 *      objects in a 25% opacity div; when no tag filter is active we
 *      skip the wrapper entirely so 1000-object boards don't pay for
 *      1000 extra DOM nodes.
 *   3. The "→ Backlog" badge of each object sent on (Send to…), over
 *      its own object and under anything above it, and the stamps
 *      people left on each.
 *   4. `<ObjectRenderer object={drawing} />` — the in-progress
 *      drawing preview (drag-to-create shape, lasso polygon, etc.)
 *      rendered through the same renderer as committed objects so
 *      what-you-see-is-what-you-get during drag.
 */
/** The ring round an object a connector being pulled leaves from, or would end on. */
function ConnectorEndRing({
  object: o,
  zoom,
  testId,
}: {
  object: WhiteboardObject;
  zoom: number;
  testId: string;
}) {
  return (
    <div
      data-testid={testId}
      aria-hidden
      className="pointer-events-none rounded-md"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: Math.abs(o.w),
        height: Math.abs(o.h),
        transform: `translate3d(${o.x}px, ${o.y}px, 0)${drawnTurn(o) ? ` rotate(${drawnTurn(o)}deg)` : ""}`,
        // As wide on screen at any zoom, just outside the object.
        outline: `${3 / zoom}px solid var(--accent)`,
        outlineOffset: 4 / zoom,
        zIndex: o.z,
      }}
    />
  );
}

export function CanvasWorldLayer(props: {
  camera: Camera;
  objects: readonly WhiteboardObject[];
  visibleObjects: readonly WhiteboardObject[];
  selection: readonly string[];
  selectionSet: ReadonlySet<string>;
  pendingConnectorFromId: string | null;
  previewCursor: { x: number; y: number; side?: Side } | null;
  /** What a line's end being drawn or pulled would stick to: ringed. */
  stickingTo?: string | null;
  viewportWorld: Rect | null;
  drawing: WhiteboardObject | null;
  editingObjectId: string | null;
  tagFilter: readonly string[];
  tagFilterSet: ReadonlySet<string>;
  selfId: string;
  /** A viewer's board (ObjectRenderer's readOnly). */
  readOnly?: boolean;
  onConnectorPointerDown: (id: string, e: React.PointerEvent) => void;
  onObjectPointerDown: (e: React.PointerEvent, id: string) => void;
  onObjectDoubleClick: (id: string, world?: Vec2) => void;
  onCommitObjectEdit: (id: string, text: string) => void;
  onObjectMutate: (id: string, patch: Partial<WhiteboardObject>) => void;
  /** A widget's own buttons (ObjectRenderer's onUse). */
  onObjectUse?: (id: string, patch: Partial<WhiteboardObject>, change?: ClockChange) => void;
  /** A plain kanban column's "+ Add card" (ObjectRenderer's onAddCard). */
  onKanbanAddCard?: (kanbanId: string, col: number) => void;
  onMindMapStructural?: (
    id: string,
    action: "child" | "sibling" | "promote",
    committedText: string
  ) => void;
  /** A sticky's chain from its editor (ObjectRenderer's onStickyNext). */
  onStickyNext?: (id: string, text: string, dir: "right" | "below") => boolean;
  /** Whether a sticky has no next while it's blank (ObjectRenderer's). */
  stickyNextNeedsText?: (id: string) => boolean;
  /** Where objects were sent ("→ Backlog"), by id (lib/canvas-handoffs). */
  sentBadges?: ReadonlyMap<string, string>;
  /** This person's stamp on an object, on or off (stamp-badges); an editor's. */
  onStamp?: (id: string, emoji: StampEmoji) => void;
  /** Saves a text box's measured height (ObjectRenderer's onTextMeasured). */
  onTextMeasured?: (id: string, h: number, w?: number) => void;
  /**
   * Zoomed out past 25%: stickies whose text no longer reads on screen
   * draw their colour and first line (ObjectRenderer, lib/sticky-font).
   */
  lowDetail?: boolean;
  /**
   * Where a drag's objects started (its initialRects), while one is on:
   * the frames it takes them into light up (lib/frame-membership).
   */
  dragFrom?: Readonly<Record<string, Rect>> | null;
  /** The pen strokes an Eraser's drag has crossed so far (hooks/use-eraser). */
  erasing?: ReadonlySet<string> | null;
  /** A dot vote running: what each sticky it covers shows (hooks/use-dot-vote). */
  dotVote?: DotVoteView | null;
  /** The dot buttons' shared part, while this person places dots (sticky-dot-vote). */
  dotVoteKeys?: DotVoteKeys | null;
}) {
  const {
    camera,
    objects,
    visibleObjects,
    selection,
    selectionSet,
    pendingConnectorFromId,
    previewCursor,
    stickingTo,
    viewportWorld,
    drawing,
    editingObjectId,
    tagFilter,
    tagFilterSet,
    selfId,
    readOnly,
    onConnectorPointerDown,
    onObjectPointerDown,
    onObjectDoubleClick,
    onCommitObjectEdit,
    onObjectMutate,
    onObjectUse,
    onKanbanAddCard,
    onMindMapStructural,
    onStickyNext,
    stickyNextNeedsText,
    sentBadges,
    onStamp,
    onTextMeasured,
    lowDetail,
    dragFrom = null,
    erasing = null,
    dotVote = null,
    dotVoteKeys = null,
  } = props;
  const paper = useBoardPaper();

  // Each sticky's low detail is its own boolean: a zoom draws a note again
  // only as its text, at the size it's drawn at (a long Auto note's fit
  // included), crosses the size that reads, and no other object.
  const brief = (o: WhiteboardObject) =>
    !!lowDetail && o.type === "sticky" && stickyDrawnTextTooSmall(o, camera.zoom);

  // Whether the currently-edited object is a connector. ConnectorLayer
  // reads this to switch a connector from `<text>` label to the inline
  // `<foreignObject>` editor. Lifted from the editingObjectId + a
  // type-lookup so ConnectorLayer doesn't need the full object map.
  const editingConnectorId =
    editingObjectId && objects.find((o) => o.id === editingObjectId)?.type === "connector"
      ? editingObjectId
      : null;

  // Precompute "which mind-map nodes have at least one child" so
  // ObjectRenderer doesn't walk the object list per render to decide
  // whether to show the collapse toggle. Rebuilt whenever the objects
  // array identity changes (Zustand swaps the ref on every mutation, a
  // drag frame's too), so each node is handed its own boolean, never the
  // Set: a new Set on every frame was a new prop for every object on the
  // board, and every one of them drew again.
  const mindMapParents = useMemo(() => {
    const out = new Set<string>();
    for (const o of objects) {
      if (o.type === "mindMapNode" && o.parentNodeId) out.add(o.parentNodeId);
    }
    return out;
  }, [objects]);
  // Each topic's branch colour, and how many a collapsed one hides, handed
  // out one by one in the same way.
  const topicColors = useMemo(
    () => branchColors(objects.filter((o): o is WhiteboardMindMapNode => o.type === "mindMapNode")),
    [objects]
  );
  const folded = hiddenTopics(objects).counts;
  const topicProps = (o: WhiteboardObject) =>
    o.type === "mindMapNode"
      ? {
          hasChildren: mindMapParents.has(o.id),
          branchColor: topicColors.get(o.id),
          foldedCount: folded.get(o.id),
        }
      : undefined;

  // What each frame holds, for its tab's count, and the frames a drag is
  // taking objects into: each frame is handed its own number and boolean,
  // never the map or the set, as with mindMapParents above.
  const frameHeld = useMemo(() => frameCounts(objects), [objects]);
  const dropInto = useMemo(
    () => (dragFrom ? dropTargets(objects, dragFrom) : null),
    [objects, dragFrom]
  );
  const frameProps = (o: WhiteboardObject) =>
    o.type === "frame"
      ? { childCount: frameHeld.get(o.id) ?? 0, dropTarget: dropInto?.has(o.id) ?? false }
      : undefined;

  // A card's tag names its column, which the kanban has: its own string, as
  // above, so a column renamed draws only the cards in it again.
  const kanbans = useMemo(() => objects.filter((o) => o.type === "kanban"), [objects]);
  const cardProps = (o: WhiteboardObject) =>
    o.type === "card" ? { statusLabel: cardStatusLabel(o, kanbans) } : undefined;

  // A stroke the Eraser's drag has crossed fades: its own boolean, as above.
  const strokeProps = (o: WhiteboardObject) =>
    erasing && o.type === "freehand" && erasing.has(o.id) ? { erasing: true } : undefined;

  // The dot buttons' shared part (the dots left, the cast), for them alone.
  const withKeys = (layer: ReactNode) => (
    <DotVoteContext.Provider value={dotVoteKeys}>{layer}</DotVoteContext.Provider>
  );

  // A dot vote's numbers for each sticky it covers, as above: a dot placed
  // draws again only the note whose numbers changed.
  const dotProps = (o: WhiteboardObject) => {
    if (!dotVote || o.type !== "sticky") return undefined;
    const count = dotVote.counts.get(o.id);
    if (count === undefined) return undefined;
    return { dotsCount: count, dotsMine: dotVote.mine?.get(o.id) };
  };

  // The connector's source, ringed while the Connector tool waits for
  // its target (a finger's tap or drag picked it, or a mouse's click).
  const connectorSource = pendingConnectorFromId
    ? objects.find((o) => o.id === pendingConnectorFromId)
    : undefined;
  // What it would end on where the pointer is now, ringed too. Not a frame
  // it's pulled across from a dot: let go there, it makes a box inside.
  const stuckTo = stickingTo ? objects.find((o) => o.id === stickingTo) : undefined;
  const under = connectorSource && previewCursor ? connectorTargetAt(objects, previewCursor) : null;
  const connectorTarget =
    under && under.id !== connectorSource?.id && !(previewCursor?.side && isHoldingFrame(under))
      ? under
      : null;

  return withKeys(
    <div
      // Amr never steps aside for the board's own objects: they move with
      // the camera (mascot-nudge's AMR_PASS_ATTR). Only this layer and the
      // comment pins carry it, not the viewport: the selection's bars, the
      // status slot and the rest of the board's chrome inside the viewport
      // still count for him.
      data-amr-pass=""
      style={
        {
          position: "absolute",
          left: 0,
          top: 0,
          width: 0,
          height: 0,
          transform: `translate(${-camera.x * camera.zoom}px, ${-camera.y * camera.zoom}px) scale(${camera.zoom})`,
          transformOrigin: "0 0",
          pointerEvents: "none",
          // For the thin strokes' finger hit width (lib/thin-stroke-hit).
          [BOARD_ZOOM_VAR]: camera.zoom,
        } as CSSProperties
      }
    >
      <div style={{ position: "absolute", inset: 0, pointerEvents: "auto" }}>
        {/* Mind-map edges render behind objects + connectors so the
            cubic Béziers sit visually beneath the node bubbles. */}
        <MindMapEdges objects={objects} />
        <ConnectorLayer
          objects={objects}
          selectedIds={selection}
          preview={
            pendingConnectorFromId && previewCursor
              ? { fromId: pendingConnectorFromId, toWorld: previewCursor }
              : null
          }
          onConnectorPointerDown={onConnectorPointerDown}
          onConnectorDoubleClick={onObjectDoubleClick}
          editingConnectorId={editingConnectorId}
          onCommitConnectorLabel={onCommitObjectEdit}
          viewportWorld={viewportWorld}
        />
        {visibleObjects.map((o) => {
          const drawn = paper === "light" ? onLightPaper(o, objects) : o;
          // Tag-filter dimming (Phase 26). When the user has at least
          // one tag in the filter set, any object that doesn't carry
          // one of those tags is rendered at 25% opacity. Pointer
          // events stay enabled so users can still click through and
          // clear the filter if they need to grab a dimmed object —
          // Miro's behaviour. When NO tag filter is active (the
          // common case), we skip the wrapping <div> entirely.
          if (tagFilter.length === 0) {
            return (
              <ObjectRenderer
                key={o.id}
                object={drawn}
                selected={selectionSet.has(o.id)}
                editing={editingObjectId === o.id}
                onPointerDown={onObjectPointerDown}
                onDoubleClick={onObjectDoubleClick}
                onCommitEdit={onCommitObjectEdit}
                onMutate={onObjectMutate}
                onUse={onObjectUse}
                onAddCard={onKanbanAddCard}
                onMindMapStructural={onMindMapStructural}
                onStickyNext={onStickyNext}
                stickyNextNeedsText={stickyNextNeedsText}
                onTextMeasured={onTextMeasured}
                lowDetail={brief(o)}
                {...topicProps(o)}
                {...frameProps(o)}
                {...cardProps(o)}
                {...strokeProps(o)}
                {...dotProps(o)}
                selfId={selfId}
                readOnly={readOnly}
              />
            );
          }
          const dimmed = !(o.tags ?? []).some((t) => tagFilterSet.has(t));
          return (
            <div key={o.id} style={dimmed ? DIMMED_WRAPPER_STYLE : undefined}>
              <ObjectRenderer
                object={drawn}
                selected={selectionSet.has(o.id)}
                editing={editingObjectId === o.id}
                onPointerDown={onObjectPointerDown}
                onDoubleClick={onObjectDoubleClick}
                onCommitEdit={onCommitObjectEdit}
                onMutate={onObjectMutate}
                onUse={onObjectUse}
                onAddCard={onKanbanAddCard}
                onMindMapStructural={onMindMapStructural}
                onStickyNext={onStickyNext}
                stickyNextNeedsText={stickyNextNeedsText}
                onTextMeasured={onTextMeasured}
                lowDetail={brief(o)}
                {...topicProps(o)}
                {...frameProps(o)}
                {...cardProps(o)}
                {...strokeProps(o)}
                {...dotProps(o)}
                selfId={selfId}
                readOnly={readOnly}
              />
            </div>
          );
        })}
        {sentBadges &&
          sentBadges.size > 0 &&
          visibleObjects.map((o) => {
            const label = sentBadges.get(o.id);
            return label ? <SentBadge key={`sent:${o.id}`} object={o} label={label} /> : null;
          })}
        {/* The stamps people left (lib/whiteboard/stamps), each on its object. */}
        {visibleObjects.map((o) =>
          o.stamps ? (
            <StampBadges key={`stamps:${o.id}`} object={o} selfId={selfId} onStamp={onStamp} />
          ) : null
        )}
        {connectorSource && (
          <ConnectorEndRing
            testId="connector-source-ring"
            object={connectorSource}
            zoom={camera.zoom}
          />
        )}
        {stuckTo && <ConnectorEndRing testId="line-end-ring" object={stuckTo} zoom={camera.zoom} />}
        {connectorTarget && (
          <ConnectorEndRing
            testId="connector-target-ring"
            object={connectorTarget}
            zoom={camera.zoom}
          />
        )}
        {/* In-progress drawing preview — rendered through the same
            renderer as committed objects so what-you-see-is-what-you-
            get during drag. As this person's (`selfId`): a sticky drawn
            out in private writing is their own, not a teammate's. */}
        {drawing && (
          <ObjectRenderer
            key="drawing-preview"
            object={paper === "light" ? onLightPaper(drawing, objects) : drawing}
            selected={false}
            selfId={selfId}
          />
        )}
      </div>
    </div>
  );
}
