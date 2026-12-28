"use client";

import type { StampEmoji } from "@/lib/whiteboard/stamps";
import {
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type RefObject,
  type MutableRefObject,
} from "react";
import {
  CANVAS_ZOOM_CHORDS,
  defaultCanvasShortcuts,
  makeShortcutHandler,
  shortcutLabel,
  type CanvasShortcutActions,
} from "@/lib/whiteboard/keyboard";
import {
  PASTE_OFFSET,
  copyObjects,
  duplicateObjects,
  readClipboard,
  readClipboardImages,
  wbId,
} from "@/lib/whiteboard/clipboard";
import { pastedLines, readPastedText, type PastedText } from "@/lib/whiteboard/paste-text";
import { claimZRange } from "@/lib/whiteboard/z-order";
import { withBranches } from "@/lib/whiteboard/mind-map-layout";
import { isDialogOpen } from "@/lib/notify/dialog-open";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { CANVAS_ACTIONS } from "@/lib/history/event-actions";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { useBoardPaste, type PasteGiven } from "./use-board-paste";
import type { PastePoint } from "./use-paste-point";
import { rectUnion, type Camera, type Rect, type Vec2 } from "@/lib/geometry/bbox";
import { fitToRects } from "@/lib/whiteboard/canvas-transform";
import { fitRectsInto } from "../lib/board-safe-rect";
import { canvasAuthor } from "../lib/canvas-author";
import { objectsFromPaste, pastedCount } from "../lib/paste-objects";
import {
  isSweepTool,
  releaseToolLock,
  toolDef,
  toggleToolLock as toggleKeptTool,
} from "../lib/tool-catalog";
import {
  selectToolStyles,
  useCanvasStore,
  type CanvasTool,
  type DragState,
  type ResizeState,
  type RotationState,
} from "../use-canvas-store";
import type { CanvasUndoEffect, UndoToken } from "../use-undo-stack";
import type { KeyboardZoomActions } from "./use-pan-zoom-controls";
import { mindMapActionChangesTree, type MindMapAction } from "./use-mind-map-structural";
import { sayBoardNote } from "../lib/board-note";
import { isHiddenFrom } from "@/lib/whiteboard/private-writing";
import { HIDDEN_COPY_NOTE } from "./use-private-writing";
import {
  LIVE_LOCK_NOTE,
  keptLiveNote,
  liveContainerOf,
  liveDeletion,
  withoutLiveChildren,
} from "../lib/live-boards";
import {
  isUserLocked,
  keptLockedNote,
  leftOutLockedNote,
  splitUserLocked,
} from "../lib/locked-background";
import { objectLink, openWebLink } from "../lib/object-link";
import { STYLE_COPIED_NOTE, styleOf, stylePatchFor } from "../lib/style-clip";
import { stackedFrom, stepZ } from "../lib/z-step";
import { contentRects, selectionBox } from "../lib/selection-box";
import { askTextHeights } from "../lib/text-height";
import { asUpdates, restackEntries } from "../lib/kanban-layout";
import { besideFrames, placedCopies, placedNew } from "../lib/frame-membership";
import type { FrameActions } from "./use-frame-actions";
import type { ListEdits } from "./use-list-edits";
import { focusBoardBar } from "./use-tab-navigation";

type LogFn = ReturnType<typeof useHistoryLogger>["log"];

type MarqueeStateLike = { initialSelection: string[] } | null;

/**
 * The board's object actions as plain calls, for the controls a phone
 * needs because it has no keyboard: Delete / Duplicate on the selection
 * bar, Undo / Redo by the zoom bar, and the object menu (a right-click, a
 * long-press, the bar's ⋯). Each one IS the handler its shortcut runs
 * (Delete, Cmd+D, Cmd+C, Cmd+], Cmd+[, Cmd+L, Cmd+Z, Cmd+Shift+Z), with
 * the same read-only and mid-gesture guards, so a button and its key
 * can't drift apart. The optional ones are the object menu's further
 * rows: a surface leaves out a row it has no handler for.
 */
export interface CanvasObjectActions {
  deleteSelected: () => void;
  duplicate: () => void;
  copy: () => void;
  bringToFront: () => void;
  sendToBack: () => void;
  toggleLock: () => void;
  undo: () => void;
  redo: () => void;
  /** Cmd+X: copies, then deletes (locked objects stay). */
  cut?: () => void;
  /** Cmd+V: centred on `at` (a board point) when given. */
  paste?: (at?: Vec2) => void;
  group?: () => void;
  ungroup?: () => void;
  /** One step up or down the stack, past the next object over or under it (lib/z-step). */
  forwardOne?: () => void;
  backOne?: () => void;
  /** Cmd+Alt+C / Cmd+Alt+V: one object's look, onto the selection (lib/style-clip). */
  copyStyle?: () => void;
  pasteStyle?: () => void;
  /** Shift+2: fits the selection into view. */
  zoomToSelection?: () => void;
  /** The one selected object's web link, in a new tab (lib/object-link). */
  openLink?: () => void;
  /**
   * Send to…: the selection's stickies and cards to a retro action, the
   * backlog and the rest (components/send-to-dialog). No key; the board
   * gives it to its menus only for its owner, never a guest or a viewer.
   */
  sendTo?: () => void;
  /**
   * Pin to header: the one timer selected as the board's session timer,
   * for everyone (hooks/use-session-timer's pinTimerToHeader). No key;
   * the board gives it to its menus only for a facilitator.
   */
  pinTimer?: () => void;
  /**
   * Dot vote…: the Dot vote sheet, set to the selection's stickies or
   * frames (hooks/use-dot-vote). No key; the board gives it to its menus
   * only for a facilitator.
   */
  dotVote?: () => void;
  /** Exports the selection, with what it holds and nothing else, as a file. No key. */
  exportAs?: (format: "png" | "pdf" | "svg") => void;
  /** Starts a comment pinned to the one object selected. No key. */
  comment?: () => void;
  /**
   * This person's stamp put on everything selected, or taken off when all
   * of it has it (lib/whiteboard/stamps). No key, and no undo step.
   */
  stamp?: (emoji: StampEmoji) => void;
  /** Opens the crop of the one picture selected (image-cropper). Enter's, as its edit. */
  crop?: () => void;
  /**
   * The selected frames' rows (hooks/use-frame-actions): what they hold
   * as a grid that fits each, selected, deleted with them, and the colour
   * stickies made in them take (null: the sticky tool's).
   */
  tidyContents?: () => void;
  selectContents?: () => void;
  deleteWithContents?: () => void;
  setFrameStickyColor?: (color: string | null) => void;
  /** Move frame alone on or off for the one frame selected (Alt-drag's, for a finger or a menu). */
  toggleFrameAlone?: () => void;
}

