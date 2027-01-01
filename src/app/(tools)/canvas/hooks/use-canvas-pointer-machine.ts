"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
  type MutableRefObject,
} from "react";
import { panBy, zoomAt } from "@/lib/whiteboard/canvas-transform";
import {
  boundingBoxOfFlatPoints,
  pointInRect,
  rectFromCorners,
  rotatePoint,
  type Rect,
} from "@/lib/geometry/bbox";
import { translateFlatPoints } from "@/lib/whiteboard/freehand";
import { inkOnLight } from "@/lib/whiteboard/paper-ink";
import type { Camera, Vec2 } from "@/lib/geometry/bbox";
import {
  buildSpatialIndex,
  snapToGrid as snapToGridFn,
  snapToObjects as snapToObjectsFn,
  snapAngle,
  landedOnStep,
  DEFAULT_GRID_SIZE,
  DEFAULT_GUIDE_TOLERANCE,
  type SpatialIndex,
  type AlignmentGuide,
} from "@/lib/whiteboard/snap";
import { fire } from "@/lib/haptics/engine";
import { hiddenTopics, mindMapFamily } from "@/lib/whiteboard/mind-map-layout";
import type { WhiteboardMindMapNode } from "@/lib/stores/workspace-types";
import { claimNextZ, claimZRange } from "@/lib/whiteboard/z-order";
import { isShapeObject, shapeKindOf } from "@/lib/whiteboard/shape-kinds";
import { CANVAS_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { setStoryStatus } from "@/lib/sprints/store";
import { isStoryStatus } from "@/lib/sprints/story-status";
import {
  selectToolStyles,
  useCanvasStore,
  type CanvasTool,
  type DragState,
  type MarqueeState,
  type ResizeState,
  type RotationState,
} from "../use-canvas-store";
import { liveDrop, type StoryMove } from "../lib/live-boards";
import { columnIndexAt, kanbanAt, withKanbanColumn } from "../lib/kanban-columns";
import {
  overLimitNote,
  settledAfterResize,
  settledNew,
  restackEntries,
} from "../lib/kanban-layout";
import type { Side } from "../lib/next-shape";
import {
  frameDropChange,
  isHoldingFrame,
  placedNew,
  raiseOrder,
  withFrameId,
} from "../lib/frame-membership";
import { moveSprintStories } from "../lib/live-card-writer";
import type { CanvasUndoEffect, UndoToken } from "../use-undo-stack";
import { isCompactBoardViewport } from "@/lib/layout/breakpoints";
import { countObjects } from "./use-canvas-shortcuts";
import { sayBoardNote } from "../lib/board-note";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { SHAPE_DEFAULT } from "../constants";
import type { WhiteboardCommentThread, WhiteboardObject } from "@/lib/stores/workspace-types";
import { drawsOverObjects, resetToolAfterUse, toolStaysArmed } from "../lib/tool-catalog";
import { objectIdOf } from "../lib/board-hit-test";
import { isPassedPress, lassoTakes, marqueeTakes } from "../lib/locked-background";
import { moveTopic, switchSide } from "../lib/mind-map-edit";
import { advanceGesture } from "../lib/gesture-step";
import { COPY_SLOP_PX, makeDragCopies } from "../lib/drag-copies";
import { DRAG_SLOP_PX, dragSlopPx, pastDragSlop } from "../lib/gesture-constants";
import { useBoardChromeStore } from "./use-board-chrome-store";
import { endFields, isLine, stuckEnd } from "@/lib/whiteboard/stuck-line";
import { STICK_PX, stickAt, stickEndAt } from "../lib/stuck-ends";
import { BEND_SNAP_PX, bentBy, withBend } from "../lib/connector-bend";
import { isTouchOrPen, keepsProportions } from "../lib/resize-proportions";
import {
  clipEdgeRect,
  createEdgeAutoPan,
  readVisibleClientRect,
  type EdgeRect,
} from "../lib/edge-auto-pan";
import { fingerOnlyPans, ignoresTouch, inPalmWindow, notePenOnBoard } from "../lib/palm-rejection";
import {
  appendStrokeSamples,
  finishedStroke,
  samplePressure,
  strokeSamples,
} from "../lib/freehand-sampling";
import { straightStroke } from "../lib/straight-stroke";
import { nearestThinStroke } from "../lib/thin-stroke-hit";
import { isStylusEraser } from "../lib/eraser";
import { connectorTargetAt } from "../lib/connector-pick";
import { canvasAuthor } from "../lib/canvas-author";
import { isMacContextClick } from "../lib/secondary-click";
import { resizedTextHeights } from "../lib/text-height";
import {
  CARD_DEFAULT,
  FRAME_DEFAULT,
  dragCreates,
  makeConnector,
  makeDragDraft,
  makeFreehandDraft,
  makeHighlighterDraft,
  makeLine,
} from "../lib/create-object";
import { shapeSize } from "../lib/more-shapes";
import { lineEndAt, straightened, withLineEnd } from "../lib/line-ends";
import { contentRects, spacedRects } from "../lib/selection-box";
import { drawnTurn } from "../lib/turn";
import { snapToSpacing } from "@/lib/whiteboard/spacing";
import { clickedTextBox } from "../lib/text-width";
import { startCommentThread } from "../lib/comment-drafts";
import { noClickAfterLift } from "../lib/late-click";
import { beginTouchEdit } from "./use-edit-on-touch";
import { useBoardPaper } from "./use-board-paper";
import { useStraightenHold } from "./use-straighten-hold";
import { DEFAULT_TOOL_STYLES, stickySize } from "../lib/tool-styles";
import type { SweepGesture } from "../lib/sweep-gesture";
import { dispatchCanvasLongPress } from "./use-canvas-touch-gestures";

type LogFn = ReturnType<typeof useHistoryLogger>["log"];

/** Where a connector pulled from a dot was let go on nothing. */
export interface ConnectorDrop {
  fromId: string;
  side: Side;
  world: Vec2;
  clientX: number;
  clientY: number;
}

/** A press on an object with the Connector tool, or on a dot beside one. */
type ConnectorPress = {
  pointerId: number;
  pointerType: string;
  fromId: string;
  before: string | null;
  clientX: number;
  clientY: number;
  dragging: boolean;
  /**
   * Pulled from a dot or a + beside the object, whatever the tool: the
   * side it leaves from, and what a click there does.
   */
  dot?: { side: Side; onTap: () => void };
};

/**
 * Whether a connector press still stands: Esc, the status slot's Cancel or
 * another tool clears the source it waits on (its own once pulled out,
 * else the one picked before it), and then the press makes nothing.
 */
function connectorPressStands(cp: ConnectorPress): boolean {
  const s = useCanvasStore.getState();
  return (
    (!!cp.dot || s.tool === "connector") &&
    s.pendingConnectorFromId === (cp.dragging ? cp.fromId : cp.before)
  );
}

/** The widest gap a drag is evenly spaced by, on screen. */
const SPACING_MAX_PX = 400;

/** Ctrl or Cmd held: a line's end goes where it's put and sticks to nothing. */
const letsGo = (e: { ctrlKey: boolean; metaKey: boolean }) => e.ctrlKey || e.metaKey;

/** A menu or a flyout open over the board, which a press on the board closes. */
const OPEN_MENU = ["menu", "dialog"]
  .map((role) => `[data-radix-popper-content-wrapper] [role="${role}"][data-state="open"]`)
  .join(", ");

/** Frames are being presented: the camera stays on the current one. */
const isPresenting = () => useCanvasStore.getState().presentationFrameIndex !== null;

/**
 * What a touch press on the board does if it ends as a tap: select an
 * object (its id; in Select more, add or take it out), run a pick
 * (Reconnect's), or nothing (null: a finger that only moves the board,
 * lib/palm-rejection). Left out, it's a tap on bare board
 * (onCanvasPointerUp). An editor's press with an id (a connector's band)
 * holds as an object does: it selects it and opens its menu.
 */
export type BoardTap = string | (() => void) | null;

/** A finger's drag right after a tap zooms: twice as close for each of these many px down. */
const ZOOM_DRAG_PX = 140;

/**
 * Refs returned by `useCanvasPointerMachine` that cross-cut into
 * external gesture initiators (object click, resize/rotate handle
 * pointer-down). The pointer-machine OWNS these refs but exposes
 * them so the object-level handlers can collaborate without
 * duplicating ref state.
 */
export type PointerMachineRefs = {
  // Snap index built at drag-start by the object-pointer-down
  // handler; cleared in pointer-up.
  dragSnapIndexRef: MutableRefObject<SpatialIndex | null>;
  // Last screen-space pointer position — read by the cursor-chat hook
  // (`/` opens composer at cursor) and the emoji-reaction hook (1-6
  // spawn at cursor). Written every pointermove.
  lastPointerRef: RefObject<{ x: number; y: number } | null>;
  // True while a pan gesture is active (middle-mouse, hand tool,
  // space-hold + drag). Reads aren't needed elsewhere yet but the ref
  // is exposed for consistency.
  isPanningRef: MutableRefObject<boolean>;
  // Lasso fast-path refs — exposed so the Esc-cancel shortcut and
  // the visibility-change cleanup can tear down an in-flight lasso
  // without going through the pointer-move handler.
  lassoRafRef: MutableRefObject<number | null>;
  lassoPointsRef: MutableRefObject<number[] | null>;
  lastLassoWorldRef: MutableRefObject<{ x: number; y: number } | null>;
  // True from the moment a second finger joins a touch until a fresh
  // first finger starts a new one: the pinch owns the gesture, so
  // object presses made by touch in between must be ignored too.
  multiTouchRef: RefObject<boolean>;
};

/**
 * The canvas-level pointer state machine.
 *
 * Owns the three viewport pointer handlers (`onCanvasPointerDown`,
 * `onCanvasPointerMove`, `onCanvasPointerUp`) plus every ref they
 * use to coordinate gesture state across the pointer lifecycle:
 *
 *  - `isPanningRef` — pan latch (middle-mouse / hand / space-hold)
 *  - `lastPointerRef` — last client x/y for ad-hoc UI at cursor
 *  - `createStartRef` — pointer-down point and slop for drag-to-create
 *  - `lassoPointsRef` / `lastLassoWorldRef` / `lassoRafRef` —
 *    rAF-batched lasso polygon append + hit-test
 *  - `dragSnapIndexRef` — pre-built snap candidate index, populated
 *    by the object-pointer-down handler in the parent and consumed
 *    in pointer-move; cleared in pointer-up. Exposed via the return
 *    value so object-level code can write to it.
 *
 * Behaviour:
 *  - Pointer-down dispatches per tool: pan → marquee/lasso → the
 *    Eraser's or the Laser's sweep (`sweeps`) → line/arrow/freehand
 *    (Pen, Highlighter) draft → connector cancel → comment thread →
 *    drag-to-create draft → fall-through `addObjectAt` click-create.
 *  - A finger or a pen on an object with the Connector tool
 *    (onConnectorPress): a tap picks the source, or connects it to this
 *    one; a drag past the slop pulls a connector out to the object it's
 *    let go on, a dashed line following the pointer and the board
 *    panning near its edge. A finger on bare board pans, and its tap
 *    drops the source. A mouse keeps its two clicks.
 *  - Palm rejection (lib/palm-rejection): a touch under a pen, or just
 *    after it lifts, does nothing and ends nothing of the pen's; once a
 *    pen has been seen on the board, a finger on an object only pans.
 *  - A finger on bare board with the Select tool (and on the board, or
 *    an object, for read-only users) is a touch press, not a marquee: a
 *    tap clears the selection (or selects the thin stroke it just
 *    missed, lib/thin-stroke-hit), a drag past the slop pans, and a hold
 *    (use-canvas-touch-gestures' long-press, `onTouchLongPress`) opens
 *    the board menu on release, or draws a marquee from the press point
 *    if the finger then moves. Mouse and pen keep the marquee. While
 *    frames are presented it only taps: the camera stays on the frame.
 *  - Pointer-move continues the active gesture: pan, drawing (a Pen
 *    stroke's samples, lib/freehand-sampling),
 *    marquee/lasso hit-test, drag with snap-to-grid / snap-to-object,
 *    rotation (atan2 + Shift snap to 15°), resize (union-bbox scale).
 *    A drag, resize or rotate changes nothing until its pointer passes
 *    the press's slop, and records its undo step on that first move
 *    (lib/gesture-step). A finger or pen dragging or resizing near the
 *    board's edge pans the board that way (lib/edge-auto-pan).
 *  - Pointer-up commits or finalises the gesture, including the
 *    kanban drop-into-column snap (Phase 26) and the bidirectional
 *    card↔story status sync.
 *
 * Board-switch cleanup is owned here too — any in-flight gesture on
 * the previous board would otherwise leak into the new one (a
 * half-finished drawing commits to the wrong boardId, a pending
 * lasso rAF mutates the new board's selection, etc.).
 */
export function useCanvasPointerMachine(params: {
  // Workspace + identity
  boardId: string;
  readOnly: boolean;
  canComment: boolean;
  // Canvas-store reads
  camera: Camera;
  tool: CanvasTool;
  snapToGridEnabled: boolean;
  snapToObjectsEnabled: boolean;
  pendingConnectorFromId: string | null;
  drag: DragState | null;
  resize: ResizeState | null;
  rotation: RotationState | null;
  marquee: MarqueeState | null;
  drawing: WhiteboardObject | null;
  // Canvas-store writes
  setMarquee: (m: MarqueeState | null) => void;
  setDrawing: (d: WhiteboardObject | null) => void;
  setDrag: (d: DragState | null) => void;
  setResize: (r: ResizeState | null) => void;
  setRotation: (r: RotationState | null) => void;
  setPendingConnectorFromId: (id: string | null) => void;
  setDragGuides: (g: AlignmentGuide[]) => void;
  setEditingObjectId: (id: string | null) => void;
  setTool: (t: CanvasTool) => void;
  selection: readonly string[];
  setSelection: (ids: string[]) => void;
  clearSelection: () => void;
  // Workspace mutators
  objects: readonly WhiteboardObject[];
  objectsById: ReadonlyMap<string, WhiteboardObject>;
  upsert: (obj: WhiteboardObject) => void;
  upsertMany: (objs: WhiteboardObject[]) => void;
  upsertCommentThread: (thread: WhiteboardCommentThread) => void;
  // Refs from parent
  viewportRef: RefObject<HTMLDivElement | null>;
  viewportRectRef: RefObject<DOMRect | null>;
  spaceHeldRef: RefObject<boolean>;
  topZRef: RefObject<number>;
  dragGuidesRef: RefObject<readonly AlignmentGuide[]>;
  // Stylus / palm-rejection: pointerIds of pens currently in contact.
  // Tracked at window level by `useInputClass` so capture transitions
  // (table cells, embeds) don't desync the set.
  anyPenActiveRef: MutableRefObject<Set<number>>;
  // Optional low-latency wet-ink preview. The machine calls into the
  // canvas-2D layer directly so the active stroke bypasses React.
  wetInkApiRef: MutableRefObject<{
    begin(stroke: { color: string; width: number }): void;
    push(worldX: number, worldY: number, pressure: number): void;
    reset(): void;
  } | null>;
  // Camera / coords
  /** Its `flush`, when it has one, lands a finger's pan before a pinch. */
  throttledSetCamera: ((cam: Camera) => void) & { flush?: () => void };
  /** Moves the camera now: the edge pan runs in its own animation frames. */
  setCamera: (cam: Camera) => void;
  /**
   * The area whose edges pan the board while a finger or pen drags or
   * resizes near one (client px, read on every frame; null: none). The
   * viewport's rect when not given. Either is cut to what is on screen.
   */
  getEdgePanRect?: () => EdgeRect | null;
  clientToWorld: (clientX: number, clientY: number) => { x: number; y: number };
  // Multiplayer + helpers
  publish: (patch: { cursor?: { x: number; y: number } }) => void;
  setPreviewCursor: (c: { x: number; y: number; side?: Side } | null) => void;
  /** A connector pulled from a dot, let go on nothing: what it could go to is asked there. */
  onConnectorDrop?: (drop: ConnectorDrop) => void;
  setActiveCommentThreadId: (id: string | null) => void;
  addObjectAt: (worldX: number, worldY: number) => void;
  /** Drops the touch long-press and double-tap pending in
   * use-canvas-touch-gestures: a pinch took the touch over. */
  cancelTouchPress?: () => void;
  /** Whether this finger's press came right after a tap in the same place
   * (use-canvas-touch-gestures): its drag zooms. */
  isSecondTap?: (pointerId: number) => boolean;
  /** A phone's held object moved: starts its drag from the press that held
   * it. False when it can't be moved. */
  onPickUp?: (e: React.PointerEvent, id: string) => boolean;
  /** A touch press on the board became a hold (client px), or ended
   * (null): the board shows its long-press ring there. */
  onHold?: (at: { clientX: number; clientY: number } | null) => void;
  /** A hold on the board ended where it began: open the board menu. */
  openBoardMenu?: (at: { clientX: number; clientY: number; world: Vec2 }) => void;
  // Undo + logging
  pushSnapshot: () => UndoToken | null | void;
  /** Records a change made elsewhere (a live card's story move) as a Cmd+Z step. */
  pushUndoEffect?: (effect: CanvasUndoEffect) => void;
  /** Offers an Undo for a finger's move of several objects (useUndoToast). */
  onUndoable?: (label: string, token: UndoToken | null) => void;
  /** A new sticky or text box opens for its text: fresh (hooks/use-fresh-edits). */
  markFresh?: (id: string, token: UndoToken | null) => void;
  /** An object was just placed, selected: what's typed next goes into it (useTypeAfterPlacing). */
  markPlaced?: (id: string) => void;
  /**
   * Ends the edit open on another object, as a tap outside would, before
   * `nextId` (a kept tool's next note, to be typed into) is made.
   */
  endOpenEdit?: (nextId: string) => void;
  log: LogFn;
  logActivity: (kind: string, summary: string) => void;
  /**
   * The Eraser's and the Laser's drags (hooks/use-eraser, hooks/use-laser):
   * a press with either is theirs, wherever it lands, and so are its
   * pointer's moves and lift. A pinch drops a finger's.
   */
  sweeps?: { eraser?: SweepGesture; laser?: SweepGesture };
}): {
  onCanvasPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onCanvasPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  onCanvasPointerUp: (e: React.PointerEvent<HTMLDivElement>) => void;
  /**
   * Starts a touch press as if the finger were on bare board: an object
   * the touch model treats as board (an unselected frame's body), or
   * any object for a read-only user. `tap` is what the press does if it
   * ends as a tap (BoardTap).
   */
  onBoardPress: (e: React.PointerEvent, tap?: BoardTap) => void;
  /**
   * A finger's or a pen's press on an object with the Connector tool: a
   * tap picks it as the source (or, with a source picked, connects the
   * two), a drag pulls a connector from it to the object it is let go on.
   */
  onConnectorPress: (e: React.PointerEvent, id: string) => void;
  /** A mouse's press on a connection dot or a + beside an object. */
  onDotPress: (e: React.PointerEvent, id: string, side: Side, onTap: () => void) => void;
  /** use-canvas-touch-gestures' long-press (a finger's, or a pen's with
   * `pen`): true when the machine took it. */
  onTouchLongPress: (p: {
    pointerId: number;
    clientX: number;
    clientY: number;
    pen?: true;
  }) => boolean;
} & PointerMachineRefs {
  const {
    boardId,
    readOnly,
    canComment,
    camera,
    tool,
    snapToGridEnabled,
    snapToObjectsEnabled,
    pendingConnectorFromId,
    drag,
    resize,
    rotation,
    marquee,
    drawing,
    setMarquee,
    setDrawing,
    setDrag,
    setResize,
    setRotation,
    setPendingConnectorFromId,
    setDragGuides,
    setEditingObjectId,
    setTool,
    selection,
    setSelection,
    clearSelection,
    objects,
    objectsById,
    upsert,
    upsertMany,
    upsertCommentThread,
    viewportRef,
    viewportRectRef,
    spaceHeldRef,
    topZRef,
    dragGuidesRef,
    anyPenActiveRef,
    wetInkApiRef,
    throttledSetCamera,
    setCamera,
    getEdgePanRect,
    clientToWorld,
    publish,
    setPreviewCursor,
    onConnectorDrop,
    setActiveCommentThreadId,
    addObjectAt,
    cancelTouchPress,
    isSecondTap,
    onPickUp,
    onHold,
    openBoardMenu,
    pushSnapshot,
    pushUndoEffect,
    onUndoable,
    markFresh,
    markPlaced,
    endOpenEdit,
    log,
    logActivity,
    sweeps,
  } = params;

  // The sweeps as they are now, for the handlers and the cleanups.
  const sweepsRef = useRef(sweeps);
  sweepsRef.current = sweeps;
  /** The sweep following `pointerId`'s press, if one is. */
  const sweepOf = useCallback((pointerId: number): SweepGesture | undefined => {
    const s = sweepsRef.current;
    if (s?.eraser?.holds(pointerId)) return s.eraser;
    if (s?.laser?.holds(pointerId)) return s.laser;
    return undefined;
  }, []);
  /** Drops the sweeps on now whose pointer `ends` (all of them, left out). */
  const cancelSweeps = useCallback((ends: (pointerType: string) => boolean = () => true) => {
    for (const sweep of [sweepsRef.current?.eraser, sweepsRef.current?.laser]) {
      const type = sweep?.pointerType();
      if (sweep && type != null && ends(type)) sweep.cancel();
    }
  }, []);
  // A sweep goes with its tool: put away mid-drag (Esc while the Laser
  // points, V, P, the rail, the presentation bar's toggle), it erases or
  // points no more, and its pointer's next moves and lift do nothing of it.
  useEffect(() => {
    const s = sweepsRef.current;
    if (tool !== "eraser") s?.eraser?.cancel();
    if (tool !== "laser") s?.laser?.cancel();
  }, [tool]);

  // Pan latches
  const isPanningRef = useRef(false);
  /** Teammates see this finger's pointer (published by its last move). */
  const fingerShownRef = useRef(false);
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);
  // Drag-to-create origin: pointer-down world point so the move
  // handler can re-derive the rect even when the user drags up/left
  // and the rect flips around the origin. The press's client point and
  // slop too: the draft doesn't grow until the pointer passes the slop,
  // and a create that ends inside it is a tap, placing the default size.
  const createStartRef = useRef<{
    x: number;
    y: number;
    clientX: number;
    clientY: number;
    slopPx: number;
    sizing: boolean;
  } | null>(null);
  // What draws the drawing in progress (its pointerType): a pinch takes
  // a finger's back, not a pen's.
  const drawingPointerRef = useRef<string | null>(null);
  // The stroke's press closed a menu that was open (OPEN_MENU): a click that
  // only closes it leaves no dot.
  const closedMenuRef = useRef(false);
  // Snap candidate index built at drag-start.
  const dragSnapIndexRef = useRef<SpatialIndex | null>(null);
  // What the drag is spaced out with, gathered on its first move.
  const spacedRef = useRef<{ drag: DragState["initialRects"]; rects: Rect[] } | null>(null);
  // Lasso fast-path: per-pointer-move append into a ref (no re-render),
  // rAF coalesces visual update + hit-test to ≤60 Hz.
  const lassoPointsRef = useRef<number[] | null>(null);
  const lassoRafRef = useRef<number | null>(null);
  const lastLassoWorldRef = useRef<{ x: number; y: number } | null>(null);

  // A finger on bare board (the touch model). It's a tap until it moves
  // past the touch slop (then it pans from `panFrom`, the camera when it
  // began) or is held for the long-press (`held`: the board menu opens
  // on release, a move draws a marquee). A pen's hold there is one too
  // (onTouchLongPress), held from the start.
  const touchPressRef = useRef<{
    pointerId: number;
    /** "touch", or "pen" for a pen's hold: the palm under it ends only a finger's. */
    pointerType: string;
    clientX: number;
    clientY: number;
    world: Vec2;
    mode: "press" | "pan" | "zoom" | "held";
    /** The camera as its pan or its zoom began. */
    panFrom: Camera | null;
    /** What a tap does (BoardTap); left out, a tap on bare board's. */
    tap?: BoardTap;
    /**
     * The press itself, kept for an object a finger holds on a phone
     * (onTouchLongPress): moved on, it's picked up from there.
     */
    event?: React.PointerEvent;
    /** The object held. */
    heldId?: string;
  } | null>(null);
  // A finger's or a pen's press on an object with the Connector tool
  // (onConnectorPress). Past the pointer's slop it drags a connector
  // out: the object is the source (ringed), a dashed line runs from it to
  // the pointer, and the board pans near an edge. `before` is the source
  // picked before the press, which a pinch puts back.
  const connectorPressRef = useRef<ConnectorPress | null>(null);
  // The latest callbacks, for the cleanups and the long-press handler.
  const onHoldRef = useRef(onHold);
  const cancelTouchPressRef = useRef(cancelTouchPress);
  useEffect(() => {
    onHoldRef.current = onHold;
    cancelTouchPressRef.current = cancelTouchPress;
  }, [onHold, cancelTouchPress]);
  /** Forgets the touch press and hides its hold ring. */
  const endTouchPress = useCallback(() => {
    const press = touchPressRef.current;
    if (!press) return null;
    touchPressRef.current = null;
    if (press.mode === "held") onHoldRef.current?.(null);
    return press;
  }, []);

  // Edge pan (lib/edge-auto-pan): a finger or pen dragging or resizing
  // near the board's edge pans the board, and the gesture follows as if
  // the pointer had moved over the board. Where that pointer is, with its
  // last move's modifiers; null while no gesture is tracked.
  const edgePanPointerRef = useRef<{
    clientX: number;
    clientY: number;
    gridFlip: boolean;
    shiftKey: boolean;
    free: boolean;
  } | null>(null);
  const getEdgePanRectRef = useRef(getEdgePanRect);
  // What can be seen of the page: on the page layout the board runs on
  // below the window (and, scrolled, under the header), where a finger
  // can't reach its edge. Read on the gesture's first tracked move, not on
  // every one: each read forces a layout, and a drag on the board doesn't
  // scroll the page.
  const edgePanVisibleRef = useRef<EdgeRect | null>(null);
  // The latest render's frame step (below), so a frame never runs an old one.
  const edgePanFrameRef = useRef<(dx: number, dy: number) => void>(() => {});
  // The step a finger's or pen's turn is on (snapAngle's magnet), for the
  // rotation it belongs to: a tick sounds as it lands on another.
  const rotationStepRef = useRef<{ of: RotationState; step: number | null } | null>(null);
  const [edgePan] = useState(() =>
    createEdgeAutoPan({
      getEdgeRect: () => {
        const get = getEdgePanRectRef.current;
        return clipEdgeRect(get ? get() : viewportRectRef.current, edgePanVisibleRef.current);
      },
      onPan: (dx, dy) => edgePanFrameRef.current(dx, dy),
    })
  );
  useEffect(() => {
    getEdgePanRectRef.current = getEdgePanRect;
  }, [getEdgePanRect]);
  const stopEdgePan = useCallback(() => {
    edgePan.stop();
    edgePanPointerRef.current = null;
    edgePanVisibleRef.current = null;
  }, [edgePan]);
  // No frame may pan a board that's gone.
  useEffect(() => stopEdgePan, [stopEdgePan]);

  // Two fingers are the pinch's (use-canvas-touch-gestures): it zooms
  // and pans the board. Each finger still reaches this machine as its own
  // pointer, so the first finger's one-finger gesture kept running under
  // the pinch: a two-finger pan cleared the selection and marquee-
  // selected what lay between the fingers, dragged an object by the gap
  // between them, or (hand tool) panned by the jumps between fingers over
  // the pinch's camera. So when a second touch lands, the first finger's
  // gesture is cancelled the way Esc cancels it, what it moved, resized or
  // turned goes back (its undo step with it), the selection goes back to
  // what it was when that finger landed, and touches are ignored here
  // until a fresh first finger starts a new touch.
  const touchIdsRef = useRef<Set<number>>(new Set());
  const multiTouchRef = useRef(false);
  const touchStartSelectionRef = useRef<string[] | null>(null);

  const paper = useBoardPaper();
  const straightenHold = useStraightenHold(() => wetInkApiRef.current?.reset());

  const cancelForPinch = useCallback(() => {
    // Two touches while a pen is down, or just lifted, are the palm under
    // it, not a pinch (lib/palm-rejection: the pinch doesn't run then).
    // They end only what a finger began; the pen's drag, resize, turn,
    // marquee, stroke, shape, connector or pan goes on, and so does the
    // selection it made.
    const palm = inPalmWindow();
    const ends = (pointerType: string | null | undefined) => !palm || pointerType === "touch";
    // The pinch moves the camera now.
    if (!palm) stopEdgePan();
    // A finger's pending long-press and double-tap go with its gesture,
    // and a one-finger pan hands over where it is: its last frame lands
    // now, so the pinch starts from the camera the finger left. A pen's
    // hold stays, its ring up, for its lift to open the board menu.
    cancelTouchPressRef.current?.();
    if (ends(touchPressRef.current?.pointerType) && endTouchPress()?.mode === "pan") {
      throttledSetCamera.flush?.();
    }
    const s = useCanvasStore.getState();
    // Only the objects the gesture touched are written back, never the
    // board's snapshot: a collaborator's edits in the meantime stay, and
    // so do the redo steps (lib/gesture-step). Only a finger's gesture
    // goes back; a mouse's just ends, as it always did, with its change
    // and undo step kept, and the user never sees a pinch that explains
    // the jump back.
    for (const step of [s.drag?.step, s.resize?.step, s.rotation?.step]) {
      if (step?.pointerType === "touch") step.revert();
    }
    const endsDrag = !!s.drag && ends(s.drag.step?.pointerType);
    if (endsDrag) setDrag(null);
    if (s.resize && ends(s.resize.step?.pointerType)) setResize(null);
    if (s.rotation && ends(s.rotation.step?.pointerType)) setRotation(null);
    if (s.marquee && !palm) {
      if (lassoRafRef.current != null) {
        cancelAnimationFrame(lassoRafRef.current);
        lassoRafRef.current = null;
      }
      lassoPointsRef.current = null;
      lastLassoWorldRef.current = null;
      setMarquee(null);
    }
    // A finger's stroke or shape goes; a pen's goes on, as the palm under
    // it is what touched, and a shape's start with it (its tap size, its
    // minimum).
    const keepsDrawing =
      !!s.drawing && (drawingPointerRef.current === "pen" || !ends(drawingPointerRef.current));
    if (s.drawing && !keepsDrawing) {
      setDrawing(null);
      wetInkApiRef.current?.reset();
    }
    if (!keepsDrawing) createStartRef.current = null;
    // A finger's Eraser or Laser drag goes (two fingers pan, and nothing it
    // crossed is erased); a pen's goes on.
    cancelSweeps(ends);
    // A finger's connector, tapped or pulled out, goes back to the source
    // picked before it; a pen's goes on.
    const cp = connectorPressRef.current;
    if (cp && ends(cp.pointerType)) {
      connectorPressRef.current = null;
      if (cp.pointerType === "touch") setPendingConnectorFromId(cp.before);
      setPreviewCursor(null);
    }
    if (endsDrag || !s.drag) dragSnapIndexRef.current = null;
    if (!palm) isPanningRef.current = false;
    if ((endsDrag || !palm) && (dragGuidesRef.current?.length ?? 0) > 0) setDragGuides([]);
    if (palm) {
      // The selection is the pen's from here on: this touch's later
      // cancels (the palm still resting, moving or lifting once its
      // window is over) put back nothing either.
      touchStartSelectionRef.current = null;
      return;
    }
    const before = touchStartSelectionRef.current;
    const now = useCanvasStore.getState().selection;
    if (before && (before.length !== now.length || before.some((id, i) => now[i] !== id))) {
      setSelection([...before]);
    }
  }, [
    stopEdgePan,
    endTouchPress,
    throttledSetCamera,
    setDrag,
    setResize,
    setRotation,
    setMarquee,
    setDrawing,
    setDragGuides,
    setSelection,
    setPendingConnectorFromId,
    setPreviewCursor,
    dragGuidesRef,
    wetInkApiRef,
    cancelSweeps,
  ]);

  // Native listeners: a pointerdown reaches them before React's delegated
  // handlers (below, and the object presses), so the cancel runs first and
  // those handlers already see the latch. As it's captured, not as it
  // bubbles: the cancel renders, and @use-gesture binds its listeners to
  // the viewport again on every render. Beside those, that lost it this
  // very press, and a pinch that began with a finger on a selected note
  // never zoomed. Lifts are tracked on the window, where they arrive
  // wherever the finger is.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const ids = touchIdsRef.current;
    const onDown = (e: PointerEvent) => {
      // A pen on the board: fingers work no objects from now on
      // (lib/palm-rejection). A touch that began before it (a palm that
      // landed first, both its contacts down) has nothing left to put
      // back: what the pen selects is the selection now, so a pinch that
      // touch makes once the pen's window is over restores nothing.
      if (e.pointerType === "pen") {
        notePenOnBoard();
        touchStartSelectionRef.current = null;
      }
      if (e.pointerType !== "touch") return;
      if (e.isPrimary || ids.size === 0) {
        // A fresh first finger: a new touch. One that's a palm under a
        // pen selects nothing, so a pinch it turns into (a second contact
        // landing once the pen's window is over) has nothing to put back:
        // the selection is the pen's.
        ids.clear();
        multiTouchRef.current = false;
        touchStartSelectionRef.current = ignoresTouch(e.pointerType)
          ? null
          : [...useCanvasStore.getState().selection];
      }
      ids.add(e.pointerId);
      if (ids.size >= 2 && !multiTouchRef.current) {
        multiTouchRef.current = true;
        cancelForPinch();
      }
    };
    const onEnd = (e: PointerEvent) => {
      if (e.pointerType === "touch") ids.delete(e.pointerId);
    };
    el.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onEnd, true);
    window.addEventListener("pointercancel", onEnd, true);
    return () => {
      el.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onEnd, true);
      window.removeEventListener("pointercancel", onEnd, true);
    };
  }, [viewportRef, cancelForPinch]);

  // Board-switch cleanup. Any in-flight gesture on the previous board
  // would otherwise leak into the new one.
  useEffect(() => {
    return () => {
      stopEdgePan();
      setDrag(null);
      setResize(null);
      setRotation(null);
      setMarquee(null);
      setDrawing(null);
      setPendingConnectorFromId(null);
      setDragGuides([]);
      setEditingObjectId(null);
      if (lassoRafRef.current != null) {
        cancelAnimationFrame(lassoRafRef.current);
        lassoRafRef.current = null;
      }
      lassoPointsRef.current = null;
      lastLassoWorldRef.current = null;
      isPanningRef.current = false;
      endTouchPress();
      connectorPressRef.current = null;
      useCanvasStore.getState().setReconnecting(null);
      createStartRef.current = null;
      dragSnapIndexRef.current = null;
      lastPointerRef.current = null;
      cancelSweeps();
      // Clear the wet-ink preview too — without this, a mid-stroke board
      // switch leaves the previous stroke painted on the new board.
      // Intentionally read the LATEST ref value at cleanup time; the
      // wet-ink instance lives for the whole canvas lifetime so the
      // ref is stable by then. (Disable the "ref captured at mount"
      // lint — that's exactly what we DON'T want here.)
      // eslint-disable-next-line react-hooks/exhaustive-deps
      wetInkApiRef.current?.reset();
    };
  }, [
    boardId,
    stopEdgePan,
    endTouchPress,
    setDrag,
    setResize,
    setRotation,
    setMarquee,
    setDrawing,
    setPendingConnectorFromId,
    setDragGuides,
    setEditingObjectId,
    wetInkApiRef,
    cancelSweeps,
  ]);

  // Cancel in-flight interactions when the tab is hidden. Without this,
  // a user who Cmd-Tabs away mid-drag returns to find the canvas stuck
  // in "drag" mode forever (the pointer-up never fires on a backgrounded
  // tab). Visibility-change is a reliable signal for "I'm about to lose
  // pointer events" — cancel cleanly so the next focus is fresh.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const onVisibility = () => {
      if (!document.hidden) return;
      // Only cancel STATE; don't touch the workspace store. The user's
      // partial edits stay where they are (the drag handler already
      // mutated positions as the pointer moved). We just clear the
      // ephemeral state machine.
      stopEdgePan();
      endTouchPress();
      connectorPressRef.current = null;
      cancelSweeps();
      if (drag) setDrag(null);
      if (resize) setResize(null);
      if (rotation) setRotation(null);
      if (marquee) {
        if (lassoRafRef.current != null) {
          cancelAnimationFrame(lassoRafRef.current);
          lassoRafRef.current = null;
        }
        lassoPointsRef.current = null;
        lastLassoWorldRef.current = null;
        setMarquee(null);
      }
      if (drawing) {
        setDrawing(null);
        // Clear the wet-ink preview too — cancelling a mid-flight
        // stylus stroke otherwise leaves the half-drawn ink painted on
        // the overlay canvas (screen-space, so it also stops tracking
        // pan/zoom) until the next completed stroke resets it.
        wetInkApiRef.current?.reset();
      }
      // Read guides via the ref instead of a subscribed selector so
      // this effect doesn't re-mount on every drag-frame guide update.
      if ((dragGuidesRef.current?.length ?? 0) > 0) setDragGuides([]);
      // Defensive: reset spaceHeld too — if the user held Space then
      // Cmd-Tabbed, the keyup fires on the other app and our latch
      // would stay true forever.
      (spaceHeldRef as MutableRefObject<boolean>).current = false;
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [
    stopEdgePan,
    endTouchPress,
    drag,
    resize,
    rotation,
    marquee,
    drawing,
    setDrag,
    setResize,
    setRotation,
    setMarquee,
    setDrawing,
    setDragGuides,
    dragGuidesRef,
    spaceHeldRef,
    wetInkApiRef,
    cancelSweeps,
  ]);

  /** An object and, in a group, its whole group: what a tap or a hold on it selects. */
  const withGroup = useCallback(
    (id: string): string[] => {
      const group = readOnly ? undefined : objectsById.get(id)?.groupId;
      return group ? objects.filter((o) => o.groupId === group).map((o) => o.id) : [id];
    },
    [readOnly, objects, objectsById]
  );

  /** Starts a touch press (touchPressRef) at `e`. */
  const onBoardPress = useCallback(
    (e: React.PointerEvent, tap?: BoardTap) => {
      if (e.pointerType !== "touch" || multiTouchRef.current) return;
      // A resting palm while a pen is down or just lifted (see the palm
      // rejection below).
      if (anyPenActiveRef.current.size > 0 || ignoresTouch(e.pointerType)) return;
      endTouchPress();
      touchPressRef.current = {
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        clientX: e.clientX,
        clientY: e.clientY,
        world: clientToWorld(e.clientX, e.clientY),
        mode: "press",
        panFrom: null,
        ...(tap !== undefined ? { tap } : {}),
        event: e,
      };
      viewportRef.current?.setPointerCapture?.(e.pointerId);
    },
    [anyPenActiveRef, clientToWorld, endTouchPress, viewportRef]
  );

  /**
   * Makes the connector from `fromId` to `toId`, as the mouse's second
   * click does (use-object-interactions), unless the source has gone (it
   * can be deleted while picked).
   */
  const connect = useCallback(
    (fromId: string, toId: string, pointerType: string, side?: Side) => {
      setPendingConnectorFromId(null);
      const live = useWorkspaceStore.getState().whiteboardObjects ?? [];
      if (!live.some((o) => o.id === fromId) || !live.some((o) => o.id === toId)) return;
      const connector = {
        ...makeConnector(
          { boardId, z: claimNextZ(topZRef), author: canvasAuthor() },
          { fromId, toId }
        ),
        ...(side ? { fromAnchor: side } : {}),
      };
      // Its own undo step, as a line's or a Pen stroke's.
      pushSnapshot();
      upsert(connector);
      log(CANVAS_ACTIONS.OBJECT_ADDED, { id: connector.id, type: "connector" });
      // An armed Connector (touch and pen) leaves the new one unselected:
      // the next press picks the next source, not this connector's box.
      // One pulled from a dot changes no tool, and is selected.
      if (side && useCanvasStore.getState().tool !== "connector") {
        setSelection([connector.id]);
      } else if (resetToolAfterUse(setTool, { tool: "connector", pointerType })) {
        setSelection([connector.id]);
      }
    },
    [boardId, topZRef, pushSnapshot, upsert, log, setPendingConnectorFromId, setTool, setSelection]
  );

  const onConnectorPress = useCallback(
    (e: React.PointerEvent, id: string) => {
      if (e.pointerType === "touch" && multiTouchRef.current) return;
      connectorPressRef.current = {
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        fromId: id,
        before: useCanvasStore.getState().pendingConnectorFromId,
        clientX: e.clientX,
        clientY: e.clientY,
        dragging: false,
      };
      viewportRef.current?.setPointerCapture?.(e.pointerId);
    },
    [viewportRef]
  );

  /**
   * A mouse's press on a connection dot or a + of the object `id`
   * (components/connection-dots, sticky-quick-add): past the slop it pulls
   * a connector from that `side`; let go before that, it's a click
   * (`onTap`).
   */
  const onDotPress = useCallback(
    (e: React.PointerEvent, id: string, side: Side, onTap: () => void) => {
      connectorPressRef.current = {
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        fromId: id,
        before: useCanvasStore.getState().pendingConnectorFromId,
        clientX: e.clientX,
        clientY: e.clientY,
        dragging: false,
        dot: { side, onTap },
      };
      viewportRef.current?.setPointerCapture?.(e.pointerId);
    },
    [viewportRef]
  );

  /**
   * use-canvas-touch-gestures' long-press. A board press becomes a hold
   * (true: the hook sends no `contextmenu`). Otherwise the press was on
   * an object and the object menu opens: a tap's edit or deselect that
   * the press set up mustn't run when that finger lifts.
   */
  const onTouchLongPress = useCallback(
    (p: { pointerId: number; clientX: number; clientY: number; pen?: true }) => {
      // The Eraser or the Laser held still (pointing at something): no menu.
      if (sweepOf(p.pointerId)) return true;
      if (p.pen) {
        // A pen held still. On bare board with Select, its marquee (not
        // begun) becomes the hold a finger's press does: lifting opens the
        // board menu there, moving on draws the marquee from where it
        // began. On an object its tap goes and the object menu opens
        // (false). Drawing, pulling a connector, creating: nothing (true).
        const s = useCanvasStore.getState();
        if (s.marquee && tool === "select" && !readOnly && !isPresenting()) {
          if (lassoRafRef.current != null) {
            cancelAnimationFrame(lassoRafRef.current);
            lassoRafRef.current = null;
          }
          lassoPointsRef.current = null;
          lastLassoWorldRef.current = null;
          setMarquee(null);
          touchPressRef.current = {
            pointerId: p.pointerId,
            pointerType: "pen",
            clientX: p.clientX,
            clientY: p.clientY,
            world: clientToWorld(p.clientX, p.clientY),
            mode: "held",
            panFrom: null,
          };
          onHoldRef.current?.({ clientX: p.clientX, clientY: p.clientY });
          return true;
        }
        if (!s.drag) return true;
        if (s.drag.tap) setDrag({ ...s.drag, tap: undefined });
        return false;
      }
      const press = touchPressRef.current;
      if (press && press.pointerId === p.pointerId && press.mode === "press") {
        // Presenting has no board menu: the hold ends the press, so no
        // ring, no buzz, and the lift isn't a tap either.
        if (isPresenting()) {
          endTouchPress();
          return true;
        }
        // A pick's press (Reconnect's) is a tap or a pan, never a hold:
        // lifting picks the object it's on, with no board menu.
        if (typeof press.tap === "function") return true;
        // An editor's press on an object that presses as board (a
        // connector's band): the hold selects it (adds it, in Select
        // more), and its menu opens as on any object (false: the hook
        // sends the marked contextmenu).
        // On a phone the hold picks the object up instead: moved on, it
        // comes along (a finger's plain drag there pans, over objects
        // too: use-object-interactions), and let go where it was, its
        // menu opens.
        if (typeof press.tap === "string" && !readOnly) {
          const id = press.tap;
          const own = withGroup(id);
          const picksUp = isCompactBoardViewport() && objectsById.get(id)?.type !== "connector";
          if (!picksUp) endTouchPress();
          const sel = useCanvasStore.getState().selection;
          if (!sel.includes(id)) {
            const more = useBoardChromeStore.getState().selectMore;
            setSelection(more ? [...sel, ...own.filter((x) => !sel.includes(x))] : own);
          }
          if (!picksUp) return false;
          press.mode = "held";
          press.heldId = id;
          onHoldRef.current?.({ clientX: press.clientX, clientY: press.clientY });
          return true;
        }
        press.mode = "held";
        onHoldRef.current?.({ clientX: press.clientX, clientY: press.clientY });
        return true;
      }
      const d = useCanvasStore.getState().drag;
      if (d?.tap) setDrag({ ...d, tap: undefined });
      return false;
    },
    [
      endTouchPress,
      setDrag,
      setSelection,
      setMarquee,
      clientToWorld,
      tool,
      readOnly,
      sweepOf,
      withGroup,
      objectsById,
    ]
  );

  // ─── Pointer down on empty canvas ────────────────────────────────────
  const onCanvasPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      // A second finger: the pinch's, not a new one-finger gesture.
      if (e.pointerType === "touch" && multiTouchRef.current) return;
      // Palm rejection: if a pen is in contact (tracked at window level
      // by useInputClass), single-finger touch is almost always the
      // user's hand resting on the screen. Drop it before any
      // tool-specific branch fires — including in read-only / commenter
      // mode, where a stray palm could otherwise drop an unwanted
      // comment thread. Two-finger / pinch gestures are picked up by
      // @use-gesture/react on the viewport and aren't routed through
      // this handler, so navigation still works with palm down.
      // The same for a palm still down just after the pen lifts
      // (lib/palm-rejection).
      if (
        (anyPenActiveRef.current.size > 0 && e.pointerType === "touch") ||
        ignoresTouch(e.pointerType)
      ) {
        return;
      }
      // Read-only mode — allow pan via middle-mouse but no other
      // pointer-down side-effects (no marquee, no draw, etc.). In
      // commenter mode we additionally allow dropping a new comment
      // thread by clicking on empty canvas — same flow as the comment
      // tool below.
      if (readOnly) {
        if (e.button === 1) {
          isPanningRef.current = true;
          lastPointerRef.current = { x: e.clientX, y: e.clientY };
          viewportRef.current?.setPointerCapture(e.pointerId);
          return;
        }
        const target = e.target as HTMLElement;
        // BUG-T1-canvas-19: detect empty-canvas via the viewport
        // ref OR any element marked `data-canvas-empty`. The prior
        // `firstChild` heuristic assumed the grid was always there;
        // when grid is hidden, the first child becomes the world
        // layer, so empty clicks were misclassified as object
        // clicks and the comment gesture was dropped.
        const onEmpty =
          target === viewportRef.current ||
          target === viewportRef.current?.firstChild ||
          target?.hasAttribute?.("data-canvas-empty");
        // A finger moves the board for anyone who can't edit it. A
        // commenter drops a thread with it only with the Comment tool
        // (the toggle by the zoom buttons), so a pan never leaves a pin.
        if (e.pointerType === "touch") {
          if (onEmpty && canComment && tool === "comment") {
            const world = clientToWorld(e.clientX, e.clientY);
            const thread = startCommentThread(boardId, world);
            // Its field focuses as it mounts: a finger's keyboard is raised now.
            beginTouchEdit(thread.id);
            upsertCommentThread(thread);
            setActiveCommentThreadId(thread.id);
            resetToolAfterUse(setTool, { tool, pointerType: e.pointerType });
          } else if (onEmpty) {
            onBoardPress(e);
          }
          return;
        }
        // A viewer's left-button drag pans: there's nothing else for it
        // to do on a board they can only look at. Not while presenting,
        // which holds the camera on the frame.
        if (!canComment && e.button === 0 && onEmpty && !isPresenting()) {
          isPanningRef.current = true;
          lastPointerRef.current = { x: e.clientX, y: e.clientY };
          viewportRef.current?.setPointerCapture(e.pointerId);
          return;
        }
        if (canComment && e.button === 0) {
          if (onEmpty) {
            const rect = viewportRectRef.current;
            if (!rect) return;
            // BUG: previously inlined `(client − rect − camera) / zoom`,
            // which INVERTS the camera convention (screen = (world −
            // cam)·zoom, so world = screen/zoom + cam). Any pan/zoom
            // away from the origin dropped the commenter's pin at a
            // mirrored/offset world point. Route through the shared
            // converter so this path can't drift again.
            const world = clientToWorld(e.clientX, e.clientY);
            const thread = startCommentThread(boardId, world);
            // Its field focuses as it mounts: a finger's keyboard is raised now.
            beginTouchEdit(thread.id);
            upsertCommentThread(thread);
            setActiveCommentThreadId(thread.id);
          }
        }
        return;
      }
      const target = e.target as HTMLElement;
      // BUG-T1-canvas-19: same broadened empty-canvas detection here.
      // An armed tool's press on an object comes on through it, to draw
      // over it (onObjectPointerDown, drawsOverObjects), and so does a
      // mouse's press on a locked object, the board's background
      // (lib/locked-background): a marquee or a pan as on bare board.
      if (
        target !== viewportRef.current &&
        target !== viewportRef.current?.firstChild &&
        !target?.hasAttribute?.("data-canvas-empty") &&
        !(objectIdOf(target) !== null && drawsOverObjects({ tool, pointerType: e.pointerType })) &&
        !isPassedPress(e.nativeEvent)
      ) {
        return;
      }

      // Presenting holds the board still, and a finger's drag swipes to
      // another frame (presentation-mode): whatever tool is armed (a
      // finger's Pen stays armed, its dock gone while presenting), a
      // finger's press only taps or swipes. It never draws, makes or pans.
      // The Laser is for presenting: its finger points (the swipe leaves
      // it be, and the bar's arrows still step).
      if (e.pointerType === "touch" && isPresenting() && tool !== "laser") {
        onBoardPress(e);
        return;
      }

      const middleButton = e.button === 1;
      const shouldPan = tool === "hand" || middleButton || spaceHeldRef.current;
      if (shouldPan) {
        isPanningRef.current = true;
        lastPointerRef.current = { x: e.clientX, y: e.clientY };
        viewportRef.current?.setPointerCapture(e.pointerId);
        return;
      }

      // Reconnect waits for a tap on an object: a press on bare board ends
      // it. A finger's tap there does (onCanvasPointerUp), so it can pan to
      // find the object first.
      if (useCanvasStore.getState().reconnecting) {
        if (e.pointerType === "touch") onBoardPress(e);
        else useCanvasStore.getState().setReconnecting(null);
        return;
      }

      if (tool === "select") {
        // A finger on bare board taps, pans or holds (touchPressRef); a
        // mouse or a pen still draws a marquee.
        if (e.pointerType === "touch") {
          onBoardPress(e);
          return;
        }
        // Start a marquee — additive when shift is held. Alt-drag = lasso.
        // A Mac's Ctrl+click is its right-click, which opens the board
        // menu: its press is the right button's, not an added marquee.
        const world = clientToWorld(e.clientX, e.clientY);
        const additive = e.shiftKey || e.metaKey || (e.ctrlKey && !isMacContextClick(e));
        const lasso = e.altKey;
        if (!additive) clearSelection();
        if (lasso) {
          lassoPointsRef.current = [world.x, world.y];
        } else {
          lassoPointsRef.current = null;
        }
        setMarquee({
          startWorld: world,
          currentWorld: world,
          initialSelection: additive ? [...selection] : [],
          additive,
          ...(lasso ? { lassoPoints: [world.x, world.y] } : {}),
        });
        viewportRef.current?.setPointerCapture(e.pointerId);
        return;
      }

      // The right button opens the board's menu as it's let go: it draws
      // and places nothing. Nor do a mouse's Back and Forward (3 and 4),
      // which are the browser's.
      if ((e.button >= 2 && e.button <= 4) || isMacContextClick(e)) return;

      const world = clientToWorld(e.clientX, e.clientY);

      // ─── The Eraser and the Laser: a sweep over what's under them ────
      // Never a selection, a move or an edit of what they cross. A
      // stylus's eraser end erases as the Eraser does with the Pen or the
      // Highlighter armed too, which stays armed for its tip.
      const eraserEnd =
        isStylusEraser(e) && (tool === "freehand" || tool === "highlighter" || tool === "eraser");
      if (tool === "eraser" || tool === "laser" || eraserEnd) {
        const sweep = tool === "laser" ? sweepsRef.current?.laser : sweepsRef.current?.eraser;
        if (!sweep || (e.button !== 0 && !eraserEnd)) return;
        sweep.press(e, world);
        viewportRef.current?.setPointerCapture(e.pointerId);
        return;
      }

      // ─── Drag-to-draw: line / arrow / freehand ───────────────────────
      if (tool === "line" || tool === "arrow" || tool === "freehand" || tool === "highlighter") {
        drawingPointerRef.current = e.pointerType;
        closedMenuRef.current = document.querySelector(OPEN_MENU) !== null;
      }
      // New objects come from lib/create-object: this board, the next z,
      // their maker, and the tool's style as last picked.
      const create = () => ({ boardId, z: claimNextZ(topZRef), author: canvasAuthor() });
      const styles = selectToolStyles(useCanvasStore.getState());
      if (tool === "line" || tool === "arrow") {
        const from = letsGo(e)
          ? null
          : stickAt(
              (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
                (o) => o.boardId === boardId
              ),
              world,
              STICK_PX / useCanvasStore.getState().camera.zoom
            );
        setDrawing({
          ...makeLine(create(), tool, from?.point ?? world, styles.line),
          ...(from ? endFields("start", from) : {}),
        });
        viewportRef.current?.setPointerCapture(e.pointerId);
        return;
      }
      if (tool === "freehand") {
        // Only record per-sample pressure when the user is actually
        // drawing with a stylus. Mouse and finger strokes keep the
        // pre-stylus polyline render path (no `pressures` field) so
        // desktop visual output stays pixel-identical to before. This
        // also keeps the realtime wire format stride-2 for non-stylus
        // strokes, so pre-stylus clients render those correctly.
        const isStylus = e.pointerType === "pen";
        const pressure = e.pressure > 0 ? e.pressure : 0.5;
        // The Pen's colour and width as last picked (the Pen peek, or a
        // stroke restyled on the bar).
        const pen = styles.pen;
        straightenHold.start(e.clientX, e.clientY);
        setDrawing(makeFreehandDraft(create(), world, pen, isStylus ? pressure : undefined));
        if (isStylus) {
          // Prime the low-latency wet-ink layer so the first segment
          // lands on the canvas as soon as the next pointermove fires.
          const color = paper === "light" ? inkOnLight(pen.color) : pen.color;
          wetInkApiRef.current?.begin({ color, width: pen.width });
          wetInkApiRef.current?.push(world.x, world.y, pressure);
        }
        viewportRef.current?.setPointerCapture(e.pointerId);
        return;
      }
      if (tool === "highlighter") {
        // A Pen stroke drawn see-through, as wide all along: no pressures,
        // and no wet ink (its opaque preview would show under the stroke).
        const style = styles.highlighter ?? DEFAULT_TOOL_STYLES.highlighter;
        straightenHold.start(e.clientX, e.clientY);
        setDrawing(makeHighlighterDraft(create(), world, style));
        viewportRef.current?.setPointerCapture(e.pointerId);
        return;
      }

      // ─── Connector tool — click empty canvas cancels the pending source.
      // A finger pans there instead, and its tap cancels it
      // (onCanvasPointerUp).
      if (tool === "connector" && e.pointerType === "touch") {
        onBoardPress(e);
        return;
      }
      if (tool === "connector" && pendingConnectorFromId) {
        setPendingConnectorFromId(null);
        return;
      }

      // ─── Comment tool — drop a new thread pin.
      if (tool === "comment") {
        const thread = startCommentThread(boardId, world);
        // Its field focuses as it mounts: a finger's keyboard is raised now.
        beginTouchEdit(thread.id);
        upsertCommentThread(thread);
        setActiveCommentThreadId(thread.id);
        resetToolAfterUse(setTool, { tool, pointerType: e.pointerType });
        return;
      }

      // ─── Drag-to-create: shape / sticky / text / frame / card ─────────
      // kanban/timer/voting are deliberately NOT drag-to-create because
      // they're composite widgets whose proportions only make sense at
      // known sizes.
      const draws = dragCreates(tool, useCanvasStore.getState().pickedDiagramShape);
      if (draws) {
        const draft = makeDragDraft(create(), draws, world, styles);
        drawingPointerRef.current = e.pointerType;
        createStartRef.current = {
          x: world.x,
          y: world.y,
          clientX: e.clientX,
          clientY: e.clientY,
          slopPx: dragSlopPx(e.pointerType),
          sizing: false,
        };
        setDrawing(draft);
        viewportRef.current?.setPointerCapture(e.pointerId);
        return;
      }

      // Click-only creation for composite widgets (kanban, timer, voting)
      addObjectAt(world.x, world.y);
      // One that opened for its text (a mind map) keeps focus: this very
      // press goes on to give it to the board, which ended the edit.
      if (e.pointerType === "mouse" && useCanvasStore.getState().editingObjectId !== null) {
        window.addEventListener("mousedown", (ev) => ev.preventDefault(), {
          capture: true,
          once: true,
        });
      }
    },
    [
      tool,
      addObjectAt,
      clearSelection,
      clientToWorld,
      selection,
      setMarquee,
      setDrawing,
      pendingConnectorFromId,
      setPendingConnectorFromId,
      boardId,
      upsertCommentThread,
      setTool,
      readOnly,
      canComment,
      setActiveCommentThreadId,
      viewportRef,
      viewportRectRef,
      spaceHeldRef,
      topZRef,
      anyPenActiveRef,
      wetInkApiRef,
      onBoardPress,
      paper,
      straightenHold,
    ]
  );

  // ─── Applying a drag or a resize ─────────────────────────────────────
  // A pointer move applies them, and so does an edge-pan frame (the board
  // moved under a still finger). `world` is the pointer's board point;
  // `byId` gives the objects as they are now.

  /** Moves the dragged objects by the press-to-`world` delta, snapped. */
  const applyDrag = useCallback(
    (
      drag: DragState,
      world: { x: number; y: number },
      // Cmd/Ctrl held: the grid setting flipped for this move.
      gridFlip: boolean,
      byId: ReadonlyMap<string, WhiteboardObject>
    ) => {
      let dx = world.x - drag.startWorld.x;
      let dy = world.y - drag.startWorld.y;
      const ids = Object.keys(drag.initialRects);

      // Union of the proposed (post-delta) rects. Inline min/max
      // normalisation (allocation-free on this hot path): line/arrow
      // rects carry SIGNED w/h, and treating those as extents skewed
      // the union that feeds grid/object snapping whenever the drag
      // included a line drawn toward the top-left.
      const first = drag.initialRects[ids[0]];
      let minX = (first.w < 0 ? first.x + first.w : first.x) + dx,
        minY = (first.h < 0 ? first.y + first.h : first.y) + dy;
      let maxX = minX + Math.abs(first.w),
        maxY = minY + Math.abs(first.h);
      for (let i = 1; i < ids.length; i++) {
        const r = drag.initialRects[ids[i]];
        const nx = (r.w < 0 ? r.x + r.w : r.x) + dx;
        const ny = (r.h < 0 ? r.y + r.h : r.y) + dy;
        if (nx < minX) minX = nx;
        if (ny < minY) minY = ny;
        if (nx + Math.abs(r.w) > maxX) maxX = nx + Math.abs(r.w);
        if (ny + Math.abs(r.h) > maxY) maxY = ny + Math.abs(r.h);
      }
      const proposedUnion = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };

      const gridActive = snapToGridEnabled !== gridFlip;
      if (gridActive) {
        const snapped = snapToGridFn({ x: proposedUnion.x, y: proposedUnion.y }, DEFAULT_GRID_SIZE);
        dx += snapped.x - proposedUnion.x;
        dy += snapped.y - proposedUnion.y;
        proposedUnion.x = snapped.x;
        proposedUnion.y = snapped.y;
      }

      if (snapToObjectsEnabled) {
        const zoomAdjustedTol = Math.max(2, DEFAULT_GUIDE_TOLERANCE / (camera.zoom || 1));
        let others;
        if (dragSnapIndexRef.current) {
          others = dragSnapIndexRef.current.nearby(proposedUnion, zoomAdjustedTol);
        } else {
          const draggingSet = new Set(ids);
          others = contentRects(objects.filter((o) => !draggingSet.has(o.id)));
        }
        const { rect: snappedRect, guides } = snapToObjectsFn(
          proposedUnion,
          others,
          zoomAdjustedTol
        );
        // Then evenly spaced with its neighbours, where no edge holds it.
        if (spacedRef.current?.drag !== drag.initialRects) {
          spacedRef.current = {
            drag: drag.initialRects,
            rects: spacedRects(objects.filter((o) => !drag.initialRects[o.id])),
          };
        }
        const spaced = snapToSpacing(snappedRect, spacedRef.current.rects, {
          tol: zoomAdjustedTol,
          maxGap: SPACING_MAX_PX / (camera.zoom || 1),
          held: {
            x: guides.some((g) => g.orientation === "vertical"),
            y: guides.some((g) => g.orientation === "horizontal"),
          },
        });
        guides.push(...spaced.guides);
        dx += spaced.rect.x - proposedUnion.x;
        dy += spaced.rect.y - proposedUnion.y;
        if (guides.length > 0 || (dragGuidesRef.current?.length ?? 0) > 0) setDragGuides(guides);
      } else if ((dragGuidesRef.current?.length ?? 0) > 0) {
        setDragGuides([]);
      }

      const updates: WhiteboardObject[] = [];
      const now = new Date().toISOString();
      for (const id of ids) {
        const initial = drag.initialRects[id];
        const found = byId.get(id);
        if (!found) continue;
        // A frame under what it carries, from the drag's first move.
        const z = drag.zAtStart?.[id];
        const obj = z === undefined || z === found.z ? found : { ...found, z };
        const nx = initial.x + dx;
        const ny = initial.y + dy;
        // Freehand ink lives in world-absolute `points`; translate
        // them by the same delta or the bbox moves while the ink
        // stays put. Delta is taken vs the CURRENT position (not the
        // initial rect) because points were already shifted by the
        // previous drag frames. Branched ternary (not a conditional
        // spread) so TS keeps the per-type narrowing — `card` has an
        // unrelated numeric `points` field.
        updates.push(
          obj.type === "freehand"
            ? {
                ...obj,
                x: nx,
                y: ny,
                points: translateFlatPoints(obj.points, nx - obj.x, ny - obj.y),
                version: obj.version + 1,
                updatedAt: now,
              }
            : { ...obj, x: nx, y: ny, version: obj.version + 1, updatedAt: now }
        );
      }
      if (updates.length > 0) upsertMany(updates);
    },
    [
      snapToGridEnabled,
      snapToObjectsEnabled,
      camera.zoom,
      objects,
      dragGuidesRef,
      setDragGuides,
      upsertMany,
    ]
  );

  /**
   * An Alt-drag's first move: its copies, made over their originals and
   * selected, take the drag over (lib/drag-copies). The originals stay,
   * and become things to snap to. Null when there's nothing to copy.
   */
  const startCopies = useCallback(
    (asked: DragState): { drag: DragState; byId: Map<string, WhiteboardObject> } | null => {
      const made = makeDragCopies({
        ids: Object.keys(asked.initialRects),
        selection,
        objects,
        boardId,
        author: canvasAuthor(),
        claimZ: (count) => claimZRange(topZRef, count),
      });
      const dragged = made.filter((o) => o.type !== "connector" || made.length === 1);
      if (dragged.length === 0) return null;
      upsertMany(made);
      setSelection(made.map((o) => o.id));
      const next: DragState = {
        ...asked,
        copies: "made",
        zAtStart: undefined,
        initialRects: Object.fromEntries(
          dragged.map((o) => [o.id, { x: o.x, y: o.y, w: o.w, h: o.h }])
        ),
      };
      setDrag(next);
      dragSnapIndexRef.current = buildSpatialIndex(contentRects(objects));
      return { drag: next, byId: new Map(made.map((o) => [o.id, o])) };
    },
    [selection, objects, boardId, topZRef, upsertMany, setSelection, setDrag, dragSnapIndexRef]
  );

  /** Scales the selection's union from its handle to `world`. */
  const applyResize = useCallback(
    (
      resize: ResizeState,
      world: { x: number; y: number },
      // Shift held: a corner keeps the union's proportions.
      shiftKey: boolean,
      byId: ReadonlyMap<string, WhiteboardObject>,
      // Ctrl or Cmd held: a line's end sticks to nothing.
      free = false
    ) => {
      let dx = world.x - resize.startWorld.x;
      let dy = world.y - resize.startWorld.y;
      if (resize.bend) {
        const c = byId.get(resize.objectId);
        if (c?.type !== "connector") return;
        const { axis, from } = resize.bend;
        const snap = BEND_SNAP_PX / useCanvasStore.getState().camera.zoom;
        const bend = bentBy(from, axis, { x: dx, y: dy }, snap);
        if (bend === (c.bend ?? 0)) return;
        upsert({
          ...withBend(c, bend),
          version: c.version + 1,
          updatedAt: new Date().toISOString(),
        });
        return;
      }
      if (resize.lineEnd) {
        const line = byId.get(resize.objectId);
        if (!line) return;
        // From where it was as pressed, so it doesn't jump to the pointer.
        const from = lineEndAt(resize.initialRect, resize.lineEnd);
        const to = { x: from.x + dx, y: from.y + dy };
        const { snapToGrid: grid, camera: cam } = useCanvasStore.getState();
        if (!isLine(line)) return;
        const other = resize.lineEnd === "start" ? "end" : "start";
        const onto =
          shiftKey || free
            ? null
            : stickEndAt(Array.from(byId.values()), to, STICK_PX / cam.zoom, stuckEnd(line, other));
        const next = withLineEnd(
          resize.initialRect,
          resize.lineEnd,
          onto?.point ?? (grid && !shiftKey ? snapToGridFn(to) : to),
          shiftKey
        );
        if (!next) return;
        upsert({
          ...line,
          ...next,
          ...endFields(resize.lineEnd, onto),
          version: line.version + 1,
          updatedAt: new Date().toISOString(),
        } as WhiteboardObject);
        return;
      }
      const union = resize.initialUnion ?? resize.initialRect;
      const initRects = resize.initialRects ?? { [resize.objectId]: resize.initialRect };
      let unx = union.x,
        uny = union.y,
        unw = union.w,
        unh = union.h;
      // One turned object's handles turn with it: the pull is read along
      // its own sides.
      const ids = Object.keys(initRects);
      const only = ids.length === 1 ? byId.get(ids[0]) : undefined;
      const turn = only ? drawnTurn(only) : 0;
      if (turn) ({ x: dx, y: dy } = rotatePoint({ x: dx, y: dy }, { x: 0, y: 0 }, -turn));
      // A side never shrinks under 20, nor is it pushed up to 20 when it
      // starts thinner: a thin line or arrow pulled along by a corner
      // (all a small one has) would jump 20 tall and tilt.
      const minW = Math.min(20, union.w);
      const minH = Math.min(20, union.h);
      if (resize.handle.includes("e")) unw = Math.max(minW, union.w + dx);
      if (resize.handle.includes("s")) unh = Math.max(minH, union.h + dy);
      // A level line has no height to pull, nor an upright one a width: that
      // way it stays where it is.
      if (resize.handle.includes("w") && union.w > 0) {
        unw = Math.max(minW, union.w - dx);
        unx = union.x + (union.w - unw);
      }
      if (resize.handle.includes("n") && union.h > 0) {
        unh = Math.max(minH, union.h - dy);
        uny = union.y + (union.h - unh);
      }
      // Or a finger's photo or embed, or a compact board's "Keep
      // proportions" (the More sheet) either way: lib/resize-proportions.
      const keep = keepsProportions({
        shiftKey,
        pointerType: resize.step?.pointerType,
        objects: Object.keys(initRects).flatMap((id) => byId.get(id) ?? []),
        choice: useBoardChromeStore.getState().keepProportions,
        compact: isCompactBoardViewport(),
      });
      if (keep && union.w > 0 && union.h > 0) {
        const sxR = unw / union.w;
        const syR = unh / union.h;
        const isCorner =
          resize.handle === "nw" ||
          resize.handle === "ne" ||
          resize.handle === "sw" ||
          resize.handle === "se";
        if (isCorner) {
          const s = Math.max(sxR, syR);
          const newW = union.w * s;
          const newH = union.h * s;
          if (resize.handle.includes("w")) unx = union.x + union.w - newW;
          if (resize.handle.includes("n")) uny = union.y + union.h - newH;
          unw = newW;
          unh = newH;
        }
      }
      // It turns about its middle, which the resize has moved: put back so
      // that the side across from the handle stays where it was.
      if (turn) {
        const from = { x: union.x + union.w / 2, y: union.y + union.h / 2 };
        const to = rotatePoint({ x: unx + unw / 2, y: uny + unh / 2 }, from, turn);
        unx = to.x - unw / 2;
        uny = to.y - unh / 2;
      }
      const sx = union.w > 0 ? unw / union.w : 1;
      const sy = union.h > 0 ? unh / union.h : 1;
      const updates: WhiteboardObject[] = [];
      const now = new Date().toISOString();
      for (const [id, ir] of Object.entries(initRects)) {
        const obj = byId.get(id);
        if (!obj) continue;
        const offX = ir.x - union.x;
        const offY = ir.y - union.y;
        const nx = unx + offX * sx;
        const ny = uny + offY * sy;
        // Line/arrow store SIGNED endpoint deltas in w/h — scale them
        // with the sign preserved and WITHOUT the 20-px floor (which
        // would flip an up-left line's direction, relocating an
        // arrowhead to the wrong end). The rest never shrink under 20, or
        // under what they are when they're thinner, as the union above: an
        // underline drawn with the pen jumped 20 tall, its wobble with it.
        const isDelta = obj.type === "line" || obj.type === "arrow";
        const nw = isDelta ? ir.w * sx : Math.max(Math.min(20, ir.w), ir.w * sx);
        const nh = isDelta ? ir.h * sy : Math.max(Math.min(20, ir.h), ir.h * sy);
        // Freehand ink is world-absolute `points`; apply the same
        // affine map the bbox gets. Anchoring on the CURRENT x/w (not
        // the initial rect) keeps points and bbox consistent across
        // frames — each frame maps the previous frame's state. A stroke
        // held straight has no height (or no width), and only moves that way.
        let nextPoints: number[] | undefined;
        if (obj.type === "freehand") {
          const kx = obj.w > 0 ? nw / obj.w : 1;
          const ky = obj.h > 0 ? nh / obj.h : 1;
          const pts = obj.points;
          nextPoints = new Array<number>(pts.length);
          const n = (pts.length >> 1) * 2;
          for (let i = 0; i < n; i += 2) {
            nextPoints[i] = nx + (pts[i] - obj.x) * kx;
            nextPoints[i + 1] = ny + (pts[i + 1] - obj.y) * ky;
          }
          if (pts.length > n) nextPoints[n] = pts[n];
        }
        updates.push({
          ...obj,
          x: nx,
          y: ny,
          w: nw,
          h: nh,
          ...(nextPoints ? { points: nextPoints } : {}),
          // A text box given a width wraps in it from now on.
          ...(obj.type === "text" && obj.autoWidth && Math.abs(nw - ir.w) >= 1
            ? { autoWidth: undefined }
            : {}),
          version: obj.version + 1,
          updatedAt: now,
        } as WhiteboardObject);
      }
      if (updates.length === 1) {
        upsert(updates[0]);
      } else if (updates.length > 1) {
        upsertMany(updates);
      }
    },
    [upsert, upsertMany]
  );

  // A finger's or pen's started drag or resize: the board pans while it
  // is near an edge. The mouse has the wheel and the scrollbars; its drags
  // stay as they were.
  const trackEdgePan = useCallback(
    (e: React.PointerEvent, gridFlip: boolean) => {
      if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
      if (!edgePanPointerRef.current) edgePanVisibleRef.current = readVisibleClientRect();
      edgePanPointerRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        gridFlip,
        shiftKey: e.shiftKey,
        free: letsGo(e),
      };
      edgePan.track(e.clientX, e.clientY);
    },
    [edgePan]
  );

  // An edge-pan frame: the board moves under the still pointer, and the
  // drag or resize follows the pointer's new board point. With nothing
  // left to follow (Esc, a menu), the loop stops.
  const edgePanFrame = useCallback(
    (dx: number, dy: number) => {
      const s = useCanvasStore.getState();
      const at = edgePanPointerRef.current;
      const rect = viewportRectRef.current;
      const cp = connectorPressRef.current;
      const pulling = !!cp && cp.dragging && connectorPressStands(cp);
      if (!at || !rect || (!s.drag && !s.resize && !pulling)) {
        stopEdgePan();
        return;
      }
      // Showing more of the board to the right moves its content left.
      const cam = panBy(s.camera, -dx, -dy);
      setCamera(cam);
      const world = {
        x: (at.clientX - rect.left) / cam.zoom + cam.x,
        y: (at.clientY - rect.top) / cam.zoom + cam.y,
      };
      const byId = new Map(
        (useWorkspaceStore.getState().whiteboardObjects ?? []).map((o) => [o.id, o])
      );
      if (pulling) setPreviewCursor({ ...world, side: cp.dot?.side });
      else if (s.drag) applyDrag(s.drag, world, at.gridFlip, byId);
      else if (s.resize) applyResize(s.resize, world, at.shiftKey, byId, at.free);
    },
    [viewportRectRef, setCamera, stopEdgePan, applyDrag, applyResize, setPreviewCursor]
  );
  useEffect(() => {
    edgePanFrameRef.current = edgePanFrame;
  }, [edgePanFrame]);

  // ─── Pointer move — pan, marquee, drag, resize, rotation, drawing ───
  const onCanvasPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      // Fingers of a pinch move the camera there, not anything here. The
      // cancel is a no-op once done; it also ends anything a touch began
      // after the latch (state read live, not from this render).
      if (e.pointerType === "touch" && multiTouchRef.current) {
        cancelForPinch();
        return;
      }
      // A palm under a pen (lib/palm-rejection) moves nothing, and what a
      // finger began before the pen landed ends (the cancel, in the
      // palm's window, ends only that).
      if (ignoresTouch(e.pointerType)) {
        cancelForPinch();
        return;
      }
      // Capture latest pointer position BEFORE any early returns so the
      // chat composer + emoji reactions can still spawn at cursor.
      const prev = lastPointerRef.current;
      lastPointerRef.current = { x: e.clientX, y: e.clientY };

      // ─── A connector pulled out ──────────────────────────────────────
      const cp = connectorPressRef.current;
      if (cp && e.pointerId === cp.pointerId) {
        // Cancelled (Esc, Cancel, another tool): the band goes, and the
        // pointer moves nothing else.
        if (!connectorPressStands(cp)) {
          connectorPressRef.current = null;
          setPreviewCursor(null);
          stopEdgePan();
          return;
        }
        if (!cp.dragging) {
          if (
            !pastDragSlop(
              e.clientX - cp.clientX,
              e.clientY - cp.clientY,
              // A dot's click has a mouse's jitter, not a drag, under 4 px.
              cp.dot ? COPY_SLOP_PX : dragSlopPx(cp.pointerType)
            )
          )
            return;
          cp.dragging = true;
          setPendingConnectorFromId(cp.fromId);
        }
        setPreviewCursor({ ...clientToWorld(e.clientX, e.clientY), side: cp.dot?.side });
        trackEdgePan(e, false);
        return;
      }

      // ─── A finger on the board: tap, pan or hold ─────────────────────
      const press = touchPressRef.current;
      if (press && e.pointerId === press.pointerId) {
        const dx = e.clientX - press.clientX;
        const dy = e.clientY - press.clientY;
        if (press.mode !== "pan" && press.mode !== "zoom") {
          if (!pastDragSlop(dx, dy, DRAG_SLOP_PX.touch)) return;
          // Presenting holds the camera on the frame (the wheel, a pinch
          // and the double-tap fit leave it be too): a finger that moves
          // on is no tap, and pans nothing.
          if (isPresenting()) {
            endTouchPress();
            return;
          }
          if (press.mode === "held" && press.heldId !== undefined) {
            // An object held, then moved: it's picked up, from where the
            // finger landed. One that can't be moved (locked) leaves the
            // finger to pan.
            const { event, heldId } = press;
            onHoldRef.current?.(null);
            press.mode = "press";
            touchPressRef.current = null;
            if (event && onPickUp?.(event, heldId)) {
              fire("drag-pickup");
              return;
            }
            touchPressRef.current = press;
            press.heldId = undefined;
          }
          if (press.mode === "held" && !readOnly) {
            // Held, then moved: a marquee from where the finger landed,
            // adding to the selection in Select more.
            endTouchPress();
            const more = useBoardChromeStore.getState().selectMore;
            const initial = more ? [...useCanvasStore.getState().selection] : [];
            if (!more) clearSelection();
            setMarquee({
              startWorld: press.world,
              currentWorld: clientToWorld(e.clientX, e.clientY),
              initialSelection: initial,
              additive: more,
            });
            return;
          }
          if (press.mode === "held") onHoldRef.current?.(null);
          // Right after a tap in the same place, a drag zooms about it, as
          // on a map: one hand can hold the phone and do it.
          press.mode = isSecondTap?.(press.pointerId) ? "zoom" : "pan";
          press.panFrom = useCanvasStore.getState().camera;
        }
        if (press.mode === "zoom") {
          const from = press.panFrom ?? camera;
          const rect = viewportRectRef.current;
          if (!rect) return;
          const about = { x: press.clientX - rect.left, y: press.clientY - rect.top };
          throttledSetCamera(zoomAt(from, about, from.zoom * 2 ** (dy / ZOOM_DRAG_PX)));
          return;
        }
        // From where the finger landed, so the board point under it
        // stays under it.
        throttledSetCamera(panBy(press.panFrom ?? camera, dx, dy));
        return;
      }
      // Pan has priority — it's the only mode that uses the prev value.
      if (isPanningRef.current && prev) {
        const dx = e.clientX - prev.x;
        const dy = e.clientY - prev.y;
        throttledSetCamera(panBy(camera, dx, dy));
        return;
      }

      const world = clientToWorld(e.clientX, e.clientY);

      // Broadcast cursor to peers (throttled inside useCanvasPresence to
      // ~16 fps to stay under Supabase's 10-events/sec budget).
      publish({ cursor: world });
      if (e.pointerType === "touch") fingerShownRef.current = true;

      // ─── The Eraser's or the Laser's drag ────────────────────────────
      const sweep = sweepOf(e.pointerId);
      if (sweep) {
        sweep.move(world);
        return;
      }

      // Track cursor for connector preview when a source is pending.
      if (pendingConnectorFromId) {
        setPreviewCursor(world);
      }

      // ─── Drawing in progress ─────────────────────────────────────────
      if (drawing) {
        if (
          createStartRef.current &&
          (drawing.type === "sticky" ||
            drawing.type === "rect" ||
            drawing.type === "ellipse" ||
            drawing.type === "diamond" ||
            drawing.type === "triangle" ||
            drawing.type === "text" ||
            drawing.type === "frame" ||
            drawing.type === "card")
        ) {
          const start = createStartRef.current;
          if (!start.sizing) {
            if (!pastDragSlop(e.clientX - start.clientX, e.clientY - start.clientY, start.slopPx))
              return;
            start.sizing = true;
          }
          const sx = start.x;
          const sy = start.y;
          let dx = world.x - sx;
          let dy = world.y - sy;
          if (e.shiftKey) {
            const m = Math.max(Math.abs(dx), Math.abs(dy));
            dx = Math.sign(dx) * m;
            dy = Math.sign(dy) * m;
          }
          setDrawing({
            ...drawing,
            x: Math.min(sx, sx + dx),
            y: Math.min(sy, sy + dy),
            w: Math.abs(dx),
            h: Math.abs(dy),
          });
          return;
        }
        if (drawing.type === "line" || drawing.type === "arrow") {
          const onto =
            e.shiftKey || letsGo(e)
              ? null
              : stickEndAt(objects, world, STICK_PX / camera.zoom, stuckEnd(drawing, "start"));
          const at = onto?.point ?? world;
          const dx = at.x - drawing.x;
          const dy = at.y - drawing.y;
          const to = e.shiftKey ? straightened(dx, dy) : { x: dx, y: dy };
          setDrawing({ ...drawing, w: to.x, h: to.y, ...endFields("end", onto) });
        } else if (drawing.type === "freehand" && straightenHold.isStraight()) {
          // Pulled straight: its end follows the pointer.
          setDrawing(straightStroke(drawing, world));
        } else if (drawing.type === "freehand") {
          straightenHold.move(e.clientX, e.clientY);
          // Every sample the move carries (a finger's and a pen's
          // coalesced ones), less a finger's wobble and a mouse's jitter
          // (lib/freehand-sampling).
          const samples = strokeSamples(e.nativeEvent).map((p) => ({
            ...clientToWorld(p.clientX, p.clientY),
            pressure: samplePressure(p),
          }));
          const next = appendStrokeSamples(drawing, samples, {
            pointerType: e.pointerType,
            zoom: camera.zoom,
          });
          if (next) {
            // Feed the wet-ink layer first so the segment paints on the
            // canvas immediately, before React rerenders the SVG path.
            if (next.pressures) {
              for (const p of next.kept) wetInkApiRef.current?.push(p.x, p.y, p.pressure);
            }
            const bbox = boundingBoxOfFlatPoints(next.points);
            setDrawing({
              ...drawing,
              points: next.points,
              ...(next.pressures ? { pressures: next.pressures } : {}),
              x: bbox.x,
              y: bbox.y,
              w: bbox.w,
              h: bbox.h,
            });
          }
          if (e.shiftKey) straightenHold.straighten();
        }
        return;
      }

      // ─── Marquee in progress ─────────────────────────────────────────
      if (marquee) {
        const lassoActive = !!marquee.lassoPoints;
        const LASSO_MAX_POINTS = 1000;
        if (lassoActive) {
          if (!lassoPointsRef.current)
            lassoPointsRef.current = marquee.lassoPoints
              ? marquee.lassoPoints.slice()
              : [world.x, world.y];
          const buf = lassoPointsRef.current;
          if (buf.length < LASSO_MAX_POINTS * 2) {
            const lastX = buf[buf.length - 2];
            const lastY = buf[buf.length - 1];
            const dx = world.x - lastX;
            const dy = world.y - lastY;
            const sizeFactor = 1 + buf.length / 400;
            const minDist = (3 * sizeFactor) / Math.max(0.001, camera.zoom);
            if (dx * dx + dy * dy > minDist * minDist) {
              buf.push(world.x, world.y);
            }
          }
          lastLassoWorldRef.current = world;
          if (lassoRafRef.current == null) {
            lassoRafRef.current = requestAnimationFrame(() => {
              lassoRafRef.current = null;
              const cur = lassoPointsRef.current;
              const latestWorld = lastLassoWorldRef.current;
              const liveMarquee = useCanvasStore.getState().marquee;
              if (!cur || !latestWorld || !liveMarquee) return;
              setMarquee({
                ...liveMarquee,
                currentWorld: latestWorld,
                lassoPoints: cur.slice(),
              });
              if (cur.length >= 6) {
                const hit: string[] = [];
                const hidden = hiddenTopics(objects).ids;
                for (const o of objects) {
                  if (hidden.has(o.id)) continue;
                  // A locked object only when the lasso goes all round it
                  // (lib/locked-background); normalizedRect inside.
                  if (lassoTakes(o, cur, objectsById)) hit.push(o.id);
                }
                const next = liveMarquee.additive
                  ? Array.from(new Set([...liveMarquee.initialSelection, ...hit]))
                  : hit;
                const liveSelection = useCanvasStore.getState().selection;
                if (
                  next.length !== liveSelection.length ||
                  next.some((id, i) => liveSelection[i] !== id)
                ) {
                  setSelection(next);
                }
              }
            });
          }
        } else {
          setMarquee({
            ...marquee,
            currentWorld: world,
          });
          const hit: string[] = [];
          const rect = rectFromCorners(marquee.startWorld, world);
          const hidden = hiddenTopics(objects).ids;
          for (const o of objects) {
            if (hidden.has(o.id)) continue;
            // A locked object only when the marquee holds all of it
            // (lib/locked-background). normalizedRect inside: an up-left
            // line has negative w/h, which made aabbIntersect treat it as
            // an empty interval — the marquee could never select it.
            if (marqueeTakes(o, rect, objectsById)) hit.push(o.id);
          }
          const next = marquee.additive
            ? Array.from(new Set([...marquee.initialSelection, ...hit]))
            : hit;
          if (next.length !== selection.length || next.some((id, i) => selection[i] !== id)) {
            setSelection(next);
          }
        }
        return;
      }

      // ─── Drag in progress ────────────────────────────────────────────
      if (drag) {
        // An Alt-click's jitter makes no copy.
        if (
          drag.copies === "asked" &&
          !pastDragSlop(
            (world.x - drag.startWorld.x) * camera.zoom,
            (world.y - drag.startWorld.y) * camera.zoom,
            COPY_SLOP_PX
          )
        )
          return;
        if (!advanceGesture(drag.step, e.clientX, e.clientY)) return;
        const gridFlip = e.metaKey || e.ctrlKey;
        const copied = drag.copies === "asked" ? startCopies(drag) : null;
        applyDrag(copied?.drag ?? drag, world, gridFlip, copied?.byId ?? objectsById);
        trackEdgePan(e, gridFlip);
        return;
      }

      // ─── Rotation in progress ────────────────────────────────────────
      if (rotation) {
        const dy = world.y - rotation.centerWorld.y;
        const dx = world.x - rotation.centerWorld.x;
        if (Math.hypot(dx, dy) < 1) return;
        if (!advanceGesture(rotation.step, e.clientX, e.clientY)) return;
        const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
        let delta = ((angleDeg - rotation.startAngleDeg + 540) % 360) - 180;
        if (e.shiftKey) delta = snapAngle(delta, "step").angle;
        else if (isTouchOrPen(rotation.step?.pointerType ?? e.pointerType)) {
          // A finger or a pen is drawn onto the steps it nears. Objects
          // that start at one angle land on the step together; with mixed
          // angles, the turn itself does.
          const inits = Object.values(rotation.initialRotations);
          const base = inits.length > 0 && inits.every((r) => r === inits[0]) ? inits[0] : 0;
          const snap = snapAngle(base + delta, "magnet");
          delta = snap.angle - base;
          // One tick each time it lands on a step, none for the step it
          // started on, and none while it stays.
          const held = rotationStepRef.current;
          const was = held?.of === rotation ? held.step : snapAngle(base, "magnet").step;
          if (landedOnStep(was, snap.step)) fire("tick");
          rotationStepRef.current = { of: rotation, step: snap.step };
        }
        const updates: WhiteboardObject[] = [];
        const now = new Date().toISOString();
        for (const [id, initRot] of Object.entries(rotation.initialRotations)) {
          const obj = objectsById.get(id);
          if (!obj) continue;
          let r = initRot + delta;
          r = ((((r + 180) % 360) + 360) % 360) - 180;
          if (r === -180) r = 180;
          updates.push({
            ...obj,
            rotation: r,
            version: obj.version + 1,
            updatedAt: now,
          } as WhiteboardObject);
        }
        if (updates.length === 1) upsert(updates[0]);
        else if (updates.length > 1) upsertMany(updates);
        return;
      }

      // ─── Resize in progress ──────────────────────────────────────────
      if (resize) {
        if (!advanceGesture(resize.step, e.clientX, e.clientY)) return;
        applyResize(resize, world, e.shiftKey, objectsById, letsGo(e));
        trackEdgePan(e, e.metaKey || e.ctrlKey);
        return;
      }
    },
    [
      cancelForPinch,
      endTouchPress,
      isSecondTap,
      onPickUp,
      viewportRectRef,
      stopEdgePan,
      straightenHold,
      readOnly,
      clearSelection,
      camera,
      throttledSetCamera,
      marquee,
      drag,
      resize,
      rotation,
      drawing,
      pendingConnectorFromId,
      setPendingConnectorFromId,
      objects,
      objectsById,
      selection,
      setSelection,
      setMarquee,
      setDrawing,
      upsert,
      upsertMany,
      clientToWorld,
      applyDrag,
      startCopies,
      applyResize,
      trackEdgePan,
      publish,
      setPreviewCursor,
      wetInkApiRef,
      sweepOf,
    ]
  );

  // ─── Pointer up ──────────────────────────────────────────────────────
  const onCanvasPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      // A finger lifted points at nothing: its pointer goes from teammates'
      // screens, once what the lift itself does (the Laser's) is told.
      if (e.pointerType === "touch" && fingerShownRef.current) {
        fingerShownRef.current = false;
        queueMicrotask(() => publish({ cursor: undefined }));
      }
      // A palm under a pen lifting ends what a finger began, never the
      // pen's gesture: its stroke isn't committed under it, nor its pan
      // or edge pan stopped (lib/palm-rejection).
      if (ignoresTouch(e.pointerType)) {
        cancelForPinch();
        if (viewportRef.current?.hasPointerCapture?.(e.pointerId)) {
          viewportRef.current.releasePointerCapture(e.pointerId);
        }
        return;
      }
      isPanningRef.current = false;
      lastPointerRef.current = null;
      stopEdgePan();
      // A pinch's finger lifting commits nothing: its gesture was
      // cancelled when the second finger landed (this render's state may
      // not show that yet, so don't read it).
      if (e.pointerType === "touch" && multiTouchRef.current) {
        cancelForPinch();
        if (viewportRef.current?.hasPointerCapture?.(e.pointerId)) {
          viewportRef.current.releasePointerCapture(e.pointerId);
        }
        return;
      }
      // The Eraser's or the Laser's drag ends: what the Eraser crossed goes,
      // unless the browser took the pointer (a cancel erases nothing).
      const sweep = sweepOf(e.pointerId);
      if (sweep) {
        if (e.type === "pointercancel") sweep.cancel();
        else sweep.lift(clientToWorld(e.clientX, e.clientY));
        if (viewportRef.current?.hasPointerCapture?.(e.pointerId)) {
          viewportRef.current.releasePointerCapture(e.pointerId);
        }
        return;
      }
      // A press on an object with the Connector tool lifting. Pulled out,
      // the connector ends on the object it's let go on; let go on nothing
      // (or its source), the source stays picked for a tap on the target.
      // A tap picks the source, or with a source picked connects the two
      // (the same object again drops it).
      const cp = connectorPressRef.current;
      if (cp && e.pointerId === cp.pointerId) {
        connectorPressRef.current = null;
        if (viewportRef.current?.hasPointerCapture?.(e.pointerId)) {
          viewportRef.current.releasePointerCapture(e.pointerId);
        }
        setPreviewCursor(null);
        // Cancelled on the way (Esc, Cancel, another tool): nothing to make.
        if (!connectorPressStands(cp)) return;
        if (e.type === "pointercancel") {
          setPendingConnectorFromId(cp.before);
          return;
        }
        if (cp.dragging) {
          const world = clientToWorld(e.clientX, e.clientY);
          const target = connectorTargetAt(objects, world);
          // Over a frame's bare body, a dot's connector makes a box in it.
          const bare = !target || (!!cp.dot && isHoldingFrame(target));
          if (cp.dot && bare) {
            setPendingConnectorFromId(null);
            onConnectorDrop?.({
              fromId: cp.fromId,
              side: cp.dot.side,
              world,
              clientX: e.clientX,
              clientY: e.clientY,
            });
          } else if (target && target.id !== cp.fromId) {
            connect(cp.fromId, target.id, cp.pointerType, cp.dot?.side);
          } else if (cp.dot) setPendingConnectorFromId(null);
          return;
        }
        if (cp.dot) {
          cp.dot.onTap();
          return;
        }
        const from = useCanvasStore.getState().pendingConnectorFromId;
        const live = useWorkspaceStore.getState().whiteboardObjects ?? [];
        if (from === cp.fromId) setPendingConnectorFromId(null);
        else if (from && live.some((o) => o.id === from)) connect(from, cp.fromId, cp.pointerType);
        else setPendingConnectorFromId(cp.fromId);
        return;
      }
      // A finger on the board lifting: a pan just ends; a hold opens the
      // board menu where it began; a tap does what the press was for
      // (BoardTap), or is a tap on bare board.
      // A cancelled touch (the browser took it) does nothing.
      const press = touchPressRef.current;
      if (press && e.pointerId === press.pointerId) {
        endTouchPress();
        if (viewportRef.current?.hasPointerCapture?.(e.pointerId)) {
          viewportRef.current.releasePointerCapture(e.pointerId);
        }
        if (e.type === "pointercancel" || press.mode === "pan" || press.mode === "zoom") return;
        if (press.mode === "held" && press.heldId !== undefined) {
          // The object's menu, where the finger held it.
          const at = document.elementFromPoint?.(press.clientX, press.clientY) ?? null;
          const board = viewportRef.current;
          if (!board) return;
          noClickAfterLift();
          dispatchCanvasLongPress(
            at && board.contains(at) ? at : board,
            press.clientX,
            press.clientY
          );
          return;
        }
        if (press.mode === "held") {
          openBoardMenu?.({ clientX: press.clientX, clientY: press.clientY, world: press.world });
          return;
        }
        const tap = press.tap;
        if (tap === null) return;
        if (typeof tap === "function") {
          tap();
          return;
        }
        if (typeof tap === "string") {
          const sel = useCanvasStore.getState().selection;
          const own = withGroup(tap);
          if (!readOnly && useBoardChromeStore.getState().selectMore) {
            const others = sel.filter((id) => !own.includes(id));
            setSelection(sel.includes(tap) ? others : [...others, ...own]);
          } else {
            setSelection(own);
          }
          return;
        }
        // On bare board a tap ends a Reconnect, drops the Connector's
        // source, or (not in Select more, which collects) selects the
        // line, arrow, Pen stroke or connector it just missed
        // (lib/thin-stroke-hit), else clears the selection.
        const live = useCanvasStore.getState();
        if (live.reconnecting) {
          live.setReconnecting(null);
          return;
        }
        if (tool === "connector") {
          if (live.pendingConnectorFromId) setPendingConnectorFromId(null);
          return;
        }
        if (useBoardChromeStore.getState().selectMore) return;
        // Not once a pen has been seen: a finger picks no object then.
        const near = fingerOnlyPans("touch")
          ? null
          : nearestThinStroke(objects, press.world, live.camera.zoom);
        if (near) {
          setSelection([near.id]);
        } else if (live.selection.length > 0) {
          clearSelection();
        }
        return;
      }
      if (marquee) {
        if (lassoRafRef.current != null) {
          cancelAnimationFrame(lassoRafRef.current);
          lassoRafRef.current = null;
        }
        lassoPointsRef.current = null;
        lastLassoWorldRef.current = null;
        setMarquee(null);
      }
      if (drag) {
        // Read live: a long-press on the object drops the tap (the object
        // menu opened instead), which this render may not show yet.
        const tap = (useCanvasStore.getState().drag ?? drag).tap;
        const ids = Object.keys(drag.initialRects);
        let movedAny = false;
        if (ids.length > 0) {
          for (const id of ids) {
            const obj = objectsById.get(id);
            if (!obj) continue;
            const init = drag.initialRects[id];
            if (Math.abs(obj.x - init.x) + Math.abs(obj.y - init.y) > 0.5) {
              movedAny = true;
              break;
            }
          }
        }
        if (ids.length > 0) {
          // The drag's step recorded its snapshot when it started moving
          // — calling pushSnapshot here would capture the post-drag state
          // and undo would be a no-op.
          const copied = drag.copies === "made";
          if (copied) {
            log(CANVAS_ACTIONS.OBJECTS_PASTED, { count: ids.length, action: "duplicate" });
            logActivity(
              "added",
              ids.length === 1
                ? `Copied ${objectsById.get(ids[0])?.type ?? "object"}`
                : `Copied ${ids.length} objects`
            );
          } else if (movedAny) {
            log(CANVAS_ACTIONS.OBJECTS_MOVED, { count: ids.length, ids });
            logActivity(
              "moved",
              ids.length === 1
                ? `Moved ${objectsById.get(ids[0])?.type ?? "object"}`
                : `Moved ${ids.length} objects`
            );
          }
          // ─── Kanban drop-into-column (Phase 26) ─────────────────────
          // After a drag, snap any dropped Card to the Kanban column it
          // landed in. Cards dragged OUT of a kanban have their frameId
          // cleared. Skip rotated kanban frames — axis-aligned bounds
          // check no longer matches what the user sees.
          const cardUpdates: WhiteboardObject[] = [];
          const liveMoves: StoryMove[] = [];
          let liveNote: string | undefined;
          const ws = useWorkspaceStore.getState();
          const dropCtx = { stories: ws.stories, sprints: ws.sprints, dragged: new Set(ids) };
          if (!readOnly)
            for (const id of ids) {
              const obj = objectsById.get(id);
              if (!obj || obj.type !== "card") continue;
              const cx = obj.x + obj.w / 2;
              const cy = obj.y + obj.h / 2;
              const kanban = kanbanAt(objects, { x: cx, y: cy }) ?? undefined;
              // A live board's card is the story's view: a drop in another
              // column of its own Sprint board moves the story (with Undo),
              // and the board then lays the card out in that column. A drop
              // anywhere else changes nothing; the board puts it back. A
              // story card from elsewhere dropped on a Sprint board moves
              // its story by the same rules, and never joins the board.
              const drop = liveDrop(obj, kanban, objectsById, dropCtx);
              if (drop) {
                if (drop.move) liveMoves.push(drop.move);
                else liveNote ??= drop.note;
                continue;
              }
              if (kanban && kanban.columns.length > 0) {
                const newStatus = kanban.columns[columnIndexAt(kanban, cx)];
                if (obj.status !== newStatus || obj.frameId !== kanban.id) {
                  cardUpdates.push({
                    ...obj,
                    status: newStatus,
                    frameId: kanban.id,
                    version: obj.version + 1,
                    updatedAt: new Date().toISOString(),
                  } as WhiteboardObject);
                }
              } else if (obj.frameId) {
                const prev = objectsById.get(obj.frameId);
                if (prev?.type === "kanban") {
                  cardUpdates.push({
                    ...obj,
                    frameId: undefined,
                    version: obj.version + 1,
                    updatedAt: new Date().toISOString(),
                  } as WhiteboardObject);
                }
              }
            }
          // Then the columns it changed stack their cards again, the one
          // a card left closing up (lib/kanban-layout). Not for a kanban
          // dragged with its cards: they keep their places in it.
          if (!readOnly && movedAny) {
            const now = new Map(objectsById);
            for (const u of cardUpdates) now.set(u.id, u);
            const was: WhiteboardObject[] = [];
            for (const id of ids) {
              const obj = objectsById.get(id);
              if (obj?.type === "card") was.push({ ...obj, ...drag.initialRects[id] });
            }
            const cards = was.flatMap((o) => now.get(o.id) ?? []);
            const board = Array.from(now.values());
            const still = new Set(ids);
            for (const { id, patch } of restackEntries(board, {
              cards,
              was: copied ? [] : was,
              still,
            })) {
              const cur = now.get(id);
              if (!cur) continue;
              const at = cardUpdates.findIndex((u) => u.id === id);
              if (at >= 0) cardUpdates[at] = { ...cur, ...patch } as WhiteboardObject;
              else {
                cardUpdates.push({
                  ...cur,
                  ...patch,
                  version: cur.version + 1,
                  updatedAt: new Date().toISOString(),
                } as WhiteboardObject);
              }
            }
            const came = cards.filter((c) => !still.has(c.frameId ?? ""));
            const over = overLimitNote(board, came);
            if (over) sayBoardNote(over);
          }
          // ─── Into and out of frames (lib/frame-membership) ──────────
          // What moved is in the frame it landed in (its frameId), and
          // goes up over a frame drawn over where it landed, so it shows
          // there, with what moved over it in the order it was stacked
          // (raiseOrder). A kanban's hold comes first, above. One step
          // with the drag's.
          const frameUpdates: WhiteboardObject[] = [];
          if (!readOnly && movedAny) {
            const byIdNow = new Map(objectsById);
            for (const u of cardUpdates) byIdNow.set(u.id, u);
            const board = Array.from(byIdNow.values());
            const stamp = new Date().toISOString();
            const changes = new Map<string, NonNullable<ReturnType<typeof frameDropChange>>>();
            for (const id of ids) {
              const cur = byIdNow.get(id);
              const change = cur ? frameDropChange(cur, board, byIdNow) : null;
              if (change) changes.set(id, change);
            }
            const dragged = new Set(ids);
            const up = raiseOrder(
              board.filter((o) => dragged.has(o.id)),
              new Set(ids.filter((id) => changes.get(id)?.raise))
            );
            const base = up.length > 0 ? claimZRange(topZRef, up.length) : 0;
            const raisedTo = new Map(up.map((id, i) => [id, base + i]));
            for (const id of ids) {
              const cur = byIdNow.get(id);
              const change = changes.get(id);
              const z = raisedTo.get(id);
              if (!cur || (!change && z === undefined)) continue;
              const next = {
                ...cur,
                ...(change ? { frameId: change.frameId } : {}),
                ...(z === undefined ? {} : { z }),
              } as WhiteboardObject;
              const at = cardUpdates.findIndex((u) => u.id === id);
              if (at >= 0) cardUpdates[at] = next;
              else frameUpdates.push({ ...next, version: cur.version + 1, updatedAt: stamp });
            }
            // Move frame alone (the More sheet's) is used up by the move.
            const chrome = useBoardChromeStore.getState();
            if (chrome.frameAloneId && ids.includes(chrome.frameAloneId)) {
              chrome.setFrameAloneId(null);
            }
          }
          if (frameUpdates.length > 0) {
            drag.step?.start();
            upsertMany(frameUpdates);
          }
          if (cardUpdates.length > 0) {
            // A press that never moved recorded no step yet: the drop's
            // change still needs one.
            drag.step?.start();
            upsertMany(cardUpdates);
            log(CANVAS_ACTIONS.OBJECT_UPDATED, {
              count: cardUpdates.length,
              action: "kanban-drop",
            });
            // R11-fix: propagate Card.status → linked Story.status when
            // the kanban-drop changed `obj.status`. Bidirectional sync
            // does NOT loop: the signal-bridge fires `story.statusChanged`
            // off the upsert; canvas-client's listener calls upsertCard
            // with status that matches what we just wrote (no-op due to
            // version-equal LWW). Through setStoryStatus, so the story
            // gets its start/done stamps; a custom column that isn't a
            // story status leaves the story as it is.
            for (const updated of cardUpdates) {
              if (updated.type !== "card") continue;
              const ref = updated.sourceRef;
              if (!ref?.entityId || !isStoryStatus(updated.status)) continue;
              if (ref.tool === "story" || ref.tool === "backlog") {
                setStoryStatus(ref.entityId, updated.status);
              }
            }
          }
          if (liveMoves.length > 0) {
            // Its own Cmd+Z step: the drag's snapshot can't take back a
            // story's move (use-object-interactions skips it for a drag of
            // live cards alone).
            const effect = moveSprintStories(liveMoves);
            if (effect) pushUndoEffect?.(effect);
            log(CANVAS_ACTIONS.OBJECT_UPDATED, {
              count: liveMoves.length,
              action: "sprint-board-move",
            });
          } else if (liveNote) {
            sayBoardNote(liveNote);
          }

          // ─── A topic dropped ───────────────────────────────────────
          // On another topic of its map, it hangs from that one, and the
          // map tidies up. Elsewhere it stays where it was let go; in a
          // map that grows both ways, one of the root's own dropped past
          // the root changes sides. Its branch came along (the drag's
          // start), and only the topic dragged, not what it carried, is
          // looked at. Its middle is the drop point; the topmost topic
          // under it takes it, never one of its own branch.
          if (!readOnly) {
            const mindMapUpdates = new Map<string, WhiteboardMindMapNode>();
            const moved = new Set(ids);
            const now = new Date().toISOString();
            for (const id of ids) {
              const dragged = objectsById.get(id);
              if (dragged?.type !== "mindMapNode" || !dragged.parentNodeId) continue;
              if (moved.has(dragged.parentNodeId)) continue;
              const at = { x: dragged.x + dragged.w / 2, y: dragged.y + dragged.h / 2 };
              const hidden = hiddenTopics(objects).ids;
              const family = mindMapFamily(objects, dragged.mindMapId).map(
                (n) => mindMapUpdates.get(n.id) ?? n
              );
              const under = family
                .filter((o) => !moved.has(o.id) && !hidden.has(o.id) && pointInRect(at, o))
                .sort((a, b) => b.z - a.z)[0];
              const saved = under
                ? moveTopic(family, id, under.id, now)
                : switchSide(family, id, now);
              for (const n of saved ?? []) mindMapUpdates.set(n.id, n);
            }
            if (mindMapUpdates.size > 0) {
              drag.step?.start();
              upsertMany(Array.from(mindMapUpdates.values()));
              log(CANVAS_ACTIONS.OBJECT_UPDATED, {
                count: mindMapUpdates.size,
                action: "mindmap-reparent",
              });
            }
          }
        }
        // A finger's move of several objects: easily made when a pan was
        // meant, and the whole selection goes, so offer its Undo.
        const movedSelected = useCanvasStore
          .getState()
          .selection.filter((id) => id in drag.initialRects).length;
        if (
          movedAny &&
          movedSelected >= 2 &&
          drag.step?.pointerType === "touch" &&
          e.type !== "pointercancel"
        ) {
          onUndoable?.(`Moved ${countObjects(movedSelected)}`, drag.step.token);
        }
        // Release the spatial index so the candidate rects can be GC'd;
        // next drag-start rebuilds with fresh objects.
        dragSnapIndexRef.current = null;
        setDrag(null);
        if ((dragGuidesRef.current?.length ?? 0) > 0) setDragGuides([]);
        // A press that never dragged was a tap: a second tap on the only
        // selected object edits it (a selected table, the cell under it),
        // a click on one of several picks it alone, and in Select more a
        // tap on a selected one takes it out.
        if (tap && !drag.step?.started && e.type !== "pointercancel") {
          if (tap.edit) {
            if (tap.at) useCanvasStore.getState().setEditPoint({ id: tap.edit, ...tap.at });
            setEditingObjectId(tap.edit);
          }
          if (tap.only) setSelection(tap.only);
          if (tap.remove) {
            const out = new Set(tap.remove);
            setSelection(useCanvasStore.getState().selection.filter((id) => !out.has(id)));
          }
        }
      }
      // A resize or rotation that never passed its slop (a tap on a handle
      // or the knob) changed nothing, so it goes in no log: the activity
      // stream is stored and sent to everyone on the board. One without a
      // step (set up elsewhere) logs as before.
      if (resize) {
        if (resize.step?.started ?? true) {
          // A text box ends as tall as its text at its new width, or as
          // pulled when that holds it (lib/text-height), once, as the
          // resize ends: in the resize's step, which its undo takes back
          // whole.
          const fitted = resizedTextHeights(
            useWorkspaceStore.getState().whiteboardObjects ?? [],
            resize.initialRects ?? { [resize.objectId]: resize.initialRect },
            resize.handle,
            viewportRef.current,
            new Date().toISOString()
          );
          if (fitted.length > 0) upsertMany(fitted);
          // A resized kanban's cards go with their columns, and a card
          // resized in one makes room for itself (lib/kanban-layout).
          const settled = settledAfterResize(
            (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
              (o) => o.boardId === boardId
            ),
            resize.initialRects ?? { [resize.objectId]: resize.initialRect }
          );
          if (settled.length > 0) upsertMany(settled);
          // One that ended as it began (a text box's foot or top pulled
          // into its text grows back) changed nothing: no undo step, no
          // log.
          if (!resize.step?.dropIfUnchanged()) {
            log(CANVAS_ACTIONS.OBJECT_UPDATED, { id: resize.objectId, action: "resize" });
            const count = resize.initialRects ? Object.keys(resize.initialRects).length : 1;
            logActivity(
              "resized",
              resize.bend
                ? "Bent a connector"
                : count === 1
                  ? `Resized ${objectsById.get(resize.objectId)?.type ?? "object"}`
                  : `Resized ${count} objects`
            );
          }
        }
        setResize(null);
      }
      if (rotation) {
        if (rotation.step?.started ?? true) {
          const count = Object.keys(rotation.initialRotations).length;
          log(CANVAS_ACTIONS.OBJECT_UPDATED, { count, action: "rotate" });
          logActivity("rotated", count === 1 ? `Rotated 1 object` : `Rotated ${count} objects`);
        }
        setRotation(null);
      }
      // Commit drawing-in-progress.
      if (drawing) {
        const isShapeCreate =
          createStartRef.current &&
          (drawing.type === "sticky" ||
            drawing.type === "rect" ||
            drawing.type === "ellipse" ||
            drawing.type === "diamond" ||
            drawing.type === "triangle" ||
            drawing.type === "text" ||
            drawing.type === "frame" ||
            drawing.type === "card");

        if (isShapeCreate && !readOnly) {
          const { x: sx, y: sy, slopPx } = createStartRef.current!;
          // A tap: barely dragged in the board, or (touch, pen) no further
          // on screen than the slop, as a finger's wobble.
          const trivial =
            (drawing.w < 4 && drawing.h < 4) ||
            Math.hypot(drawing.w, drawing.h) * camera.zoom <= slopPx;
          let committed: WhiteboardObject = drawing;
          if (trivial) {
            const DEFAULT_SIZE: Record<string, { w: number; h: number }> = {
              sticky: stickySize(selectToolStyles(useCanvasStore.getState()).sticky),
              rect: shapeSize(
                isShapeObject(drawing) ? shapeKindOf(drawing) : "rect",
                SHAPE_DEFAULT
              ),
              ellipse: { w: SHAPE_DEFAULT.w, h: SHAPE_DEFAULT.h },
              diamond: { w: SHAPE_DEFAULT.w, h: SHAPE_DEFAULT.h },
              triangle: { w: SHAPE_DEFAULT.w, h: SHAPE_DEFAULT.h },
              frame: FRAME_DEFAULT,
              card: CARD_DEFAULT,
            };
            const d = DEFAULT_SIZE[drawing.type] ?? { w: 160, h: 120 };
            committed =
              drawing.type === "text"
                ? // As wide as what's typed, from the pointer.
                  {
                    ...drawing,
                    ...clickedTextBox({ x: sx, y: sy }, drawing.fontSize),
                    autoWidth: true,
                  }
                : ({
                    ...drawing,
                    x: sx - d.w / 2,
                    y: sy - d.h / 2,
                    w: d.w,
                    h: d.h,
                  } as WhiteboardObject);
          } else {
            const MIN_W = drawing.type === "frame" ? 120 : 40;
            const MIN_H = drawing.type === "frame" ? 80 : 30;
            committed = {
              ...drawing,
              w: Math.max(drawing.w, MIN_W),
              h: Math.max(drawing.h, MIN_H),
            } as WhiteboardObject;
          }
          // A card made in a plain kanban's column is in it, as one
          // dropped there would be (lib/kanban-columns); else what's made
          // in a frame is in it, a sticky in its colour, and a frame drawn
          // round what's there goes under it (lib/frame-membership).
          committed = placedNew(withKanbanColumn(committed, objects), objects);
          const typesInto =
            committed.type === "sticky" || committed.type === "text" || committed.type === "card";
          // A kept tool's next note while one is being typed in: that edit
          // ends first, so what was typed there (or a blank new note going
          // again) is a step before this one's. Only now, as it's made: a
          // pinch's first finger, a palm or a press on the edit bar makes
          // nothing, and leaves the edit open.
          if (typesInto) endOpenEdit?.(committed.id);
          const token = pushSnapshot();
          const settled = settledNew(committed, objects);
          if (settled.length > 1) upsertMany(settled);
          else upsert(settled[0]);
          log(CANVAS_ACTIONS.OBJECT_ADDED, { id: committed.id, type: committed.type });
          logActivity("added", `Created ${committed.type}`);
          // A sticky or text box opens for its text: fresh until that edit
          // ends (left empty, it goes again: hooks/use-fresh-edits).
          if (committed.type === "sticky" || committed.type === "text") {
            markFresh?.(committed.id, typeof token === "number" ? token : null);
          }
          // A tool that stays armed (Keep tool selected) leaves the new
          // shape unselected, unless it's one being typed into.
          const armed = toolStaysArmed({ tool, pointerType: e.pointerType });
          if (typesInto || !armed) setSelection([committed.id]);
          // A frame drawn with a mouse asks its name; a finger isn't sent
          // the keyboard for it.
          const names = committed.type === "frame" && !armed && e.pointerType !== "touch";
          if (typesInto || names) setEditingObjectId(committed.id);
          else markPlaced?.(committed.id);
          createStartRef.current = null;
          drawingPointerRef.current = null;
          setDrawing(null);
          // Pointer capture may not have been acquired (e.g. when the user
          // never moved past the trivial-stroke threshold), so guard the
          // release. Calling releasePointerCapture on a pointer we don't
          // hold throws "NotFoundError" and noisily fails the gesture.
          if (viewportRef.current?.hasPointerCapture?.(e.pointerId)) {
            viewportRef.current.releasePointerCapture(e.pointerId);
          }
          resetToolAfterUse(setTool, { tool, pointerType: e.pointerType });
          return;
        }

        const isTrivial =
          drawing.type === "line" || drawing.type === "arrow"
            ? Math.hypot(drawing.w, drawing.h) < 4
            : // A click or a tap leaves a dot, but not one the browser took, or
              // one that closed a menu.
              drawing.type === "freehand"
              ? drawing.points.length < 6 && (e.type === "pointercancel" || closedMenuRef.current)
              : false;
        drawingPointerRef.current = null;
        if (!isTrivial && !readOnly) {
          pushSnapshot();
          // Ink drawn in a frame is in it (lib/frame-membership).
          const made = drawing.type === "freehand" ? finishedStroke(drawing) : drawing;
          upsert(withFrameId(made, objects));
          log(CANVAS_ACTIONS.OBJECT_ADDED, { id: drawing.id, type: drawing.type });
          // An armed Pen, Line or Arrow (touch and pen) leaves its stroke
          // unselected, so the next stroke starts on bare board.
          if (!toolStaysArmed({ tool, pointerType: e.pointerType })) setSelection([drawing.id]);
        }
        // Clear the wet-ink preview now that the committed SVG path is
        // mounted (or that the stroke was trivial and discarded).
        if (drawing.type === "freehand") wetInkApiRef.current?.reset();
        createStartRef.current = null;
        setDrawing(null);
        resetToolAfterUse(setTool, { tool, pointerType: e.pointerType });
      }
      // Same guard as above — pointer-up can fire without a matching
      // capture (e.g. when a click never crosses any gesture threshold).
      if (viewportRef.current?.hasPointerCapture?.(e.pointerId)) {
        viewportRef.current.releasePointerCapture(e.pointerId);
      }
    },
    [
      boardId,
      onConnectorDrop,
      cancelForPinch,
      stopEdgePan,
      endTouchPress,
      withGroup,
      openBoardMenu,
      clearSelection,
      connect,
      clientToWorld,
      setPendingConnectorFromId,
      setPreviewCursor,
      tool,
      camera.zoom,
      marquee,
      drag,
      resize,
      rotation,
      drawing,
      setMarquee,
      setDrag,
      setResize,
      setRotation,
      setDrawing,
      setTool,
      setSelection,
      setEditingObjectId,
      upsert,
      upsertMany,
      log,
      logActivity,
      setDragGuides,
      pushSnapshot,
      pushUndoEffect,
      onUndoable,
      markFresh,
      markPlaced,
      endOpenEdit,
      objectsById,
      objects,
      readOnly,
      viewportRef,
      dragGuidesRef,
      wetInkApiRef,
      topZRef,
      sweepOf,
      publish,
    ]
  );

  return {
    onCanvasPointerDown,
    onCanvasPointerMove,
    onCanvasPointerUp,
    onBoardPress,
    onConnectorPress,
    onDotPress,
    onTouchLongPress,
    dragSnapIndexRef,
    lastPointerRef,
    isPanningRef,
    lassoRafRef,
    lassoPointsRef,
    lastLassoWorldRef,
    multiTouchRef,
  };
}
