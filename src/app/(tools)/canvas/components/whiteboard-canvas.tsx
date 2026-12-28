"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { CANVAS_ACTIONS } from "@/lib/history/event-actions";
import type { WhiteboardObject, WhiteboardVoting } from "@/lib/stores/workspace-types";
import { rafThrottle } from "@/lib/utils/throttle";
import { aabbIntersect, normalizedRect, rectUnion, worldToScreen } from "@/lib/geometry/bbox";
import type { Rect, Vec2 } from "@/lib/geometry/bbox";
import { fire } from "@/lib/haptics/engine";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import { wbId } from "@/lib/whiteboard/clipboard";
import { withAiText } from "@/lib/whiteboard/ai-actions";
import { stickyContent } from "@/lib/whiteboard/paste-text";
import { claimNextZ, claimZRange } from "@/lib/whiteboard/z-order";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { STICKY_DEFAULT } from "../constants";
import { makeActivityId } from "../lib/whiteboard-utils";
import { pinnedThreads } from "../lib/comment-list";
import type { ExportBoard } from "../hooks/use-board-export";
import { orderedFrames as framesInOrder } from "@/lib/whiteboard/frame-order";
import {
  hiddenTopics,
  layoutMindMap,
  mindMapFamily,
  MIND_MAP_NODE_DEFAULT,
  nextBranchColor,
} from "@/lib/whiteboard/mind-map-layout";
import type { WhiteboardMindMapNode } from "@/lib/stores/workspace-types";
import type { MindMapTreeNode } from "./ai-mind-map-section";
import {
  putBoardBack,
  useCanvasUndoStack,
  type CanvasUndoEffect,
  type UndoOutcome,
} from "../use-undo-stack";
import { selectToolStyles, useCanvasStore, type ResizeHandle } from "../use-canvas-store";
import { canvasAuthor, useCanvasAuthorSource } from "../lib/canvas-author";
import { useBoardPaperAttr } from "../hooks/use-board-paper";
import { ERASER_CURSOR } from "../lib/eraser";
import type { ToolPromptConfig } from "@/lib/ai-prompts/types";
import { personName, usePublishBoardPeople } from "../lib/board-people";
import { makeCard, makeMindMapNode, makeSticky, nextInBatch } from "../lib/create-object";
import { Marquee } from "./marquee";
import { SelectionHandles } from "./selection-handles";
import { PropertyPanel, propertyBarSpan } from "./property-panel";
import { PresentationMode } from "./presentation-mode";
import { extractImageFiles } from "@/lib/whiteboard/image-import";
import { extractPdfFiles } from "@/lib/whiteboard/pdf-import";
import { ChatComposer } from "./chat-composer";
import { ClusterOverlay } from "./cluster-overlay";
import { pinWorldPoint } from "@/lib/whiteboard/comment-pin";
import { CommentPins, PIN_PX } from "./comment-pins";
import { clusterObjects } from "@/lib/whiteboard/cluster-bridge";
import { boardInsights } from "@/lib/analytics/board-insights";
import { useCanvasRoom } from "@/lib/whiteboard/use-canvas-room";
import { usePresenceIdentityOverride } from "@/lib/realtime/presence-identity";
import { pickPoolFor, pickRandomSticky, type StickyPick } from "@/lib/whiteboard/random-sticky";
import { useCanvasPresence } from "@/lib/whiteboard/use-canvas-presence";
import { CursorOverlay } from "./cursor-overlay";
import {
  PresenceChips,
  SpotlightCutout,
  ConnectorBanner,
  EmptyCanvasHint,
  HoldRing,
} from "./canvas-overlays";
import { CanvasWorldLayer } from "./canvas-world-layer";
import { GridBackground } from "./grid-background";
import { DragGuidesLayer } from "./drag-guides-layer";
import { CanvasModals } from "./canvas-modals";
import { useRemoteFocusReceiver } from "../hooks/use-remote-focus-receiver";
import { useViewportSize } from "../hooks/use-viewport-size";
import { useEditDraft } from "../hooks/use-edit-draft";
import { publishTypists } from "../lib/board-typing";
import { useFollowMode } from "../hooks/use-follow-mode";
import { usePublishBoardPresence } from "../hooks/use-board-presence";
import { announceOnBoard, useBoardAnnouncer } from "../hooks/use-board-announcer";
import { usePresentationMode } from "../hooks/use-presentation-mode";
import { useTabNavigation } from "../hooks/use-tab-navigation";
import { useArrowKeyNudge } from "../hooks/use-arrow-key-nudge";
import { useCursorChatAndReactions } from "../hooks/use-cursor-chat-and-reactions";
import {
  bookmarkFrame,
  useFrameBookmarkShortcut,
  useEnterEditShortcut,
  useCardDetailShortcut,
  useFocusBoardOnMount,
} from "../hooks/use-contextual-shortcuts";
import {
  useKeyboardZoomActions,
  useSpaceHoldPan,
  useWheelZoom,
} from "../hooks/use-pan-zoom-controls";
import { useCanvasShortcuts, usePublishBoardViewApi } from "../hooks/use-canvas-shortcuts";
import { useAlignDistribute } from "../hooks/use-align-distribute";
import { useFrameActions } from "../hooks/use-frame-actions";
import { useListEdits } from "../hooks/use-list-edits";
import { useCanvasImports } from "../hooks/use-canvas-imports";
import { usePastePoint } from "../hooks/use-paste-point";
import { useAddObjectAt } from "../hooks/use-add-object-at";
import { useCanvasPointerMachine } from "../hooks/use-canvas-pointer-machine";
import { useObjectInteractions } from "../hooks/use-object-interactions";
import { useStableCallbacks } from "../hooks/use-stable-callbacks";
import { useFreshEdits } from "../hooks/use-fresh-edits";
import { useStickyChain } from "../hooks/use-sticky-chain";
import { useConnectedNext } from "../hooks/use-connected-next";
import { isConnectable } from "../lib/connector-pick";
import { isHoldingFrame } from "../lib/frame-membership";
import { isBlankText } from "../lib/fresh-edits";
import type { ConnectorDrop } from "../hooks/use-canvas-pointer-machine";
import { isFlowBox, type Side } from "../lib/next-shape";
import type { NextStickyDir } from "../lib/next-sticky";
import { ConnectionDots } from "./connection-dots";
import { ConnectorDropMenu } from "./connector-drop-menu";
import { QUICK_ADD_MIN_ZOOM, StickyQuickAdd } from "./sticky-quick-add";
import { topicAdds } from "../lib/mind-map-edit";
import { TableEdgeAdd } from "./table-edge-add";
import { useMindMapStructural, type MindMapAction } from "../hooks/use-mind-map-structural";
import { useInputClass } from "../hooks/use-input-class";
import { useHandleSubset } from "../hooks/use-handle-subset";
import { handlesOver, screenBox } from "../lib/handle-subset";
import { footTouchHitBox, pairTouchHitBox } from "../lib/touch-hit";
import { collapseToggleBox } from "./objects/mind-map-node";
import { timerButtonsBox } from "./objects/timer-object";
import { WetInkLayer, type WetInkApi } from "./wet-ink-layer";
import { LaserLayer } from "./laser-layer";
import { useEraser } from "../hooks/use-eraser";
import { useLaserPointer, useLaserStore, usePeerLasers } from "../hooks/use-laser";
import { drawsOverObjects, PEN_KIT, resetToolAfterUse } from "../lib/tool-catalog";
import { usePrefersReducedMotion } from "@/hooks/use-media-query";
import { frameToRead } from "../lib/frame-to-read";
import { useCanvasTouchGestures } from "../hooks/use-canvas-touch-gestures";
import { useBoardPinchGuard } from "../hooks/use-board-pinch-guard";
import { CanvasObjectMenu, type ObjectMenuApi } from "./canvas-object-menu";
import { selectionBox } from "../lib/selection-box";
import { ShortcutsSheet } from "./shortcuts-sheet";
import { topLockedAt } from "../lib/locked-background";
import { CanvasTouchTips } from "./canvas-touch-tips";
import {
  BoardContextMenu,
  boardMenuPadding,
  boardMenuPlacement,
  type BoardMenuActions,
  type BoardMenuPlacement,
  type BoardRole,
} from "./board-context-menu";
import { BoardStatusSlot, useBoardStatus, useSayBoardStatus } from "./board-status-slot";
import type { BoardStatusId } from "../lib/pick-status";
import { dismissBoardNote, getBoardNote, sayBoardNote, useBoardNote } from "../lib/board-note";
import type { VoiceInput } from "../hooks/use-voice-input";
import {
  afterBoardChromeSettles,
  readBoardInsets,
  readBoardSafeClientRect,
  readBoardSafeRect,
  type ScreenBox,
} from "../lib/board-safe-rect";
import { isCompactBoardViewport } from "@/lib/layout/breakpoints";
import { useBoardChromeStore, type BoardSheetId } from "../hooks/use-board-chrome-store";
import { useAiPanel, useAiPanelSync } from "../hooks/use-ai-panel";
import { useStageChromeInsets } from "../hooks/use-stage-chrome-insets";
import type { TouchLongPress } from "../hooks/use-canvas-touch-gestures";
import { useUndoToast } from "../hooks/use-undo-toast";
import { useUndoFeedback } from "../hooks/use-undo-feedback";
import { panRectIntoView, type OversizeReveal } from "@/lib/whiteboard/canvas-transform";
import { DRAG_SLOP_PX, pastDragSlop } from "../lib/gesture-constants";
import {
  framePressPassesToBoard,
  localBoxToWorld,
  objectIdOf,
  tableCellBox,
  titleTabBox,
  titleTabOf,
} from "../lib/board-hit-test";
import {
  TABLE_COLUMNS_FULL_NOTE,
  TABLE_ROWS_FULL_NOTE,
  addTableColumn,
  addTableRow,
  tableFractions,
} from "../lib/table-edit";
import { liveContainerOf } from "../lib/live-board-ids";
import {
  KANBAN_HEADER_PX,
  columnWidth,
  isPlainKanban,
  kanbanCardSlot,
} from "../lib/kanban-columns";
import { overLimitNote } from "../lib/kanban-layout";
import { columnChoices, patchCards } from "../lib/card-edit";
import type { CardEdit } from "./property-sections";
import { BAR_FIELDS_ATTR, leaveBarField } from "./property-sections/primitives";
import { TIMER_STEP_SEC, timerAdd, timerPause, timerRemaining } from "../lib/timer-clock";
import { askTextHeights } from "../lib/text-height";
import { isUsePatch, type ClockChange } from "../lib/widget-use";
import { ballotsCleared, clearedLabel } from "../lib/vote-stats";
import { useTimerAlarm } from "../hooks/use-timer-alarm";
import {
  nudgeBoardTimer,
  pinTimerToHeader,
  useSessionTimerAlarm,
  useSessionTimerStatus,
} from "../hooks/use-session-timer";
import { SESSION_TIMER_STEP_MS } from "@/lib/whiteboard/session-timer";
import { SessionTimerPill } from "./session-timer-pill";
import { SessionTimerSheet } from "./session-timer-sheet";
import { DotVoteSheet } from "./dot-vote-sheet";
import { DOT_VOTE_INSET, stickyDotBox } from "./objects/sticky-dot-vote";
import { openDotVoteSheet, useDotVote } from "../hooks/use-dot-vote";
import {
  HIDDEN_EDIT_NOTE,
  openPrivateWritingSheet,
  usePrivateWriting,
} from "../hooks/use-private-writing";
import { PrivateWritingSheet } from "./private-writing-sheet";
import { isHiddenFrom } from "@/lib/whiteboard/private-writing";
import { StyleSheet } from "./style-sheet";
import { MoreSheet } from "./more-sheet";
import { SendToDialog } from "./send-to-dialog";
import { ManyStickiesDialog } from "./many-stickies-dialog";
import { useCanvasSentLinks } from "../hooks/use-canvas-sent-links";
import {
  isSendable,
  mostSuggestedRoute,
  sendActivityLabel,
  sentBadges,
  type CanvasSendRouteId,
} from "../lib/canvas-handoffs";
import { KeyboardProxy } from "./keyboard-proxy";
import { EditAccessoryBar } from "./edit-accessory-bar";
import { FormatBar } from "./format-bar";
import { useTypeAfterPlacing } from "../hooks/use-type-after-placing";
import { useDropEmptyThreads } from "../hooks/use-drop-empty-threads";
import { startCommentThread } from "../lib/comment-drafts";
import { selectionFrame, turnedFrame } from "../lib/selection-box";
import { canTurn, drawnRect, drawnTurn } from "../lib/turn";
import type { LineEnd } from "../lib/line-ends";
import { bendCursor, connectorPath } from "../lib/connector-bend";
import { withStuckEnds } from "../lib/stuck-ends";
import { takesCrop } from "@/lib/whiteboard/image-crop";
import { CROP_UNREADABLE_NOTE, ImageCropper } from "./image-cropper";
import { keepingStamps, type StampEmoji } from "@/lib/whiteboard/stamps";
import { useStamps } from "../hooks/use-stamps";
import { isLine, stuckEnd } from "@/lib/whiteboard/stuck-line";
import { ConnectorBendHandle } from "./connector-bend-handle";
import { LineEndHandles } from "./line-end-handles";
import { beginTouchEdit, lastPressWasTouch, useEditOnTouch } from "../hooks/use-edit-on-touch";
import { isTextEntryTarget } from "@/lib/whiteboard/keyboard";
import {
  useAuthorsShown,
  useBoardOwnerId,
  useBoardSessionHost,
  useFacilitatorIds,
  useIsFacilitator,
} from "../hooks/use-board-session";
import { AuthorTag, authorOf } from "./author-tag";
import { GuestRoleCard, GuestSyncState, type GuestRole } from "./guest-first-run";

/**
 * The sheets that stay open beside a compact board, which stays in use
 * under them (not modal: no scrim): they give way to an edit as it opens.
 */
const SHEETS_BESIDE_THE_BOARD: ReadonlySet<BoardSheetId> = new Set<BoardSheetId>([
  "style",
  "pen",
  "sticky",
  "ai",
]);

/** Below this zoom, stickies whose text doesn't read draw their colour and first line only. */
const LOW_DETAIL_ZOOM = 0.25;

/** How far a double-click may land from its press and still be on the object pressed. */
const DOUBLE_CLICK_SLOP_PX = 6;

/** No corner a finger's handles give way to (useHandleSubset's avoid). */
const NO_HANDLES: readonly ResizeHandle[] = [];
/** A topic's collapse toggle is on its top-right corner: a mouse's handle there gives way to it. */
const TOGGLE_CORNER: { avoid: readonly ResizeHandle[]; over: readonly ResizeHandle[] } = {
  avoid: ["ne"],
  over: ["ne"],
};

/** Presenting, Tab picks nothing on the board. */
const NOTHING_TO_TAB: readonly WhiteboardObject[] = [];
/** Presenting shows no comment pins. */
const NO_THREADS: ComponentProps<typeof CommentPins>["threads"] = [];

/** Nothing the property bar has to clear. */
const NO_RECTS: readonly Rect[] = [];
/** About half a topic's property bar, px on screen: how far across it reaches. */
const BAR_HALF_WIDTH = 150;

/** The side of the object each of its + buttons is on. */
const QUICK_ADD_SIDE: Record<NextStickyDir, Side> = {
  right: "right",
  below: "bottom",
  left: "left",
};

/** The end of the band while what a dropped connector goes to is picked. */
const connectorDropCursor = (drop: ConnectorDrop) => ({ ...drop.world, side: drop.side });

/**
 * A finger's press with the tool armed now goes over what it's on, to draw,
 * erase or point (lib/tool-catalog's drawsOverObjects): its double-tap
 * opens no object.
 */
const fingerDraws = () =>
  drawsOverObjects({ tool: useCanvasStore.getState().tool, pointerType: "touch" });

interface WhiteboardCanvasProps {
  boardId: string;
  onViewportSize?: (s: { w: number; h: number }) => void;
  /** When true, viewer mode: render only, no mutations. Pan + zoom
   * still work. Phase 32. */
  readOnly?: boolean;
  /** When true and `readOnly` is also true, commenter mode: viewers
   * cannot edit objects but CAN drop new comment threads. Ignored when
   * `readOnly` is false (editors always can). Phase 32. */
  canComment?: boolean;
  /** Display name to use for cursor labels and activity-log authorship.
   * Owner-side callers can omit — the canvas presence hook falls back to
   * the tree-scoped PresenceIdentity context, then to "Anonymous". */
  presenceName?: string;
  /** Cursor color (CSS color string). Owner-side callers can omit. */
  presenceColor?: string;
  /** When true, this peer is a guest (squad invite). Local activity-log
   * writes are skipped so the shared `agile-toolkit:workspace` localStorage
   * doesn't accumulate guest-authored entries that survive sign-out. The
   * activity stream the guest sees is fed by inbound peer broadcasts. */
  isGuest?: boolean;
  /** The page's dictation (the /canvas page owns it): the status slot
   * shows an open mic on a compact board, with Stop. */
  voice?: VoiceInput;
  /** The page shows who's here itself (the /canvas bars and People
   * sheet), so the board shows no presence chips. The guest board, with
   * no such bar, keeps them. */
  pagePresence?: boolean;
  /** The board's AI prompts, offered in the AI panel (the /canvas page's). */
  aiPrompts?: ToolPromptConfig;
  /** Exports the board or part of it (the page's), for the object menu's Export. */
  onExport?: ExportBoard;
  /**
   * The board's owner, by room id: the board session's anchor (an
   * invite's owner on the guest board). Left out on /canvas, where this
   * client is the owner; left out on a guest board, the first record the
   * room sends is trusted until the owner's own corrects it.
   */
  ownerId?: string;
}

/**
 * The whiteboard viewport.
 *
 * Implements:
 *   - pan via middle-mouse-drag OR space-hold-left-drag OR hand tool
 *   - zoom via wheel (zoom-to-cursor)
 *   - click-to-add for sticky / shape / text tools
 *   - selection on left-click of an object (additive with shift)
 *   - empty-canvas hint when no objects exist
 *
 * Drag-to-move, marquee select, resize, free-hand, connectors come in
 * later PRs (22B–22G). This PR is "static render + add + select + pan/zoom".
 */
