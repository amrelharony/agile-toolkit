"use client";

import { useCallback, useEffect, useRef, type RefObject, type MutableRefObject } from "react";
import { buildSpatialIndex, type SpatialIndex } from "@/lib/whiteboard/snap";
import { takesCrop } from "@/lib/whiteboard/image-crop";
import { claimNextZ } from "@/lib/whiteboard/z-order";
import { withBranches } from "@/lib/whiteboard/mind-map-layout";
import { CANVAS_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { normalizedRect } from "@/lib/geometry/bbox";
import type { Rect, Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardObject, WhiteboardSticky } from "@/lib/stores/workspace-types";
import {
  useCanvasStore,
  type CanvasTool,
  type DragState,
  type ResizeHandle,
  type ResizeState,
  type RotationState,
} from "../use-canvas-store";
import { drawsOverObjects, isSweepTool, placesOnBoard } from "../lib/tool-catalog";
import { frameCarry, frameMembers, isHoldingFrame, withFrameId } from "../lib/frame-membership";
import { createGestureStep } from "../lib/gesture-step";
import { canDragCopies } from "../lib/drag-copies";
import {
  isLiveContainer,
  isSprintBoard,
  liveChildrenOf,
  liveContainerOf,
} from "../lib/live-board-ids";
import {
  isClockPatch,
  isUsePatch,
  patchForUse,
  touchesClock,
  type ClockChange,
} from "../lib/widget-use";
import { isPlainKanban } from "../lib/kanban-columns";
import { kanbanCarry } from "../lib/kanban-layout";
import { writeLiveCardEdit } from "../lib/live-card-writer";
import { clockOf } from "../lib/timer-clock";
import { TEXT_HEIGHT_STEP, askTextHeight, changesTextHeight } from "../lib/text-height";
import { alignedX } from "../lib/text-width";
import type { CanvasUndoEffect, ClockSet, UndoToken } from "../use-undo-stack";
import { isInlineEditable, openCrop } from "./use-contextual-shortcuts";
import { useBoardChromeStore } from "./use-board-chrome-store";
import { useStableCallbacks } from "./use-stable-callbacks";
import {
  framePressPassesToBoard,
  isTextBearing,
  pansAsBoard,
  titleTabOf,
} from "../lib/board-hit-test";
import { fingerOnlyPans, ignoresTouch } from "../lib/palm-rejection";
import { canReconnectTo, isConnectable } from "../lib/connector-pick";
import { canvasAuthor } from "../lib/canvas-author";
import { sayBoardNote } from "../lib/board-note";
import { HIDDEN_EDIT_NOTE, WROTE_FIRST_NOTE } from "./use-private-writing";
import {
  PRIVATE_EDIT_SUMMARY,
  isHiddenFrom,
  privateAuthor,
} from "@/lib/whiteboard/private-writing";
import { privateFields } from "@/lib/whiteboard/object-author";
import { isBlankText } from "../lib/fresh-edits";
import { makeSticky } from "../lib/create-object";
import { contentRects } from "../lib/selection-box";
import { canTurn } from "../lib/turn";
import { lineEndAt, withLineEnd, type LineEnd } from "../lib/line-ends";
import { bentBy, connectorPath, withBend } from "../lib/connector-bend";
import { nextStickyRect } from "../lib/next-sticky";
import { isCompactBoardViewport } from "@/lib/layout/breakpoints";
import { lockedHintOnce, passPressToBoard, pressPassesLocked } from "../lib/locked-background";
import { isMacContextClick } from "../lib/secondary-click";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { BoardTap } from "./use-canvas-pointer-machine";

type LogFn = ReturnType<typeof useHistoryLogger>["log"];

/**
 * A finger that lands while another is down belongs to the pinch (the
 * pointer machine's multi-touch latch): it must not select an object,
 * drag one by the gap between the fingers, or grab a handle.
 */
const isPinchFinger = (e: React.PointerEvent, multiTouchRef: RefObject<boolean>) =>
  e.pointerType === "touch" && multiTouchRef.current === true;

/**
 * A finger while frames are presented: presenting holds the board still,
 * and a finger's drag swipes to another frame (presentation-mode), so its
 * press only taps or swipes, whatever tool is armed. A mouse and a pen
 * press as they always have.
 */
const presentingFinger = (e: React.PointerEvent) =>
  e.pointerType === "touch" && useCanvasStore.getState().presentationFrameIndex !== null;

/**
 * Palm rejection (lib/palm-rejection) for a press on an object, a
 * connector or a handle: a palm under a pen presses nothing, and a finger,
 * once a pen has been seen, only moves the board (a board press whose tap
 * does nothing). True when it took the press.
 */
function palmTook(
  e: React.PointerEvent,
  onBoardPress: ((e: React.PointerEvent, tap?: BoardTap) => void) | undefined
): boolean {
  if (ignoresTouch(e.pointerType)) return true;
  if (!fingerOnlyPans(e.pointerType)) return false;
  onBoardPress?.(e, null);
  return true;
}

/** One edit's drafts so far (onSaveDraft). */
interface EditDraft {
  id: string;
  /** The text as the edit began, and as its last draft left it. */
  base: string;
  saved: string;
  /** The edit's undo step, taken by its first draft. */
  step: UndoToken | null;
  /** The room's note as the edit began: private once written in (withEditText). */
  claims: boolean;
}

/** What has one text of its own to draft. A table's and a kanban's editors are of a part of them; a widget's title is set once. */
const DRAFTED: ReadonlySet<WhiteboardObject["type"]> = new Set<WhiteboardObject["type"]>([
  "sticky",
  "text",
  "rect",
  "ellipse",
  "diamond",
  "triangle",
  "frame",
  "card",
  "connector",
  "line",
  "arrow",
  "mindMapNode",
  "diagramShape",
]);

/**
 * The field an object's own text is in. Sticky/text/shape store editable
 * text in `content`; frame/kanban/timer use `label`; card uses `title`;
 * voting uses `question`. Previously a commit always wrote to `content`,
 * producing a phantom `content: text` field on frame edits that never
 * rendered anywhere.
 */
const EDIT_FIELD: Partial<
  Record<WhiteboardObject["type"], "content" | "label" | "title" | "question" | "text">
> = {
  frame: "label",
  kanban: "label",
  timer: "label",
  card: "title",
  voting: "question",
  connector: "label",
  line: "label",
  arrow: "label",
  mindMapNode: "text",
  diagramShape: "label",
};

const editField = (o: WhiteboardObject) => EDIT_FIELD[o.type] ?? "content";

function editText(o: WhiteboardObject): string {
  const raw = (o as unknown as Record<string, unknown>)[editField(o)];
  return typeof raw === "string" ? raw : "";
}

/** The object as the workspace has it now. */
const liveObject = (id: string): WhiteboardObject | undefined =>
  (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id);

/**
 * `obj` with `text` as its text, one version on.
 *
 * A blank sticky written in while private writing is on (a template's
 * starter note, one made before it began) becomes its writer's, as a new
 * one would be: its words never leave here until the reveal
 * (lib/whiteboard/private-writing). One with words already is the room's,
 * and stays so. Left blank (a letter typed and taken back), it stays the
 * room's, or goes back to it if a draft had claimed it.
 */
function withEditText(
  obj: WhiteboardObject,
  text: string,
  draft: EditDraft | null
): WhiteboardObject {
  const next = {
    ...obj,
    [editField(obj)]: text,
    version: obj.version + 1,
    updatedAt: new Date().toISOString(),
  } as WhiteboardObject;
  if (obj.type !== "sticky" || next.type !== "sticky") return next;
  if (isBlankText(text)) {
    if (draft?.claims && isBlankText(draft.base)) delete next.privateBy;
  } else if (obj.privateBy === undefined && isBlankText(obj.content) && !obj.tags?.length) {
    Object.assign(next, privateFields("sticky", canvasAuthor()));
  }
  return next;
}

/**
 * Object-level event handlers wired into `<ObjectRenderer>`,
 * `<SelectionHandles>`, and `<ConnectorLayer>`.
 *
 * Distinct from the canvas-level pointer machine: those handlers
 * fire on the empty viewport; these fire on individual objects (or
 * the resize/rotation handles attached to a selection).
 *
 *  - `onObjectPointerDown` — click an object. Branches: read-only
 *    selects only, hand tool ignores, connector tool runs the two-
 *    click wiring flow, otherwise starts a drag (builds the snap
 *    spatial index into `dragSnapIndexRef` for the pointer-machine
 *    to consume).
 *
 *  - `onObjectDoubleClick` — enter inline-edit mode for text-bearing
 *    objects (sticky / text / shape), a card's title, a frame's name, a
 *    timer's label, a vote's question and a plain kanban's name. With a
 *    board point (a touch double-tap's, or a kanban's column name it was
 *    on) it also edits the table cell or the kanban column under it.
 *
 *  On touch (the touch model), a finger on an unselected frame's or
 *  kanban's body, on an unselected table, or on any object for a
 *  read-only user, is a press on the board (`onBoardPress`, the pointer
 *  machine's): it pans (and its tap selects the table). On a phone so is
 *  one on anything not selected yet: its tap selects it, its hold picks it
 *  up (the pointer machine's onPickUp), and selected, a drag moves it. A second tap on
 *  the only selected text-bearing object edits it; on the selected table,
 *  a tap edits the cell under the finger. In Select more
 *  (use-board-chrome-store) a press adds the object to the selection, a
 *  tap on a selected one takes it out, and a drag moves them all.
 *
 *  - `onEditObject` — Enter's inline edit for a control (the board's
 *    edit API), by id.
 *
 *  - `onCommitObjectEdit` — write edited text back to the right
 *    object field (sticky/text/shape → content, frame/kanban/timer →
 *    label, card → title, voting → question). Bumps version so peers
 *    receive the change.
 *
 *  - `onPatchStyles` — multi-object style patch from the floating
 *    property panel. Snapshots + version-bumps once per batch (a timer's
 *    new length or ±1m is a step whose undo takes back its clock's
 *    change: lib/widget-use).
 *
 *  - `onObjectMutate` — stable per-object adapter passed to every
 *    <ObjectRenderer>. Without identity stability, memoised renderers
 *    blow their cache on every parent re-render (60 Hz during drag).
 *
 *  - `onObjectUse` — the same for a widget's own buttons (a timer's, a
 *    vote's): using it, not editing it, so a locked one still works for
 *    its clock, or its ballots, reveal and rounds (lib/widget-use). A
 *    timer's Start and Pause add no undo step; its Reset and +1m do.
 *
 *  - `onObjectMeasured` — a text box's measured height, saved as its `h`
 *    after a change made here (lib/text-height): part of that change, so
 *    no undo step of its own, and one write for every box measured in
 *    the same render.
 *
 *  - `onConnectorPointerDown` — toggle-select a connector path. No
 *    drag because connectors don't have a draggable bbox.
 *
 *  - `onResizeHandlePointerDown` / `onRotateStart` / `onRotateByDelta`
 *    — gesture initiators for the resize and rotation handles. The
 *    actual pointer-move/up state machine lives in the pointer
 *    machine; these just seed the resize/rotation state.
 *
 * A drag, resize or rotate carries a gesture step (lib/gesture-step):
 * nothing changes until the pointer passes the press's slop, and the
 * undo step is recorded then, by the pointer machine, not on the press.
 */
export function useObjectInteractions(params: {
  // Workspace
  boardId: string;
  objects: readonly WhiteboardObject[];
  objectsById: ReadonlyMap<string, WhiteboardObject>;
  upsert: (obj: WhiteboardObject) => void;
  upsertMany: (objs: WhiteboardObject[]) => void;
  // Selection + tool
  tool: CanvasTool;
  selection: readonly string[];
  setSelection: (ids: string[]) => void;
  toggleSelection: (id: string, additive?: boolean) => void;
  // Ephemeral state
  setDrag: (d: DragState | null) => void;
  setMarquee: (m: null) => void;
  setResize: (r: ResizeState | null) => void;
  setRotation: (r: RotationState | null) => void;
  setEditingObjectId: (id: string | null) => void;
  // Refs (from useViewportSize and the pointer machine)
  viewportRef: RefObject<HTMLDivElement | null>;
  dragSnapIndexRef: MutableRefObject<SpatialIndex | null>;
  topZRef: RefObject<number>;
  /** True while a touch is a pinch (the pointer machine's latch). */
  multiTouchRef: RefObject<boolean>;
  // Coords
  clientToWorld: (clientX: number, clientY: number) => { x: number; y: number };
  // Undo + logging
  pushSnapshot: (effect?: CanvasUndoEffect, clock?: readonly ClockSet[]) => UndoToken | null;
  /** Takes a gesture's step back off when a pinch cancels it (lib/gesture-step). */
  discardSnapshot: (token: UndoToken) => boolean;
  log: LogFn;
  logActivity: (kind: string, summary: string) => void;
  // Mode
  readOnly: boolean;
  /** The pointer machine's touch press on the board (see above). */
  onBoardPress?: (e: React.PointerEvent, tap?: BoardTap) => void;
  /**
   * The pointer machine's press with the Connector tool: a tap (or a
   * click) picks, a drag pulls a connector out.
   */
  onConnectorPress: (e: React.PointerEvent, id: string) => void;
  /**
   * The Comment tool on an object: starts a thread pinned to it, where it
   * was pressed. None for someone who can't comment.
   */
  onCommentOn?: (id: string, at: Vec2, pointerType: string) => void;
}) {
  const {
    boardId,
    objects,
    objectsById,
    upsert,
    upsertMany,
    tool,
    selection,
    setSelection,
    toggleSelection,
    setDrag,
    setMarquee,
    setResize,
    setRotation,
    setEditingObjectId,
    viewportRef,
    dragSnapIndexRef,
    topZRef,
    multiTouchRef,
    clientToWorld,
    pushSnapshot,
    discardSnapshot,
    log,
    logActivity,
    readOnly,
    onBoardPress,
    onConnectorPress,
    onCommentOn,
  } = params;

  /**
   * Reconnect's pick: `targetId` becomes the end of the connector that
   * Reconnect start or end is waiting for (useCanvasStore.reconnecting),
   * one undo step. Something a connector can't end on (the connector
   * itself, the object its other end is on) leaves it waiting; the
   * object it ends on already just ends the wait.
   */
  const reconnectTo = useCallback(
    (targetId: string) => {
      const store = useCanvasStore.getState();
      const r = store.reconnecting;
      if (!r) return;
      const live = useWorkspaceStore.getState().whiteboardObjects ?? [];
      const connector = live.find((o) => o.id === r.connectorId);
      const target = live.find((o) => o.id === targetId);
      if (!connector || connector.type !== "connector") {
        store.setReconnecting(null);
        return;
      }
      if (!canReconnectTo(connector, r.end, target)) return;
      store.setReconnecting(null);
      setSelection([connector.id]);
      const current = r.end === "from" ? connector.fromId : connector.toId;
      if (current === targetId) return;
      pushSnapshot();
      upsert({
        ...connector,
        ...(r.end === "from"
          ? { fromId: targetId, fromAnchor: "auto" }
          : { toId: targetId, toAnchor: "auto" }),
        version: connector.version + 1,
        updatedAt: new Date().toISOString(),
      });
      log(CANVAS_ACTIONS.OBJECT_UPDATED, { id: connector.id, action: "reconnect" });
    },
    [setSelection, pushSnapshot, upsert, log]
  );

  /** A press on an object while Reconnect waits: a finger's tap picks it
   * (and its drag pans), a mouse's or a pen's press does. */
  const pickForReconnect = useCallback(
    (e: React.PointerEvent, id: string) => {
      if (e.pointerType === "touch" && onBoardPress) onBoardPress(e, () => reconnectTo(id));
      else reconnectTo(id);
    },
    [onBoardPress, reconnectTo]
  );

  const onObjectPointerDown = useCallback(
    (e: React.PointerEvent, id: string) => {
      // Presenting holds the board still (presentingFinger): a finger on an
      // object taps it (selects it, so an embed can play) or swipes to
      // another frame, and never drags it along or draws over it. But the
      // Laser's finger points there, over objects as on bare board.
      const presenting = !readOnly && !!onBoardPress && presentingFinger(e) && tool !== "laser";
      // An armed tool (a finger's Pen, Line or Arrow) draws over what's on
      // the board (drawsOverObjects): the press goes on to the board's own
      // handler, which starts the stroke, rather than selecting this.
      if (!readOnly && !presenting && drawsOverObjects({ tool, pointerType: e.pointerType })) {
        return;
      }
      // A locked object is the board's background (lib/locked-background):
      // a mouse's plain press on one that isn't selected goes on to the
      // board as well, which starts a marquee as on bare board. Shift,
      // Cmd or Ctrl, or the right button, still select it.
      if (
        !readOnly &&
        !presenting &&
        tool === "select" &&
        !useCanvasStore.getState().reconnecting &&
        pressPassesLocked(e, objectsById.get(id), objectsById, selection)
      ) {
        passPressToBoard(e.nativeEvent);
        lockedHintOnce();
        return;
      }
      // A frame is a section of the board: a mouse's press on an
      // unselected one's body starts a marquee there, and a tool that puts
      // something on the board puts it there, in the frame (its name tab
      // still takes it: lib/board-hit-test).
      if (
        !readOnly &&
        !presenting &&
        !useCanvasStore.getState().reconnecting &&
        framePressPassesToBoard(e, objectsById.get(id), {
          onTab: titleTabOf(e.target) === id,
          select: tool === "select",
          places: placesOnBoard(tool),
          selection,
        })
      ) {
        passPressToBoard(e.nativeEvent);
        return;
      }
      // The middle button pans over an object too, as on bare board.
      if (e.button === 1) {
        passPressToBoard(e.nativeEvent);
        return;
      }
      e.stopPropagation();
      if (isPinchFinger(e, multiTouchRef)) return;
      if (palmTook(e, onBoardPress)) return;
      // The Comment tool pins a comment to the object it's put on, for an
      // editor and a commenter alike: a finger's tap (its drag pans).
      if (tool === "comment" && onCommentOn && !presenting && e.button === 0) {
        const at = clientToWorld(e.clientX, e.clientY);
        const { pointerType } = e;
        if (pointerType === "touch" && onBoardPress) {
          onBoardPress(e, () => onCommentOn(id, at, pointerType));
        } else onCommentOn(id, at, pointerType);
        return;
      }
      // Read-only: allow selection (so viewers can highlight things
      // to talk about in chat) but block every mutating side-effect.
      // A finger pans for them instead, and selects on a tap.
      if (readOnly) {
        if (e.pointerType === "touch" && onBoardPress) onBoardPress(e, id);
        else setSelection([id]);
        return;
      }
      if (presenting && onBoardPress) {
        onBoardPress(e, id);
        return;
      }
      if (tool === "hand") return;
      if (useCanvasStore.getState().reconnecting) {
        pickForReconnect(e, id);
        return;
      }

      const rightButton = e.button === 2 || isMacContextClick(e);
      // Connector tool — two clicks, or a drag from one to the other.
      if (tool === "connector") {
        const target = objectsById.get(id);
        // Acceptable connector endpoints (lib/connector-pick).
        if (!isConnectable(target)) return;
        // A tap picks the source or joins the two; a drag joins what it
        // starts on and ends on (the pointer machine's press). The right
        // button picks nothing.
        if (!rightButton) onConnectorPress(e, id);
        return;
      }

      // A Mac's Ctrl+click is its right-click (it opens the object menu),
      // so it selects as the right button's press does.
      const additive = e.shiftKey || e.metaKey || (e.ctrlKey && !isMacContextClick(e));
      const touch = e.pointerType === "touch";
      const selectMore = useBoardChromeStore.getState().selectMore;
      // Group selection expansion: clicking any member of a group
      // selects all members of that group. Hold a modifier to bypass
      // the expansion (select just the clicked member).
      const target = objectsById.get(id);
      // A finger on a big frame's body would drag the frame away from
      // under the board it meant to move: until the frame is selected,
      // its body is board (its name tab, the element itself, always
      // grabs it).
      if (touch && tool === "select" && !additive && target && onBoardPress) {
        if (pansAsBoard(target, titleTabOf(e.target) === id, selection)) {
          onBoardPress(e);
          return;
        }
        // An unselected table, dense as it is, is board to a finger too: a
        // drag pans, a tap selects it (adds it, in Select more) and a hold
        // opens its menu. Selected, a tap edits the cell under the finger
        // and a drag moves it (below). Not a group's: that moves as one.
        if (target.type === "table" && !target.groupId && !selection.includes(id)) {
          onBoardPress(e, id);
          return;
        }
        // On a phone the objects fill the screen, so nothing that isn't
        // selected yet comes along with a finger that means to move the
        // board: a drag pans, a tap selects, and a hold picks it up.
        if (isCompactBoardViewport() && !selection.includes(id)) {
          onBoardPress(e, id);
          return;
        }
      }
      const groupId = !additive && target?.groupId ? target.groupId : null;
      const groupMembers = groupId
        ? objects.filter((o) => o.groupId === groupId).map((o) => o.id)
        : null;

      // Decide the new selection synchronously so we can also start
      // dragging immediately without waiting for state to flush.
      let nextSelection: string[];
      // What a tap (no drag) does when the finger lifts (DragState.tap).
      let tap: DragState["tap"];
      if (additive) {
        nextSelection = selection.includes(id)
          ? selection.filter((x) => x !== id)
          : [...selection, id];
      } else if (selectMore) {
        // Select more: a press adds (its whole group); a selected object
        // stays put for a drag of the lot, and leaves on a tap.
        const own = groupMembers && groupMembers.length > 1 ? groupMembers : [id];
        if (selection.includes(id)) {
          nextSelection = [...selection];
          tap = { remove: own };
        } else {
          nextSelection = [...selection, ...own.filter((x) => !selection.includes(x))];
        }
      } else if (selection.includes(id) && selection.length > (groupMembers?.length ?? 1)) {
        // One of several selected: a drag takes them all, and a click
        // that goes nowhere picks this one (or its group) alone.
        nextSelection = [...selection];
        if (!rightButton) tap = { only: groupMembers ?? [id] };
      } else if (groupMembers && groupMembers.length > 1) {
        nextSelection = groupMembers;
      } else if (!selection.includes(id)) {
        nextSelection = [id];
      } else {
        nextSelection = [...selection];
        // A finger's second tap on the only selected object edits it,
        // as a double-click does (not a group's member, nor locked); on a
        // table, the cell it lands on (the edit point TableObject reads),
        // unless one of its cells is edited already (TableObject moves it).
        // A mouse's second click edits a table's cell too, as in a sheet.
        const press = touch || (target?.type === "table" && !rightButton && !e.altKey);
        if (press && selection.length === 1 && target && !target.groupId && !target.locked) {
          if (isTextBearing(target)) tap = { edit: id };
          else if (target.type === "table" && useCanvasStore.getState().editingObjectId !== id) {
            tap = { edit: id, at: clientToWorld(e.clientX, e.clientY) };
          }
        }
      }
      if (nextSelection !== selection) setSelection(nextSelection);
      // The right button only selects, for the menu it opens as it's let
      // go. A drag here would hold the pointer to the board, and the menu
      // would open for the board instead of this object.
      if (rightButton) return;
      // Start a drag (only with select tool and a non-empty selection).
      if (tool !== "select" || nextSelection.length === 0) return;
      const world = clientToWorld(e.clientX, e.clientY);
      const initialRects: Record<string, Rect> = {};
      let anyMovable = false;
      for (const sid of nextSelection) {
        const o = objectsById.get(sid);
        if (!o) continue;
        // Locked objects skip the drag — still selectable.
        if (o.locked) continue;
        // A connector follows what it joins. Carried along with others, its
        // empty box at the board's origin pulled the snapping towards it.
        if (o.type === "connector" && nextSelection.length > 1) continue;
        anyMovable = true;
        initialRects[sid] = { x: o.x, y: o.y, w: o.w, h: o.h };
      }
      if (!anyMovable) {
        // Nothing to drag, so the press is the tap: out of Select more's
        // selection now.
        if (tap?.remove) {
          const out = new Set(tap.remove);
          setSelection(nextSelection.filter((x) => !out.has(x)));
        }
        return;
      }
      // A live board (Sprint board, Story map) carries its cards along,
      // locked ones included: the board lays them out, so they move with
      // it instead of waiting behind until the drag ends.
      for (const sid of Object.keys(initialRects)) {
        if (!isLiveContainer(objectsById.get(sid))) continue;
        for (const child of liveChildrenOf(sid, objects)) {
          initialRects[child.id] ??= { x: child.x, y: child.y, w: child.w, h: child.h };
        }
      }
      // A frame carries what it holds (lib/frame-membership), and a group
      // that crosses its edge whole, but for locked things, which stay
      // put. Alt, or a finger's Move frame alone (the More sheet's, once),
      // moves the frame by itself. It goes under what it carries as the
      // drag starts, so all of it shows over it.
      const zAtStart: Record<string, number> = {};
      const frameAlone = useBoardChromeStore.getState().frameAloneId;
      const draggedFrames = Object.keys(initialRects)
        .map((sid) => objectsById.get(sid))
        .filter(isHoldingFrame)
        .filter((f) => !e.altKey && f.id !== frameAlone);
      if (draggedFrames.length > 0) {
        const held = frameMembers(objects, objectsById);
        for (const f of draggedFrames) {
          const { carried, z } = frameCarry(f, held, objects, objectsById);
          for (const c of carried) initialRects[c.id] ??= { x: c.x, y: c.y, w: c.w, h: c.h };
          if (z !== f.z) zAtStart[f.id] = z;
        }
      }
      // A plain kanban takes its cards along, and whatever else is in it
      // (lib/kanban-layout), by the same rule: not with Alt.
      for (const sid of e.altKey ? [] : nextSelection) {
        if (!initialRects[sid]) continue;
        for (const c of kanbanCarry(objectsById.get(sid), objects)) {
          initialRects[c.id] ??= { x: c.x, y: c.y, w: c.w, h: c.h };
        }
      }
      // A topic takes its branch along, what's folded away with it.
      for (const id of withBranches(Object.keys(initialRects), objects)) {
        const o = objectsById.get(id);
        if (o) initialRects[id] ??= { x: o.x, y: o.y, w: o.w, h: o.h };
      }
      // Snapshot BEFORE the drag starts mutating the store. The
      // pointer-move handler updates positions on every frame, so by
      // pointer-up the store is already at post-drag — snapshot there
      // would record post-drag and Cmd+Z would be a no-op. The step takes
      // it on the first move past the slop, just before the first change.
      //
      // Not for a drag of live board cards alone: the board lays them out
      // again whatever happens, so the snapshot would be an undo step that
      // does nothing. A drop that moves a story records its own step.
      const dragIds = Object.keys(initialRects);
      const step = createGestureStep({
        press: e,
        ids: dragIds,
        recordUndo: !dragIds.every((sid) => liveContainerOf(sid, objectsById)),
        pushSnapshot,
        discardSnapshot,
        upsertMany,
      });
      // Build the snap spatial index ONCE for this drag. The candidate
      // set (every non-dragging object) is invariant during the drag;
      // rebuilding per pointer-move is wasteful.
      const draggingSet = new Set(Object.keys(initialRects));
      dragSnapIndexRef.current = buildSpatialIndex(
        contentRects(objects.filter((o) => !draggingSet.has(o.id)))
      );
      setDrag({
        startWorld: world,
        initialRects,
        step,
        ...(tap ? { tap } : {}),
        // Alt drags copies of what it can, but for a finger, which has no Alt.
        ...(e.altKey &&
        !touch &&
        !additive &&
        canDragCopies(dragIds, objectsById, canvasAuthor()?.id)
          ? { copies: "asked" as const }
          : {}),
        ...(Object.keys(zAtStart).length > 0 ? { zAtStart } : {}),
      });
      viewportRef.current?.setPointerCapture(e.pointerId);
    },
    [
      onBoardPress,
      onConnectorPress,
      onCommentOn,
      pickForReconnect,
      tool,
      selection,
      setSelection,
      clientToWorld,
      objectsById,
      setDrag,
      objects,
      pushSnapshot,
      discardSnapshot,
      upsertMany,
      readOnly,
      viewportRef,
      dragSnapIndexRef,
      multiTouchRef,
    ]
  );

  const onObjectDoubleClick = useCallback(
    (id: string, world?: Vec2) => {
      if (readOnly) return;
      // The Eraser's and the Laser's presses go over what they're on: two
      // of them open nothing, whichever way their double-click comes.
      if (isSweepTool(useCanvasStore.getState().tool)) return;
      const obj = objectsById.get(id);
      if (!obj) return;
      // A teammate's private note has no words here to edit: only its
      // writer opens it, until the reveal.
      if (isHiddenFrom(obj, canvasAuthor()?.id)) {
        sayBoardNote(HIDDEN_EDIT_NOTE);
        return;
      }
      if (takesCrop(obj)) {
        setDrag(null);
        setMarquee(null);
        openCrop(id);
        if (!(selection.length === 1 && selection[0] === id)) setSelection([id]);
        return;
      }
      // A card's title and a frame's name open too. A table opens the
      // cell under a touch double-tap's board point; a mouse's
      // double-click reaches its cells directly (TableObject).
      const editable =
        obj.type === "card" ||
        obj.type === "frame" ||
        // A timer's label, a vote's question, a plain kanban's name or
        // (at a point on its column names) a column's. A Sprint board's
        // name and columns are its sprint's.
        obj.type === "timer" ||
        obj.type === "voting" ||
        isPlainKanban(obj) ||
        (world !== undefined && obj.type === "table") ||
        obj.type === "sticky" ||
        obj.type === "text" ||
        obj.type === "rect" ||
        obj.type === "ellipse" ||
        obj.type === "diamond" ||
        obj.type === "triangle" ||
        // Connectors, lines and arrows: a double-click anywhere on one
        // opens its label.
        obj.type === "connector" ||
        obj.type === "line" ||
        obj.type === "arrow" ||
        // Mind-map nodes: double-click opens the node's text editor.
        obj.type === "mindMapNode" ||
        // Diagram shapes: double-click edits the label.
        obj.type === "diagramShape";
      if (!editable) return;
      if (obj.locked) return;
      // A double-tap on a table whose cell is edited: its first tap moved
      // the editor to the cell already (TableObject), and this one would
      // only leave a point behind for the next edit to open at.
      if (obj.type === "table" && useCanvasStore.getState().editingObjectId === id) return;
      // Bail out of any pre-edit gestures so the textarea isn't
      // fighting a drag mid-mount.
      setDrag(null);
      setMarquee(null);
      // A table opens the cell under the finger, a kanban the column name
      // (TableObject and KanbanObject read it).
      useCanvasStore
        .getState()
        .setEditPoint(
          world && (obj.type === "table" || obj.type === "kanban") ? { id, ...world } : null
        );
      setEditingObjectId(id);
      // Make sure the object is selected so selection chrome lines up
      // with the editor (and post-edit Esc clears something sane).
      if (!(selection.length === 1 && selection[0] === id)) {
        setSelection([id]);
      }
    },
    [readOnly, objectsById, selection, setSelection, setDrag, setMarquee, setEditingObjectId]
  );

  /**
   * Enter's edit (useEnterEditShortcut) from a control, by id: the same
   * types, any object rather than only the selection, which it becomes.
   * False when the object can't be edited (gone, locked, no editor).
   */
  const onEditObject = useCallback(
    (id: string): boolean => {
      if (readOnly) return false;
      const obj = objectsById.get(id);
      if (!obj || obj.locked) return false;
      const crops = takesCrop(obj);
      if (!crops && !isInlineEditable(obj)) return false;
      setDrag(null);
      setMarquee(null);
      useCanvasStore.getState().setEditPoint(null);
      if (crops) openCrop(id);
      else setEditingObjectId(id);
      if (!(selection.length === 1 && selection[0] === id)) setSelection([id]);
      return true;
    },
    [readOnly, objectsById, selection, setSelection, setDrag, setMarquee, setEditingObjectId]
  );

  /**
   * What this person wrote in a blank sticky that a teammate made theirs
   * first, while the editor here was open on it (their words claimed it:
   * the commit below): kept in a new note of this person's beside it, in
   * its colour, as a chain's next would be (lib/next-sticky), and said.
   * Theirs keeps their words; neither's are dropped.
   */
  const draftRef = useRef<EditDraft | null>(null);
  /** The open editor's object, and its text as it opened (kept in step below). */
  const openedRef = useRef<{ id: string; text: string } | null>(null);
  /**
   * What an edit of `obj` that ends with `text` leaves in it. With nothing
   * typed since its editor opened, or since its last draft, that's the words
   * it has now: a teammate may write in one left open and idle
   * (hooks/use-edit-draft), and so may another tab. A note's own draft and a
   * teammate's words are both kept, by the commit.
   */
  const wordsLeftIn = useCallback((obj: WhiteboardObject, text: string): string => {
    const draft = draftRef.current?.id === obj.id ? draftRef.current : null;
    if (draft && obj.type === "sticky") return text;
    const opened = openedRef.current?.id === obj.id ? openedRef.current.text : null;
    const had = draft ? draft.saved : opened;
    if (had === null) return text;
    const untouched = text === had || (isBlankText(text) && isBlankText(had));
    return untouched ? editText(obj) : text;
  }, []);
  const keepBeside = useCallback(
    (taken: WhiteboardSticky, text: string) => {
      const rect = nextStickyRect(taken, "right", objects);
      const note: WhiteboardObject = withFrameId(
        {
          ...makeSticky({ boardId, z: claimNextZ(topZRef), author: canvasAuthor() }, rect, {
            content: text,
            style: { color: taken.color, fontSize: taken.fontSize, fontFamily: taken.fontFamily },
          }),
          ...(taken.textColor ? { textColor: taken.textColor } : {}),
        },
        objects
      );
      pushSnapshot();
      upsert(note);
      log(CANVAS_ACTIONS.OBJECT_ADDED, { id: note.id, type: note.type });
      logActivity("added", "Created sticky");
      setSelection([note.id]);
      sayBoardNote(WROTE_FIRST_NOTE);
    },
    [boardId, objects, topZRef, pushSnapshot, upsert, log, logActivity, setSelection]
  );

  const onCommitObjectEdit = useCallback(
    (id: string, typed: string) => {
      // The edit ends, if it's still this object's: an editor's late
      // commit (its blur or unmount after the next note's editor opened,
      // a chain's) never closes another's.
      const endEdit = () => {
        if (useCanvasStore.getState().editingObjectId === id) setEditingObjectId(null);
      };
      // ReadOnly defense-in-depth: even though Enter/double-click are
      // gated, if an InlineEditor somehow surfaces (e.g. DOM hack),
      // refuse to commit. Still clear the edit flag so the UI doesn't
      // get stuck.
      if (readOnly) {
        endEdit();
        return;
      }
      const draft = draftRef.current?.id === id ? draftRef.current : null;
      // With a draft saved, this render's copy may be from before it.
      const obj = (draft && liveObject(id)) || objectsById.get(id);
      const left = obj ? wordsLeftIn(obj, typed) : typed;
      // A name of spaces alone is none: "Frame" or "Card title" shows again.
      const text = obj && EDIT_FIELD[obj.type] && isBlankText(left) ? "" : left;
      draftRef.current = null;
      if (!obj) {
        endEdit();
        return;
      }
      // A teammate's private note never takes words from here: it has
      // none to show, and they're its writer's alone until the reveal.
      // Only an editor open before it was theirs commits to one (a blank
      // note they wrote in first): what was written here goes in a new
      // note beside it, never lost.
      if (isHiddenFrom(obj, canvasAuthor()?.id)) {
        if (obj.type === "sticky" && !isBlankText(text)) keepBeside(obj, text);
        else if (useCanvasStore.getState().editingObjectId === id) sayBoardNote(HIDDEN_EDIT_NOTE);
        endEdit();
        return;
      }
      // A Sprint board card's title is its story's: save it there (the
      // card shows what the story took). Other live children are locked.
      if (obj.type === "card") {
        const live = liveContainerOf(id, objectsById);
        if (live) {
          if (isSprintBoard(live) && text !== obj.title) {
            const { patch, effect } = writeLiveCardEdit(obj, { title: text });
            if (Object.keys(patch).length > 0) {
              // Cmd+Z puts the story's title back too, or the board would
              // only show the new one again.
              pushSnapshot(effect ?? undefined);
              upsert({
                ...obj,
                ...patch,
                version: obj.version + 1,
                updatedAt: new Date().toISOString(),
              });
              log(CANVAS_ACTIONS.OBJECT_UPDATED, { id, action: "edit-text" });
            }
          }
          endEdit();
          return;
        }
      }
      const current = editText(obj);
      // A teammate wrote in it after this edit's last draft (two editors
      // open on it at once: lib/board-typing holds the second one shut, but
      // not one opened in the same breath). Theirs stays; mine goes beside it.
      if (draft && current !== draft.saved && current !== text && obj.type === "sticky") {
        if (!isBlankText(text) && text !== draft.base) keepBeside(obj, text);
        endEdit();
        return;
      }
      const changed = text !== (draft ? draft.base : current);
      // Typed and taken back: the draft's undo step has nothing to undo.
      if (draft?.step && !changed) discardSnapshot(draft.step);
      if (current !== text) {
        if (!draft) pushSnapshot();
        const next = withEditText(obj, text, draft);
        // A text box's foot moves with its text: it saves its height once
        // the new text shows (lib/text-height).
        if (obj.type === "text") askTextHeight(id, next.version);
        upsert(next);
      }
      if (changed) {
        log(CANVAS_ACTIONS.OBJECT_UPDATED, { id, action: "edit-text" });
        // Truncate preview to 40 chars so a 5kb sticky doesn't bloat
        // the activity stream. A private note's words stay out of it
        // (lib/whiteboard/private-writing): the line goes to the room.
        const hidden = privateAuthor(liveObject(id) ?? obj) !== undefined;
        const preview = hidden ? "" : text.trim().slice(0, 40);
        logActivity(
          "edited",
          hidden
            ? PRIVATE_EDIT_SUMMARY
            : preview
              ? `Edited ${obj.type}: "${preview}${text.length > 40 ? "…" : ""}"`
              : `Edited ${obj.type} (cleared text)`
        );
      }
      endEdit();
    },
    [
      objectsById,
      upsert,
      log,
      logActivity,
      pushSnapshot,
      discardSnapshot,
      setEditingObjectId,
      readOnly,
      keepBeside,
      wordsLeftIn,
    ]
  );

  /**
   * What's typed so far in `id`'s open editor, saved as it goes
   * (hooks/use-edit-draft): part of the edit its commit ends, so the first
   * one takes that edit's one undo step, and the activity line waits for
   * the end. A note a teammate has written in since, a note of theirs in
   * private writing, and a Sprint board's card (its story's title) wait
   * for the commit, which knows what to do with each.
   */
  const onSaveDraft = useCallback(
    (id: string, text: string) => {
      if (readOnly) return;
      const obj = liveObject(id);
      if (!obj || !DRAFTED.has(obj.type) || isHiddenFrom(obj, canvasAuthor()?.id)) return;
      if (obj.type === "card" && liveContainerOf(id, objectsById)) return;
      const current = editText(obj);
      let draft = draftRef.current?.id === id ? draftRef.current : null;
      if (draft ? current !== draft.saved : current === text) return;
      if (!draft) {
        const blankRoomNote = obj.type === "sticky" && obj.privateBy === undefined;
        draft = { id, base: current, saved: current, step: pushSnapshot(), claims: blankRoomNote };
        draftRef.current = draft;
      }
      const next = withEditText(obj, text, draft);
      if (obj.type === "text") askTextHeight(id, next.version);
      upsert(next);
      draft.saved = text;
    },
    [readOnly, objectsById, pushSnapshot, upsert]
  );
  /** A new note's edit ended blank after all: the drafts of it go, with their step. */
  const onDropDraft = useCallback(
    (id: string) => {
      const draft = draftRef.current;
      if (draft?.id !== id) return;
      draftRef.current = null;
      if (draft.step) discardSnapshot(draft.step);
      const obj = liveObject(id);
      if (obj && editText(obj) === draft.saved) upsert(withEditText(obj, draft.base, draft));
    },
    [discardSnapshot, upsert]
  );
  // An edit that ended with no commit (its object gone, another board), and
  // the text the next one opens with.
  const editingNow = useCanvasStore((s) => s.editingObjectId);
  useEffect(() => {
    if (draftRef.current && draftRef.current.id !== editingNow) draftRef.current = null;
    const obj = editingNow === null ? undefined : liveObject(editingNow);
    openedRef.current = obj ? { id: obj.id, text: editText(obj) } : null;
  }, [editingNow]);

  const onPatchStyles = useCallback(
    (
      entries: { id: string; patch: Partial<WhiteboardObject> }[],
      /** What the edit changed elsewhere (a Sprint board card's story), for Cmd+Z. */
      effect?: CanvasUndoEffect
    ): UndoToken | null => {
      // ReadOnly: a viewer's or a commenter's property bar has nothing
      // that patches (only a card's Details and the random pick), but
      // defense-in-depth against a hacked DOM or a stray caller.
      if (readOnly) return null;
      if (entries.length === 0) return null;
      const updates: WhiteboardObject[] = [];
      // A timer's new length or ±1m from the bar sets its clock: the
      // step's undo takes that back too (use-undo-stack).
      const clock: ClockSet[] = [];
      for (const { id, patch } of entries) {
        const obj = objectsById.get(id);
        if (!obj) continue;
        // A locked object keeps its style; a locked timer still takes a
        // new length or ±1m from the bar, its clock alone, and a locked
        // vote its Reveal and New round (lib/widget-use).
        if (obj.locked && !isUsePatch(obj, patch)) continue;
        const next = {
          ...obj,
          ...patch,
          version: obj.version + 1,
          updatedAt: new Date().toISOString(),
        } as WhiteboardObject;
        if (next.type === "timer" && touchesClock(obj, patch)) {
          clock.push({ id, clock: clockOf(next) });
        }
        // A new size, font, weight or width moves a text box's foot.
        if (next.type === "text" && changesTextHeight(patch)) askTextHeight(id, next.version);
        updates.push(next);
      }
      if (updates.length === 0) return null;
      const token = clock.length > 0 ? pushSnapshot(effect, clock) : pushSnapshot(effect);
      upsertMany(updates);
      log(CANVAS_ACTIONS.OBJECT_UPDATED, { count: updates.length, action: "style" });
      return token ?? null;
    },
    [objectsById, upsertMany, log, pushSnapshot, readOnly]
  );

  // Stable per-object onMutate adapter — passed to every
  // <ObjectRenderer> so the memoised renderer doesn't blow its cache
  // on identity churn. The JSX used to create a fresh arrow on every
  // parent render, defeating memoisation at 60 Hz during drag (60_000
  // ObjectRenderer reconciliations / sec at 1000 objects). Stabilising
  // this callback identity drops that to just the ~20 objects that
  // actually changed each frame.
  const onObjectMutate = useCallback(
    (id: string, patch: Partial<WhiteboardObject>) => onPatchStyles([{ id, patch }]),
    [onPatchStyles]
  );

  // A widget used, not edited (lib/widget-use): a locked timer still
  // starts, pauses, resets and takes ±1m, and a locked vote still takes
  // ballots, its reveal and a new round; nothing else of a locked one
  // changes. A
  // timer's Start, Pause and end are live (`change` "live"): no undo
  // step. Its Reset and +1m ("step") are a step whose undo takes back
  // that change; a ballot is one too, as it was. Read from the store, as
  // a vote is cast: two presses in one render must not write over each
  // other.
  const onObjectUse = useCallback(
    (
      id: string,
      patch: Partial<WhiteboardObject>,
      change: ClockChange = "live"
    ): UndoToken | null => {
      if (readOnly) return null;
      const obj =
        (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id) ??
        objectsById.get(id);
      if (!obj) return null;
      const next = obj.locked ? patchForUse(obj, patch) : patch;
      if (!next || Object.keys(next).length === 0) return null;
      const used = {
        ...obj,
        ...next,
        version: obj.version + 1,
        updatedAt: new Date().toISOString(),
      } as WhiteboardObject;
      let token: UndoToken | null = null;
      if (!isClockPatch(obj, next)) token = pushSnapshot();
      else if (change === "step" && used.type === "timer") {
        token = pushSnapshot(undefined, [{ id, clock: clockOf(used) }]);
      }
      upsert(used);
      log(CANVAS_ACTIONS.OBJECT_UPDATED, { id, action: "use" });
      // The step's token (none for a live clock), for an Undo toast.
      return token ?? null;
    },
    [readOnly, objectsById, pushSnapshot, upsert, log]
  );

  // Text boxes' measured heights (TextObject), written together once the
  // render that measured them is done: a bar's new size on ten boxes is
  // one write. No undo step: the change that moved their feet made one,
  // and its undo puts the old height back with the old text.
  // An auto box (lib/text-width) gives its width too.
  const measuredRef = useRef<Map<string, { h: number; w?: number }> | null>(null);
  const onObjectMeasured = useCallback(
    (id: string, h: number, w?: number) => {
      if (readOnly) return;
      if (measuredRef.current) {
        measuredRef.current.set(id, { h, w });
        return;
      }
      const measured = new Map([[id, { h, w }]]);
      measuredRef.current = measured;
      queueMicrotask(() => {
        measuredRef.current = null;
        const now = new Date().toISOString();
        const updates: WhiteboardObject[] = [];
        for (const o of useWorkspaceStore.getState().whiteboardObjects ?? []) {
          const to = measured.get(o.id);
          if (to === undefined || o.type !== "text" || o.locked) continue;
          const w = o.autoWidth && to.w !== undefined ? to.w : o.w;
          if (w === o.w && Math.abs(o.h - to.h) < TEXT_HEIGHT_STEP) continue;
          updates.push({
            ...o,
            x: alignedX(o, w),
            w,
            h: to.h,
            version: o.version + 1,
            updatedAt: now,
          });
        }
        if (updates.length > 0) upsertMany(updates);
      });
    },
    [readOnly, upsertMany]
  );

  const onConnectorPointerDown = useCallback(
    (id: string, e: React.PointerEvent) => {
      // Over a connector too (onObjectPointerDown).
      if (!readOnly && drawsOverObjects({ tool, pointerType: e.pointerType })) return;
      e.stopPropagation();
      if (isPinchFinger(e, multiTouchRef) || palmTook(e, onBoardPress)) return;
      if (!readOnly && useCanvasStore.getState().reconnecting) {
        pickForReconnect(e, id);
        return;
      }
      // A finger on a connector's band (wide on coarse pointers,
      // lib/thin-stroke-hit) presses the board, as on an object it can't
      // drag: a drag pans. A tap selects it with the Select tool (in
      // Select more adds or takes it out; a viewer's too) and a hold
      // opens its menu; with the Connector it's bare board's (dropping
      // the source); with another tool it does nothing.
      if (e.pointerType === "touch" && onBoardPress) {
        if (readOnly || tool === "select") onBoardPress(e, id);
        else if (tool === "connector") onBoardPress(e);
        else onBoardPress(e, null);
        return;
      }
      if (tool !== "select") return;
      const additive = e.shiftKey || e.metaKey || e.ctrlKey;
      if (additive) {
        toggleSelection(id, true);
      } else if (!(selection.length === 1 && selection[0] === id)) {
        setSelection([id]);
      }
    },
    [
      tool,
      readOnly,
      selection,
      setSelection,
      toggleSelection,
      multiTouchRef,
      onBoardPress,
      pickForReconnect,
    ]
  );

  const onResizeHandlePointerDown = useCallback(
    (handle: ResizeHandle, e: React.PointerEvent, lineEnd?: LineEnd) => {
      if (isPinchFinger(e, multiTouchRef) || selection.length === 0) return;
      if (palmTook(e, onBoardPress)) return;
      // A finger's press on a handle while presenting is a tap or a swipe
      // like any other (a tap here does nothing), never a resize.
      if (presentingFinger(e)) {
        onBoardPress?.(e, null);
        return;
      }
      // Collect every (non-locked) selected object's initial rect so
      // multi-object resize scales each one proportionally to the
      // union bbox change. Locked objects excluded — toolbar still
      // works for the remaining objects, matching drag / align.
      const objs = selection
        .map((id) => objectsById.get(id))
        .filter((o): o is WhiteboardObject => !!o && !o.locked && o.type !== "connector");
      if (objs.length === 0) return;
      // initialRects keep the RAW (possibly signed line/arrow) rects —
      // the resize loop scales the signed deltas so arrow direction
      // survives. Only the UNION needs normalized extents, otherwise a
      // negative-w line poisons the scale-factor math.
      const initialRects: Record<string, Rect> = {};
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const o of objs) {
        initialRects[o.id] = { x: o.x, y: o.y, w: o.w, h: o.h };
        const n = normalizedRect(o);
        if (n.x < minX) minX = n.x;
        if (n.y < minY) minY = n.y;
        if (n.x + n.w > maxX) maxX = n.x + n.w;
        if (n.y + n.h > maxY) maxY = n.y + n.h;
      }
      const initialUnion: Rect = { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
      const world = clientToWorld(e.clientX, e.clientY);
      // Snapshot BEFORE the resize starts mutating. Pointer-move edits
      // w/h on every frame; snapshotting at pointer-up would record
      // post-resize and undo would no-op. The step takes it on the first
      // move past the slop.
      setResize({
        handle,
        ...(lineEnd ? { lineEnd } : {}),
        startWorld: world,
        initialRect: initialRects[objs[0].id],
        objectId: objs[0].id,
        initialRects,
        initialUnion,
        step: createGestureStep({
          press: e,
          ids: objs.map((o) => o.id),
          pushSnapshot,
          discardSnapshot,
          upsertMany,
        }),
      });
      viewportRef.current?.setPointerCapture(e.pointerId);
    },
    [
      selection,
      objectsById,
      clientToWorld,
      setResize,
      pushSnapshot,
      discardSnapshot,
      upsertMany,
      viewportRef,
      multiTouchRef,
      onBoardPress,
    ]
  );

  /** A press on a connector's middle handle (ConnectorBendHandle). */
  const onBendPointerDown = useCallback(
    (e: React.PointerEvent) => {
      if (isPinchFinger(e, multiTouchRef) || selection.length !== 1) return;
      if (palmTook(e, onBoardPress)) return;
      if (presentingFinger(e)) {
        onBoardPress?.(e, null);
        return;
      }
      const c = objectsById.get(selection[0]);
      if (c?.type !== "connector" || c.locked) return;
      const axis = connectorPath(c, objectsById)?.bendAxis;
      if (!axis) return;
      setResize({
        // Only for what goes by a handle: the bend is what moves.
        handle: "se",
        bend: { axis, from: c.bend ?? 0 },
        startWorld: clientToWorld(e.clientX, e.clientY),
        initialRect: { x: c.x, y: c.y, w: c.w, h: c.h },
        objectId: c.id,
        step: createGestureStep({
          press: e,
          ids: [c.id],
          pushSnapshot,
          discardSnapshot,
          upsertMany,
        }),
      });
      // The handle keeps the pointer, not the board: a double-click whose
      // second press lands on it is then the handle's, and opens the label.
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [
      selection,
      objectsById,
      clientToWorld,
      setResize,
      pushSnapshot,
      discardSnapshot,
      upsertMany,
      multiTouchRef,
      onBoardPress,
    ]
  );

  /** The arrow keys on it. */
  const onBendMoveBy = useCallback(
    (by: Vec2) => {
      const c = selection.length === 1 ? objectsById.get(selection[0]) : undefined;
      if (c?.type !== "connector" || c.locked) return;
      const axis = connectorPath(c, objectsById)?.bendAxis;
      if (!axis) return;
      const bend = bentBy(c.bend ?? 0, axis, by);
      if (bend === (c.bend ?? 0)) return;
      pushSnapshot();
      upsert({
        ...withBend(c, bend),
        version: c.version + 1,
        updatedAt: new Date().toISOString(),
      });
    },
    [selection, objectsById, upsert, pushSnapshot]
  );

  /** The arrow keys on a line's end (LineEndHandles). */
  const onLineEndMoveBy = useCallback(
    (end: LineEnd, by: Vec2) => {
      const line = selection.length === 1 ? objectsById.get(selection[0]) : undefined;
      if (!line || line.locked || (line.type !== "line" && line.type !== "arrow")) return;
      const at = lineEndAt(line, end);
      const moved = withLineEnd(line, end, { x: at.x + by.x, y: at.y + by.y });
      if (!moved) return;
      pushSnapshot();
      upsert({
        ...line,
        ...moved,
        version: line.version + 1,
        updatedAt: new Date().toISOString(),
      });
    },
    [selection, objectsById, upsert, pushSnapshot]
  );

  const onRotateByDelta = useCallback(
    (deltaDeg: number) => {
      const objs = selection
        .map((id) => objectsById.get(id))
        .filter((o): o is WhiteboardObject => !!o && !o.locked && canTurn(o));
      if (objs.length === 0) return;
      pushSnapshot();
      const updates: WhiteboardObject[] = [];
      const now = new Date().toISOString();
      for (const o of objs) {
        let r = (o.rotation ?? 0) + deltaDeg;
        r = ((((r + 180) % 360) + 360) % 360) - 180;
        if (r === -180) r = 180;
        // Bump `version` so peers honour the LWW comparison. Without it,
        // peers see an unchanged version and treat the rotation as an
        // out-of-date echo, silently rejecting the rotate-button click.
        updates.push({
          ...o,
          rotation: r,
          version: o.version + 1,
          updatedAt: now,
        } as WhiteboardObject);
      }
      if (updates.length > 0) upsertMany(updates);
    },
    [selection, objectsById, upsertMany, pushSnapshot]
  );

  const onRotateStart = useCallback(
    (e: React.PointerEvent) => {
      if (isPinchFinger(e, multiTouchRef)) return;
      if (palmTook(e, onBoardPress)) return;
      // Nor a rotation (as on a handle above).
      if (presentingFinger(e)) {
        onBoardPress?.(e, null);
        return;
      }
      const objs = selection
        .map((id) => objectsById.get(id))
        .filter((o): o is WhiteboardObject => !!o && !o.locked && o.type !== "connector");
      // What is always drawn straight (lib/turn) stays as it is.
      const turning = objs.filter(canTurn);
      if (turning.length === 0) return;
      // Union centre in world coords.
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      const initialRotations: Record<string, number> = {};
      for (const o of objs) {
        if (canTurn(o)) initialRotations[o.id] = o.rotation ?? 0;
        if (o.x < minX) minX = o.x;
        if (o.y < minY) minY = o.y;
        if (o.x + o.w > maxX) maxX = o.x + o.w;
        if (o.y + o.h > maxY) maxY = o.y + o.h;
      }
      const center = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
      const world = clientToWorld(e.clientX, e.clientY);
      // Angle in degrees from centre → pointer. atan2 returns radians;
      // we keep degrees to match the data model's `rotation` field.
      const startAngleDeg = (Math.atan2(world.y - center.y, world.x - center.x) * 180) / Math.PI;
      setRotation({
        centerWorld: center,
        startAngleDeg,
        initialRotations,
        step: createGestureStep({
          press: e,
          ids: turning.map((o) => o.id),
          pushSnapshot,
          discardSnapshot,
          upsertMany,
        }),
      });
      viewportRef.current?.setPointerCapture(e.pointerId);
    },
    [
      selection,
      objectsById,
      clientToWorld,
      setRotation,
      pushSnapshot,
      discardSnapshot,
      upsertMany,
      viewportRef,
      multiTouchRef,
      onBoardPress,
    ]
  );

  // What every object on the board is handed (ObjectRenderer, the
  // connector layer): one identity each for the board's life, reading the
  // objects and the selection as they are when called
  // (hooks/use-stable-callbacks). The handlers above close over both, and
  // a drag frame writes the objects, so they used to be made anew on every
  // frame and every object drew again with them.
  const perObject = useStableCallbacks({
    onObjectPointerDown,
    onObjectDoubleClick,
    onCommitObjectEdit,
    onSaveDraft,
    onDropDraft,
    onObjectMutate,
    onObjectUse,
    onObjectMeasured,
    onConnectorPointerDown,
  });

  return {
    ...perObject,
    wordsLeftIn,
    onEditObject,
    onPatchStyles,
    onResizeHandlePointerDown,
    onLineEndMoveBy,
    onBendPointerDown,
    onBendMoveBy,
    onRotateByDelta,
    onRotateStart,
  };
}