/** A style patch per object, as the property panel sends it. */
export type PatchEntries = { id: string; patch: Partial<WhiteboardObject> }[];

/**
 * The board's edits that need state the keymap doesn't hold (the card
 * detail modal, the inline editor, mind-map layout, frame bookmarks).
 * WhiteboardCanvas passes its own; each guards read-only itself.
 */
export interface BoardEdits {
  /** The property panel's patch: one undo step for the batch. */
  patchStyles: (entries: PatchEntries, effect?: CanvasUndoEffect) => void;
  /** Cmd+E: the card detail modal, for a card. */
  openCardDetail: (id: string) => void;
  /** Enter's inline edit; false when the object can't be edited. */
  editObject: (id: string) => boolean;
  /** A mind-map node editor's Tab / Enter / Shift+Tab. */
  mindMapStructural: (nodeId: string, action: MindMapAction, committedText: string) => void;
  /** Cmd+Shift+B: a frame's quick-jump bookmark. */
  toggleFrameBookmark: (frameId: string) => void;
  /**
   * Picked photos or images: around `at` (a board point), as a drop puts
   * them, or in view and clear of the notes. The phone's Board menu has no
   * drag and drop to offer.
   */
  importImages?: (files: readonly File[], at?: Vec2) => void;
  /**
   * The board as `objects` has it (an earlier version of it), as one undo
   * step said as `label` with its Undo (versions-sheet).
   */
  putBack?: (objects: WhiteboardObject[], label: string) => void;
  /** The list's adding and moving, and Sort into groups (hooks/use-list-edits). */
  list?: ListEdits;
  /** Tidy up: the selection as a grid in reading order (use-align-distribute). */
  tidyUp?: () => void;
  stamp?: (emoji: StampEmoji) => void;
  /** The selected frames' rows (hooks/use-frame-actions). */
  frames?: FrameActions;
}

/**
 * Everything an editor can do to the open board from a control rather
 * than a key or a gesture on it: the phone's selection bar, More sheet,
 * edit accessory bar and Board menu. Select all, Cut, Paste, Group,
 * Ungroup and Esc (`cancel`) are the keymap's own handlers, like the
 * object actions; the rest are the board's edits (BoardEdits).
 */
export interface BoardEditApi
  extends
    CanvasObjectActions,
    Omit<BoardEdits, "mindMapStructural" | "frames" | "list">,
    ListEdits {
  selectAll: () => void;
  tidyContents: () => void;
  selectContents: () => void;
  deleteWithContents: () => void;
  setFrameStickyColor: (color: string | null) => void;
  toggleFrameAlone: () => void;
  cut: () => void;
  /**
   * Cmd+V's paste: a copy of the board's objects offset from where the
   * copies were; with `at` (a board point, as the board menu's Paste gives
   * where the finger was held), centred there instead, so it lands in
   * view. Other text makes objects of it (lib/paste-objects) at `at`, or
   * the edits' paste point (the pointer, or the middle of the view).
   */
  paste: (at?: Vec2) => void;
  /**
   * A sticky for each line of `text` (many-stickies-dialog), whatever the
   * text would paste as, in a grid in the middle of the view, selected, as
   * one undo step. Returns the grid's box, or null when there was no line.
   */
  addStickies: (text: string) => Rect | null;
  /** Tidy up the selection (the Align menu's and the More sheet's). */
  tidyUp: () => void;
  group: () => void;
  ungroup: () => void;
  /** Esc: ends the gesture in progress, or clears the selection. */
  cancel: () => void;
  forwardOne: () => void;
  backOne: () => void;
  copyStyle: () => void;
  pasteStyle: () => void;
  zoomToSelection: () => void;
  openLink: () => void;
  /**
   * Unlocks these objects (a long-press on a locked one: the board menu's
   * Unlock), as Cmd+L would with them selected. A live board's cards
   * keep their board's lock.
   */
  unlockObjects: (ids: readonly string[]) => void;
  /**
   * `committedText` is the node's text as typed so far, from an open
   * editor; without one, its saved text, and an action that doesn't
   * change the tree does nothing.
   */
  mindMapStructural: (nodeId: string, action: MindMapAction, committedText?: string) => void;
}

/** Every keymap action this hook owns (the zoom chords come from the
 * caller), and a paste at a board point for the board menu. */
type BoardHandlers = Omit<
  CanvasShortcutActions,
  "setTool" | "zoomIn" | "zoomOut" | "resetZoom" | "fitToContent"
> & {
  pasteAt: (at: Vec2) => void;
  addStickies: (text: string) => Rect | null;
  /** Cmd+V's paste: text stays off the board while a modal dialog is open. */
  pasteFromKeys: (given?: PasteGiven) => void;
  forwardOne: () => void;
  backOne: () => void;
  openLink: () => void;
  unlockObjects: (ids: readonly string[]) => void;
};

/** Zoom to selection fits it no closer than this: a lone sticky at 8x helps no one. */
export const ZOOM_TO_SELECTION_MAX = 2;

// The open, editable board's actions, for controls rendered outside
// WhiteboardCanvas (the zoom bar is a sibling in canvas-client and the
// guest page). One board is open at a time; like use-undo-stack's
// `openBoards`, the newest mount wins and only it can clear the slot.
let openActions: BoardEditApi | null = null;
const openActionsListeners = new Set<() => void>();

function setOpenActions(next: BoardEditApi | null) {
  openActions = next;
  openActionsListeners.forEach((listener) => listener());
}

function subscribeOpenActions(listener: () => void) {
  openActionsListeners.add(listener);
  return () => {
    openActionsListeners.delete(listener);
  };
}