export function WhiteboardCanvas({
  boardId,
  onViewportSize,
  readOnly = false,
  canComment = false,
  presenceName,
  presenceColor,
  isGuest = false,
  voice,
  pagePresence = false,
  aiPrompts,
  onExport,
  ownerId,
}: WhiteboardCanvasProps) {
  // Viewport DOM ref + cached DOMRect + size live in their own hook so
  // the ResizeObserver + scroll listener stays out of this file.
  const { viewportRef, viewportRectRef, size } = useViewportSize(onViewportSize);
  // The part of the viewport nothing covers (lib/board-safe-rect): on a
  // compact board the top bar, the bottom row and Amr are off it. Fit,
  // the double-tap fit, Follow, Bring all here and a received "bring
  // everyone" fit into it, so what they show never lands under a bar.
  const getSafeRect = useCallback(
    () => readBoardSafeRect(viewportRef.current, size),
    [viewportRef, size]
  );
  // The edge auto-pan's rect, read on every frame of a drag: measured at
  // most every 250 ms, since the chrome doesn't move mid-drag and each
  // read is a layout.
  const edgePanRectRef = useRef<{ at: number; rect: ScreenBox } | null>(null);
  const getEdgePanRect = useCallback((): ScreenBox | null => {
    const viewport = viewportRef.current;
    if (!viewport) return null;
    const now = performance.now();
    const cached = edgePanRectRef.current;
    if (cached && now - cached.at < 250) return cached.rect;
    const rect = readBoardSafeClientRect(viewport);
    edgePanRectRef.current = { at: now, rect };
    return rect;
  }, [viewportRef]);
  // Select the stable array reference, then filter inside useMemo. Inline
  // .filter() in the Zustand selector returns a NEW array on every store
  // snapshot (including unrelated mutations from other tools), defeating
  // Zustand's Object.is equality and causing the viewport to re-render on
  // every workspace change.
  const allObjects = useWorkspaceStore((s) => s.whiteboardObjects);
  const objects = useMemo(
    () => (allObjects ?? []).filter((o) => o.boardId === boardId),
    [allObjects, boardId]
  );
  // Every write takes along the lines stuck to what it moves
  // (lib/stuck-ends), in one change and so in one undo step, and leaves on
  // the stamps that landed since its copies were read.
  const writeMany = useWorkspaceStore((s) => s.upsertWhiteboardObjects);
  const upsertMany = useCallback(
    (updates: WhiteboardObject[]) => {
      const board = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
        (o) => o.boardId === boardId
      );
      writeMany(withStuckEnds(keepingStamps(updates, board), board));
    },
    [writeMany, boardId]
  );
  const upsert = useCallback((o: WhiteboardObject) => upsertMany([o]), [upsertMany]);
  const removeMany = useWorkspaceStore((s) => s.removeWhiteboardObjects);
  const upsertCommentThread = useWorkspaceStore((s) => s.upsertWhiteboardCommentThread);
  const appendActivity = useWorkspaceStore((s) => s.appendWhiteboardActivity);
  const allCommentThreads = useWorkspaceStore((s) => s.whiteboardCommentThreads);
  const commentThreads = useMemo(
    () => (allCommentThreads ?? []).filter((c) => c.boardId === boardId),
    [allCommentThreads, boardId]
  );
  const camera = useCanvasStore((s) => s.camera);
  // Zoomed out past 25%, stickies draw their colour and first line only:
  // their text doesn't read at that size, and a big board zoomed out to
  // see it whole is where it costs the most. A note whose larger text
  // still reads stays in full (the world layer asks each one, by its text
  // on screen: lib/sticky-font). A boolean, so a zoom draws the objects
  // again only as it crosses 25%. An export draws them in full
  // (use-board-export).
  const exporting = useCanvasStore((s) => s.exporting);
  const lowDetail = camera.zoom < LOW_DETAIL_ZOOM && !exporting;
  const setCamera = useCanvasStore((s) => s.setCamera);
  const tool = useCanvasStore((s) => s.tool);
  // R11-fix: clear pendingConnectorFromId when the user switches away
  // from the connector tool. Previously: user clicks source object
  // (pendingConnectorFromId set), then clicks Sticky in the toolbar —
  // pendingConnectorFromId stayed populated, and the next click in
  // the connector tool would unexpectedly complete a stale connection
  // to an object that may have changed.
  useEffect(() => {
    if (tool !== "connector") {
      // Read via getState to avoid making this effect depend on the
      // setter (which is identity-stable but eslint complains).
      const cur = useCanvasStore.getState().pendingConnectorFromId;
      if (cur) useCanvasStore.getState().setPendingConnectorFromId(null);
    }
  }, [tool]);
  const setTool = useCanvasStore((s) => s.setTool);
  // A compact board opens on Select. The tool is persisted (and synced),
  // so a Pen left armed last time, or on a laptop, would otherwise turn
  // the first finger on the board into a stroke rather than a pan; the
  // dock arms a tool again in one tap.
  const compactBoard = useCompactBoard();
  useEffect(() => {
    if (compactBoard && useCanvasStore.getState().tool !== "select") setTool("select");
  }, [compactBoard, setTool]);
  const selection = useCanvasStore((s) => s.selection);
  const setSelection = useCanvasStore((s) => s.setSelection);
  const toggleSelection = useCanvasStore((s) => s.toggleSelection);
  const clearSelection = useCanvasStore((s) => s.clearSelection);
  const showGrid = useCanvasStore((s) => s.showGrid);
  const drag = useCanvasStore((s) => s.drag);
  const setDrag = useCanvasStore((s) => s.setDrag);
  const resize = useCanvasStore((s) => s.resize);
  const setResize = useCanvasStore((s) => s.setResize);
  const rotation = useCanvasStore((s) => s.rotation);
  const setRotation = useCanvasStore((s) => s.setRotation);
  const marquee = useCanvasStore((s) => s.marquee);
  const setMarquee = useCanvasStore((s) => s.setMarquee);
  const drawing = useCanvasStore((s) => s.drawing);
  const setDrawing = useCanvasStore((s) => s.setDrawing);
  const pendingConnectorFromId = useCanvasStore((s) => s.pendingConnectorFromId);
  const setPendingConnectorFromId = useCanvasStore((s) => s.setPendingConnectorFromId);
  const setDragGuides = useCanvasStore((s) => s.setDragGuides);
  // Mirror of `dragGuides` for read access inside long-lived callbacks
  // (onCanvasPointerMove, pointer-up, visibility-change). The
  // selector subscription to `dragGuides` itself USED to live on the
  // parent, but the drag loop sets guides on every frame (~60 Hz)
  // and each set triggered a full re-render of the entire viewport.
  // The parent's subscription has been removed; the dedicated
  // <DragGuidesLayer> wrapper rendered below owns its own
  // subscription so only the SVG re-renders on each guide update.
  // The parent still needs a fresh read of the latest value to clear
  // it on visibility-change / pointer-up; we sync the ref via the
  // store's subscribe() API so reads stay fresh without a re-render.
  const dragGuidesRef = useRef(useCanvasStore.getState().dragGuides);
  // R11-fix: spatial index for snap candidates, built ONCE at
  // drag-start. Previously the snap path did `objects.filter().map()`
  // per pointer-move, allocating ~2000 rects/frame at 1000-object
  // boards × 60-120Hz pointer rate (~120k allocations/sec). The index
  // is invariant during the drag (the candidate set doesn't change as
  // the dragged rect moves) so building once at drag-start and
  // querying `nearby()` per move reduces snap work from O(N) to
  // O(local-density). Owned by the pointer-machine hook; exposed
  // back here so onObjectPointerDown can populate it at drag start.
  useEffect(() => {
    const unsub = useCanvasStore.subscribe((s) => {
      dragGuidesRef.current = s.dragGuides;
    });
    return unsub;
  }, []);
  const snapToGridEnabled = useCanvasStore((s) => s.snapToGrid);
  const snapToObjectsEnabled = useCanvasStore((s) => s.snapToObjects);
  // The AI insights: the synced flag on wider screens, a sheet held here
  // on a compact board (use-ai-panel). The clusters and insights are
  // worked out only while it's open.
  const { open: showAIPanel, close: closeAIPanel, toggle: toggleAIPanel } = useAiPanel();
  useAiPanelSync();
  const aiAutoFocus = useBoardChromeStore((s) => s.sheetFocus);
  const showMiniMap = useCanvasStore((s) => s.miniMapOn);
  const editingObjectId = useCanvasStore((s) => s.editingObjectId);
  const setEditingId = useCanvasStore((s) => s.setEditingObjectId);
  // Every way into editing the board hands out goes through here: on a
  // touch screen an id raises the keyboard there and then, in the
  // gesture, as iOS needs (hooks/use-edit-on-touch).
  const setEditingObjectId = useEditOnTouch(setEditingId);
  const followUserId = useCanvasStore((s) => s.followUserId);
  const setFollowUserId = useCanvasStore((s) => s.setFollowUserId);
  const presentationFrameIndex = useCanvasStore((s) => s.presentationFrameIndex);
  const setPresentationFrameIndex = useCanvasStore((s) => s.setPresentationFrameIndex);
  const tagFilter = useCanvasStore((s) => s.tagFilter);
  // The open comment thread and the card detail modal (set when the user
  // presses Cmd+E with a single card selected, or clicks the "Edit
  // details" pill on the property panel; cleared on save / close. Phase
  // 26). Both are board sheets: setting one closes whatever sheet was open
  // (board chrome store), so the drawers never stack.
  const activeCommentThreadId = useBoardChromeStore((s) => s.commentThreadId);
  const setActiveCommentThreadId = useBoardChromeStore((s) => s.openCommentThread);
  const cardDetailId = useBoardChromeStore((s) => s.cardDetailId);
  const setCardDetailId = useBoardChromeStore((s) => s.openCardDetail);
  // Cursor-chat composer state. When non-null, a small textbox appears
  // at the last known cursor position; Enter publishes a chatBubble on
  // presence, Esc cancels. Triggered by pressing "/" on an empty canvas.
  // The DRAFT lives inside the ChatComposer child component (not here)
  // so per-keystroke setState doesn't re-render the entire viewport.
  const [chatComposerScreen, setChatComposerScreen] = useState<{ x: number; y: number } | null>(
    null
  );
  // The board's long-press menu, where a finger was held on bare board
  // (viewport px, plus the client and board points its rows act at), and
  // the ring under that finger while it's held. Touch only.
  const [boardMenu, setBoardMenu] = useState<
    | ({
        x: number;
        y: number;
        clientX: number;
        clientY: number;
        world: Vec2;
        /** A finger's hold, or a mouse's right-click or a key. */
        by: "touch" | "pointer";
        /** The locked object the hold was on: its Unlock row. */
        unlockId: string | null;
      } & BoardMenuPlacement)
    | null
  >(null);
  const [holdAt, setHoldAt] = useState<{ x: number; y: number } | null>(null);
  // Select more (the board menu turns it on): a finger adds each object
  // it presses. Not kept past this board, nor past the Select tool.
  const selectMore = useBoardChromeStore((s) => s.selectMore);
  const setSelectMore = useBoardChromeStore((s) => s.setSelectMore);
  // Who's on the board, for that menu's rows.
  const boardRole: BoardRole = readOnly ? (canComment ? "commenter" : "viewer") : "editor";
  const { log } = useHistoryLogger("canvas");
  const { pushSnapshot, pushUndoEffect, discardSnapshot, isTopSnapshot, undo, redo } =
    useCanvasUndoStack(boardId);
  // New stickies and text boxes opened for their text: one left empty
  // goes again as its edit ends (hooks/use-fresh-edits), logged as its
  // making was (logActivity comes further down, with the room).
  const logActivityRef = useRef<(kind: string, summary: string) => void>(() => {});
  const fresh = useFreshEdits({
    boardId,
    editingObjectId,
    removeMany,
    pushSnapshot,
    discardSnapshot,
    log,
    logActivity: (kind, summary) => logActivityRef.current(kind, summary),
  });
  // A kept tool's next note (Keep tool selected) is about to be made while
  // another is being typed in: that edit ends now, as a tap outside ends
  // it, and a blank new note goes again before the next one's step. A
  // finger's or a pen's: the keyboard proxy takes focus for the next
  // note's editor first, so the keyboard stays up as this editor loses
  // it (and commits); a mouse's has already moved focus with its press.
  const endOpenEdit = useCallback(
    (nextId: string) => {
      const open = useCanvasStore.getState().editingObjectId;
      if (open === null || open === nextId) return;
      if (!beginTouchEdit(nextId)) {
        const active = document.activeElement;
        if (
          active instanceof HTMLElement &&
          viewportRef.current?.contains(active) &&
          isTextEntryTarget(active)
        ) {
          active.blur();
        }
      }
      if (useCanvasStore.getState().editingObjectId === open) setEditingId(null);
      fresh.settle(open);
    },
    [fresh, setEditingId, viewportRef]
  );
  // An undo or a redo takes back only this person's change; what it did
  // is said in a board note, and what it put back off-screen is brought
  // into view (useUndoFeedback, set up once presence is: it names
  // teammates).
  const undoFeedbackRef = useRef<(outcome: UndoOutcome | null, way: "undo" | "redo") => void>(
    () => {}
  );
  const undoStep = useCallback(() => undoFeedbackRef.current(undo(), "undo"), [undo]);
  const redoStep = useCallback(() => undoFeedbackRef.current(redo(), "redo"), [redo]);
  // Cmd+Z and Undo's buttons, and Redo's. A button pressed while a blank
  // new note is open ends that edit as it takes the board's focus, and
  // the note goes with its step: that is the Undo (or the Redo) done.
  const undoPressed = useCallback(() => {
    if (!fresh.wentThisPress()) undoStep();
  }, [fresh, undoStep]);
  const redoPressed = useCallback(() => {
    if (!fresh.wentThisPress()) redoStep();
  }, [fresh, redoStep]);
  const fingersTapRef = useRef<(fingers: number) => void>(() => {});
  // Two fingers tapped together undo and three redo, for an editor (the
  // touch gestures further down). Not while words are being edited: that
  // undo is the keyboard's.
  fingersTapRef.current = (fingers) => {
    if (readOnly || useCanvasStore.getState().editingObjectId !== null) return;
    if (fingers === 2) undoStep();
    else if (fingers === 3) redoStep();
    else return;
    fire("undo");
  };
  // "Deleted 3 objects · Undo" after Delete and Cut, and after a finger's
  // move of several objects.
  const offerUndo = useUndoToast({ boardId, isTopSnapshot, undo: undoStep });

  // Ephemeral interaction state (drag / resize / marquee / drawing /
  // pendingConnectorFromId / dragGuides) is keyed implicitly by boardId.
  // When the user switches boards, any in-flight gesture from the previous
  // board would leak into the new one — a half-finished drawing would
  // commit to the wrong boardId on pointerup, a pending connector source
  // id would reference an object that isn't visible, etc. Reset all on
  // board change AND on component unmount.
  // Board-change cleanup for parent-owned UI state. The pointer state
  // machine owns its own cleanup for the gesture refs (lasso, pan
  // latch, drag-create origin, snap index) and the in-flight gesture
  // store entries (drag / resize / rotation / marquee / drawing /
  // pendingConnector / dragGuides / editing). What's left here is
  // local UI state and the spaceHeld / remote-focus latches that
  // live outside the pointer machine.
  useEffect(() => {
    return () => {
      setChatComposerScreen(null);
      spaceHeldRef.current = false;
      setPreviewCursor(null);
      setConnectorDrop(null);
      setCardDetailId(null);
      setActiveCommentThreadId(null);
      setBoardMenu(null);
      setHoldAt(null);
      setSelectMore(false);
      useBoardChromeStore.getState().setFrameAloneId(null);
      // The selection's sheets go with the board.
      useBoardChromeStore.getState().closeSheet("style");
      useBoardChromeStore.getState().closeSheet("more");
      // So does its note ("Already tidy"): it was about that board.
      dismissBoardNote();
    };
  }, [boardId, setSelectMore, setCardDetailId, setActiveCommentThreadId]);
  useEffect(() => {
    if (tool !== "select") setSelectMore(false);
  }, [tool, setSelectMore]);
  // Move frame alone is for the frame it was asked for: it goes as that
  // frame leaves the selection.
  const frameAloneId = useBoardChromeStore((s) => s.frameAloneId);
  useEffect(() => {
    if (frameAloneId && !selection.includes(frameAloneId)) {
      useBoardChromeStore.getState().setFrameAloneId(null);
    }
  }, [frameAloneId, selection]);
  // A new vote asks its kind only while it's what's selected.
  const voteSetupId = useBoardChromeStore((s) => s.voteSetupId);
  useEffect(() => {
    if (voteSetupId && !(selection.length === 1 && selection[0] === voteSetupId)) {
      useBoardChromeStore.getState().setVoteSetupId(null);
    }
  }, [voteSetupId, selection]);

  // Tool-switch cleanup: ending the gesture-in-progress when the user
  // presses a tool shortcut (e.g. 'N' for sticky) while a marquee or
  // pending-connector first-click is active. Without this, the marquee
  // continues rendering after the user picks a different tool, and the
  // next pointer-down can fork into both "marquee-update" and "new
  // sticky" code paths. We deliberately do NOT clear `drag` / `resize` /
  // `drawing` here — those have an active pointer capture, and their
  // pointer-up handler is the right place to finalise them.
  // Also exits text edit mode — switching tools means the user has moved
  // on from the textarea. Not an edit the press that put the tool back to
  // Select opened: what was just placed (a sticky, a text box, a card, a
  // mind map) is typed into at once, whatever placed it. Closed here, the
  // first words typed into it went to the board's single-key shortcuts
  // and armed other tools.
  const editingAtToolRef = useRef(editingObjectId);
  useEffect(() => {
    setMarquee(null);
    setPendingConnectorFromId(null);
    useCanvasStore.getState().setReconnecting(null);
    const editing = useCanvasStore.getState().editingObjectId;
    const opened = editing !== null && editing !== editingAtToolRef.current;
    if (!opened) setEditingObjectId(null);
    // Close the cursor-chat composer when the user switches tools.
    // Without this, an open chat composer survives a tool change and
    // floats over the new tool's affordances (e.g. switching from
    // select to sticky leaves a half-typed chat message blocking the
    // first sticky click).
    setChatComposerScreen(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool]);
  // After the effect above, so it sees the edit as it was before a change
  // that set both.
  useEffect(() => {
    editingAtToolRef.current = editingObjectId;
  }, [editingObjectId]);

  // ─── Multiplayer: realtime diff-sync + presence (cursors / selection)
  // Mounting both hooks is a no-op when Supabase env vars aren't set
  // (use-room flips to local-only mode), so solo users pay zero cost.
  // Pass `readOnly` so viewer/commenter modes don't broadcast local
  // store mutations. Even if a UI handler bypasses its `readOnly` gate
  // (browser extension, etc.), the network-side broadcast is silenced.
  // A guest joins: the room's answer brings the board (and says when it
  // has: `synced`, for the guest's "Syncing board…").
  const {
    broadcastFocus,
    remoteFocus,
    userId: roomUserId,
    broadcastActivity,
    synced,
  } = useCanvasRoom({
    toolId: "canvas",
    roomId: boardId,
    boardId,
    readOnly,
    join: isGuest,
    // A commenter places dots in a dot vote, as an editor does.
    canVote: !readOnly || canComment,
  });
  // The board session (lib/whiteboard/session): who runs the board and its
  // settings. On /canvas this client owns the board (its room id is the
  // signed-in owner's); a guest's anchor is its invite's owner.
  useBoardSessionHost({
    boardId,
    selfId: roomUserId,
    anchorOwnerId: isGuest ? (ownerId ?? null) : (ownerId ?? roomUserId),
  });
  const authorsShown = useAuthorsShown();
  // The owner or a co-facilitator: the session timer's controls are theirs.
  // On /canvas a read-only board is its owner previewing a role (?view=,
  // their own share link), so it shows only that role's board: none of
  // them. A guest co-facilitator runs the board from whatever role it has.
  const facilitator = useIsFacilitator();
  const facilitating = facilitator && (isGuest || !readOnly);

  const channelName = boardId ? `tool:canvas:presence:${boardId}` : null;
  // R11-fix: unify identities. useCanvasRoom uses localStorage-backed
  // `getOrCreateUser()` for patch authorship; useCanvasPresence previously
  // minted its OWN crypto.randomUUID(), so each human had TWO identities
  // (room.userId for patches, presence.id for cursor/selection). Echo-
  // suppression, activity-log authorship, follow-me, and reload all
  // broke at the seam. Pass the room's userId as the presence hint so
  // both layers agree on who this peer is.
  const { members, publish, self } = useCanvasPresence(channelName, {
    id: roomUserId,
    name: presenceName,
    color: presenceColor,
  });
  // Who makes this board's new objects and comments (lib/canvas-author):
  // the room's identity, the id its patches carry as `by`, so a peer's
  // checks on an object's maker (diff-sync: whose removal it takes) match
  // the sender. Not presence's `self`, which is pinned at its first
  // render: on /canvas that is before an owner's sign-in resolves, so it
  // keeps the device's placeholder id and no name, while the room (and
  // every patch) moves on to the signed-in identity.
  const identity = usePresenceIdentityOverride();
  useBoardPaperAttr();
  useCanvasAuthorSource({ id: roomUserId, name: presenceName ?? identity?.name ?? "" });
  // Who's who in the room, by id: the undo's "1 kept: Sam changed it",
  // and the vote widget's voters (lib/board-people). A teammate's patches
  // carry their room id, which can part from their presence id (above):
  // each tells the room both, so their changes can be named.
  useEffect(() => {
    if (roomUserId !== self.id) publish({ roomId: roomUserId });
  }, [publish, roomUserId, self.id]);
  usePublishBoardPeople(members, { ...self, roomId: roomUserId });
  useEffect(() => publishTypists(members, self.id), [members, self.id]);
  undoFeedbackRef.current = useUndoFeedback({
    boardId,
    viewportRef,
    size,
    nameOf: personName,
  });

  // Activity-log helper. Coalesces small per-keystroke events into
  // larger summaries by skipping no-op summaries and only logging
  // when the caller passes a non-empty `summary`.
  const logActivity = useCallback(
    (kind: string, summary: string) => {
      if (!summary || summary.length === 0) return;
      const event = {
        id: makeActivityId(),
        boardId,
        at: Date.now(),
        author: self.name || "Anonymous",
        kind,
        summary,
      };
      // Guests must NOT write to the local workspace store — the activity
      // log is persisted to the shared `agile-toolkit:workspace` slot and
      // would otherwise survive sign-out into any owner-mode tab on the
      // same browser. The owner's broadcast path still re-enters this
      // hook via the inbound `whiteboard:activity` handler if the guest
      // needs to see their own line — but today the guest UI doesn't
      // mount an ActivityStream, so it's a no-op visually too.
      if (!isGuest) appendActivity(event);
      // Fan out to peers so the owner sees "Alice added 1 sticky" in
      // their own activity stream. broadcastActivity no-ops in
      // readOnly mode and when realtime is unavailable.
      // KNOWN: this fires even when the caller's preceding mutation
      // (e.g. upsertMany) didn't actually apply — store actions don't
      // surface a "did anything change" return today. Peers may see an
      // activity line with no corresponding object change. Tracked for
      // a follow-up where mutation actions return boolean / counts.
      broadcastActivity(event);
    },
    [appendActivity, boardId, self.name, broadcastActivity, isGuest]
  );
  logActivityRef.current = logActivity;

  // Publish selection + tool changes to peers. Cursor updates happen
  // inside onCanvasPointerMove so they ride along with the local move.
  useEffect(() => {
    publish({ selection, tool });
  }, [selection, tool, publish]);
  // World position of the cursor, refreshed on every pointermove. Used by
  // the connector preview line. Kept as a ref to avoid a re-render storm
  // — only the connector-layer component (and only when the preview
  // exists) needs the per-frame position, so we update state at 60 fps
  // via rAF and read it through a memoized preview prop.
  const [previewCursor, setPreviewCursor] = useState<{
    x: number;
    y: number;
    side?: Side;
  } | null>(null);
  // A connector pulled from a dot and let go on nothing: what it goes to
  // is asked where it was let go (components/connector-drop-menu).
  const [connectorDrop, setConnectorDrop] = useState<ConnectorDrop | null>(null);
  // Receive bring-everyone / spotlight broadcasts (Phase 27/29).
  // For "snap" we fit-to-rect the local camera; for "spotlight" the
  // hook returns the rect and we render <SpotlightCutout> below.
  const spotlightRect = useRemoteFocusReceiver({ remoteFocus, size, setCamera, getSafeRect });
  // A spotlight dismissed here (the status slot's Dismiss) stays gone for
  // this one; the next spotlight shows.
  const [dismissedSpotlight, setDismissedSpotlight] = useState<Rect | null>(null);
  const shownSpotlight = spotlightRect !== dismissedSpotlight ? spotlightRect : null;
  const spaceHeldRef = useRef(false);
  // Object lookup map for O(1) hit-test during drag.
  const objectsById = useMemo(() => {
    const m = new Map<string, WhiteboardObject>();
    for (const o of objects) m.set(o.id, o);
    return m;
  }, [objects]);
  /**
   * Memoised z-sorted view of the live object list. The previous inline
   * `objects.slice().sort(...)` reallocated and re-sorted the full array
   * on EVERY parent render — on a 1000-object board with a 60 Hz drag
   * loop that's a 1000-element O(n log n) sort 60 times per second, ~600k
   * compares/sec spent on stable order alone. Memoising on the live
   * object array reduces the work to one sort per actual mutation. Tab's
   * order is this one too (useTabNavigation).
   */
  // What's drawn, and what Tab goes through: not what a collapsed topic hides.
  const sortedObjects = useMemo(() => {
    const hidden = hiddenTopics(objects).ids;
    return objects.filter((o) => !hidden.has(o.id)).sort((a, b) => a.z - b.z);
  }, [objects]);
  // The selected objects still on the board, for the property bar, the
  // status slot's count and a compact board's Style and More sheets. The
  // selection can keep ids whose objects went (Cmd+Z doesn't touch it, a
  // collaborator can delete one): they count for nothing.
  const selectedObjects = useMemo(
    () => selection.map((id) => objectsById.get(id)).filter((o): o is WhiteboardObject => !!o),
    [selection, objectsById]
  );
  // Which of them are locked: the property bar and the Style sheet leave
  // their style alone (onPatchStyles skips them) and say so.
  const selectedLockedIds = useMemo(
    () => new Set(selectedObjects.filter((o) => o.locked).map((o) => o.id)),
    [selectedObjects]
  );
  // Which of those a live board lays out (a story map's cards, a closed
  // sprint's): their board sets the lock, so the bar offers no Unlock.
  const selectedLiveIds = useMemo(
    () =>
      new Set(
        selectedObjects
          .filter((o) => o.locked && liveContainerOf(o.id, objectsById) !== null)
          .map((o) => o.id)
      ),
    [selectedObjects, objectsById]
  );
  // Top z across the board — refreshed only when the object array
  // identity changes. Replaces the prior `nextZAbove(objects)` calls,
  // which were O(n) per invocation and got hot on pointer-down for
  // line / arrow / freehand / connector creation. A 1000-object board
  // paid 1000 ops per new shape; now it pays them once per object-
  // array mutation (cheap) and reads `topZRef.current + 1` for every
  // create (O(1)).
  const topZRef = useRef(0);
  useEffect(() => {
    let max = 0;
    for (const o of objects) if (o.z > max) max = o.z;
    topZRef.current = max;
  }, [objects]);
  // Ref mirrors of the live object array + lookup map. The keyboard-
  // shortcut effect would otherwise re-register its `keydown` listener
  // on every drag frame (objects identity changes on every move), at
  // ~60 Hz. Stashing them in refs keeps the shortcut callback identity
  // stable while still seeing fresh state on every key press.
  const objectsRef = useRef(objects);
  useEffect(() => {
    objectsRef.current = objects;
  }, [objects]);
  const objectsByIdRef = useRef(objectsById);
  useEffect(() => {
    objectsByIdRef.current = objectsById;
  }, [objectsById]);

  // Send to… (canvas round 2 PR 8): stickies and cards on to a retro
  // action, the backlog, an impediment, a decision or a risk. Its owner's
  // only: a send writes to the workspace, which a guest's board isn't, and
  // a viewer changes nothing. `seq` opens each time afresh.
  const sendEnabled = !isGuest && !readOnly;
  const [sendTo, setSendTo] = useState<{
    ids: readonly string[];
    route?: CanvasSendRouteId;
    seq: number;
  } | null>(null);
  const openSendTo = useCallback((ids: readonly string[], route?: CanvasSendRouteId) => {
    if (ids.length === 0) return;
    setSendTo((cur) => ({ ids, route, seq: (cur?.seq ?? 0) + 1 }));
    useBoardChromeStore.getState().openSheet("sendTo");
  }, []);
  // The menus' and More's row: the selection's stickies and cards.
  const sendSelection = useCallback(() => {
    const byId = objectsByIdRef.current;
    openSendTo(
      useCanvasStore.getState().selection.filter((id) => {
        const o = byId.get(id);
        return !!o && isSendable(o);
      })
    );
  }, [openSendTo]);
  const sendOpen = useBoardChromeStore((s) => s.sheet === "sendTo");
  useEffect(() => {
    if (!sendEnabled) useBoardChromeStore.getState().closeSheet("sendTo");
  }, [sendEnabled]);
  // Where this board's objects went, for their "→ Backlog" badges: read
  // from the owner's own workspace, so not on a guest's board.
  const sentLinks = useCanvasSentLinks(boardId, !isGuest);
  const sentBadgeMap = useMemo(() => sentBadges(sentLinks), [sentLinks]);
  // Cluster + insights — only computed while the AI panel is open so we
  // don't pay the k-means cost on every render. Memoised on objects so
  // movement re-runs clustering live.
  const clusters = useMemo(
    () => (showAIPanel ? clusterObjects(objects, { mode: "content" }) : []),
    [objects, showAIPanel]
  );
  const insights = useMemo(
    () => (showAIPanel ? boardInsights(objects) : []),
    [objects, showAIPanel]
  );
  useDropEmptyThreads();
  const typingInTextBox =
    editingObjectId !== null && objectsById.get(editingObjectId)?.type === "text";
  const activeCommentThread = useMemo(
    () => commentThreads.find((t) => t.id === activeCommentThreadId) ?? null,
    [commentThreads, activeCommentThreadId]
  );
  // Selection bounding box — used by the resize handles.
  // normalizedRect: line/arrow store SIGNED endpoint deltas in w/h; a
  // raw union with negative extents collapses the selection outline to
  // a point and feeds a negative width into the handle layout.
  const selectionBbox = useMemo<Rect | null>(() => {
    const selected = selection
      .map((id) => objectsById.get(id))
      .filter((o): o is WhiteboardObject => !!o);
    return selectionFrame(selected, objectsById);
  }, [selection, objectsById]);
  // What's placed beside the selection goes by what it covers turned.
  const besideBbox = useMemo<Rect | null>(
    () =>
      selectionBbox &&
      turnedFrame(
        selection.flatMap((id) => objectsById.get(id) ?? []),
        selectionBbox
      ),
    [selection, objectsById, selectionBbox]
  );
  // One line or arrow by itself has a handle at each end, not a box's; a
  // connector has none: it goes where what it joins does.
  const onlySelected = selection.length === 1 ? objectsById.get(selection[0]) : undefined;
  const lineSelected =
    onlySelected?.type === "line" || onlySelected?.type === "arrow" ? onlySelected : null;
  // What the end being drawn or pulled would stick to, let go now.
  const stickingTo = drawing
    ? isLine(drawing)
      ? (drawing.toId ?? null)
      : null
    : resize?.lineEnd && lineSelected
      ? (stuckEnd(lineSelected, resize.lineEnd)?.id ?? null)
      : null;
  // Its own handle, halfway along, bends it.
  const bendable =
    onlySelected?.type === "connector" &&
    !onlySelected.locked &&
    editingObjectId !== onlySelected.id
      ? connectorPath(onlySelected, objectsById)
      : null;
  // The picture whose crop is open: its edit, so its bar and the board's
  // edit bar step aside as for one, and its handles do too. A teammate's
  // lock or delete closes it, and so do the slides.
  const cropping = useMemo(() => {
    const one = editingObjectId === null ? undefined : objectsById.get(editingObjectId);
    return one && !readOnly && presentationFrameIndex === null && takesCrop(one) ? one : null;
  }, [editingObjectId, objectsById, readOnly, presentationFrameIndex]);
  const croppedRef = useRef<string | null>(null);
  useEffect(() => {
    const was = croppedRef.current;
    croppedRef.current = cropping?.id ?? null;
    if (was === null || cropping) return;
    if (useCanvasStore.getState().editingObjectId === was) setEditingId(null);
  }, [cropping, setEditingId]);
  const closeCrop = useCallback(() => {
    if (useCanvasStore.getState().editingObjectId === croppedRef.current) setEditingId(null);
  }, [setEditingId]);
  const cropUnreadable = useCallback(() => {
    closeCrop();
    sayBoardNote(CROP_UNREADABLE_NOTE);
  }, [closeCrop]);
  const boxSelected =
    !lineSelected && selection.some((id) => objectsById.get(id)?.type !== "connector");
  // No rotate knob over what is always drawn straight (lib/turn).
  const turnable = selection.some((id) => {
    const o = objectsById.get(id);
    return !!o && canTurn(o);
  });
  // The stage's chrome (top bars, tag row, tool rail) paints over the
  // board, so the selection's bars and the cursor-chat field keep out of
  // its reach: measured while they're up.
  const chromeInsets = useStageChromeInsets(
    viewportRef,
    (!!selectionBbox && tool === "select" && !drag && !resize && !marquee) ||
      chatComposerScreen !== null
  );

  // The order Present walks the frames in, the Frames panel's.
  const orderedFrames = useMemo(() => framesInOrder(objects), [objects]);
  const resolvedPins = useBoardChromeStore(
    (s) => s.sheet === "commentList" && s.commentFilter === "resolved"
  );
  const pins = useMemo(
    () => pinnedThreads(commentThreads, objectsById, activeCommentThreadId, resolvedPins),
    [commentThreads, objectsById, activeCommentThreadId, resolvedPins]
  );

  usePresentationMode({
    presentationFrameIndex,
    orderedFrames,
    size,
    setCamera,
    setPresentationFrameIndex,
  });

  useFollowMode(followUserId, members, setCamera, getSafeRect);

  // A timer reaching zero (on screen or not): the alarm, and a few
  // seconds of "Time's up · <label> · +1m" in the status slot.
  const { notice: timesUpNotice, dismiss: dismissTimesUp } = useTimerAlarm(objects);
  const timesUpStatus = useMemo(
    () => (timesUpNotice ? { label: timesUpNotice.label } : null),
    [timesUpNotice]
  );
  // The board's session timer (PR 14): its alarm for everyone here, and
  // its last minute in a facilitator's compact status slot ("0:42 · +1m").
  useSessionTimerAlarm(boardId, objects);
  const sessionTimerStatus = useSessionTimerStatus(boardId, facilitating && compactBoard);
  const openSessionTimer = useCallback(
    () => useBoardChromeStore.getState().openSheet("sessionTimer"),
    []
  );
  // No longer one who runs the board (the owner took it back): its sheet goes.
  useEffect(() => {
    if (!facilitating) useBoardChromeStore.getState().closeSheet("sessionTimer");
  }, [facilitating]);
  // A dot vote on the stickies (PR 15): what each sticky it covers shows,
  // its line in the status slot, the stamp on its reveal and its results'
  // actions. Sort by votes is useAlignDistribute's, from further down.
  const sortByVotesRef = useRef<
    (lots: readonly (readonly string[])[], votes: ReadonlyMap<string, number>) => void
  >(() => {});
  const sortLotsByVotes = useCallback(
    (lots: readonly (readonly string[])[], votes: ReadonlyMap<string, number>) =>
      sortByVotesRef.current(lots, votes),
    []
  );
  const sendTopToRetro = useCallback(
    (ids: readonly string[]) => openSendTo(ids, "retro-action"),
    [openSendTo]
  );
  const dotVote = useDotVote({
    boardId,
    selfId: roomUserId,
    objects,
    objectsById,
    canVote: !readOnly || canComment,
    canEdit: !readOnly,
    facilitating,
    upsertMany,
    pushSnapshot,
    setSelection,
    sortByVotes: sortLotsByVotes,
    // The owner's own board only, as Send to… is.
    sendToRetro: sendEnabled ? sendTopToRetro : undefined,
  });
  useEffect(() => {
    if (!facilitating) useBoardChromeStore.getState().closeSheet("dotVote");
  }, [facilitating]);
  // Private writing (PR 16): its reveal (each writer's own notes), a
  // guest's stash of its own words, and its line in the status slot.
  const privateWriting = usePrivateWriting({
    boardId,
    selfId: roomUserId,
    objects,
    facilitating,
    canEdit: !readOnly,
    stash: isGuest,
    upsertMany,
    removeMany,
    pushSnapshot,
    onUndoable: offerUndo,
  });
  useEffect(() => {
    if (!facilitating) useBoardChromeStore.getState().closeSheet("privateWriting");
  }, [facilitating]);
  // A teammate's private note has no words here to edit, whichever way
  // its editor was asked for (Enter, a menu's Edit): it never opens. One
  // that became theirs under an open editor has ended its edit by now,
  // saying so itself (use-object-interactions' commit), if it wrote.
  useEffect(() => {
    if (!editingObjectId) return;
    if (useCanvasStore.getState().editingObjectId !== editingObjectId) return;
    const o = objectsById.get(editingObjectId);
    if (!o || !isHiddenFrom(o, roomUserId)) return;
    setEditingObjectId(null);
    sayBoardNote(HIDDEN_EDIT_NOTE);
  }, [editingObjectId, objectsById, roomUserId, setEditingObjectId]);
  // The widgets' own use (onObjectUse), from further down.
  const objectUseRef = useRef<
    (id: string, patch: Partial<WhiteboardObject>, change?: ClockChange) => void
  >(() => {});

  // The status slot's one line (lib/pick-status) and its button.
  const setTagFilter = useCanvasStore((s) => s.setTagFilter);
  const boardNote = useBoardNote();
  // Who wrote the one sticky selected, where the board shows authors: a
  // touch screen's status ("1 selected · by Sam", it has no hover) and
  // the selection's announcement say it ("by you" for one's own, by the
  // room id that made it).
  const selectionAuthor = useMemo(() => {
    if (!authorsShown || selectedObjects.length !== 1) return null;
    const only = selectedObjects[0];
    return only.type === "sticky" ? authorOf(only, roomUserId) : null;
  }, [authorsShown, selectedObjects, roomUserId]);
  const boardStatus = useBoardStatus({
    readOnly,
    tool,
    pendingConnectorFromId,
    voice,
    following: followUserId
      ? (members.find((m) => m.id === followUserId)?.name ?? "someone")
      : null,
    spotlight: shownSpotlight !== null,
    selectionCount: selectedObjects.length,
    selectionAuthor,
    presenting: presentationFrameIndex !== null,
    timesUp: timesUpStatus,
    sessionTimer: sessionTimerStatus,
    note: boardNote,
    dotVote: dotVote.status,
    privateWriting: privateWriting.status,
  });
  useSayBoardStatus(boardStatus, boardNote);
  const onDotVoteStatus = dotVote.onStatusAction;
  const onPrivateWritingStatus = privateWriting.onStatusAction;
  const onStatusAction = useCallback(
    (id: BoardStatusId) => {
      switch (id) {
        case "reconnect":
          useCanvasStore.getState().setReconnecting(null);
          break;
        case "connector":
          // With a source picked, Cancel drops it and the tool stays on
          // for the next; with none, it puts the tool away.
          if (useCanvasStore.getState().pendingConnectorFromId) {
            setPendingConnectorFromId(null);
          } else {
            setTool("select");
          }
          break;
        case "voice":
          voice?.stop();
          break;
        case "timesUp": {
          // +1m (a viewer's OK only puts the line away).
          const id = timesUpNotice?.id;
          const t = (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id);
          if (!readOnly && t?.type === "timer") {
            const patch = timerAdd(t, TIMER_STEP_SEC, Date.now());
            // A step: Cmd+Z takes the minute back.
            if (patch) objectUseRef.current(t.id, patch as Partial<WhiteboardObject>, "step");
          }
          dismissTimesUp();
          break;
        }
        case "note": {
          // Its action ("Tidy up instead"), if it has one, then it goes; a
          // note the action says in its place stays.
          const note = getBoardNote();
          if (!note) break;
          note.action?.onClick();
          dismissBoardNote(note);
          break;
        }
        case "following":
          setFollowUserId(null);
          break;
        case "spotlight":
          setDismissedSpotlight(spotlightRect);
          break;
        case "frameAlone":
          useBoardChromeStore.getState().setFrameAloneId(null);
          break;
        case "selectMore":
          setSelectMore(false);
          break;
        case "sessionTimer":
          nudgeBoardTimer(SESSION_TIMER_STEP_MS);
          break;
        case "dotVote":
          onDotVoteStatus();
          break;
        case "privateWriting":
          onPrivateWritingStatus();
          break;
        case "selection":
          setSelection([]);
          break;
        case "tool":
          setTool("select");
          break;
        case "tagFilter":
          setTagFilter([]);
          break;
      }
    },
    [
      setPendingConnectorFromId,
      setTool,
      voice,
      timesUpNotice,
      readOnly,
      dismissTimesUp,
      setFollowUserId,
      spotlightRect,
      setSelectMore,
      setSelection,
      setTagFilter,
      onDotVoteStatus,
      onPrivateWritingStatus,
    ]
  );

  // Who is here and Follow / Bring all / Spotlight, for controls outside
  // the board (the phone's top bar). This board's channel is the only one.
  usePublishBoardPresence({
    members,
    selfId: self.id,
    followUserId,
    setFollowUserId,
    camera,
    size,
    broadcastFocus,
    selectionBbox,
    selection,
    logActivity,
    getSafeRect,
  });

  // A guest's first run: its role card's "Follow facilitator" follows the
  // board's owner if here, else the first co-facilitator here.
  const boardOwnerId = useBoardOwnerId();
  const facilitatorIds = useFacilitatorIds();
  const facilitatorHereId = isGuest
    ? ((
        members.find((m) => m.id !== self.id && (m.roomId ?? m.id) === boardOwnerId) ??
        members.find((m) => m.id !== self.id && facilitatorIds.includes(m.roomId ?? m.id))
      )?.id ?? null)
    : null;
  const followFacilitator = useMemo(
    () => (facilitatorHereId ? () => setFollowUserId(facilitatorHereId) : null),
    [facilitatorHereId, setFollowUserId]
  );
  const guestRole: GuestRole = !readOnly ? "editor" : canComment ? "commenter" : "viewer";
  const [roleCardOpen, setRoleCardOpen] = useState(false);

  useSpaceHoldPan(spaceHeldRef, viewportRef);
  useFocusBoardOnMount(viewportRef);
  // Cmd/Ctrl + = / - / 0 / 1 — wired into useCanvasShortcuts below.
  const zoomActions = useKeyboardZoomActions({
    camera,
    setCamera,
    size,
    objectsRef,
    getSafeRect,
  });
  // The same moves, and fitting a rect, for controls outside the board;
  // viewers too.
  const boardView = usePublishBoardViewApi({ zoomActions, setCamera, size, getSafeRect });

  // rAF-throttled setCamera so wheel + pan don't thrash React.
  const throttledSetCamera = useRef(rafThrottle(setCamera)).current;
  // Cancel any in-flight rAF on unmount — otherwise a pending camera
  // update can fire after the component has unmounted and call
  // setCamera on a stale store reference. `rafThrottle` exposes a
  // `.cancel()` method that drops the pending frame.
  useEffect(() => () => throttledSetCamera.cancel?.(), [throttledSetCamera]);

  // Tab goes through the objects in z order: the memoised sortedObjects,
  // not a sort of its own on every press. Presenting, Tab goes to the
  // slides' own bar: picking an object panned the board off the slide.
  useTabNavigation({
    objects: presentationFrameIndex === null ? sortedObjects : NOTHING_TO_TAB,
    selection,
    size,
    camera,
    setSelection,
    setCamera,
    viewportRef,
    dotsOn: dotVote.view?.mine,
  });

  const toggleFrameBookmark = useCanvasStore((s) => s.toggleFrameBookmark);
  useFrameBookmarkShortcut({
    selection,
    objectsById,
    boardId,
    toggleFrameBookmark,
    logActivity,
    readOnly,
  });
  useEnterEditShortcut({
    selection,
    objectsById,
    editingObjectId,
    setEditingObjectId,
    readOnly,
    viewportRef,
  });
  const markPlaced = useTypeAfterPlacing({
    selection,
    objectsById,
    editingObjectId,
    setEditingObjectId,
    readOnly,
    viewportRef,
  });
  useCardDetailShortcut({ selection, objectsById, cardDetailId, setCardDetailId, readOnly });

  // Spoken selection (and any message announced from outside the board),
  // with the count a dot vote shows on the one sticky selected: everyone's
  // once revealed, none before (the dots there are this person's own,
  // which its buttons name); else its stamped count.
  const oneSelected = selection.length === 1 ? selection[0] : null;
  const selectionVotes =
    oneSelected !== null && dotVote.view?.counts.has(oneSelected)
      ? dotVote.vote?.revealed
        ? dotVote.view.counts.get(oneSelected)
        : 0
      : undefined;
  const selectionAnnouncement = useBoardAnnouncer(
    selection,
    objectsById,
    selectionAuthor,
    selectionVotes
  );

  // Hand focus back to the board when an inline editor closes with
  // Enter / Esc. The editor unmounts while focused, focus drops to
  // <body>, and the board's shortcuts (scoped to the viewport) would go
  // dead until the next click (WCAG 2.4.3). Checked a frame later so a
  // blur-commit caused by clicking another control keeps that focus.
  const prevEditingIdRef = useRef(editingObjectId);
  useEffect(() => {
    const wasEditing = prevEditingIdRef.current !== null;
    prevEditingIdRef.current = editingObjectId;
    if (!wasEditing || editingObjectId !== null) return;
    const raf = requestAnimationFrame(() => {
      const active = document.activeElement;
      if (!active || active === document.body) {
        viewportRef.current?.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [editingObjectId, viewportRef]);

  // Mod+arrow's connected shape, made by a hook further down.
  const connectNextRef = useRef<((id: string, side: Side) => boolean) | null>(null);
  const onConnectNext = useCallback(
    (id: string, side: Side) => connectNextRef.current?.(id, side) ?? false,
    []
  );
  useArrowKeyNudge({
    onConnectNext,
    selection,
    objectsById,
    upsertMany,
    pushSnapshot,
    readOnly,
    presentationFrameIndex,
    viewportRef,
  });

  // Empty React onWheel handler — the real wheel listener is attached
  // natively in `useWheelZoom` because React's synthetic wheel is
  // passive (can't preventDefault). The JSX still binds this prop so
  // React doesn't strip the data-canvas attribute lookup.
  const onWheel = useCallback(() => {
    /* handled natively in useWheelZoom */
  }, []);
  useWheelZoom({
    viewportRef,
    viewportRectRef,
    camera,
    throttledSetCamera,
    presentationFrameIndex,
  });

  // Input-class detection (touch vs mouse, stylus presence, pen counter).
  // Declared up here because the touch-gesture hook below needs the pen
  // counter to gate pinch / pan during stylus inking; consumers further
  // down (selection-handles hit area, palm rejection in pointer machine,
  // first-visit touch tips) also read from this same instance.
  const inputClass = useInputClass();

  // Touch gestures (pinch zoom, two-finger pan, double-tap edit or fit,
  // long-press menus). Gated on pointerType === "touch" inside the hook so
  // mouse / pen never collide with the existing wheel + pointer machine,
  // and gated on `anyPenActive === 0` so palm touches during stylus
  // inking don't zoom or pan the board.
  //
  // A long-press goes to the pointer machine first (a hold on bare board
  // is its own) and a double-tap on an object to its edit; both are
  // wired further down, so they're reached through these refs.
  const boardLongPressRef = useRef<(p: TouchLongPress) => boolean>(() => false);
  const objectDoubleTapRef = useRef<(id: string, world: Vec2) => void>(() => {});
  const pickUpRef = useRef<(e: React.PointerEvent, id: string) => boolean>(() => false);
  const { cancelPress: cancelTouchPress, isSecondTap } = useCanvasTouchGestures({
    viewportRef,
    viewportRectRef,
    camera,
    throttledSetCamera,
    setCamera,
    objects,
    viewportSize: size,
    presentationFrameIndex,
    anyPenActiveRef: inputClass.anyPenActiveRef,
    selection,
    getCamera: () => useCanvasStore.getState().camera,
    onLongPress: (p) => boardLongPressRef.current(p),
    onObjectDoubleTap: (id, world) => objectDoubleTapRef.current(id, world),
    onFingersTap: (fingers) => fingersTapRef.current(fingers),
    // Bare board: fit into the safe rect (an empty board goes home). Not
    // with an editor's Pen, Highlighter, Eraser or Laser on (PEN_KIT):
    // their taps leave a dot, erase or point, and two of them (the dots of
    // an umlaut) move nothing. A finger's Line or Arrow still fits, as
    // before: a tap of theirs draws nothing.
    // In a frame it fits that frame first: read a section, then go back.
    fit: (world) => {
      const { tool: armed, camera: at } = useCanvasStore.getState();
      if (!readOnly && PEN_KIT.includes(armed)) return;
      const frame = frameToRead(objectsRef.current, world, at, size);
      if (frame) boardView.fitRect(frame, 0.1, 1.5);
      else if (objectsRef.current.length === 0) setCamera({ x: 0, y: 0, zoom: 1 });
      else boardView.fitToContent();
    },
  });
  // The page itself can zoom now (no viewport lock on /canvas); a pinch
  // that starts on the board stays the board's.
  useBoardPinchGuard(viewportRef);

  // Convert client pointer event to world coords.
  //
  // Performance: `getBoundingClientRect()` forces a layout flush, and
  // this callback fires on every pointermove during a drag. Cache the
  // viewport rect in a ref and refresh it only when the viewport
  // actually resizes or the page scrolls. Layout-changing mutations
  // outside the viewport (sidebars opening, etc.) don't shift our
  // bounds because the viewport is in a positioned container.
  const clientToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const rect = viewportRectRef.current;
      if (!rect) return { x: 0, y: 0 };
      // Guard against zoom=0 / NaN — a corrupted persisted camera or a
      // mid-pinch frame where zoom briefly hits zero would otherwise
      // produce Infinity/NaN world coords that the renderer treats as
      // off-screen for every subsequent calculation until the camera is
      // reset. Match the `zoomOr1` pattern from bbox.ts.
      const z = camera.zoom > 0 && Number.isFinite(camera.zoom) ? camera.zoom : 1;
      return {
        x: (clientX - rect.left) / z + camera.x,
        y: (clientY - rect.top) / z + camera.y,
      };
    },
    // viewportRectRef returned by useViewportSize is identity-stable;
    // include it in deps to keep react-hooks/exhaustive-deps happy.
    [camera, viewportRectRef]
  );

  /** AI-brainstorm landing: when the brainstorm action produces N
   * sticky texts, drop them as a grid of stickies near the camera
   * centre. Snapshots once for the whole batch so a single Cmd+Z
   * removes all of them. */
  const onApplyAiStickies = useCallback(
    (texts: readonly string[]) => {
      if (readOnly || texts.length === 0) return;
      // Reserve a contiguous z-range up front. The prior implementation
      // read `topZRef.current + 1` and gave each sticky `z + i` — fine in
      // isolation, but subsequent synchronous creates (a follow-up paste,
      // another AI batch) would read the same stale `topZRef.current`
      // before the useEffect updater ran, producing overlapping z values.
      const z = claimZRange(topZRef, texts.length);
      // Grid layout: aim for a roughly square arrangement, max 5
      // columns so very long lists still fit a typical viewport.
      const cols = Math.min(5, Math.ceil(Math.sqrt(texts.length)));
      const gap = 24;
      const cellW = STICKY_DEFAULT.w + gap;
      const cellH = STICKY_DEFAULT.h + gap;
      // Centre the grid on the viewport's world centre.
      const viewW = size.w / Math.max(0.001, camera.zoom);
      const viewH = size.h / Math.max(0.001, camera.zoom);
      const centreX = camera.x + viewW / 2;
      const centreY = camera.y + viewH / 2;
      const rows = Math.ceil(texts.length / cols);
      const startX = centreX - (cols * cellW) / 2 + gap / 2;
      const startY = centreY - (rows * cellH) / 2 + gap / 2;
      const ctx = { boardId, z, author: canvasAuthor(), now: new Date().toISOString() };
      const style = selectToolStyles(useCanvasStore.getState()).sticky;
      const stickies: WhiteboardObject[] = texts.map((text, i) =>
        makeSticky(
          nextInBatch(ctx, i),
          {
            x: startX + (i % cols) * cellW,
            y: startY + Math.floor(i / cols) * cellH,
            w: STICKY_DEFAULT.w,
            h: STICKY_DEFAULT.h,
          },
          { content: stickyContent(text), style }
        )
      );
      pushSnapshot();
      upsertMany(stickies);
      setSelection(stickies.map((s) => s.id));
      logActivity(
        "added",
        `Brainstormed ${stickies.length} sticky${stickies.length === 1 ? "" : "s"} via AI`
      );
    },
    [
      readOnly,
      topZRef,
      size.w,
      size.h,
      camera.x,
      camera.y,
      camera.zoom,
      boardId,
      pushSnapshot,
      upsertMany,
      setSelection,
      logActivity,
    ]
  );

  /**
   * AI text-update landing (translate / rewrite).
   *
   * The LLM returns `{ id: "new text" }`. For each id we look up the
   * object and patch ONLY the field its words were read from
   * (lib/whiteboard/ai-actions: withAiText). Other fields untouched. Single snapshot for the whole batch so undo
   * removes the entire translate / rewrite in one Cmd+Z.
   */
  const onApplyTextUpdates = useCallback(
    (updates: Record<string, string>) => {
      if (readOnly) return;
      const now = new Date().toISOString();
      const patched: WhiteboardObject[] = [];
      for (const [id, text] of Object.entries(updates)) {
        const obj = objectsById.get(id);
        const next = obj && withAiText(obj, text);
        if (next) patched.push({ ...next, version: next.version + 1, updatedAt: now });
      }
      if (patched.length === 0) return;
      pushSnapshot();
      // A text box's foot moves with its new text (lib/text-height).
      askTextHeights(patched);
      upsertMany(patched);
      logActivity(
        "edited",
        `AI-updated ${patched.length} object${patched.length === 1 ? "" : "s"}`
      );
    },
    [readOnly, objectsById, pushSnapshot, upsertMany, logActivity]
  );

  /**
   * AI extract-action-items landing: drop a column of card objects
   * for each action item. Cards land to the RIGHT of the selection
   * bbox (or right of the viewport centre when selection is empty)
   * so they sit next to the source material without overlapping it.
   * The owner lands in `card.assignee`: the team member the AI picked by
   * id (extractActionItemsPrompt has the team), else the name it gave.
   * Then Send to… opens for the new cards, with the tool most of them
   * were suggested for chosen (an owner's board only).
   */
  const onApplyActionItems = useCallback(
    (
      items: readonly { title: string; ownerId?: string; ownerName?: string; targetTool?: string }[]
    ) => {
      if (readOnly || items.length === 0) return;
      const z = claimZRange(topZRef, items.length);
      const cardW = 240;
      const cardH = 110;
      const gap = 16;
      // Anchor: right edge of selection bbox + small gap; fall back
      // to right edge of viewport when no selection.
      let originX: number;
      let originY: number;
      if (selectionBbox) {
        originX = selectionBbox.x + selectionBbox.w + gap;
        originY = selectionBbox.y;
      } else {
        const viewW = size.w / Math.max(0.001, camera.zoom);
        const viewH = size.h / Math.max(0.001, camera.zoom);
        originX = camera.x + viewW * 0.7;
        originY = camera.y + viewH * 0.2;
      }
      const ctx = { boardId, z, author: canvasAuthor(), now: new Date().toISOString() };
      const members = useWorkspaceStore.getState().teamMembers ?? [];
      const ownerOf = (item: { ownerId?: string; ownerName?: string }) => {
        const member = item.ownerId ? members.find((m) => m.id === item.ownerId) : undefined;
        return (member?.name ?? item.ownerName ?? "").trim().slice(0, 80) || undefined;
      };
      // The suggested tool isn't kept on the card: a sourceRef names a
      // live link (a "backlog" one reads as a story's), and Send to… takes
      // the suggestion instead.
      const cards: WhiteboardObject[] = items.map((item, i) =>
        makeCard(
          nextInBatch(ctx, i),
          { x: originX, y: originY + i * (cardH + gap), w: cardW, h: cardH },
          { title: item.title, assignee: ownerOf(item) }
        )
      );
      pushSnapshot();
      upsertMany(cards);
      const ids = cards.map((c) => c.id);
      setSelection(ids);
      logActivity(
        "added",
        `AI-extracted ${cards.length} action item${cards.length === 1 ? "" : "s"}`
      );
      if (sendEnabled) openSendTo(ids, mostSuggestedRoute(items.map((i) => i.targetTool)));
    },
    [
      readOnly,
      topZRef,
      selectionBbox,
      size.w,
      size.h,
      camera.x,
      camera.y,
      camera.zoom,
      boardId,
      pushSnapshot,
      upsertMany,
      setSelection,
      logActivity,
      sendEnabled,
      openSendTo,
    ]
  );

  /**
   * AI mind-map landing: walk the tree, build a flat list of
   * mindMapNode objects with parent/child via DFS, then run the
   * standard right-radiating layout to position everything.
   *
   * Drops at viewport centre. All nodes share a single mindMapId so
   * the layout treats them as one map and edges render between them.
   */
  const onApplyMindMapTree = useCallback(
    (root: MindMapTreeNode) => {
      if (readOnly) return;
      // Count tree nodes so we can reserve a contiguous z-range. A naive
      // claimNextZ in the dfs body would re-read the same ref value if
      // the topZRef useEffect hasn't run yet (it WILL be stale until the
      // commit pass), producing all-same-z layout.
      let nodeCount = 0;
      const countNodes = (n: MindMapTreeNode): void => {
        nodeCount++;
        if (n.children) for (const c of n.children) countNodes(c);
      };
      countNodes(root);
      const zBase = claimZRange(topZRef, nodeCount);
      const ctx = { boardId, z: zBase, author: canvasAuthor(), now: new Date().toISOString() };
      // Root id doubles as the mindMapId so the whole tree shares
      // a single identifier from creation onward.
      const rootId = wbId("wb");
      const created: WhiteboardMindMapNode[] = [];
      const dfs = (n: MindMapTreeNode, parentId: string | undefined): string => {
        // Temp position: the layout below places every node.
        const node = makeMindMapNode(
          { ...nextInBatch(ctx, created.length), id: parentId === undefined ? rootId : undefined },
          { x: 0, y: 0 },
          {
            text: n.label,
            parentNodeId: parentId,
            mindMapId: rootId,
            color: parentId === rootId ? nextBranchColor(created, rootId) : undefined,
          }
        );
        created.push(node);
        for (const child of n.children) dfs(child, node.id);
        return node.id;
      };
      dfs(root, undefined);
      if (created.length === 0) return;
      // Anchor the root at the viewport centre so the user lands on
      // it without having to pan.
      const viewW = size.w / Math.max(0.001, camera.zoom);
      const viewH = size.h / Math.max(0.001, camera.zoom);
      const centreX = camera.x + viewW / 2 - MIND_MAP_NODE_DEFAULT.w / 2;
      const centreY = camera.y + viewH / 2 - MIND_MAP_NODE_DEFAULT.h / 2;
      const positions = layoutMindMap(created, { x: centreX, y: centreY });
      const positioned: WhiteboardMindMapNode[] = created.map((n) => {
        const p = positions.get(n.id);
        return p ? { ...n, x: p.x, y: p.y } : n;
      });
      pushSnapshot();
      upsertMany(positioned);
      setSelection([rootId]);
      logActivity("added", `AI-generated mind map with ${positioned.length} nodes`);
    },
    [
      readOnly,
      topZRef,
      boardId,
      size.w,
      size.h,
      camera.x,
      camera.y,
      camera.zoom,
      pushSnapshot,
      upsertMany,
      setSelection,
      logActivity,
    ]
  );

  /**
   * AI cluster summarization landing: drop a single summary sticky at
   * the cluster's bbox centre. Sized larger than a regular sticky
   * (1.25×) and tinted by the active sticky colour so it reads as the
   * "headline" of the cluster.
   */
  const onApplyClusterSummary = useCallback(
    (cluster: { bbox: { x: number; y: number; w: number; h: number } }, text: string) => {
      if (readOnly || !text) return;
      const z = claimNextZ(topZRef);
      const w = Math.round(STICKY_DEFAULT.w * 1.25);
      const h = Math.round(STICKY_DEFAULT.h * 1.25);
      // Centre on the cluster bbox so it visually labels the group.
      const cx = cluster.bbox.x + cluster.bbox.w / 2;
      const cy = cluster.bbox.y + cluster.bbox.h / 2;
      const sticky = makeSticky(
        { boardId, z, author: canvasAuthor() },
        { x: cx - w / 2, y: cy - h / 2, w, h },
        { content: stickyContent(text), style: selectToolStyles(useCanvasStore.getState()).sticky }
      );
      pushSnapshot();
      upsertMany([sticky]);
      setSelection([sticky.id]);
      logActivity("added", `Summarised cluster into a sticky`);
    },
    [readOnly, topZRef, boardId, pushSnapshot, upsertMany, setSelection, logActivity]
  );

  const pickedDiagramShape = useCanvasStore((s) => s.pickedDiagramShape);
  const addObjectAt = useAddObjectAt({
    boardId,
    tool,
    topZRef,
    pickedDiagramShape,
    upsert,
    setTool,
    setSelection,
    setEditingObjectId,
    // Click-created widgets need their own undo entry — without it Cmd+Z
    // after creating one reverted the previous edit too.
    pushSnapshot,
    logActivity,
    markFresh: fresh.mark,
    markPlaced,
  });

  // Wet-ink layer is mounted below; the pointer machine writes into this
  // ref to push live samples at < 1 frame latency.
  const wetInkApiRef = useRef<WetInkApi | null>(null);

  // A finger held on bare board: the ring under it, and a buzz where the
  // phone can (lib/haptics: off with reduced motion or in the settings).
  const onHold = useCallback(
    (at: { clientX: number; clientY: number } | null) => {
      const rect = viewportRectRef.current;
      if (!at || !rect) {
        setHoldAt(null);
        return;
      }
      setHoldAt({ x: at.clientX - rect.left, y: at.clientY - rect.top });
      fire("long-press-confirm");
    },
    [viewportRectRef]
  );
  const openBoardMenu = useCallback(
    (at: { clientX: number; clientY: number; world: Vec2 }, by: "touch" | "pointer" = "touch") => {
      const rect = viewportRectRef.current;
      if (!rect || useCanvasStore.getState().presentationFrameIndex !== null) return;
      // A hold on a locked object (a finger can't select one that's in
      // the background, such as a locked frame's body): Unlock it there.
      const locked =
        !readOnly && by === "touch"
          ? topLockedAt(objectsRef.current, at.world, objectsByIdRef.current)
          : null;
      setBoardMenu({
        by,
        unlockId: locked?.id ?? null,
        x: at.clientX - rect.left,
        y: at.clientY - rect.top,
        ...boardMenuPlacement(
          boardRole,
          at,
          rect,
          { width: window.innerWidth, height: window.innerHeight },
          // A compact board's measured chrome; the page layout's sizes
          // elsewhere.
          viewportRef.current && isCompactBoardViewport()
            ? boardMenuPadding(readBoardInsets(viewportRef.current))
            : undefined,
          // A facilitator's has Session timer…, Dot vote… and Private
          // writing… too.
          { sessionTimer: facilitating, dotVote: facilitating, privateWriting: facilitating }
        ),
        clientX: at.clientX,
        clientY: at.clientY,
        world: at.world,
      });
    },
    [viewportRectRef, viewportRef, boardRole, readOnly, objectsRef, objectsByIdRef, facilitating]
  );
  // A mouse's right-click on bare board (a wider board's: a compact one
  // keeps the browser's menu there): the board menu at the pointer. With
  // Select (or nothing to arm, for a viewer); another tool keeps the
  // browser's menu, as its press drew or made something.
  const openBoardMenuAtPointer = useCallback(
    (e: MouseEvent) => {
      const s = useCanvasStore.getState();
      if (s.presentationFrameIndex !== null || (!readOnly && s.tool !== "select")) return false;
      if (s.marquee) s.setMarquee(null);
      openBoardMenu(
        { clientX: e.clientX, clientY: e.clientY, world: clientToWorld(e.clientX, e.clientY) },
        "pointer"
      );
      return true;
    },
    [readOnly, openBoardMenu, clientToWorld]
  );

  // The Eraser's and the Laser's drags (Canvas round 2, PR 12), which the
  // pointer machine hands their presses to. The Eraser takes only pen
  // strokes, in one undo step per drag; the Laser's trail is never saved,
  // riding on the presence cursor for everyone, guests included.
  const reducedMotion = usePrefersReducedMotion();
  const eraser = useEraser({
    boardId,
    getObjects: () => objectsRef.current,
    removeMany,
    pushSnapshot,
    log,
    logActivity,
  });
  const laser = useLaserPointer({ self, publish, reduced: reducedMotion });
  usePeerLasers(members, self.id, reducedMotion);
  // Another board: no trail of this one's stays on it.
  useEffect(() => () => useLaserStore.getState().clear(), [boardId]);
  const sweeps = useMemo(() => ({ eraser: eraser.gesture, laser }), [eraser.gesture, laser]);
  // The presentation bar's Laser: the rail and the dock are gone while presenting.
  const toggleLaser = useCallback(
    () => setTool(useCanvasStore.getState().tool === "laser" ? "select" : "laser"),
    [setTool]
  );

  // The canvas pointer state machine owns the three viewport pointer
  // handlers + every ref they share (pan latches, lasso fast-path,
  // drag-create origin, snap index). Returns the refs that the
  // object-level handlers and cursor-chat hook still need to read.
  const {
    onCanvasPointerDown,
    onCanvasPointerMove,
    onCanvasPointerUp,
    onBoardPress,
    onConnectorPress,
    onDotPress,
    onTouchLongPress,
    dragSnapIndexRef,
    lastPointerRef,
    lassoRafRef,
    lassoPointsRef,
    lastLassoWorldRef,
    multiTouchRef,
  } = useCanvasPointerMachine({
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
    anyPenActiveRef: inputClass.anyPenActiveRef,
    wetInkApiRef,
    throttledSetCamera,
    setCamera,
    clientToWorld,
    publish,
    setPreviewCursor,
    onConnectorDrop: setConnectorDrop,
    setActiveCommentThreadId,
    addObjectAt,
    cancelTouchPress,
    isSecondTap,
    onPickUp: (e, id) => pickUpRef.current(e, id),
    onHold,
    openBoardMenu,
    getEdgePanRect,
    pushSnapshot,
    pushUndoEffect,
    onUndoable: offerUndo,
    markFresh: fresh.mark,
    markPlaced,
    endOpenEdit,
    log,
    logActivity,
    sweeps,
  });
  useEffect(() => {
    boardLongPressRef.current = onTouchLongPress;
  }, [onTouchLongPress]);

  useCursorChatAndReactions({
    chatComposerScreen,
    setChatComposerScreen,
    lastPointerRef,
    publish,
    clientToWorld,
    viewportRef,
  });

  // Long-press menu gate, read when the hold completes. The press itself
  // selected the object (the pointer machine), so an empty selection
  // means it landed on bare board — no menu there.
  // A viewer or a commenter gets it too, from a right-click or a key (a
  // finger's hold on an object is their board menu's): Copy, Zoom to
  // selection, Open link.
  const canOpenObjectMenu = useCallback(() => {
    const s = useCanvasStore.getState();
    return (
      presentationFrameIndex === null &&
      editingObjectId === null &&
      (s.tool === "select" || readOnly) &&
      s.selection.length > 0 &&
      !s.marquee &&
      !s.resize &&
      !s.rotation &&
      !s.drawing
    );
  }, [readOnly, presentationFrameIndex, editingObjectId]);
  // The press that opened the menu also started a drag; end it (as Esc
  // does) so the object doesn't follow the finger under the open menu.
  const onObjectMenuOpen = useCallback(() => {
    if (useCanvasStore.getState().drag) setDrag(null);
    fire("long-press-confirm");
  }, [setDrag]);
  // On a compact board the selection bar's More sheet stands in for that
  // menu: it has the menu's actions and the rest.
  const openMoreSheet = useCallback(() => useBoardChromeStore.getState().openSheet("more"), []);
  const selectionAllLocked = useMemo(
    () => selection.length > 0 && selection.every((id) => objectsById.get(id)?.locked),
    [selection, objectsById]
  );
  // One unlocked connector selected: the menu's Reconnect start and end.
  const reconnectSelected = useMemo(() => {
    const one = selection.length === 1 ? objectsById.get(selection[0]) : undefined;
    if (one?.type !== "connector" || one.locked) return undefined;
    return (end: "from" | "to") =>
      useCanvasStore.getState().setReconnecting({ connectorId: one.id, end });
  }, [selection, objectsById]);
  // A Reconnect whose connector has gone (deleted, undone, a peer's) or
  // been locked ends, so its status leaves and the next tap isn't eaten.
  const reconnecting = useCanvasStore((s) => s.reconnecting);
  useEffect(() => {
    if (!reconnecting) return;
    const c = objectsById.get(reconnecting.connectorId);
    if (c?.type !== "connector" || c.locked) useCanvasStore.getState().setReconnecting(null);
  }, [reconnecting, objectsById]);

  // "Pick a random sticky" from 2+ selected stickies or a selected frame's;
  // right after a pick, again from the same pool (the button stays put).
  const [lastStickyPick, setLastStickyPick] = useState<StickyPick | null>(null);
  const randomStickies = useMemo(
    () =>
      pickPoolFor(
        selection.map((id) => objectsById.get(id)).filter((o): o is WhiteboardObject => !!o),
        objects,
        lastStickyPick
      ),
    [selection, objectsById, objects, lastStickyPick]
  );
  const onPickRandomSticky = useCallback(() => {
    // Picking again moves on from the sticky just picked.
    const again = selection.length === 1 && selection[0] === lastStickyPick?.picked;
    const id = pickRandomSticky(randomStickies, undefined, again ? selection[0] : null);
    if (!id) return;
    setLastStickyPick({ pool: randomStickies.map((s) => s.id), picked: id });
    setSelection([id]);
  }, [randomStickies, selection, lastStickyPick, setSelection]);

  const { onAlign, onDistribute, onTidyUp, sortByVotes } = useAlignDistribute({
    selection,
    objectsById,
    upsertMany,
    pushSnapshot,
    log,
    // "Tidied 12 objects · Undo".
    onUndoable: offerUndo,
    readOnly,
  });
  // Stamps, from the selection's menus and from the ones on an object.
  const { stampObjects, stampSelection } = useStamps({ upsertMany, log, readOnly });
  const onStamp = useCallback(
    (id: string, emoji: StampEmoji) => stampObjects([id], emoji),
    [stampObjects]
  );
  const alignActions = useMemo(
    () => ({ onAlign, onDistribute, onTidyUp }),
    [onAlign, onDistribute, onTidyUp]
  );
  sortByVotesRef.current = sortByVotes;
  // A frame's rows: Tidy contents, Select contents, New sticky colour and
  // Delete with contents (hooks/use-frame-actions).
  const frameActions = useFrameActions({
    selection,
    objects,
    objectsById,
    upsertMany,
    removeMany,
    pushSnapshot,
    setSelection,
    log,
    logActivity,
    onUndoable: offerUndo,
    readOnly,
  });
  // Where pasted text lands when the paste names no point: the pointer
  // over the board, or the middle of the view.
  const pastePoint = usePastePoint(viewportRef, getSafeRect);
  // The list's adding and moving, and Sort into groups.
  const listEdits = useListEdits({
    boardId,
    topZRef,
    middle: () => pastePoint(true) ?? { x: 0, y: 0 },
    upsertMany,
    pushSnapshot,
    setSelection,
    fitRect: boardView.fitRect,
    authorsShown,
    log,
    logActivity,
    onUndoable: offerUndo,
    readOnly,
  });

  const { importImagesAt, importPdfAt } = useCanvasImports({
    boardId,
    upsertMany,
    setSelection,
    pushSnapshot,
    log,
    logActivity,
    readOnly,
    editingObjectId,
    chatComposerScreen,
    getSafeRect,
  });

  const canStartThread = !readOnly || canComment;
  /** Starts a comment at `at`, on the object `on` when it's put on one, and opens it. */
  const startThread = useCallback(
    (at: Vec2, on?: WhiteboardObject) => {
      const thread = startCommentThread(boardId, at, on);
      // Its field focuses as it mounts: a finger's keyboard is raised now.
      beginTouchEdit(thread.id);
      upsertCommentThread(thread);
      setActiveCommentThreadId(thread.id);
    },
    [boardId, upsertCommentThread, setActiveCommentThreadId]
  );
  const commentOn = useCallback(
    (id: string, at: Vec2, pointerType: string) => {
      startThread(at, objectsByIdRef.current.get(id));
      resetToolAfterUse(setTool, { tool: "comment", pointerType });
    },
    [startThread, setTool]
  );
  // The object menu's Comment: on its top edge, near the right, and beside
  // the comments already there.
  const commentOnSelected = useCallback(() => {
    const ids = useCanvasStore.getState().selection;
    const o = ids.length === 1 ? objectsByIdRef.current.get(ids[0]) : undefined;
    if (!o) return;
    const all = useWorkspaceStore.getState().whiteboardCommentThreads ?? [];
    const beside = all.filter((t) => t.objectId === o.id).length;
    startThread({ x: o.x + o.w * Math.max(0, 0.86 - beside * 0.14), y: o.y }, o);
  }, [startThread]);

  const {
    onObjectPointerDown,
    onObjectDoubleClick,
    onEditObject,
    onCommitObjectEdit,
    wordsLeftIn,
    onSaveDraft,
    onDropDraft,
    onPatchStyles,
    onObjectMutate,
    onObjectUse,
    onObjectMeasured,
    onConnectorPointerDown,
    onResizeHandlePointerDown,
    onLineEndMoveBy,
    onBendPointerDown,
    onBendMoveBy,
    onRotateByDelta,
    onRotateStart,
  } = useObjectInteractions({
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
    // A second finger on an object or a handle is the pinch's.
    multiTouchRef,
    clientToWorld,
    pushSnapshot,
    discardSnapshot,
    log,
    logActivity,
    readOnly,
    onBoardPress,
    onConnectorPress,
    onCommentOn: canStartThread ? commentOn : undefined,
  });

  // A phone's held object, moved: its drag starts from the press that held
  // it, and is no tap any more.
  useEffect(() => {
    pickUpRef.current = (e, id) => {
      onObjectPointerDown(e, id);
      const d = useCanvasStore.getState().drag;
      if (d?.tap) setDrag({ ...d, tap: undefined });
      return d !== null;
    };
  }, [onObjectPointerDown, setDrag]);

  // A press on the selection's own handles while its new note is being
  // typed in (a mouse's new sticky opens for its text at once): it's
  // being arranged, not abandoned, so it stays as that edit ends, blank
  // or not, as one sent to the Style peek does.
  const keepNoteBeingArranged = useCallback(() => {
    const { editingObjectId: editing, selection: sel } = useCanvasStore.getState();
    if (editing !== null && sel.includes(editing)) fresh.forget(editing);
  }, [fresh]);
  const onHandlePress = useCallback(
    (handle: ResizeHandle, e: React.PointerEvent) => {
      keepNoteBeingArranged();
      onResizeHandlePointerDown(handle, e);
    },
    [keepNoteBeingArranged, onResizeHandlePointerDown]
  );
  const onLineEndPress = useCallback(
    // The corner is only for what goes by one; the end is what moves.
    (end: LineEnd, e: React.PointerEvent) => onResizeHandlePointerDown("se", e, end),
    [onResizeHandlePointerDown]
  );
  const onRotatePress = useCallback(
    (e: React.PointerEvent) => {
      keepNoteBeingArranged();
      onRotateStart(e);
    },
    [keepNoteBeingArranged, onRotateStart]
  );

  objectUseRef.current = onObjectUse;

  // The bar's, the Style sheet's and the edit API's style patches. New
  // round, a new scale or custom options start a vote's next round with
  // no ballots (lib/vote-stats): when that clears votes, a toast offers
  // the Undo, whose undo brings them back on every screen that saw them.
  // A locked vote keeps its scale, so only its New round counts.
  const patchStyles = useCallback(
    (entries: { id: string; patch: Partial<WhiteboardObject> }[], effect?: CanvasUndoEffect) => {
      let cleared = 0;
      let scale = false;
      for (const { id, patch } of entries) {
        const o = objectsByIdRef.current.get(id);
        if (o?.type !== "voting" || (o.locked && !isUsePatch(o, patch))) continue;
        const n = ballotsCleared(o, patch as Partial<WhiteboardVoting>);
        cleared += n;
        if (n > 0 && "options" in patch) scale = true;
      }
      const token = onPatchStyles(entries, effect);
      if (cleared > 0) offerUndo(clearedLabel(cleared, scale), token);
      return token;
    },
    [onPatchStyles, offerUndo]
  );

  // A widget's own buttons (onObjectUse): a vote's New round, which
  // clears everyone's ballots, offers the Undo as the bar's does.
  const onWidgetUse = useCallback(
    (id: string, patch: Partial<WhiteboardObject>, change?: ClockChange) => {
      const o = (useWorkspaceStore.getState().whiteboardObjects ?? []).find((x) => x.id === id);
      const cleared =
        o?.type === "voting" ? ballotsCleared(o, patch as Partial<WhiteboardVoting>) : 0;
      const token = onObjectUse(id, patch, change);
      if (cleared > 0) offerUndo(clearedLabel(cleared, false), token);
      return token;
    },
    [onObjectUse, offerUndo]
  );

  // The property bar's card chips and the Style sheet's (lib/card-edit).
  const cardEdit = useMemo<CardEdit>(
    () => ({
      patch: (cards, patch) =>
        patchCards(cards, patch, { objects, objectsById, onPatch: patchStyles }),
      columns: (card) => columnChoices(card, objects, objectsById),
    }),
    [objects, objectsById, patchStyles]
  );

  // A plain kanban column's "+ Add card": a card under the column's last
  // (the kanban grows to hold it; a locked one has no room past its foot,
  // and says so), in the column (its status and frameId), with its title
  // open. Fresh, as a new sticky is: left blank, it goes again with its
  // step (hooks/use-fresh-edits). The kanban's growing is in the card's
  // step, and goes with it: a stray press leaves nothing to undo.
  const onKanbanAddCard = useCallback(
    (kanbanId: string, col: number) => {
      if (readOnly) return;
      const onBoard = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
        (o) => o.boardId === boardId
      );
      const k = onBoard.find((o) => o.id === kanbanId);
      if (!k || k.type !== "kanban" || !isPlainKanban(k)) return;
      if (col < 0 || col >= k.columns.length) return;
      const slot = kanbanCardSlot(k, col, onBoard);
      if (!slot) {
        sayBoardNote("Column full: unlock the kanban to make room");
        return;
      }
      const { rect, growTo } = slot;
      const card = makeCard({ boardId, z: claimNextZ(topZRef), author: canvasAuthor() }, rect, {
        title: "",
        status: k.columns[col],
        frameId: k.id,
      });
      const token = pushSnapshot();
      const now = new Date().toISOString();
      const grown =
        growTo === null ? null : { ...k, h: growTo, version: k.version + 1, updatedAt: now };
      upsertMany(grown ? [grown, card] : [card]);
      log(CANVAS_ACTIONS.OBJECT_ADDED, { id: card.id, type: "card" });
      logActivity("added", "Created card");
      // Its going takes the kanban's growing back, while no one has
      // resized it since.
      const shrink = grown
        ? () => {
            const live = (useWorkspaceStore.getState().whiteboardObjects ?? []).find(
              (o) => o.id === k.id
            );
            if (live?.type !== "kanban" || live.h !== growTo) return;
            upsertMany([
              { ...live, h: k.h, version: live.version + 1, updatedAt: new Date().toISOString() },
            ]);
          }
        : undefined;
      fresh.mark(card.id, typeof token === "number" ? token : null, shrink);
      setSelection([card.id]);
      setEditingObjectId(card.id);
      const over = overLimitNote([...onBoard, card], [card]);
      if (over) sayBoardNote(over);
    },
    [
      readOnly,
      boardId,
      topZRef,
      pushSnapshot,
      upsertMany,
      log,
      logActivity,
      fresh,
      setSelection,
      setEditingObjectId,
    ]
  );

  // An edit's commit, through the fresh notes' gate: a new note committed
  // empty writes nothing, its edit only ends, and the note goes with it
  // there and then (in the press that ended it: see undoPressed).
  const commitObjectEdit = useCallback(
    (id: string, text: string) => {
      if (fresh.dropsCommit(id, text)) {
        onDropDraft(id);
        if (useCanvasStore.getState().editingObjectId === id) setEditingObjectId(null);
        fresh.settle(id);
        return;
      }
      onCommitObjectEdit(id, text);
    },
    [fresh, onCommitObjectEdit, onDropDraft, setEditingObjectId]
  );
  // Saved as it's typed too, and teammates see who is typing where.
  useEditDraft({
    editingObjectId,
    onSaveDraft,
    onTyping: (id) => publish({ editing: id ?? undefined }),
  });
  // A chain of stickies (hooks/use-sticky-chain): from a sticky's editor
  // (Tab, Shift+Tab, Mod+Enter, the edit bar's Next) and its + buttons.
  const chainSticky = useStickyChain({
    boardId,
    readOnly,
    topZRef,
    viewportRef,
    size,
    fresh,
    commitEdit: commitObjectEdit,
    upsert,
    pushSnapshot,
    setSelection,
    setEditingObjectId,
    setCamera,
    log,
    logActivity,
  });
  // A flowchart's next box, joined to the one it comes from.
  const connected = useConnectedNext({
    boardId,
    readOnly,
    topZRef,
    viewportRef,
    size,
    commitEdit: commitObjectEdit,
    upsertMany,
    pushSnapshot,
    setSelection,
    setEditingObjectId,
    setCamera,
    log,
    logActivity,
  });
  useEffect(() => {
    connectNextRef.current = connected.next;
  }, [connected]);
  const onStickyNext = useCallback(
    (id: string, text: string, dir: "right" | "below") => {
      const from = (useWorkspaceStore.getState().whiteboardObjects ?? []).find((o) => o.id === id);
      if (isFlowBox(from) && from.type !== "sticky") {
        // The same for a shape: words first, so a held Tab leaves no trail.
        if (isBlankText(text)) {
          announceOnBoard("Type something first, then Tab for a connected shape");
          return false;
        }
        return connected.next(id, dir === "below" ? "bottom" : "right", text);
      }
      // A new sticky left blank has no next (no trail of empty notes as
      // Tab is held): its placeholder says to type first, and so does this.
      if (fresh.dropsCommit(id, text)) {
        announceOnBoard("Type something first, then Tab for the next sticky");
        return false;
      }
      return chainSticky(id, dir, text);
    },
    [chainSticky, fresh, connected]
  );
  const stickyNextNeedsText = useCallback((id: string) => fresh.has(id), [fresh]);

  // With one table selected, the hold menu's rows for its rows, columns
  // and column widths: a tablet finger's way to them (the table's own edge
  // buttons are a mouse's, and a phone has the More sheet's Table group).
  const selectedTable = useMemo(() => {
    const one = selection.length === 1 ? objectsById.get(selection[0]) : undefined;
    return one?.type === "table" ? one : undefined;
  }, [selection, objectsById]);
  const patchSelectedTable = useCallback(
    (patch: Partial<WhiteboardObject>) => {
      if (selectedTable) onPatchStyles([{ id: selectedTable.id, patch }]);
    },
    [selectedTable, onPatchStyles]
  );

  useEffect(() => {
    // In Select more a tap adds or takes out, so two of them edit nothing;
    // nor do two taps of a finger's armed drawing tool (a Pen's, the
    // Eraser's, the Laser's), which go over what's under them, as a
    // mouse's double-click with one does (onBoardDoubleClick: Select only).
    objectDoubleTapRef.current = (id, world) => {
      if (useBoardChromeStore.getState().selectMore || fingerDraws()) return;
      onObjectDoubleClick(id, world);
    };
  }, [onObjectDoubleClick]);

  // A mouse's or a pen's double-click on an object. A press on one with
  // Select captures the pointer to the board, so a drag carries on past
  // the board's edge, and the browser then sends that press's click and
  // double-click to the board, not to the object: the object's own
  // onDoubleClick never runs, and a sticky, a frame's name or a shape's
  // label wouldn't open to edit. So the board keeps the object each such
  // press landed on, and a double-click that comes to it there edits that
  // object, as a touch double-tap does. One that reached the object itself
  // (nothing captured it) was the object's own to handle. Only with
  // Select: an armed tool's press goes over what's under it (a Pen's
  // stroke, a kept Sticky's new note), so two of them edit nothing.
  const objectPressRef = useRef<{
    id: string;
    x: number;
    y: number;
    /**
     * It went on through the frame it was on to the board, as a marquee
     * there (framePressPassesToBoard): a plain press on an unselected
     * frame's body. Its name tab, Shift, Cmd or Ctrl take the frame.
     */
    passed: boolean;
  } | null>(null);
  const onBoardPointerDownCapture = useCallback((e: React.PointerEvent) => {
    // On the board itself: the bar's own presses, its popovers' and the
    // sheets' come through here too, as React's children of the board.
    const on = e.target instanceof Element ? e.target : null;
    if (e.currentTarget.contains(on) && !on?.closest(`[${BAR_FIELDS_ATTR}]`)) leaveBarField();
    const { tool, selection } = useCanvasStore.getState();
    const id = tool === "select" && e.pointerType !== "touch" ? objectIdOf(e.target) : null;
    if (!id) {
      objectPressRef.current = null;
      return;
    }
    // The capture phase comes before the object's own press, so this is
    // the selection that press decides by.
    const passed = framePressPassesToBoard(
      e,
      objectsRef.current.find((x) => x.id === id),
      { onTab: titleTabOf(e.target) === id, select: true, places: false, selection }
    );
    objectPressRef.current = { id, x: e.clientX, y: e.clientY, passed };
  }, []);
  const onBoardDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      const press = objectPressRef.current;
      // Used once: a double-click with no press of its own before it (one
      // assistive tech sends) has nothing to go by.
      objectPressRef.current = null;
      if (!press || useCanvasStore.getState().tool !== "select") return;
      if (objectIdOf(e.target) !== null) return;
      // A frame is a section of the board: a press that went through one
      // to the board was the board's, so its double-click is too, as a
      // finger's double-tap on a frame's body is (pansAsBoard).
      if (press.passed) return;
      // Moved off where it pressed (a drag): not a double-click on it.
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > DOUBLE_CLICK_SLOP_PX) return;
      objectDoubleTapRef.current(press.id, clientToWorld(e.clientX, e.clientY));
    },
    [clientToWorld]
  );

  // Mind-map Tab/Enter/Shift+Tab routing — wired through every
  // mind-map node's inline editor. Owns layout + selection +
  // edit-mode transitions for the new child/sibling.
  const mindMap = useMindMapStructural({
    boardId,
    readOnly,
    topZRef,
    viewportRef,
    size,
    upsertMany,
    removeMany,
    setSelection,
    setEditingObjectId,
    setCamera,
    pushSnapshot,
    logActivity,
  });
  const onMindMapStructural = mindMap.structural;

  // The rest of what each object on the board is handed, like
  // useObjectInteractions' own: one identity each for the board's life
  // (hooks/use-stable-callbacks). These close over the objects too, so a
  // drag frame used to make them anew and every object drew again.
  const worldCallbacks = useStableCallbacks({
    // A topic's words can change its height, which its map makes room for.
    commitObjectEdit: (id: string, text: string) => {
      const topic = objectsById.get(id);
      if (topic?.type === "mindMapNode") mindMap.commitText(id, wordsLeftIn(topic, text));
      else commitObjectEdit(id, text);
    },
    // Folding a topic closes its map up round it.
    onObjectMutate: (id: string, patch: Partial<WhiteboardObject>) => {
      if (objectsById.get(id)?.type === "mindMapNode" && "collapsed" in patch) {
        mindMap.setCollapsed(id, !!patch.collapsed);
      } else onObjectMutate(id, patch);
    },
    onKanbanAddCard: readOnly ? undefined : onKanbanAddCard,
    onMindMapStructural: (id: string, action: MindMapAction, text: string) => {
      const topic = objectsById.get(id);
      onMindMapStructural(id, action, topic ? wordsLeftIn(topic, text) : text);
    },
    onStickyNext: readOnly ? undefined : onStickyNext,
    stickyNextNeedsText,
  });

  // Cmd+E's and Cmd+Shift+B's edits by id, for the edit API.
  const openCardDetail = useCallback(
    (id: string) => {
      if (!readOnly && objectsById.get(id)?.type === "card") setCardDetailId(id);
    },
    [readOnly, objectsById, setCardDetailId]
  );
  const onToggleFrameBookmark = useCallback(
    (frameId: string) => {
      if (!readOnly) {
        bookmarkFrame(objectsById.get(frameId), boardId, toggleFrameBookmark, logActivity);
      }
    },
    [readOnly, objectsById, boardId, toggleFrameBookmark, logActivity]
  );

  // Keyboard shortcuts wired AFTER the pointer machine so the Esc-cancel
  // path can tear down an in-flight lasso via the refs the machine
  // owns. The shortcuts also reference the same drag/resize/etc.
  // ephemeral state so they can self-suppress mid-gesture. The returned
  // The object menu's keyboard opener (Shift+F10, the Menu key).
  const objectMenuApiRef = useRef<ObjectMenuApi | null>(null);
  const showShortcuts = useCallback(
    () => useBoardChromeStore.getState().openSheet("shortcuts"),
    []
  );
  // Shift+F10 or the Menu key: the selection's menu by the selection (its
  // middle, kept inside the board), or with nothing selected the board
  // menu in the board's middle.
  const openKeyboardMenu = useCallback(() => {
    const rect = viewportRectRef.current;
    const api = objectMenuApiRef.current;
    if (!rect || !api) return;
    const s = useCanvasStore.getState();
    const byId = objectsByIdRef.current;
    // A connector by the objects it joins (lib/selection-box).
    const box = selectionBox(
      s.selection.flatMap((id) => byId.get(id) ?? []),
      byId
    );
    const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
    if (box && canOpenObjectMenu()) {
      const mid = worldToScreen({ x: box.x + box.w / 2, y: box.y + box.h / 2 }, s.camera);
      api.openAt({
        clientX: clamp(rect.left + mid.x, rect.left + 8, rect.right - 8),
        clientY: clamp(rect.top + mid.y, rect.top + 8, rect.bottom - 8),
      });
      return;
    }
    if (s.selection.length > 0) return;
    const clientX = rect.left + rect.width / 2;
    const clientY = rect.top + rect.height / 2;
    api.expectContextMenu();
    openBoardMenu({ clientX, clientY, world: clientToWorld(clientX, clientY) }, "pointer");
  }, [viewportRectRef, canOpenObjectMenu, openBoardMenu, clientToWorld]);

  // actions are those same handlers, for the phone buttons and the
  // long-press menu (a phone has no Delete key or Cmd+Z), plus the
  // board's own edits above: together, the board's edit API. Wired after
  // the edits it calls; none of the hooks between it and the pointer
  // machine add a keydown listener, so the board's keydown listeners
  // still register in the same order.
  const objectActions = useCanvasShortcuts({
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
    undo: undoPressed,
    redo: redoPressed,
    onUndoable: offerUndo,
    log,
    logActivity,
    readOnly,
    viewportRef,
    zoomActions,
    edits: {
      patchStyles,
      openCardDetail,
      editObject: onEditObject,
      mindMapStructural: onMindMapStructural,
      toggleFrameBookmark: onToggleFrameBookmark,
      importImages: (files, at) => void importImagesAt(files, at),
      putBack: (list, label) => {
        setEditingObjectId(null);
        setSelection([]);
        const token = pushSnapshot();
        putBoardBack(boardId, list);
        logActivity("version-restored", "An earlier version was put back");
        offerUndo(label, token);
      },
      tidyUp: onTidyUp,
      stamp: stampSelection,
      frames: frameActions,
      list: listEdits,
    },
    pastePoint,
    fitRect: boardView.fitRect,
    onShowShortcuts: showShortcuts,
    onKeyboardMenu: openKeyboardMenu,
  });
  // A timer's Pin to header: the board's session timer takes its time and
  // label (hooks/use-session-timer), its facilitators' only. A running one
  // hands its run to the header: its own clock stops where it was (a
  // widget's use, so a locked one's too, with no undo step, as the pin
  // has none), so two clocks don't count down to one end and ring twice,
  // and the slot's +1m at its end is the pill's. A viewer can't stop it:
  // the session alarm stays quiet for the object's end then.
  const pinTimer = useCallback(() => {
    const ids = useCanvasStore.getState().selection;
    const one = ids.length === 1 ? objectsByIdRef.current.get(ids[0]) : undefined;
    if (one?.type !== "timer") return;
    const now = Date.now();
    if (!pinTimerToHeader(one, now)) return;
    const pause = timerRemaining(one, now) > 0 ? timerPause(one, now) : null;
    if (pause) objectUseRef.current(one.id, pause as Partial<WhiteboardObject>);
  }, []);
  const exportSelection = useCallback(
    (format: "png" | "pdf" | "svg") =>
      onExport?.(format, { kind: "objects", ids: useCanvasStore.getState().selection }),
    [onExport]
  );
  // The menus' rows: the board's own, Send to… and Pin to header where
  // they're offered.
  const menuActions = useMemo(
    () => ({
      ...objectActions,
      ...(sendEnabled ? { sendTo: sendSelection } : {}),
      ...(facilitating ? { pinTimer, dotVote: openDotVoteSheet } : {}),
      ...(canStartThread ? { comment: commentOnSelected } : {}),
      ...(onExport ? { exportAs: exportSelection } : {}),
    }),
    [
      sendEnabled,
      objectActions,
      sendSelection,
      facilitating,
      pinTimer,
      canStartThread,
      commentOnSelected,
      onExport,
      exportSelection,
    ]
  );

  // A compact board's Style and More are the selection's: they close as it
  // clears (its objects all gone counts: an Undo of what made them, a
  // collaborator's delete), and when the board stops being compact or
  // editable, the tool leaves Select or the slides start.
  const boardSheet = useBoardChromeStore((s) => s.sheet);
  const selectionSheet = boardSheet === "style" || boardSheet === "more" ? boardSheet : null;
  const nothingSelected = selectedObjects.length === 0;
  useEffect(() => {
    if (!selectionSheet) return;
    if (
      nothingSelected ||
      !compactBoard ||
      readOnly ||
      tool !== "select" ||
      presentationFrameIndex !== null
    ) {
      useBoardChromeStore.getState().closeSheet(selectionSheet);
    }
  }, [selectionSheet, nothingSelected, compactBoard, readOnly, tool, presentationFrameIndex]);

  // A compact board brings a finger's selection into the room its chrome
  // leaves (lib/board-safe-rect: the top bar, the bottom row, Amr, an open
  // Style peek), so the selection bar and the peek never sit over what
  // they act on. A pan only, the least that does it: never a zoom, and
  // nothing when it is in view already. `ids`: only those of it (what a
  // tap just added), not the whole selection. `oversize`: what one larger
  // than the room does (canvas-transform's OversizeReveal): a finger's tap
  // keeps what it tapped where it is; the Style peek opening, with no
  // finger on it, makes it fill the room the peek leaves. A finger's
  // handles aren't counted: moving what is in view would take it from
  // under a second tap (a double-tap, a tap again to edit), and a knob the
  // top bar would cover goes under the selection instead (useHandleSubset).
  // `placed`: a tap has just put it on the board. Then one larger than the
  // room (a kanban, a table, a frame: all wider than a phone) is zoomed out
  // to, whole, rather than left running off the screen.
  const revealSelection = useCallback(
    (ids: readonly string[] | undefined, oversize: OversizeReveal, placed = false) => {
      const viewport = viewportRef.current;
      if (!viewport || !isCompactBoardViewport()) return;
      const s = useCanvasStore.getState();
      if (s.drag || s.resize || s.rotation || s.presentationFrameIndex !== null) return;
      const byId = objectsByIdRef.current;
      let bbox: Rect | null = null;
      for (const id of ids ?? s.selection) {
        const o = byId.get(id);
        if (!o) continue;
        const r = normalizedRect(o);
        // A frame's or kanban's name tab stands over its top edge, and is
        // what a finger picks it by: counted in, so the pan never leaves
        // that name under the top bar. Its height only (its width is an
        // estimate, lib/board-hit-test).
        const tab = titleTabBox(o);
        const box = tab ? { ...r, y: r.y + tab.y, h: r.h - tab.y } : r;
        bbox = bbox ? rectUnion(bbox, box) : box;
      }
      if (!bbox) return;
      const safe = readBoardSafeRect(viewport, size);
      const { zoom } = s.camera;
      if (placed && (bbox.w * zoom > safe.w || bbox.h * zoom > safe.h)) {
        boardView.fitRect(bbox, 0.05, zoom);
        return;
      }
      const next = panRectIntoView(s.camera, bbox, safe, { oversize });
      if (next !== s.camera) setCamera(next);
    },
    [viewportRef, size, setCamera, boardView]
  );
  // A tap: a finger that went down and up in place and added to the
  // selection, or chose another. What it added is revealed, not the rest:
  // in Select more the camera mustn't jump to the whole selection on each
  // add (the new one slides out from under the finger), nor at all when a
  // tap takes one out. Read a frame after it lifts, once the press's own
  // handlers have set the selection. A drag moves the selection itself,
  // and a second finger makes a pinch: neither reveals.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!compactBoard || !viewport) return;
    let press: {
      id: number;
      x: number;
      y: number;
      selection: readonly string[];
      /** What the board had as the finger landed. */
      board: ReadonlyMap<string, WhiteboardObject>;
    } | null = null;
    let frame = 0;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      press = press
        ? null
        : {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            selection: useCanvasStore.getState().selection,
            board: objectsByIdRef.current,
          };
    };
    const onUp = (e: PointerEvent) => {
      const p = press;
      if (!p || e.pointerId !== p.id) return;
      press = null;
      if (e.type === "pointercancel") return;
      if (pastDragSlop(e.clientX - p.x, e.clientY - p.y, DRAG_SLOP_PX.touch)) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const before = new Set(p.selection);
        const added = useCanvasStore.getState().selection.filter((id) => !before.has(id));
        const placed = added.length > 0 && added.every((id) => !p.board.has(id));
        if (added.length > 0) revealSelection(added, "keep", placed);
      });
    };
    viewport.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
    };
  }, [compactBoard, viewportRef, revealSelection]);
  // The Style peek, as it opens and as another object takes it over: its
  // selection kept clear of it once it is laid out and has slid in (read
  // mid-slide, it is most of its height lower than where it settles).
  // While it stays open, only what joins the selection is revealed, as
  // for a tap (and kept where it is: a tap may have joined it).
  const selectionKey = selection.join(",");
  // What it has revealed since it opened (null: closed, or nothing yet).
  const peekRevealedRef = useRef<ReadonlySet<string> | null>(null);
  useEffect(() => {
    if (boardSheet !== "style" || !compactBoard || !selectionKey) {
      peekRevealedRef.current = null;
      return;
    }
    const now = useCanvasStore.getState().selection;
    const before = peekRevealedRef.current;
    const ids = before ? now.filter((id) => !before.has(id)) : undefined;
    if (ids?.length === 0) return;
    return afterBoardChromeSettles(() => {
      peekRevealedRef.current = new Set(now);
      revealSelection(ids, ids ? "keep" : "fill");
    });
  }, [boardSheet, compactBoard, selectionKey, revealSelection]);

  // An edit on a compact board has its bottom, and the keyboard, to
  // itself: a sheet that stays open beside the board (the selection's
  // Style peek, the Pen's, the Sticky's, the AI insights) gives way as one
  // opens. Left open, it rises with the keyboard over the edit bar (both
  // sit on it, the sheet a layer above) and over the object being typed
  // in: the Sticky's would, with every sticky it places, as each opens
  // for its text. The edit bar's Style brings the peek back once the edit
  // is done.
  useEffect(() => {
    if (!compactBoard || editingObjectId === null) return;
    const chrome = useBoardChromeStore.getState();
    if (chrome.sheet && SHEETS_BESIDE_THE_BOARD.has(chrome.sheet)) chrome.closeSheet();
  }, [compactBoard, editingObjectId]);

  // The object being edited, kept clear of the keyboard and the edit bar
  // (both off the safe rect, lib/board-safe-rect): as its edit opens, and
  // again as the keyboard comes up or moves (the visual viewport's resize
  // and scroll) and as the edit bar rises with it (onEditBarPlaced: read
  // before the bar has moved, it counts for less than the keyboard and
  // the object lands under it), once the chrome is where it settles. A
  // pan only, never a zoom. On a compact board, or for an edit a finger or
  // a pen opened (a tablet's keyboard covers its board too): a mouse's
  // leaves the view be. A table's edited cell, not the whole table (taller
  // than the room above a phone's keyboard as it often is), and again as
  // the editor moves to another cell. A kanban column's name, edited in
  // its own cell of the names' band, not the kanban's name tab.
  const revealEditing = useCallback(
    (id: string) => {
      const viewport = viewportRef.current;
      const o = objectsByIdRef.current.get(id);
      if (!viewport || !o) return;
      const s = useCanvasStore.getState();
      if (s.drag || s.resize || s.rotation || s.presentationFrameIndex !== null) return;
      const r = normalizedRect(o);
      // A frame's or kanban's name is edited in its tab, over its top edge.
      const tab = titleTabBox(o);
      let box = tab ? { x: r.x + tab.x, y: r.y + tab.y, w: tab.w, h: tab.h } : r;
      if (o.type === "kanban") {
        // The column whose name is open (KanbanObject read which from the
        // edit's point as it opened).
        const root = Array.from(
          viewport.querySelectorAll<HTMLElement>('[data-canvas-object-kind="kanban"]')
        ).find((el) => el.dataset.canvasObjectId === id);
        const cell = root
          ?.querySelector("[data-kanban-column] textarea")
          ?.closest<HTMLElement>("[data-kanban-column]");
        const col = Number(cell?.dataset.kanbanColumn);
        if (cell && Number.isInteger(col)) {
          const w = columnWidth(o);
          box = { x: r.x + col * w, y: r.y, w, h: KANBAN_HEADER_PX };
        }
      }
      if (o.type === "table" && s.tableCell?.id === id) {
        const root = Array.from(
          viewport.querySelectorAll<HTMLElement>('[data-canvas-object-kind="table"]')
        ).find((el) => el.dataset.canvasObjectId === id);
        const cell = tableCellBox(
          { w: r.w, h: r.h, rows: o.rows ?? [] },
          tableFractions(o),
          Array.from(root?.querySelectorAll("tr") ?? [], (tr) => tr.offsetHeight),
          s.tableCell,
          { x: root?.scrollLeft ?? 0, y: root?.scrollTop ?? 0 }
        );
        // As much of the cell as shows inside the table's box (its rows
        // scroll within it); the whole table when none of it does.
        const x = Math.max(0, cell?.x ?? 0);
        const y = Math.max(0, cell?.y ?? 0);
        const w = Math.min(r.w, (cell?.x ?? 0) + (cell?.w ?? 0)) - x;
        const h = Math.min(r.h, (cell?.y ?? 0) + (cell?.h ?? 0)) - y;
        if (cell && w > 0 && h > 0) box = localBoxToWorld(o, { x, y, w, h });
      }
      const next = panRectIntoView(s.camera, box, readBoardSafeRect(viewport, size));
      if (next !== s.camera) setCamera(next);
    },
    [viewportRef, size, setCamera]
  );
  const revealEditingAgainRef = useRef<(() => void) | null>(null);
  // The edited table's cell, which the reveal follows from cell to cell.
  const editingCell = useCanvasStore((s) =>
    s.tableCell && s.tableCell.id === s.editingObjectId
      ? `${s.tableCell.row},${s.tableCell.col}`
      : null
  );
  useEffect(() => {
    if (editingObjectId === null || (!compactBoard && !lastPressWasTouch())) return;
    const id = editingObjectId;
    let cancel = () => {};
    const reveal = () => {
      cancel();
      cancel = afterBoardChromeSettles(() => revealEditing(id));
    };
    reveal();
    revealEditingAgainRef.current = reveal;
    const vv = window.visualViewport;
    vv?.addEventListener("resize", reveal);
    vv?.addEventListener("scroll", reveal);
    return () => {
      cancel();
      if (revealEditingAgainRef.current === reveal) revealEditingAgainRef.current = null;
      vv?.removeEventListener("resize", reveal);
      vv?.removeEventListener("scroll", reveal);
    };
  }, [editingObjectId, editingCell, compactBoard, revealEditing]);
  const onEditBarPlaced = useCallback(() => revealEditingAgainRef.current?.(), []);

  // A compact board's edit bar (edit-accessory-bar), in the bottom row's
  // place while an object's text is edited. Done ends the edit as a tap
  // outside does: the editor loses focus, and every editor commits then.
  const editBarShown =
    compactBoard &&
    editingObjectId !== null &&
    !cropping &&
    !readOnly &&
    presentationFrameIndex === null;
  const typedIn = editingObjectId ? objectsById.get(editingObjectId) : undefined;
  const formatting =
    !compactBoard &&
    !readOnly &&
    presentationFrameIndex === null &&
    (typedIn?.type === "sticky" || typedIn?.type === "text")
      ? typedIn
      : null;
  const onCropPicture = useCallback(
    (id: string, patch: Partial<WhiteboardObject>) => patchStyles([{ id, patch }]),
    [patchStyles]
  );
  const finishEdit = useCallback(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && isTextEntryTarget(active)) active.blur();
    if (useCanvasStore.getState().editingObjectId !== null) setEditingId(null);
  }, [setEditingId]);
  // The Style peek takes focus as it opens, which would end the edit
  // anyway: it ends first, keeping what was typed, and the peek opens on
  // the object.
  const styleFromEdit = useCallback(() => {
    // A new note stays, empty or not: it's being styled.
    const editing = useCanvasStore.getState().editingObjectId;
    if (editing) fresh.forget(editing);
    finishEdit();
    useBoardChromeStore.getState().openSheet("style");
  }, [finishEdit, fresh]);

  // The pointer working the board, as its last press says: the More
  // sheet's Keep proportions shows what that pointer's resize does.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const onDown = (e: PointerEvent) =>
      useBoardChromeStore.getState().setBoardPointer(e.pointerType);
    viewport.addEventListener("pointerdown", onDown, true);
    return () => viewport.removeEventListener("pointerdown", onDown, true);
  }, [viewportRef]);

  // The selection's resize handles: fewer as it gets small on screen, a
  // tiny one's single corner the one farthest from the chrome. A finger's
  // rotation knob on a compact board goes under the selection where the
  // top bar would cover it (a phone's only way to turn it); not for a
  // viewer, whose property bar stays by the selection there. A finger's
  // handles give way to a control the one selected object draws on its
  // box, which their 44 px targets would cover: a mind-map node's collapse
  // toggle (top right, while it shows), a comment pin (bottom right) and a
  // timer's buttons (bottom middle, with their hit areas).
  const selectedHasToggle = useMemo(() => {
    if (selection.length !== 1) return false;
    const id = selection[0];
    return (
      objectsById.get(id)?.type === "mindMapNode" &&
      editingObjectId !== id &&
      objects.some((o) => o.type === "mindMapNode" && o.parentNodeId === id)
    );
  }, [selection, objectsById, editingObjectId, objects]);
  // Presenting, a selection's editing chrome (its handles and knob, the
  // align and property bars) steps aside: it isn't part of the slide.
  const editChromeAside = presentationFrameIndex !== null;
  // The stickies with dot buttons on (a dot vote, this person placing dots).
  const dotsShown = dotVote.view?.mine ?? null;
  const handlesAvoid = useMemo<{
    avoid: readonly ResizeHandle[];
    over: readonly ResizeHandle[];
  }>(() => {
    const none = { avoid: NO_HANDLES, over: NO_HANDLES };
    if (selection.length !== 1 || !selectionBbox) return none;
    // A mouse's handles are small: only the toggle sits right under one.
    if (!inputClass.isCoarse) return selectedHasToggle ? TOGGLE_CORNER : none;
    const one = objectsById.get(selection[0]);
    if (!one) return none;
    // The controls, on screen, with their hit areas (controls) and as drawn
    // (drawn): where giving way to the first would leave no handle, the
    // handles give way to the second only.
    const controls: Rect[] = [];
    const drawn: Rect[] = [];
    if (selectedHasToggle && one.type === "mindMapNode") {
      const toggle = screenBox(collapseToggleBox(one), camera);
      controls.push(toggle);
      drawn.push(toggle);
    }
    if (one.type === "timer") {
      const buttons = screenBox(timerButtonsBox(one), camera);
      controls.push(pairTouchHitBox(buttons));
      // Their middle band: a handle may take the edge of a button drawn a
      // few px tall, not where a finger aims.
      drawn.push({ ...buttons, y: buttons.y + buttons.h / 4, h: buttons.h / 2 });
    }
    if (one.type === "sticky" && dotsShown?.has(one.id)) {
      const dots = screenBox(stickyDotBox(one), camera);
      controls.push(footTouchHitBox(dots, DOT_VOTE_INSET.bottom * camera.zoom));
      drawn.push(dots);
    }
    const pinned = commentThreads.find((t) => t.objectId === one.id);
    if (pinned) {
      const p = pinWorldPoint(pinned, objectsById);
      const x = (p.x - camera.x) * camera.zoom - PIN_PX / 2;
      const y = (p.y - camera.y) * camera.zoom - PIN_PX / 2;
      controls.push({ x, y, w: PIN_PX, h: PIN_PX });
      drawn.push({ x, y, w: PIN_PX, h: PIN_PX });
    }
    if (controls.length === 0) return none;
    const box = screenBox(selectionBbox, camera);
    const avoid = handlesOver(box, controls);
    if (avoid.length === 0) return none;
    return { avoid, over: handlesOver(box, drawn) };
  }, [
    inputClass.isCoarse,
    selection,
    selectionBbox,
    objectsById,
    selectedHasToggle,
    commentThreads,
    camera,
    dotsShown,
  ]);
  const { handles: shownHandles, knobUnder } = useHandleSubset({
    bbox: selectionBbox,
    camera,
    viewportRef,
    size,
    selectionKey,
    resizing: resize?.handle ?? null,
    moving: !!drag,
    rotating: !!rotation,
    coarse: inputClass.isCoarse,
    knobMayGoUnder: inputClass.isCoarse && compactBoard && !readOnly,
    avoid: handlesAvoid.avoid,
    over: handlesAvoid.over,
  });

  // One selected sticky's or shape's + buttons (components/sticky-quick-add):
  // an editor's, the Select tool on, it unlocked and not being typed
  // in, nothing being dragged, resized or rotated, the board at 50% or
  // closer, and not in Select more or while presenting.
  const quickAddFrom = useMemo(() => {
    if (readOnly || selection.length !== 1 || editingObjectId !== null || selectMore) return null;
    const one = objectsById.get(selection[0]);
    const adds = isFlowBox(one) || one?.type === "mindMapNode";
    return adds && !one.locked ? one : null;
  }, [readOnly, selection, editingObjectId, selectMore, objectsById]);
  // What each + of a topic adds, by the side it's on.
  const topicPluses = useMemo(
    () =>
      quickAddFrom?.type === "mindMapNode"
        ? topicAdds(
            quickAddFrom,
            new Map(mindMapFamily(objects, quickAddFrom.mindMapId).map((n) => [n.id, n])),
            inputClass.isCoarse
          )
        : null,
    [quickAddFrom, objects, inputClass.isCoarse]
  );
  const topicPlusNames = useMemo(
    () =>
      topicPluses
        ? {
            right: topicPluses.right?.label,
            below: topicPluses.below?.label,
            left: topicPluses.left?.label,
          }
        : undefined,
    [topicPluses]
  );
  // Topics stand closer together than the property bar is tall: it goes up
  // past the ones over a selected topic, rather than cover them.
  const barAvoid = useMemo(() => {
    const one = selection.length === 1 ? objectsById.get(selection[0]) : undefined;
    if (one?.type !== "mindMapNode") return NO_RECTS;
    const reach = BAR_HALF_WIDTH / camera.zoom;
    const middle = one.x + one.w / 2;
    const hidden = hiddenTopics(objects).ids;
    return mindMapFamily(objects, one.mindMapId).filter(
      (n) =>
        n.id !== one.id && !hidden.has(n.id) && n.x < middle + reach && n.x + n.w > middle - reach
    );
  }, [selection, objectsById, objects, camera.zoom]);
  const showQuickAdd =
    quickAddFrom !== null &&
    selectionBbox !== null &&
    tool === "select" &&
    !editChromeAside &&
    presentationFrameIndex === null &&
    camera.zoom >= QUICK_ADD_MIN_ZOOM &&
    !drag &&
    !resize &&
    !rotation &&
    !marquee;
  const onQuickAdd = useCallback(
    (dir: NextStickyDir) => {
      if (!quickAddFrom) return;
      if (quickAddFrom.type === "sticky") chainSticky(quickAddFrom.id, dir);
      else if (quickAddFrom.type === "mindMapNode") {
        const add = topicPluses?.[dir];
        if (add) mindMap.structural(quickAddFrom.id, add.kind, quickAddFrom.text, add.side);
      } else connected.next(quickAddFrom.id, QUICK_ADD_SIDE[dir]);
    },
    [quickAddFrom, chainSticky, connected, mindMap, topicPluses]
  );
  const onQuickAddPull = useCallback(
    (e: React.PointerEvent, dir: NextStickyDir, onTap: () => void) => {
      if (quickAddFrom) onDotPress(e, quickAddFrom.id, QUICK_ADD_SIDE[dir], onTap);
    },
    [quickAddFrom, onDotPress]
  );

  // One selected table's + strips (components/table-edge-add), a mouse's,
  // under the same terms.
  const edgeAddTo = useMemo(() => {
    if (readOnly || inputClass.isCoarse || selection.length !== 1 || editingObjectId !== null) {
      return null;
    }
    const one = objectsById.get(selection[0]);
    return one?.type === "table" && !one.locked && !one.rotation ? one : null;
  }, [readOnly, inputClass.isCoarse, selection, editingObjectId, objectsById]);
  const showEdgeAdd =
    edgeAddTo !== null &&
    tool === "select" &&
    !editChromeAside &&
    presentationFrameIndex === null &&
    camera.zoom >= QUICK_ADD_MIN_ZOOM &&
    !drag &&
    !resize &&
    !rotation &&
    !marquee;
  const edgeAddToRef = useRef(edgeAddTo);
  edgeAddToRef.current = edgeAddTo;
  const onTableEdgeAdd = useCallback(
    (add: "row" | "column") => {
      const t = edgeAddToRef.current;
      if (!t) return;
      const patch = add === "row" ? addTableRow(t) : addTableColumn(t);
      if (!patch) {
        sayBoardNote(add === "row" ? TABLE_ROWS_FULL_NOTE : TABLE_COLUMNS_FULL_NOTE);
        return;
      }
      onPatchStyles([{ id: t.id, patch }]);
      // The new row's or column's first cell is the one the bar works on.
      useCanvasStore.getState().setTableCell({
        id: t.id,
        row: add === "row" ? t.rows.length : 0,
        col: add === "row" ? 0 : (t.rows[0]?.length ?? 0),
      });
    },
    [onPatchStyles]
  );
  const addRowAtEdge = useCallback(() => onTableEdgeAdd("row"), [onTableEdgeAdd]);
  const addColumnAtEdge = useCallback(() => onTableEdgeAdd("column"), [onTableEdgeAdd]);

  // The dots beside the object under the mouse (components/connection-dots):
  // with Select, for what a connector usually joins, but for what's
  // selected (its handles and + buttons are there); with the Connector
  // tool, for all it can.
  const dotsOn =
    !readOnly &&
    !inputClass.isCoarse &&
    (tool === "select" || tool === "connector") &&
    presentationFrameIndex === null &&
    camera.zoom >= QUICK_ADD_MIN_ZOOM &&
    editingObjectId === null &&
    connectorDrop === null &&
    pendingConnectorFromId === null &&
    !drag &&
    !resize &&
    !rotation &&
    !marquee;
  const canPullFrom = useCallback(
    (o: WhiteboardObject) =>
      tool === "connector"
        ? isConnectable(o) && !isHoldingFrame(o)
        : (isFlowBox(o) || o.type === "card" || o.type === "image") &&
          !o.locked &&
          !selection.includes(o.id),
    [tool, selection]
  );
  // A click on a dot: with Select it picks the object, whose + buttons
  // then show; with the Connector tool it's the source, as a click on it.
  const onPullDot = useCallback(
    (e: React.PointerEvent, id: string, side: Side) =>
      onDotPress(e, id, side, () => {
        if (useCanvasStore.getState().tool === "connector") setPendingConnectorFromId(id);
        else setSelection([id]);
      }),
    [onDotPress, setPendingConnectorFromId, setSelection]
  );

  // The board menu's Unlock, for a hold on a locked object.
  const boardMenuUnlockId = boardMenu?.unlockId ?? null;
  const boardMenuUnlock = useMemo(
    () => (boardMenuUnlockId ? () => objectActions.unlockObjects([boardMenuUnlockId]) : undefined),
    [boardMenuUnlockId, objectActions]
  );

  // The board menu's rows, at the point the finger was held.
  const manyOpen = useBoardChromeStore((s) => s.sheet === "manyStickies");
  // A list's stickies, all of them in view: a long one is zoomed out to.
  const addManyStickies = useCallback(
    (text: string) => {
      const box = objectActions.addStickies(text);
      if (!box) return false;
      if (useCanvasStore.getState().tool === "sticky")
        resetToolAfterUse(setTool, { tool: "sticky" });
      const { zoom } = useCanvasStore.getState().camera;
      const safe = getSafeRect();
      if (box.w * zoom > safe.w || box.h * zoom > safe.h) boardView.fitRect(box, 0.05, zoom);
      return true;
    },
    [objectActions, setTool, getSafeRect, boardView]
  );
  const boardMenuActions = useMemo<BoardMenuActions>(() => {
    const at = boardMenu;
    const world = at?.world ?? { x: 0, y: 0 };
    return {
      // Centred where the finger was held, so the copy lands in view.
      paste: () => objectActions.paste(at?.world),
      addSticky: () => addObjectAt(world.x, world.y, "sticky"),
      addText: () => addObjectAt(world.x, world.y, "text"),
      comment: () => {
        if (readOnly && !canComment) return;
        startThread(world);
      },
      say: () => {
        if (!at) return;
        // Its field focuses as it mounts: a finger's keyboard is raised now.
        beginTouchEdit("cursor-chat");
        setChatComposerScreen({ x: at.clientX, y: at.clientY });
      },
      react: (emoji) =>
        publish({ reaction: { emoji, x: world.x, y: world.y, expiresAt: Date.now() + 6_000 } }),
      selectAll: () => objectActions.selectAll(),
      fit: () => boardView.fitToContent(),
    };
  }, [
    boardMenu,
    objectActions,
    addObjectAt,
    readOnly,
    canComment,
    startThread,
    publish,
    boardView,
  ]);

  /**
   * World-space rect currently visible in the viewport. Used by the
   * connector layer for viewport culling — connectors whose AABB lies
   * entirely outside this rect get skipped, saving an SVG <path> + a
   * route computation per off-screen connector. We inflate by 30% so
   * connectors crossing the edge still render their on-screen portion
   * without flicker at the boundary.
   */
  const viewportWorld = useMemo<Rect | null>(() => {
    if (size.w === 0 || size.h === 0) return null;
    const z = camera.zoom > 0 ? camera.zoom : 1;
    const w = size.w / z;
    const h = size.h / z;
    const padX = w * 0.15;
    const padY = h * 0.15;
    return {
      x: camera.x - padX,
      y: camera.y - padY,
      w: w + padX * 2,
      h: h + padY * 2,
    };
  }, [camera.x, camera.y, camera.zoom, size.w, size.h]);

  // R9: hoist `.includes` → `Set.has`. The render loop walks N=1000
  // objects per render; without the Set, each check is O(M selection)
  // and tagFilter check is O(K tagFilter), making the loop O(N×(M+K))
  // per render — sluggish at any realistic load.
  const selectionSet = useMemo(() => new Set(selection), [selection]);
  const tagFilterSet = useMemo(() => new Set(tagFilter), [tagFilter]);
  /**
   * R11-fix: viewport-cull the rendered object list. Previously the
   * ObjectRenderer JSX iterated every object on the board regardless
   * of camera position; a 5000-object board mounted 5000 DOM nodes
   * even when the user was zoomed-in on 20. ConnectorLayer already
   * culls; this brings ObjectRenderer to parity.
   *
   * Always include selected objects + the object being edited even
   * if they're outside the viewport — keyboard-driven nudges and
   * peer-sourced selection box should remain renderable. Frames /
   * kanbans that span the viewport are kept by their AABB test.
   */
  const visibleObjects = useMemo(() => {
    if (!viewportWorld) return sortedObjects;
    const vw = viewportWorld;
    return sortedObjects.filter((o) => {
      if (selectionSet.has(o.id)) return true;
      if (editingObjectId === o.id) return true;
      // A turned one by the box round its corners: a long bar turned on its
      // side reaches far out of its own. Few are, so only these allocate.
      if (drawnTurn(o)) return aabbIntersect(drawnRect(o), vw);
      // AABB intersection vs viewport. Inline min/max normalisation
      // (allocation-free — this runs per object per camera tick):
      // line/arrow carry SIGNED w/h, and treating them as extents
      // culled an up-left line the moment its START corner left the
      // viewport, vanishing a line that was still visibly on screen.
      const left = o.w < 0 ? o.x + o.w : o.x;
      const top = o.h < 0 ? o.y + o.h : o.y;
      const right = left + Math.abs(o.w);
      const bottom = top + Math.abs(o.h);
      if (right < vw.x) return false;
      if (bottom < vw.y) return false;
      if (left > vw.x + vw.w) return false;
      if (top > vw.y + vw.h) return false;
      return true;
    });
  }, [sortedObjects, viewportWorld, selectionSet, editingObjectId]);

  // A viewer's drag pans the board, whatever the tool.
  const cursor =
    tool === "hand" || (readOnly && !canComment)
      ? "grab"
      : tool === "select"
        ? "default"
        : tool === "eraser" && !readOnly
          ? ERASER_CURSOR
          : "crosshair";

  return (
    // role="application": the board owns its keyboard model (Tab cycles
    // objects, letters pick tools, arrows nudge), so the drop handlers
    // below sit on an interactive surface the lint rule doesn't model.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      ref={viewportRef}
      // R9: WCAG 2.1.1 — viewport is now keyboard-focusable. Without this
      // a keyboard-only user could not access ANY canvas shortcut
      // (N for sticky, T for text, R for rect, etc.). role="application"
      // tells SR users that arrow-key + letter shortcuts are app-mode,
      // not document-navigation.
      role="application"
      // Lets plain toolbar buttons hand focus back here (keepBoardFocus).
      data-canvas-board=""
      aria-label="Whiteboard canvas. Press ? for keyboard shortcuts."
      tabIndex={0}
      // R11-fix: replace `focus:outline-none` with an explicit
      // `focus-visible` inset ring. The canvas viewport is the single
      // most important focus target (role="application" + every
      // keyboard shortcut routes through it); without a visible focus
      // ring, keyboard-only users couldn't tell when focus had landed
      // here vs nested element vs lost (WCAG 2.4.7).
      // touch-none: one finger pans, draws or drags and two fingers
      // pinch or pan the board, so a touch here never scrolls or zooms
      // the page. That is also what keeps the page's own pinch-zoom (no
      // longer locked on /canvas) off the board. The stage is capped
      // below the screen's height (canvas-client), so there is always
      // page around it to scroll from.
      // No callout either: iOS's own long-press menu (copy, look up) would
      // open over the board's.
      // isolate: its own stacking context, so nothing on the board (the
      // selection's handles included) can paint over the stage's chrome
      // (lib/layers.ts); the board's surfaces render out of it, into the
      // board's portal host.
      className="relative isolate h-full w-full overflow-hidden bg-bg select-none touch-none [-webkit-touch-callout:none] focus:outline-none focus-visible:outline-2 focus-visible:outline-accent focus-visible:[outline-offset:-2px]"
      // R8: wheel handler is attached natively via useEffect (passive:false)
      // so we can call preventDefault. React's synthetic onWheel is passive.
      onWheel={onWheel}
      onPointerDownCapture={onBoardPointerDownCapture}
      onPointerDown={onCanvasPointerDown}
      onDoubleClick={onBoardDoubleClick}
      onPointerMove={onCanvasPointerMove}
      onPointerUp={onCanvasPointerUp}
      onPointerCancel={onCanvasPointerUp}
      onDragOver={(e) => {
        // Let the browser know we accept the drop — without this the
        // default behaviour is to reject and the onDrop never fires.
        // We accept any "Files" payload here; the drop handler
        // discriminates by MIME (image/* vs application/pdf) and
        // silently ignores everything else.
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        }
      }}
      onDrop={(e) => {
        // ReadOnly tier: viewer / commenter cannot drop PDFs or images.
        if (readOnly) return;
        // Multi-format drop: a user may drop a PDF alongside loose
        // images. Run BOTH importers so neither silently drops files.
        // Previously the PDF path early-returned and the co-dropped
        // images vanished.
        const pdfs = extractPdfFiles(e.dataTransfer.items, e.dataTransfer.files);
        const files = extractImageFiles(e.dataTransfer.items, e.dataTransfer.files);
        if (pdfs.length === 0 && files.length === 0) return;
        e.preventDefault();
        const world = clientToWorld(e.clientX, e.clientY);
        if (pdfs.length > 0) {
          void importPdfAt(pdfs, world);
        }
        if (files.length > 0) {
          void importImagesAt(files, world);
        }
      }}
      style={{ cursor }}
    >
      {/* Background grid */}
      {showGrid && <GridBackground camera={camera} viewportSize={size} />}

      <div role="status" aria-live="polite" className="sr-only" data-canvas-export-ignore="true">
        {selectionAnnouncement}
      </div>

      <CanvasWorldLayer
        camera={camera}
        objects={objects}
        visibleObjects={visibleObjects}
        selection={selection}
        selectionSet={selectionSet}
        // The band stays while what it goes to is picked.
        pendingConnectorFromId={connectorDrop?.fromId ?? pendingConnectorFromId}
        previewCursor={connectorDrop ? connectorDropCursor(connectorDrop) : previewCursor}
        viewportWorld={viewportWorld}
        drawing={drawing}
        stickingTo={stickingTo}
        editingObjectId={editingObjectId}
        tagFilter={tagFilter}
        tagFilterSet={tagFilterSet}
        // Ballots are keyed by the room id, the id this client's patches
        // carry: a peer takes a sender's writes to its own ballot only
        // (diff-sync). Presence's id can be the device's from before a
        // sign-in, whose ballots never reached anyone.
        selfId={roomUserId}
        readOnly={readOnly}
        onConnectorPointerDown={onConnectorPointerDown}
        onObjectPointerDown={onObjectPointerDown}
        onObjectDoubleClick={onObjectDoubleClick}
        onCommitObjectEdit={worldCallbacks.commitObjectEdit}
        onObjectMutate={worldCallbacks.onObjectMutate}
        onObjectUse={onWidgetUse}
        onStamp={readOnly ? undefined : onStamp}
        onKanbanAddCard={worldCallbacks.onKanbanAddCard}
        onMindMapStructural={worldCallbacks.onMindMapStructural}
        onStickyNext={worldCallbacks.onStickyNext}
        stickyNextNeedsText={worldCallbacks.stickyNextNeedsText}
        sentBadges={sentBadgeMap}
        onTextMeasured={onObjectMeasured}
        lowDetail={lowDetail}
        dragFrom={drag?.initialRects ?? null}
        erasing={eraser.erasing}
        dotVote={dotVote.view}
        dotVoteKeys={dotVote.keys}
      />

      {/* Low-latency wet-ink preview for the in-progress freehand stroke. */}
      <WetInkLayer viewportRef={viewportRef} camera={camera} apiRef={wetInkApiRef} />

      {/* Selection outline + resize handles — drawn in screen space so
          1-px-wide borders stay 1-px-wide at any zoom.
          Resize handles now render for multi-select too (Phase 24);
          dragging a corner scales every selected object proportionally
          to the union bbox change. */}
      {/* Not round a text box being typed in: it grows past its saved
          height until the edit ends (TextObject), so the handles would
          cut across its words. The editor has an outline of its own. */}
      {lineSelected &&
        !lineSelected.locked &&
        !readOnly &&
        tool === "select" &&
        !editChromeAside && (
          <LineEndHandles
            line={lineSelected}
            camera={camera}
            isCoarse={inputClass.isCoarse}
            onEndPointerDown={onLineEndPress}
            onEndMoveBy={onLineEndMoveBy}
          />
        )}
      {bendable?.bendAxis && onlySelected && !readOnly && tool === "select" && !editChromeAside && (
        <ConnectorBendHandle
          at={bendable.middle}
          camera={camera}
          isCoarse={inputClass.isCoarse}
          cursor={bendCursor(bendable.bendAxis)}
          onPointerDown={onBendPointerDown}
          onMoveBy={onBendMoveBy}
          onDoubleClick={() => onObjectDoubleClick(onlySelected.id)}
        />
      )}
      {selectionBbox &&
        boxSelected &&
        tool === "select" &&
        !editChromeAside &&
        !cropping &&
        !typingInTextBox && (
          <SelectionHandles
            bbox={selectionBbox}
            camera={camera}
            showResizeHandles={selection.length >= 1}
            handles={shownHandles}
            knobUnder={knobUnder}
            turned={onlySelected ? drawnTurn(onlySelected) : 0}
            onHandlePointerDown={onHandlePress}
            onRotateStart={turnable ? onRotatePress : undefined}
            onRotateByDelta={onRotateByDelta}
            currentRotationDeg={onlySelected ? drawnTurn(onlySelected) : 0}
            isCoarse={inputClass.isCoarse}
          />
        )}
      {showQuickAdd && besideBbox && (
        <StickyQuickAdd
          box={screenBox(besideBbox, camera)}
          coarse={inputClass.isCoarse}
          knobUnder={knobUnder}
          // The property bar, where it has come down under the note (a
          // compact board's editors have the bottom row's bar instead).
          barBelow={
            compactBoard
              ? null
              : propertyBarSpan(
                  besideBbox,
                  camera,
                  size.h,
                  inputClass.isCoarse,
                  chromeInsets.top,
                  barAvoid
                )
          }
          adds={quickAddFrom?.type === "sticky" ? "sticky" : "connected shape"}
          names={topicPlusNames}
          onAdd={onQuickAdd}
          onPull={inputClass.isCoarse || topicPluses ? undefined : onQuickAddPull}
        />
      )}
      {showEdgeAdd && edgeAddTo && (
        <TableEdgeAdd
          box={screenBox(edgeAddTo, camera)}
          barBelow={
            compactBoard
              ? null
              : propertyBarSpan(edgeAddTo, camera, size.h, inputClass.isCoarse, chromeInsets.top)
          }
          onAddRow={addRowAtEdge}
          onAddColumn={addColumnAtEdge}
        />
      )}
      {dotsOn && (
        <ConnectionDots
          viewportRef={viewportRef}
          camera={camera}
          objectsById={objectsById}
          canPull={canPullFrom}
          onPull={onPullDot}
        />
      )}
      {connectorDrop && (
        <ConnectorDropMenu
          source={objectsById.get(connectorDrop.fromId)}
          at={connectorDrop}
          onPick={(kind) => {
            setConnectorDrop(null);
            connected.place(connectorDrop.fromId, connectorDrop.side, connectorDrop.world, kind);
            // An arrow has no words to type: the board keeps the keys.
            if (kind === "arrow") viewportRef.current?.focus({ preventScroll: true });
          }}
          onClose={() => {
            setConnectorDrop(null);
            viewportRef.current?.focus({ preventScroll: true });
          }}
        />
      )}

      {/* Property panel — visible whenever any object is selected and
          no in-flight gesture. Anchored above the selection. With two
          objects or more an editor's has Align too (align-menu). */}
      {besideBbox &&
        tool === "select" &&
        selection.length >= 1 &&
        !editChromeAside &&
        !drag &&
        !resize &&
        !marquee &&
        !editingObjectId && (
          <PropertyPanel
            selection={selectedObjects}
            selectionBbox={besideBbox}
            camera={camera}
            viewportHeight={size.h}
            viewportWidth={size.w}
            onPatch={patchStyles}
            onOpenCardDetail={setCardDetailId}
            onAddKanbanCard={readOnly ? undefined : onKanbanAddCard}
            cardEdit={readOnly ? undefined : cardEdit}
            avoid={barAvoid}
            // A viewer's ⋯ has the rows that change nothing (Copy, Zoom to
            // selection, Open link): a finger's only way to them.
            objectActions={menuActions}
            mode={readOnly ? "readOnly" : "edit"}
            lockedIds={selectedLockedIds}
            liveIds={selectedLiveIds}
            onPickRandomSticky={randomStickies.length >= 2 ? onPickRandomSticky : undefined}
            onReconnect={readOnly ? undefined : reconnectSelected}
            align={readOnly ? undefined : alignActions}
            isCoarse={inputClass.isCoarse}
            chromeInsets={chromeInsets}
            keepOnCompact={readOnly}
          />
        )}

      {/* While a sticky's or a text's words are typed in: their
          formatting (a compact board has the edit bar instead). */}
      {formatting && (
        <FormatBar
          viewportRef={viewportRef}
          object={formatting}
          camera={camera}
          size={size}
          isCoarse={inputClass.isCoarse}
          chromeInsets={chromeInsets}
        />
      )}

      {/* The selection's menu: a finger's hold, a mouse's right-click, or
          Shift+F10 (every role, a viewer's rows changing nothing); on a
          compact board, an editor's selection bar More sheet instead. A
          right-click on bare board opens the board menu (onBoardMenu). */}
      <CanvasObjectMenu
        viewportRef={viewportRef}
        actions={menuActions}
        canOpen={canOpenObjectMenu}
        allLocked={selectionAllLocked}
        selected={selectedObjects}
        readOnly={readOnly}
        onOpen={onObjectMenuOpen}
        onCompactMenu={readOnly ? undefined : openMoreSheet}
        onBoardMenu={openBoardMenuAtPointer}
        toWorld={clientToWorld}
        apiRef={objectMenuApiRef}
        reconnect={readOnly ? undefined : reconnectSelected}
        table={readOnly ? undefined : selectedTable}
        patchTable={patchSelectedTable}
      />

      {/* A compact board's selection sheets, opened from its selection bar
          (the page's bottom row): editors only, the guest board's too. */}
      {!readOnly && (
        <>
          <StyleSheet
            selection={selectedObjects}
            onPatch={patchStyles}
            onOpenCardDetail={setCardDetailId}
            onAddKanbanCard={onKanbanAddCard}
            cardEdit={cardEdit}
            lockedIds={selectedLockedIds}
            liveIds={selectedLiveIds}
            actions={objectActions}
          />
          <MoreSheet
            boardId={boardId}
            selection={selectedObjects}
            objectsById={objectsById}
            onAlign={onAlign}
            onDistribute={onDistribute}
            onPickRandomSticky={randomStickies.length >= 2 ? onPickRandomSticky : undefined}
            onSendTo={sendEnabled ? sendSelection : undefined}
            onPinTimer={facilitating ? pinTimer : undefined}
            onDotVote={facilitating ? openDotVoteSheet : undefined}
            onComment={commentOnSelected}
            onExportPng={onExport ? () => exportSelection("png") : undefined}
            // The guest board has no AI insights to open.
            onOpenAi={isGuest ? undefined : toggleAIPanel}
          />
        </>
      )}

      {/* Send to… for the selection's stickies and cards, or the AI's
          extracted actions: a dialog, a half sheet on a compact board. */}
      {sendEnabled && sendOpen && sendTo && (
        <SendToDialog
          key={sendTo.seq}
          boardId={boardId}
          ids={sendTo.ids}
          initialRoute={sendTo.route}
          onClose={() => useBoardChromeStore.getState().closeSheet("sendTo")}
          onSent={(route, n) => logActivity("sent", sendActivityLabel(route, n))}
        />
      )}

      {/* Many stickies at once, a line each (the Sticky's options). */}
      {!readOnly && manyOpen && (
        <ManyStickiesDialog
          onAdd={addManyStickies}
          onClose={() => useBoardChromeStore.getState().closeSheet("manyStickies")}
        />
      )}

      {/* The menu for bare board: a finger's hold, a mouse's right-click
          (every role, its own rows). */}
      <BoardContextMenu
        at={boardMenu}
        onClose={() => setBoardMenu(null)}
        role={boardRole}
        actions={boardMenuActions}
        selectMore={selectMore}
        onSelectMoreChange={setSelectMore}
        viewportRef={viewportRef}
        onUnlock={boardMenuUnlock}
        onShowShortcuts={boardMenu?.by === "pointer" ? showShortcuts : undefined}
        onSessionTimer={facilitating ? openSessionTimer : undefined}
        onDotVote={facilitating ? openDotVoteSheet : undefined}
        onPrivateWriting={facilitating ? openPrivateWritingSheet : undefined}
      />
      {/* The session timer's sheet: a new run and its controls, for the
          board's facilitators (a guest co-facilitator's too). */}
      {facilitating && <SessionTimerSheet boardId={boardId} />}
      {facilitating && (
        <PrivateWritingSheet
          boardId={boardId}
          on={privateWriting.on}
          hidden={privateWriting.hidden}
          leftHere={privateWriting.leftHere}
          leftGone={privateWriting.leftGone}
          onDeleteGone={privateWriting.deleteGone}
        />
      )}
      {facilitating && (
        <DotVoteSheet
          boardId={boardId}
          canVote={!readOnly || canComment}
          canEdit={!readOnly}
          status={dotVote.status}
          onSortByVotes={dotVote.sortByVotes}
          onSelectTop={dotVote.selectTop}
          onSendTop={dotVote.sendTopToRetro}
        />
      )}
      {/* "?" and the board menus' Keyboard shortcuts (every role). */}
      <ShortcutsSheet />
      <HoldRing at={holdAt} />
      {editBarShown ? (
        <EditAccessoryBar
          viewportRef={viewportRef}
          editing={editingObjectId ? objectsById.get(editingObjectId) : undefined}
          objectsById={objectsById}
          onDone={finishEdit}
          onStyle={styleFromEdit}
          onPlaced={onEditBarPlaced}
        />
      ) : (
        !cropping && <BoardStatusSlot status={boardStatus} onAction={onStatusAction} />
      )}
      {cropping && (
        <ImageCropper
          key={cropping.id}
          image={cropping}
          camera={camera}
          size={size}
          isCoarse={inputClass.isCoarse}
          chromeInsets={chromeInsets}
          onCrop={onCropPicture}
          onClose={closeCrop}
          onUnreadable={cropUnreadable}
        />
      )}
      {/* Holds a touch keyboard up as an editor opens (use-edit-on-touch). */}
      {!readOnly && <KeyboardProxy />}

      {/* Marquee — only renders while a marquee drag is in progress. */}
      {marquee && <Marquee marquee={marquee} camera={camera} />}

      {/* Alignment guides — only while a drag is producing snaps.
          Subscription to `dragGuides` lives INSIDE the wrapper
          component so the parent doesn't re-render on every guide
          update (the drag loop sets guides at ~60 Hz). The wrapper
          memos away no-op renders so the SVG only paints when the
          guides actually change shape. */}
      <DragGuidesLayer camera={camera} />

      {/* Remote cursors + selection boxes from peers. Silent no-op when
          Supabase env vars aren't configured (solo mode). */}
      <CursorOverlay members={members} selfId={self.id} camera={camera} objectsById={objectsById} />
      {/* Laser trails, this person's and their teammates' (guests see them
          too): over the board and the presentation's lightbox. */}
      <LaserLayer camera={camera} reduced={reducedMotion} />
      {/* Who wrote the sticky a mouse rests on: one tag, in screen space. */}
      <AuthorTag
        viewportRef={viewportRef}
        camera={camera}
        objectsById={objectsById}
        enabled={authorsShown && presentationFrameIndex === null}
        editingObjectId={editingObjectId}
        selfId={roomUserId}
      />

      {/* Cursor-chat composer — extracted into its own component so
          per-keystroke setState doesn't re-render the entire canvas
          viewport. Lives inside the viewport div (NOT the world-
          transform) so it doesn't scale with zoom. */}
      {chatComposerScreen && viewportRectRef.current && (
        <ChatComposer
          screen={chatComposerScreen}
          // Read the cached viewport rect rather than re-invoking
          // `getBoundingClientRect()` in render — the latter forces a
          // synchronous layout flush every time the parent re-renders
          // (which during a drag is ~60 Hz). The cached rect is
          // refreshed on ResizeObserver + window scroll, so it stays
          // accurate without the layout cost.
          viewportRect={viewportRectRef.current}
          chromeInsets={chromeInsets}
          getSafeRect={getSafeRect}
          onPublish={(text) => publish({ chatBubble: { text, expiresAt: Date.now() + 6_000 } })}
          onClose={() => setChatComposerScreen(null)}
        />
      )}

      {/* Presentation mode overlay. */}
      {presentationFrameIndex !== null && (
        <PresentationMode
          frames={orderedFrames}
          index={presentationFrameIndex}
          slide={
            orderedFrames[presentationFrameIndex]
              ? screenBox(orderedFrames[presentationFrameIndex], camera)
              : undefined
          }
          onDrawFrame={
            readOnly
              ? undefined
              : () => {
                  setPresentationFrameIndex(null);
                  setTool("frame");
                }
          }
          onPrev={() => setPresentationFrameIndex(Math.max(0, presentationFrameIndex - 1))}
          onNext={() =>
            setPresentationFrameIndex(
              Math.min(orderedFrames.length - 1, presentationFrameIndex + 1)
            )
          }
          onExit={() => setPresentationFrameIndex(null)}
          viewportRef={viewportRef}
          laserOn={!readOnly && tool === "laser"}
          onLaserToggle={readOnly ? undefined : toggleLaser}
        />
      )}

      {/* The board's session timer, top centre, for everyone on it. */}
      <SessionTimerPill
        boardId={boardId}
        viewportRef={viewportRef}
        facilitator={facilitating}
        onOpen={openSessionTimer}
      />

      {!pagePresence && (
        <PresenceChips
          members={members}
          selfId={self.id}
          followUserId={followUserId}
          setFollowUserId={setFollowUserId}
          camera={camera}
          size={size}
          broadcastFocus={broadcastFocus}
          selectionBbox={selectionBbox}
          selection={selection}
          logActivity={logActivity}
        />
      )}

      {shownSpotlight && <SpotlightCutout rect={shownSpotlight} camera={camera} size={size} />}

      {/* AI-cluster outlines + comment pins are rendered in screen space
          (not under the world transform) because the components compute
          their own camera projection. Keeps the projection logic local
          to each overlay. */}
      {showAIPanel && clusters.length > 0 && (
        <ClusterOverlay clusters={clusters} camera={camera} viewW={size.w} />
      )}
      <CommentPins
        threads={presentationFrameIndex === null ? pins : NO_THREADS}
        objectsById={objectsById}
        camera={camera}
        activeThreadId={activeCommentThreadId}
        onPinClick={setActiveCommentThreadId}
      />

      <CanvasModals
        showMiniMap={showMiniMap && presentationFrameIndex === null}
        objects={objects}
        camera={camera}
        size={size}
        setCamera={setCamera}
        boardId={boardId}
        // Under the presentation's lightbox, as it always was: a panel on
        // the board's side, not something to show over the slides.
        showAIPanel={showAIPanel && presentationFrameIndex === null}
        aiAutoFocus={aiAutoFocus}
        aiPrompts={aiPrompts}
        clusters={clusters}
        insights={insights}
        setSelection={setSelection}
        onCloseAIPanel={closeAIPanel}
        selection={selection}
        onApplyAiStickies={onApplyAiStickies}
        onApplyClusterSummary={onApplyClusterSummary}
        onApplyTextUpdates={onApplyTextUpdates}
        onApplyActionItems={onApplyActionItems}
        onApplyMindMapTree={onApplyMindMapTree}
        activeCommentThread={activeCommentThread}
        setActiveCommentThreadId={setActiveCommentThreadId}
        cardDetailId={cardDetailId}
        setCardDetailId={setCardDetailId}
        objectsById={objectsById}
        onPatchStyles={patchStyles}
      />

      {/* In the status slot's place (CONNECTOR_BANNER_PLACE): it gives way
          while the slot shows something (a timer's time up comes with a
          mouse too), and is back once that goes; over a dot vote's or
          private writing's line, which keeps the slot while the connector
          is armed, it stands just above it. */}
      {(!boardStatus || boardStatus.id === "dotVote" || boardStatus.id === "privateWriting") && (
        <ConnectorBanner
          tool={tool}
          pendingConnectorFromId={pendingConnectorFromId}
          aboveSlot={!!boardStatus}
        />
      )}

      {/* The status slot takes the hint's place while it shows (Select
          more, a compact board's every status), and the connector banner
          takes it while Connector is armed. */}
      {!boardStatus && tool !== "connector" && !(isGuest && !synced) && (
        <EmptyCanvasHint objectCount={objects.length} />
      )}
      {/* A guest's board while it comes from the room: in the middle,
          where an empty board's hint would have said nothing of it. Not
          over their own notes, though: an editor who came before the
          host writes on with nobody to sync with. */}
      {isGuest && objects.length === 0 && <GuestSyncState synced={synced} />}
      {/* What a guest can do here, once per board and role. */}
      {isGuest && presentationFrameIndex === null && (
        <GuestRoleCard
          boardId={boardId}
          role={guestRole}
          compact={compactBoard}
          onFollow={followFacilitator}
          onOpenChange={setRoleCardOpen}
        />
      )}

      {/* First-visit touch tips, inside the board (was a bottom toast
          over the tool rail and Amr). They wait for the board's first
          object: an empty board shows the "Start your board" card
          (canvas-client), which sits in the tips' band on a phone or a
          short landscape board, and its hint (EmptyCanvasHint) already
          gives the drag to pan and the pinch. Back to empty, they go.
          Paused while presenting (they'd stand under the presentation's
          bar and point to a dock that's gone), and back after it; and on
          a phone while a guest's role card is up, over the same band. */}
      {objects.length > 0 && (
        <CanvasTouchTips
          enabled={inputClass.isCoarse}
          readOnly={readOnly}
          canComment={canComment}
          paused={presentationFrameIndex !== null || (compactBoard && roleCardOpen)}
        />
      )}
    </div>
  );
}