/**
 * The open board's edit API, or null while no board is open or it is
 * read-only (viewer / commenter) — then there is nothing to edit or
 * undo. The object's identity is stable while the board stays open.
 */
export function useOpenCanvasActions(): BoardEditApi | null {
  return useSyncExternalStore(
    subscribeOpenActions,
    () => openActions,
    () => null
  );
}

/**
 * What anyone on the open board can do to their own view of it, viewers
 * included: the zoom bar's moves (the Cmd/Ctrl + = / - / 0 / 1 handlers),
 * and fitting a rect into view (Find, the frames and comments lists).
 * Controls outside the board use it instead of doing the camera maths
 * against a viewport size of their own.
 */
export interface BoardViewApi extends KeyboardZoomActions {
  /**
   * Fits `rect` (world units) into view, with `padding` (a fraction of
   * its size, 0.1 by default) around it, zoomed in no further than
   * `maxZoom` (the board's own most, by default). Does nothing before the
   * board has been measured.
   */
  fitRect: (rect: Rect, padding?: number, maxZoom?: number) => void;
}

// The open board's view API; the same newest-mount-wins slot as the
// edit API's, but published for read-only boards too.
let openView: BoardViewApi | null = null;
const openViewListeners = new Set<() => void>();

function setOpenView(next: BoardViewApi | null) {
  openView = next;
  openViewListeners.forEach((listener) => listener());
}

function subscribeOpenView(listener: () => void) {
  openViewListeners.add(listener);
  return () => {
    openViewListeners.delete(listener);
  };
}

/** The open board's view API, or null while no board is open. */
export function useBoardViewApi(): BoardViewApi | null {
  return useSyncExternalStore(
    subscribeOpenView,
    () => openView,
    () => null
  );
}

/**
 * Publishes the board's view API while it is mounted (WhiteboardCanvas),
 * and returns it. Its functions are stable and read the latest camera
 * moves and viewport size when called.
 */
export function usePublishBoardViewApi(params: {
  zoomActions: KeyboardZoomActions;
  setCamera: (camera: Camera) => void;
  /** The board viewport's size in screen px. */
  size: { w: number; h: number };
  /** The part of the viewport nothing covers (lib/board-safe-rect): a
   *  rect is fitted into it, clear of a compact board's bars and Amr. */
  getSafeRect?: () => Rect;
}): BoardViewApi {
  const latest = useRef(params);
  latest.current = params;
  const view = useMemo<BoardViewApi>(
    () => ({
      zoomIn: () => latest.current.zoomActions.zoomIn(),
      zoomOut: () => latest.current.zoomActions.zoomOut(),
      resetZoom: () => latest.current.zoomActions.resetZoom(),
      fitToContent: () => latest.current.zoomActions.fitToContent(),
      fitRect: (rect, padding = 0.1, maxZoom) => {
        const { size, setCamera, getSafeRect } = latest.current;
        const safe = getSafeRect?.();
        const camera = safe
          ? fitRectsInto([rect], safe, padding, maxZoom)
          : fitToRects([rect], size.w, size.h, padding, maxZoom);
        if (camera) setCamera(camera);
      },
    }),
    []
  );
  useEffect(() => {
    setOpenView(view);
    return () => {
      if (openView === view) setOpenView(null);
    };
  }, [view]);
  return view;
}

/** "1 object", "3 objects": an Undo toast's count. */
export function countObjects(n: number): string {
  return n === 1 ? "1 object" : `${n} objects`;
}

/**
 * The big keyboard-shortcut handler.
 *
 * Wired through `defaultCanvasShortcuts` + `makeShortcutHandler` so
 * shortcut definitions stay declarative. Each callback is wrapped in
 * `guardMut` for read-only / commenter modes — mutating shortcuts
 * become no-ops, but navigation/inspect shortcuts (selectAll, copy,
 * cancel) stay live so viewers can still interact.
 *
 * Live object reads come through `objectsRef` / `objectsByIdRef` /
 * `topZRef` rather than closure values: `objects` identity changes on
 * every drag frame (objectsById is memoised on objects), so making
 * those a dep would re-mount the keydown listener at ~60 Hz during
 * any drag.
 *
 * `undo` / `redo` self-suppress while any gesture is in flight:
 * applying an undo snapshot mid-gesture would leave
 * drag.initialRects pointing at object ids that may no longer exist
 * or have mismatched sizes, corrupting the rest of the drag. The
 * user can cancel (Esc) and then press undo again.
 *
 * `cancel` (Esc) walks the gesture chain in priority order:
 * drawing → pendingConnector → Reconnect → drag → resize → rotation →
 * marquee → clear-selection. The marquee branch additionally cancels any
 * in-flight lasso rAF and restores the selection that existed before
 * the marquee began.
 *
 * Unmodified keys (tool letters, Delete) only fire while focus is inside
 * `viewportRef` (WCAG 2.1.4 — see `makeShortcutHandler`'s `scope`). So do
 * the zoom chords (Cmd/Ctrl + = / - / 0 / 1): on the board they drive
 * `zoomActions`, elsewhere they stay the browser's page zoom.
 *
 * Returns the board's edit API (`BoardEditApi`) for the phone buttons
 * and the long-press menu: stable functions that call the very handlers
 * the keymap runs, and the board's `edits`, read at call time. It is
 * published for controls outside the board while it is editable.
 */
export function useCanvasShortcuts(params: {
  // Refs into live state (read at call time, not bind time)
  objectsRef: RefObject<readonly WhiteboardObject[]>;
  objectsByIdRef: RefObject<ReadonlyMap<string, WhiteboardObject>>;
  topZRef: RefObject<number>;
  lassoRafRef: MutableRefObject<number | null>;
  lassoPointsRef: MutableRefObject<number[] | null>;
  lastLassoWorldRef: MutableRefObject<{ x: number; y: number } | null>;
  // Wet-ink preview layer — the Esc-cancel of an in-flight freehand
  // stroke must clear it or the half-drawn ink stays painted on the
  // overlay canvas until the next completed stroke resets it.
  wetInkApiRef: MutableRefObject<{ reset(): void } | null>;
  // Ephemeral interaction state (closure values — drive when the
  // handler should suppress / cancel itself)
  drag: DragState | null;
  resize: ResizeState | null;
  rotation: RotationState | null;
  marquee: MarqueeStateLike;
  drawing: unknown;
  pendingConnectorFromId: string | null;
  // Selection state + setters
  selection: readonly string[];
  setSelection: (ids: string[]) => void;
  clearSelection: () => void;
  // Ephemeral state setters
  setDrag: (d: null) => void;
  setResize: (r: null) => void;
  setRotation: (r: null) => void;
  setMarquee: (m: null) => void;
  setDrawing: (d: null) => void;
  setPendingConnectorFromId: (id: string | null) => void;
  // Tool selector
  setTool: (t: CanvasTool) => void;
  // Workspace operations
  boardId: string;
  removeMany: (ids: string[]) => void;
  upsertMany: (objs: WhiteboardObject[]) => void;
  // Undo/redo
  pushSnapshot: () => UndoToken | null | void;
  undo: () => void;
  redo: () => void;
  /**
   * Offers an Undo for an edit easily made by mistake (Delete, Cut), with
   * the step's token (useUndoToast).
   */
  onUndoable?: (label: string, token: UndoToken | null) => void;
  // Logging
  log: LogFn;
  logActivity: (kind: string, summary: string) => void;
  // Mode
  readOnly: boolean;
  /** The focusable board element (role="application"). */
  viewportRef: RefObject<HTMLElement | null>;
  /** Camera moves for the zoom chords (stable identity). */
  zoomActions: KeyboardZoomActions;
  /** The board's own edits for the edit API; without them those do nothing. */
  edits?: BoardEdits;
  /**
   * Where pasted text lands without a point of its own (Cmd+V, the More
   * sheet's Paste): the pointer over the board, or the middle of the view.
   * Read at paste time; without it, nothing is made of text.
   */
  pastePoint?: PastePoint;
  /** Fits a rect into view (BoardViewApi.fitRect): Zoom to selection. */
  fitRect?: (rect: Rect, padding?: number, maxZoom?: number) => void;
  /** ?: opens the keyboard shortcuts panel. */
  onShowShortcuts?: () => void;
  /** Shift+F10 / the Menu key: the selection's menu, or the board's. */
  onKeyboardMenu?: () => void;
}): BoardEditApi {
  const {
    objectsRef,
    objectsByIdRef,
    topZRef,
    lassoRafRef,
    lassoPointsRef,
    lastLassoWorldRef,
    wetInkApiRef,
    drag,
    resize,
    rotation,
    marquee,
    drawing,
    pendingConnectorFromId,
    selection,
    setSelection,
    clearSelection,
    setDrag,
    setResize,
    setRotation,
    setMarquee,
    setDrawing,
    setPendingConnectorFromId,
    setTool,
    boardId,
    removeMany,
    upsertMany,
    pushSnapshot,
    undo,
    redo,
    onUndoable,
    log,
    logActivity,
    readOnly,
    viewportRef,
    zoomActions,
    edits,
    pastePoint,
  } = params;
  const pastePointRef = useRef(pastePoint);
  pastePointRef.current = pastePoint;
  // The callbacks the handlers reach at call time, so a new one from the
  // caller doesn't rebuild them.
  const latestRef = useRef(params);
  latestRef.current = params;
  // None while read-only: the keymap's guard, for the board's edits too.
  const editsRef = useRef(edits);
  editsRef.current = readOnly ? undefined : edits;

  // Every board action, rebuilt when what it reads changes. The keymap
  // below and the returned object actions both call THESE functions.
  const handlers = useMemo<BoardHandlers>(() => {
    // Takes `ids` off the board, and closes up the kanban columns any
    // cards among them stood in (lib/kanban-layout), in the same step.
    const removeAndCloseUp = (ids: string[]) => {
      const all = objectsRef.current ?? [];
      const gone = new Set(ids);
      const was = all.filter((o) => o.type === "card" && gone.has(o.id));
      removeMany(ids);
      if (was.length === 0) return;
      const left = all.filter((o) => !gone.has(o.id));
      const settled = asUpdates(left, restackEntries(left, { was }));
      if (settled.length > 0) upsertMany(settled);
    };
    const bringForward = (step: number) => {
      const liveObjects = objectsRef.current ?? [];
      const sel = liveObjects.filter((o) => selection.includes(o.id));
      if (sel.length === 0) return;
      pushSnapshot();
      // Find actual top + bottom z across the board. The previous version
      // used `objects[0]?.z` for the bottom — that's the FIRST object in
      // insertion order, not the lowest-z one. After a few z-shuffles
      // it returns the wrong baseline and send-backward sometimes raises
      // instead of lowers.
      let topZ = -Infinity;
      let bottomZ = Infinity;
      for (const o of liveObjects) {
        if (o.z > topZ) topZ = o.z;
        if (o.z < bottomZ) bottomZ = o.z;
      }
      if (!Number.isFinite(topZ)) topZ = 0;
      if (!Number.isFinite(bottomZ)) bottomZ = 0;
      // version MUST bump on z/lock/group changes: the undo stack's
      // snapshotsEqual heuristic (use-undo-stack.ts) treats two snapshots
      // with equal length + equal Σversion as identical and DROPS the newer
      // one — so a group→ungroup (or lock toggle, or z-shuffle) that left
      // version untouched silently collapsed an undo step. (It also lets the
      // realtime LWW diff detect the change.)
      // Allow z to go negative — easier to reason about than clamping
      // at 0 (clamping caused stacking-order collisions when multiple
      // objects already sat at z=0).
      const base = step > 0 ? topZ + 1 : bottomZ - sel.length;
      const updates = stackedFrom(sel, base).map((o) => ({
        ...o,
        version: o.version + 1,
        updatedAt: new Date().toISOString(),
      }));
      upsertMany(updates);
    };
    const toggleLock = () => {
      const liveObjects = objectsRef.current ?? [];
      const chosen = liveObjects.filter((o) => selection.includes(o.id));
      // A live board's cards take their lock from the board (a closed
      // sprint's, a story map's), which would put it back straight away.
      const byId = new Map(liveObjects.map((o) => [o.id, o]));
      const sel = chosen.filter((o) => liveContainerOf(o.id, byId) === null);
      if (sel.length < chosen.length) sayBoardNote(LIVE_LOCK_NOTE);
      if (sel.length === 0) return;
      pushSnapshot();
      const allLocked = sel.every((o) => o.locked);
      const updates = sel.map((o) => ({
        ...o,
        locked: !allLocked,
        version: o.version + 1,
        updatedAt: new Date().toISOString(),
      }));
      upsertMany(updates);
    };
    const groupSelection = () => {
      const liveObjects = objectsRef.current ?? [];
      const sel = liveObjects.filter((o) => selection.includes(o.id));
      if (sel.length < 2) return;
      pushSnapshot();
      const gid = wbId("wbg");
      const updates = sel.map((o) => ({
        ...o,
        groupId: gid,
        version: o.version + 1,
        updatedAt: new Date().toISOString(),
      }));
      upsertMany(updates);
    };
    const ungroupSelection = () => {
      const liveObjects = objectsRef.current ?? [];
      const sel = liveObjects.filter((o) => selection.includes(o.id) && o.groupId);
      if (sel.length === 0) return;
      pushSnapshot();
      const updates = sel.map((o) => ({
        ...o,
        groupId: undefined,
        version: o.version + 1,
        updatedAt: new Date().toISOString(),
      }));
      upsertMany(updates);
    };

    // Bring forward / Send backward: past the next object over or under.
    const stepSelection = (dir: 1 | -1) => {
      const all = objectsRef.current ?? [];
      const moves = stepZ(all, new Set(selection), dir);
      if (moves.size === 0) return;
      pushSnapshot();
      const now = new Date().toISOString();
      upsertMany(
        all
          .filter((o) => moves.has(o.id))
          .map((o) => ({ ...o, z: moves.get(o.id)!, version: o.version + 1, updatedAt: now }))
      );
    };
    const byIdNow = (): ReadonlyMap<string, WhiteboardObject> =>
      objectsByIdRef.current ?? new Map((objectsRef.current ?? []).map((o) => [o.id, o]));
    const selectedNow = () => {
      const byId = byIdNow();
      return selection
        .map((id) => byId.get(id))
        .filter((o): o is WhiteboardObject => o !== undefined);
    };
    // A teammate's private note has no words here (private writing): a
    // copy of it would be a blank note that hides that it was one, so a
    // copy, a cut and a duplicate leave it out, and say so.
    const copyable = (ids: readonly string[]): Set<string> => {
      const byId = byIdNow();
      const me = canvasAuthor()?.id;
      const out = ids.filter((id) => {
        const o = byId.get(id);
        return !o || !isHiddenFrom(o, me);
      });
      if (out.length < ids.length) sayBoardNote(HIDDEN_COPY_NOTE);
      return new Set(out);
    };

    // Text that isn't a copy of the board's objects: a sticky a line, a
    // table, or a link's embed or card (lib/paste-objects), at `pasteAt`
    // or the paste point, the paster's, as one undo step with an Undo.
    // False when the text makes nothing (blank, or nowhere to put it).
    const pasteText = (text: string, pasteAt?: Vec2): boolean =>
      placeText(readPastedText(text), pasteAt ?? pastePointRef.current?.() ?? null) !== null;
    const placeText = (paste: PastedText, at: Vec2 | null): WhiteboardObject[] | null => {
      const count = pastedCount(paste);
      if (count === 0 || !at) return null;
      const made = objectsFromPaste(
        paste,
        at,
        { boardId, z: claimZRange(topZRef, count), author: canvasAuthor() },
        selectToolStyles(useCanvasStore.getState()).sticky
      );
      if (!made) return null;
      // In the frame each lands in, a sticky in its colour (lib/frame-membership).
      const board = objectsRef.current ?? [];
      const placed = made.objects.map((o) => placedNew(o, board));
      const token = pushSnapshot();
      upsertMany(placed);
      log(CANVAS_ACTIONS.OBJECTS_PASTED, {
        count: made.objects.length,
        action: `text-${paste.kind}`,
      });
      logActivity("added", made.summary);
      setSelection(placed.map((o) => o.id));
      onUndoable?.(made.label, token ?? null);
      return placed;
    };

    // Paste: centred on `pasteAt`, or where the board's paste point says
    // (under the pointer, or offset from the copied objects).
    // `keepTextOff`: other text, and an image, make nothing (Cmd+V
    // behind a dialog). With no text that makes anything, an image on the
    // clipboard (a screenshot) lands as a drop does. Text first: a clipboard
    // with both pastes only its text. `given`: what the browser's own paste
    // brought (use-board-paste); without it, the clipboard is read here.
    const pasteFrom = (pasteAt?: Vec2, keepTextOff = false, given?: PasteGiven) => {
      void (async () => {
        // The copies are the paster's own (lib/canvas-author).
        const author = canvasAuthor();
        const brought = given ? { text: given.text } : {};
        let read = await readClipboard(
          boardId,
          pasteAt ? { pasteAt, author, ...brought } : { author, ...brought }
        );
        // A connector copied without what it joins pastes nothing.
        if (read.kind === "objects" && read.objects.length === 0) return;
        // Cmd+V of the board's objects: where the pointer is, or in view.
        if (read.kind === "objects" && !pasteAt) {
          const box = contentRects(read.objects).reduce(rectUnion);
          const at = pastePointRef.current?.forCopies({
            ...box,
            x: box.x - PASTE_OFFSET,
            y: box.y - PASTE_OFFSET,
          });
          if (at) {
            pasteAt = at;
            read = await readClipboard(boardId, { pasteAt, author, ...brought });
          }
        }
        if (keepTextOff && read.kind !== "objects") return;
        if (read.kind === "text" && pasteText(read.text, pasteAt)) return;
        if (read.kind !== "objects") {
          const images = given ? given.images : await readClipboardImages();
          if (images.length === 0) return;
          const at = pasteAt ?? pastePointRef.current?.() ?? undefined;
          editsRef.current?.importImages?.(images, at);
          return;
        }
        const pasted = read.objects;
        pushSnapshot();
        // O(1) read via cached topZRef instead of scanning the
        // entire object list.
        const topZ = topZRef.current ?? 0;
        // A copied frame lands clear of the board's frames, not over its
        // original (where, topmost, it would take all that one holds);
        // pasted here, it lands where it's put, under the frames it lands
        // across. Under what it holds either way, and each copy is in the
        // frame it lands in (lib/frame-membership).
        const board = objectsRef.current ?? [];
        const stacked = stackedFrom(pasted, topZ + 1);
        const placed = pasteAt
          ? stacked
          : besideFrames(stacked, board, { x: PASTE_OFFSET, y: PASTE_OFFSET });
        const repositioned = placedCopies(placed, board);
        // A copied text box keeps its source's height, room under its
        // text included, and grows only when its text runs past it here
        // (lib/text-height), as a duplicate does.
        askTextHeights(repositioned, "grow");
        upsertMany(repositioned);
        log(CANVAS_ACTIONS.OBJECTS_PASTED, { count: repositioned.length });
        setSelection(repositioned.map((p) => p.id));
      })();
    };

    // ReadOnly-gated wrapper: any callback wrapped here is a no-op in
    // viewer/commenter mode. Defense-in-depth — even if a key reaches
    // the handler, the mutation is silenced. Non-mutating shortcuts
    // (selectAll, copy, cancel) stay live so viewers can still
    // navigate and inspect.
    const guardMut =
      <Args extends unknown[]>(fn: (...args: Args) => void) =>
      (...args: Args) => {
        if (!readOnly) fn(...args);
      };
    return {
      deleteSelected: guardMut(() => {
        if (selection.length === 0) return;
        // Locked objects are the board's background: Delete passes them by.
        const { locked, rest: picked } = splitUserLocked(selection, byIdNow());
        const rest = withBranches(picked, objectsRef.current ?? []);
        if (locked.length > 0) sayBoardNote(keptLockedNote(locked.length));
        // A live board goes with its cards; a card of a board that stays
        // can't go (the board would rebuild it), so say where to change it.
        const { ids, kept, keptFrom } = liveDeletion(rest, objectsRef.current ?? []);
        if (kept > 0) sayBoardNote(keptLiveNote(keptFrom));
        if (ids.length === 0) return;
        const token = pushSnapshot();
        // Capture types BEFORE the remove for a sane activity summary.
        const summary =
          ids.length === 1
            ? `Deleted ${objectsByIdRef.current?.get(ids[0])?.type ?? "object"}`
            : `Deleted ${ids.length} objects`;
        // The Undo toast counts what was chosen: a live board's cards go with
        // it, but it was one board.
        const gone = new Set(ids);
        const chosen = rest.filter((id) => gone.has(id) && objectsByIdRef.current?.has(id)).length;
        removeAndCloseUp(ids);
        log(CANVAS_ACTIONS.OBJECT_REMOVED, { count: ids.length, ids });
        logActivity("deleted", summary);
        clearSelection();
        if (chosen > 0) onUndoable?.(`Deleted ${countObjects(chosen)}`, token ?? null);
      }),
      // Locked objects stay out for an editor: Select all, then Delete or
      // a drag, would take the background with it.
      selectAll: () => {
        const all = objectsRef.current ?? [];
        if (readOnly) {
          setSelection(all.map((o) => o.id));
          return;
        }
        const byId = byIdNow();
        const picked = all.filter((o) => !isUserLocked(o, byId));
        if (picked.length < all.length) sayBoardNote(leftOutLockedNote(all.length - picked.length));
        setSelection(picked.map((o) => o.id));
      },
      // A copied live board leaves its cards out: the pasted board
      // builds its own from the sprint or map, so copies would double up.
      // A live card copied without its board pastes as a plain card.
      copy: () => {
        const all = objectsRef.current ?? [];
        const picked = copyable(withBranches(selection, all));
        const sel = all.filter((o) => picked.has(o.id));
        if (sel.length > 0) void copyObjects(withoutLiveChildren(sel, all));
      },
      cut: guardMut(() => {
        const all = objectsRef.current ?? [];
        const { locked, rest: picked } = splitUserLocked(selection, byIdNow());
        const rest = withBranches(picked, all);
        if (locked.length > 0) sayBoardNote(keptLockedNote(locked.length));
        const shown = copyable(rest);
        const { ids, kept, keptFrom } = liveDeletion(
          rest.filter((id) => shown.has(id)),
          all
        );
        if (kept > 0) sayBoardNote(keptLiveNote(keptFrom));
        const cutIds = new Set(ids);
        const sel = all.filter((o) => cutIds.has(o.id));
        if (sel.length === 0) return;
        const token = pushSnapshot();
        void copyObjects(withoutLiveChildren(sel, all));
        removeAndCloseUp(ids);
        log(CANVAS_ACTIONS.OBJECT_REMOVED, {
          count: ids.length,
          ids,
          action: "cut",
        });
        logActivity("cut", sel.length === 1 ? `Cut ${sel[0].type}` : `Cut ${sel.length} objects`);
        clearSelection();
        // What was chosen, not a live board's cards that went with it.
        const chosen = sel.filter((o) => selection.includes(o.id)).length;
        if (chosen > 0) onUndoable?.(`Cut ${countObjects(chosen)}`, token ?? null);
      }),
      paste: guardMut(() => pasteFrom()),
      // The keymap's Mod+V runs window-wide. With a modal dialog open (an
      // import's, focus on its Close button) text pressed there was meant
      // for the dialog's field, not stickies behind it; a copy of the
      // board's objects still pastes, as it always has.
      pasteFromKeys: guardMut((given?: PasteGiven) => pasteFrom(undefined, isDialogOpen(), given)),
      pasteAt: guardMut((at: Vec2) => pasteFrom(at)),
      addStickies: (text) => {
        if (readOnly) return null;
        const placed = placeText(
          { kind: "lines", ...pastedLines(text) },
          pastePointRef.current?.(true) ?? null
        );
        if (!placed) return null;
        return placed
          .map(({ x, y, w, h }): Rect => ({ x, y, w, h }))
          .reduce((all, r) => rectUnion(all, r));
      },
      duplicate: guardMut(() => {
        const all = objectsRef.current ?? [];
        const picked = copyable(withBranches(selection, all));
        const sel = withoutLiveChildren(
          all.filter((o) => picked.has(o.id)),
          all
        );
        if (sel.length === 0) return;
        pushSnapshot();
        const dup = duplicateObjects(sel, boardId, canvasAuthor());
        const topZ = topZRef.current ?? 0;
        const stacked = stackedFrom(dup, topZ + 1);
        // As a paste's: a frame's copy beside the board's frames, and each
        // copy in the frame it lands in (lib/frame-membership).
        const repositioned = placedCopies(
          besideFrames(stacked, all, { x: PASTE_OFFSET, y: PASTE_OFFSET }),
          all
        );
        askTextHeights(repositioned, "grow");
        upsertMany(repositioned);
        log(CANVAS_ACTIONS.OBJECTS_PASTED, { count: repositioned.length, action: "duplicate" });
        setSelection(repositioned.map((p) => p.id));
      }),
      bringForward: guardMut(() => bringForward(1)),
      sendBackward: guardMut(() => bringForward(-1)),
      forwardOne: guardMut(() => stepSelection(1)),
      backOne: guardMut(() => stepSelection(-1)),
      copyStyle: () => {
        const clip = selectedNow()
          .map(styleOf)
          .find((c) => c !== null);
        if (!clip) {
          if (selection.length > 0) sayBoardNote("Nothing selected has a style to copy");
          return;
        }
        useCanvasStore.getState().setStyleClip(clip);
        sayBoardNote(STYLE_COPIED_NOTE);
      },
      pasteStyle: guardMut(() => {
        const clip = useCanvasStore.getState().styleClip;
        if (selection.length === 0) return;
        if (!clip) {
          sayBoardNote(`Copy a style first (${shortcutLabel("Mod+Alt+c")})`);
          return;
        }
        const chosen = selectedNow();
        const open = chosen.filter((o) => !o.locked);
        if (open.length < chosen.length) sayBoardNote(keptLockedNote(chosen.length - open.length));
        const entries = open.flatMap((o) => {
          const patch = stylePatchFor(o, clip);
          return patch ? [{ id: o.id, patch }] : [];
        });
        if (entries.length === 0) {
          if (open.length > 0) sayBoardNote("Nothing selected takes that style");
          return;
        }
        editsRef.current?.patchStyles(entries);
      }),
      // Viewers too: it only moves their own view.
      zoomToSelection: () => {
        // A connector by the objects it joins (lib/selection-box).
        const box = selectionBox(selectedNow(), byIdNow());
        if (box) latestRef.current.fitRect?.(box, 0.2, ZOOM_TO_SELECTION_MAX);
      },
      openLink: () => {
        const chosen = selectedNow();
        const url = chosen.length === 1 ? objectLink(chosen[0]) : null;
        if (url) openWebLink(url);
      },
      unlockObjects: guardMut((ids: readonly string[]) => {
        const byId = byIdNow();
        const chosen = ids
          .map((id) => byId.get(id))
          .filter((o): o is WhiteboardObject => isUserLocked(o, byId));
        if (chosen.length === 0) return;
        pushSnapshot();
        const now = new Date().toISOString();
        upsertMany(
          chosen.map((o) => ({ ...o, locked: false, version: o.version + 1, updatedAt: now }))
        );
      }),
      showShortcuts: () => latestRef.current.onShowShortcuts?.(),
      focusBar: () => focusBoardBar(viewportRef.current),
      openMenu: () => latestRef.current.onKeyboardMenu?.(),
      toggleLock: guardMut(toggleLock),
      groupSelection: guardMut(groupSelection),
      ungroupSelection: guardMut(ungroupSelection),
      // Guard undo/redo against mid-interaction triggers AND against
      // readOnly mode (undo can't restore a state the local user
      // can't write back). If a drag / resize / marquee / drawing is
      // in flight, the canvas store has ephemeral state pointing at
      // the *current* object state, and applying an undo snapshot
      // would leave drag.initialRects referring to ids that may no
      // longer exist or have mismatched sizes — the rest of the
      // gesture would corrupt the board. Cancel the in-flight
      // interaction first; user can hit undo a second time to
      // actually step back.
      undo: guardMut(() => {
        if (drag || resize || rotation || marquee || drawing) return;
        undo();
      }),
      redo: guardMut(() => {
        if (drag || resize || rotation || marquee || drawing) return;
        redo();
      }),
      cancel: () => {
        // Single Esc: end whatever interaction is in progress; if none,
        // clear selection. Keeps the gesture chain predictable.
        if (drawing) {
          setDrawing(null);
          // Clear the wet-ink preview too — without this, Esc mid-
          // stylus-stroke leaves the half-drawn ink painted on the
          // overlay canvas (screen-space, so it also stops tracking
          // pan/zoom) until the next completed stroke resets it.
          wetInkApiRef.current?.reset();
          return;
        }
        if (pendingConnectorFromId) {
          setPendingConnectorFromId(null);
          return;
        }
        // A Reconnect waiting for its object (the connector stays selected).
        if (useCanvasStore.getState().reconnecting) {
          useCanvasStore.getState().setReconnecting(null);
          return;
        }
        // A drag, a resize or a turn goes back to where it began, its undo
        // step with it. An Alt-drag's copies go: undone, as they were made
        // by the step.
        if (drag) {
          const copied = drag.copies === "made";
          if (!copied) drag.step?.revert();
          setDrag(null);
          if (copied) undo();
          return;
        }
        if (resize) {
          resize.step?.revert();
          setResize(null);
          return;
        }
        if (rotation) {
          rotation.step?.revert();
          setRotation(null);
          return;
        }
        if (marquee) {
          if (lassoRafRef.current != null) {
            cancelAnimationFrame(lassoRafRef.current);
            lassoRafRef.current = null;
          }
          lassoPointsRef.current = null;
          lastLassoWorldRef.current = null;
          setSelection([...marquee.initialSelection]);
          setMarquee(null);
          return;
        }
        // A kept tool lets go, back to Select (the desktop layout's lock:
        // Q or a double-click on the rail).
        if (releaseToolLock(useCanvasStore.getState().setTool)) return;
        // The Pen, the Highlighter, the Eraser and the Laser stay on by
        // themselves, not kept: Esc puts them away too, back to Select (a
        // drag of the Eraser's is its own Esc's: hooks/use-eraser).
        const { tool: armed } = useCanvasStore.getState();
        if (isSweepTool(armed) || toolDef(armed).mouseArmed) {
          useCanvasStore.getState().setTool("select");
          return;
        }
        if (selection.length > 0) clearSelection();
      },
      toggleToolLock: () => {
        toggleKeptTool(useCanvasStore.getState().tool);
      },
    };
    // Refs (objectsRef, objectsByIdRef, topZRef, lassoRafRef,
    // lassoPointsRef, lastLassoWorldRef, wetInkApiRef) are deliberately
    // omitted — they are stable identities and reading them at call time
    // is the whole point. Adding them to the dep array would change
    // nothing behaviourally but would clutter the warning surface.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    selection,
    removeMany,
    upsertMany,
    clearSelection,
    setSelection,
    boardId,
    drag,
    resize,
    rotation,
    marquee,
    drawing,
    pendingConnectorFromId,
    setDrag,
    setResize,
    setRotation,
    setMarquee,
    setDrawing,
    setPendingConnectorFromId,
    log,
    logActivity,
    pushSnapshot,
    undo,
    redo,
    onUndoable,
    readOnly,
  ]);

  const pasteKey = useBoardPaste({ paste: handlers.pasteFromKeys, readOnly });

  useEffect(() => {
    const handler = makeShortcutHandler(
      defaultCanvasShortcuts({
        setTool: (t) => {
          // V lets go of a kept tool too, as Esc does (desktop layout).
          if (t === "select") releaseToolLock(setTool);
          setTool(t as CanvasTool);
        },
        ...handlers,
        paste: pasteKey,
        // Camera only — no guardMut, viewers can zoom too.
        ...zoomActions,
      }),
      { scope: () => viewportRef.current, scopedChords: CANVAS_ZOOM_CHORDS }
    );
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [handlers, setTool, zoomActions, viewportRef, pasteKey]);

  // Stable wrappers that call the CURRENT handlers, so the buttons and
  // the menu (PropertyPanel is memoised) don't re-render on every
  // selection or gesture change just because the handlers were rebuilt.
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;
  const actions = useMemo<BoardEditApi>(
    () => ({
      deleteSelected: () => handlersRef.current.deleteSelected(),
      duplicate: () => handlersRef.current.duplicate(),
      copy: () => handlersRef.current.copy(),
      bringToFront: () => handlersRef.current.bringForward(),
      sendToBack: () => handlersRef.current.sendBackward(),
      toggleLock: () => handlersRef.current.toggleLock(),
      undo: () => handlersRef.current.undo(),
      redo: () => handlersRef.current.redo(),
      selectAll: () => handlersRef.current.selectAll(),
      cut: () => handlersRef.current.cut(),
      paste: (at) => (at ? handlersRef.current.pasteAt(at) : handlersRef.current.paste()),
      addStickies: (text) => handlersRef.current.addStickies(text),
      group: () => handlersRef.current.groupSelection(),
      ungroup: () => handlersRef.current.ungroupSelection(),
      cancel: () => handlersRef.current.cancel(),
      forwardOne: () => handlersRef.current.forwardOne(),
      backOne: () => handlersRef.current.backOne(),
      copyStyle: () => handlersRef.current.copyStyle(),
      pasteStyle: () => handlersRef.current.pasteStyle(),
      zoomToSelection: () => handlersRef.current.zoomToSelection(),
      openLink: () => handlersRef.current.openLink(),
      unlockObjects: (ids) => handlersRef.current.unlockObjects(ids),
      patchStyles: (entries, effect) => editsRef.current?.patchStyles(entries, effect),
      openCardDetail: (id) => editsRef.current?.openCardDetail(id),
      editObject: (id) => editsRef.current?.editObject(id) ?? false,
      mindMapStructural: (nodeId, action, committedText) => {
        const byId = objectsByIdRef.current;
        const node = byId?.get(nodeId);
        if (!byId || node?.type !== "mindMapNode") return;
        // With no editor open there is no text to commit, so Sibling on
        // the root or Promote on a first-level node does nothing, rather
        // than record an undo step (and a broadcast) that changes nothing.
        if (committedText === undefined && !mindMapActionChangesTree(node, action, byId)) return;
        editsRef.current?.mindMapStructural(nodeId, action, committedText ?? node.text);
      },
      toggleFrameBookmark: (frameId) => editsRef.current?.toggleFrameBookmark(frameId),
      importImages: (files, at) => editsRef.current?.importImages?.(files, at),
      putBack: (list, label) => editsRef.current?.putBack?.(list, label),
      tidyUp: () => editsRef.current?.tidyUp?.(),
      addTo: (place, name, text) => editsRef.current?.list?.addTo(place, name, text) ?? [],
      moveTo: (place, name, ids) => editsRef.current?.list?.moveTo(place, name, ids),
      moveToNewFrame: (name, ids) => editsRef.current?.list?.moveToNewFrame(name, ids),
      groupBy: (by) => editsRef.current?.list?.groupBy(by),
      sorts: () => editsRef.current?.list?.sorts() ?? [],
      stamp: (emoji) => editsRef.current?.stamp?.(emoji),
      crop: () => {
        const { selection: ids } = useCanvasStore.getState();
        if (ids.length === 1) editsRef.current?.editObject(ids[0]);
      },
      tidyContents: () => editsRef.current?.frames?.tidyContents(),
      selectContents: () => editsRef.current?.frames?.selectContents(),
      deleteWithContents: () => editsRef.current?.frames?.deleteWithContents(),
      setFrameStickyColor: (color) => editsRef.current?.frames?.setFrameStickyColor(color),
      toggleFrameAlone: () => editsRef.current?.frames?.toggleMoveAlone(),
    }),
    // objectsByIdRef is a stable ref, read at call time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // Publish them for the zoom bar's Undo / Redo (and the phone's controls)
  // while this board is open and editable.
  useEffect(() => {
    if (readOnly) return;
    setOpenActions(actions);
    return () => {
      if (openActions === actions) setOpenActions(null);
    };
  }, [actions, readOnly]);

  return actions;
}
