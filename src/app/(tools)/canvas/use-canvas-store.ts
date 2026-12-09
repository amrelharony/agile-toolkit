"use client";

/**
 * Per-tab canvas store — local UI state that doesn't belong in the
 * workspace store (camera, tool selection, marquee, etc.). Persisted to
 * `agile-toolkit:canvas` via Zustand persist so a reload restores the
 * user's tool, zoom level, active board, and selection.
 *
 * Authoritative object data lives in the workspace store; this is the
 * UI state on top of it.
 */

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { reportStorageWriteFailure } from "@/lib/stores/storage-health";
import type { Camera, Rect, Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import type { AlignmentGuide } from "@/lib/whiteboard/snap";
import { isCompactBoardViewport } from "@/lib/layout/breakpoints";
import type { GestureStep } from "./lib/gesture-step";

export type CanvasTool =
  | "select"
  | "hand"
  | "sticky"
  | "rect"
  | "ellipse"
  | "diamond"
  | "triangle"
  | "line"
  | "arrow"
  | "text"
  | "freehand"
  | "connector"
  | "frame"
  | "comment"
  // Phase 25+ tools:
  | "card"
  | "timer"
  | "voting"
  | "kanban"
  | "table"
  | "mindMap"
  | "diagramShape";

/** 8 resize handles + 1 rotation handle (rotation comes in a later PR). */
export type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

/** Which end of which connector a Reconnect is picking a new object for. */
export interface Reconnecting {
  connectorId: string;
  end: "from" | "to";
}

/** A table's cell: the table's id, and the cell's row (the header is 0) and column. */
export interface TableCell {
  id: string;
  row: number;
  col: number;
}

/** Ephemeral drag-state — never persisted. Lives only while pointer is down. */
export interface DragState {
  /** Pointer-down position in WORLD coords. */
  startWorld: Vec2;
  /** Snapshot of every dragged object's initial bbox, keyed by id. */
  initialRects: Record<string, Rect>;
  /** When the drag starts (past the press's slop) and its undo step. */
  step?: GestureStep;
  /** What the press does if it ends as a tap, without ever dragging (the
   * touch model): edit the object tapped again, or drop objects from the
   * selection in Select more. `at`: where a tap that edits a table landed
   * (world coords), so the cell under it opens (editPoint). */
  tap?: { edit?: string; at?: Vec2; remove?: string[] };
}

export interface ResizeState {
  handle: ResizeHandle;
  startWorld: Vec2;
  /** Initial rect of the primary resizing object — kept for backwards
   * compatibility with single-object resize math. For multi-object
   * resize, see {@link initialRects} / {@link initialUnion}. */
  initialRect: Rect;
  objectId: string;
  /** All initial rects keyed by id — set for multi-object resize so we
   * can scale every object proportionally to the union bbox change.
   * Single-object resize leaves this with just one entry. */
  initialRects?: Record<string, Rect>;
  /** Union bbox of the initial rects — the scale anchor for multi-
   * object resize. Single-object resize uses `initialRect`. */
  initialUnion?: Rect;
  /** When the resize starts (past the press's slop) and its undo step. */
  step?: GestureStep;
}

/** In-flight rotation. Each object's rotation field is updated by the
 * delta angle from the pointer's angle relative to the union centre. */
export interface RotationState {
  /** World coords of the rotation anchor (union centre of selection). */
  centerWorld: Vec2;
  /** Angle in degrees from centre → initial pointer position. The
   * pointer-move handler subtracts this from the current pointer angle
   * to produce the rotation delta. */
  startAngleDeg: number;
  /** Initial rotation per object, keyed by id. */
  initialRotations: Record<string, number>;
  /** When the rotation starts (past the press's slop) and its undo step. */
  step?: GestureStep;
}

export interface MarqueeState {
  startWorld: Vec2;
  currentWorld: Vec2;
  /** Selection at marquee-start — restored on Escape. */
  initialSelection: string[];
  /** When true, the new marquee picks add to (not replace) initialSelection. */
  additive: boolean;
  /** When set, marquee is in LASSO mode — a freeform polygon instead of
   * a rectangle. Stored as a flat [x0,y0,x1,y1,…] array in WORLD coords.
   * Used as the click selection set on pointer-up via point-in-polygon
   * hit-testing. */
  lassoPoints?: number[];
}

/** The Pen's colour and width before one is picked (a light grey, 3 px). */
export const PEN_DEFAULTS = { color: "#e5e7eb", width: 3 } as const;

interface CanvasUiState {
  activeBoardId: string | null;
  camera: Camera;
  tool: CanvasTool;
  selection: string[];
  showGrid: boolean;
  showMiniMap: boolean;
  showAIPanel: boolean;
  /** Sticky color picked from the palette — applied to newly created stickies. */
  stickyColor: string;
  /** The Pen's colour and width for new strokes (the dock's Pen peek sets them). */
  penColor: string;
  penWidth: number;
  /** Ephemeral interaction state — none of this is persisted. */
  drag: DragState | null;
  resize: ResizeState | null;
  rotation: RotationState | null;
  marquee: MarqueeState | null;
  /** In-progress drawing (line/arrow/freehand/frame drag-to-draw). The
   * canvas renders this same object via ObjectRenderer so the preview
   * looks identical to the committed result. Committed on pointerup
   * into the workspace store. */
  drawing: WhiteboardObject | null;
  /** First click of a connector — set when the user clicks the source.
   * Second click on a target object commits the connector. */
  pendingConnectorFromId: string | null;
  /**
   * Reconnect start / end (the More sheet's, the object menu's): the next
   * object tapped becomes that end of this connector. Null when not.
   */
  reconnecting: Reconnecting | null;
  /** Alignment guides to render during drag — refreshed on every move. */
  dragGuides: AlignmentGuide[];
  /** Snap-to-grid toggle. Hold Cmd/Ctrl during drag to temporarily flip. */
  snapToGrid: boolean;
  /** Snap-to-object alignment guides toggle. */
  snapToObjects: boolean;
  /** Currently-editing object id (sticky / text / shape with content).
   * Exactly one object can be in inline-edit mode at a time across the
   * whole canvas. Ephemeral — never persisted. */
  editingObjectId: string | null;
  /** Where a touch double-tap that opened `editingObjectId` landed, in
   * world coords: a table starts editing the cell under it. Read once by
   * the object as its editor opens. Ephemeral. */
  editPoint: (Vec2 & { id: string }) | null;
  /** The table cell last pressed, or edited now (its table's id, row and
   * column; the header is row 0): the More sheet's column-width stepper
   * steps its column, and the keyboard reveal pans its edited cell, not
   * the whole table, into view. Ephemeral. */
  tableCell: TableCell | null;
  /** When set, the local camera tracks this peer's viewport on every
   * presence update. Cleared by any local pan / zoom interaction (so
   * "follow" feels like a soft beacon — you can break out by moving). */
  followUserId: string | null;
  /** Phase 29 — per-board frame bookmarks. Each entry is a frame
   * object id. Toggled via Cmd+Shift+B; the toolbar surfaces them as
   * a quick-jump menu. Persisted so favourites survive reload. */
  frameBookmarks: Record<string, string[]>; // boardId -> frame ids
  /** Presentation mode — when non-null, the canvas renders in
   * full-bleed mode and arrow keys cycle through frames. */
  presentationFrameIndex: number | null;
  /** Active tag filter — when non-empty, the canvas dims objects whose
   * `tags` field doesn't intersect this set. Ephemeral; never persisted
   * (a filter that survives reload would be a UX trap). Phase 26. */
  tagFilter: string[];
  /** When the user picks a diagram shape from the diagram-shape
   * palette, this carries the chosen kind so the next click-create
   * lands the right shape. Persisted so the picker remembers the
   * last selection across sessions. */
  pickedDiagramShape: string;

  setActiveBoard: (id: string | null) => void;
  setCamera: (c: Camera) => void;
  setTool: (t: CanvasTool) => void;
  setSelection: (ids: string[]) => void;
  toggleSelection: (id: string, additive?: boolean) => void;
  clearSelection: () => void;
  setStickyColor: (color: string) => void;
  setPenColor: (color: string) => void;
  setPenWidth: (width: number) => void;
  setShowGrid: (v: boolean) => void;
  setShowMiniMap: (v: boolean) => void;
  setShowAIPanel: (v: boolean) => void;
  // Interaction state mutators
  setDrag: (d: DragState | null) => void;
  setResize: (r: ResizeState | null) => void;
  setRotation: (r: RotationState | null) => void;
  setMarquee: (m: MarqueeState | null) => void;
  setDrawing: (o: WhiteboardObject | null) => void;
  setPendingConnectorFromId: (id: string | null) => void;
  setReconnecting: (r: Reconnecting | null) => void;
  setDragGuides: (g: AlignmentGuide[]) => void;
  setSnapToGrid: (v: boolean) => void;
  setSnapToObjects: (v: boolean) => void;
  setEditingObjectId: (id: string | null) => void;
  setEditPoint: (p: (Vec2 & { id: string }) | null) => void;
  setTableCell: (c: TableCell | null) => void;
  setFollowUserId: (id: string | null) => void;
  toggleFrameBookmark: (boardId: string, frameId: string) => void;
  setPresentationFrameIndex: (i: number | null) => void;
  setTagFilter: (tags: string[]) => void;
  toggleTagFilter: (tag: string) => void;
  setPickedDiagramShape: (kind: string) => void;
}

export const useCanvasStore = create<CanvasUiState>()(
  persist(
    (set, get) => ({
      activeBoardId: null,
      camera: { x: 0, y: 0, zoom: 1 },
      tool: "select",
      selection: [],
      showGrid: true,
      showMiniMap: true,
      showAIPanel: false,
      stickyColor: "#fde68a",
      penColor: PEN_DEFAULTS.color,
      penWidth: PEN_DEFAULTS.width,
      drag: null,
      resize: null,
      rotation: null,
      marquee: null,
      drawing: null,
      pendingConnectorFromId: null,
      reconnecting: null,
      dragGuides: [],
      snapToGrid: false,
      snapToObjects: true,
      editingObjectId: null,
      editPoint: null,
      tableCell: null,
      followUserId: null,
      frameBookmarks: {},
      presentationFrameIndex: null,
      tagFilter: [],
      pickedDiagramShape: "database",

      setActiveBoard: (id) => set({ activeBoardId: id, selection: [] }),
      setCamera: (c) => set({ camera: c }),
      setTool: (t) => set({ tool: t }),
      setSelection: (ids) => set({ selection: ids }),
      toggleSelection: (id, additive) =>
        set((state) => {
          const cur = state.selection;
          if (!additive) {
            return { selection: cur.includes(id) && cur.length === 1 ? [] : [id] };
          }
          if (cur.includes(id)) return { selection: cur.filter((x) => x !== id) };
          return { selection: [...cur, id] };
        }),
      clearSelection: () => set({ selection: [] }),
      setStickyColor: (c) => set({ stickyColor: c }),
      setPenColor: (c) => set({ penColor: c }),
      setPenWidth: (w) => set({ penWidth: w }),
      setShowGrid: (v) => set({ showGrid: v }),
      setShowMiniMap: (v) => set({ showMiniMap: v }),
      setShowAIPanel: (v) => set({ showAIPanel: v }),
      setDrag: (d) => set({ drag: d }),
      setResize: (r) => set({ resize: r }),
      setRotation: (r) => set({ rotation: r }),
      setMarquee: (m) => set({ marquee: m }),
      setDrawing: (o) => set({ drawing: o }),
      setPendingConnectorFromId: (id) => set({ pendingConnectorFromId: id }),
      setReconnecting: (r) => set({ reconnecting: r }),
      setDragGuides: (g) => set({ dragGuides: g }),
      setSnapToGrid: (v) => set({ snapToGrid: v }),
      setSnapToObjects: (v) => set({ snapToObjects: v }),
      setEditingObjectId: (id) => set({ editingObjectId: id }),
      setEditPoint: (p) => set({ editPoint: p }),
      setTableCell: (c) =>
        set((state) => {
          const now = state.tableCell;
          return now && c && now.id === c.id && now.row === c.row && now.col === c.col
            ? state
            : { tableCell: c };
        }),
      setFollowUserId: (id) => set({ followUserId: id }),
      toggleFrameBookmark: (boardId, frameId) => {
        const cur = get().frameBookmarks ?? {};
        const list = cur[boardId] ?? [];
        const next = list.includes(frameId)
          ? list.filter((x) => x !== frameId)
          : [...list, frameId];
        set({ frameBookmarks: { ...cur, [boardId]: next } });
      },
      setPresentationFrameIndex: (i) => set({ presentationFrameIndex: i }),
      setTagFilter: (tags) => set({ tagFilter: tags }),
      toggleTagFilter: (tag) =>
        set((state) => ({
          tagFilter: (state.tagFilter ?? []).includes(tag)
            ? (state.tagFilter ?? []).filter((t) => t !== tag)
            : [...(state.tagFilter ?? []), tag],
        })),
      setPickedDiagramShape: (kind) => set({ pickedDiagramShape: kind }),
    }),
    {
      name: "agile-toolkit:canvas",
      storage: createJSONStorage(() => {
        if (typeof window === "undefined") {
          return { getItem: () => null, setItem: () => {}, removeItem: () => {} };
        }
        // Match the workspace store's quota / SecurityError handling.
        // Safari Private Browsing throws on every localStorage access;
        // a full origin throws QuotaExceededError on setItem. Without
        // wrapping, either would crash the canvas mount during
        // hydration. The persisted state here is tiny (camera, tool,
        // bookmarks) so the only realistic failure mode is the
        // origin-wide quota being already saturated by the workspace
        // store / images.
        return {
          getItem: (k: string) => {
            try {
              return localStorage.getItem(k);
            } catch (err) {
              // eslint-disable-next-line no-console
              console.warn(
                "[canvas-store] localStorage.getItem blocked — starting with default UI state.",
                err
              );
              return null;
            }
          },
          setItem: (k: string, v: string) => {
            try {
              localStorage.setItem(k, v);
            } catch (err) {
              // eslint-disable-next-line no-console
              console.warn(
                "[canvas-store] localStorage write failed — UI state held in memory only.",
                err
              );
              reportStorageWriteFailure();
            }
          },
          removeItem: (k: string) => {
            try {
              localStorage.removeItem(k);
            } catch (err) {
              // eslint-disable-next-line no-console
              console.warn("[canvas-store] localStorage.removeItem blocked.", err);
            }
          },
        };
      }),
      // Selection is per-session; don't persist it.
      partialize: (s) => ({
        activeBoardId: s.activeBoardId,
        camera: s.camera,
        tool: s.tool,
        showGrid: s.showGrid,
        showMiniMap: s.showMiniMap,
        showAIPanel: s.showAIPanel,
        stickyColor: s.stickyColor,
        penColor: s.penColor,
        penWidth: s.penWidth,
        snapToGrid: s.snapToGrid,
        snapToObjects: s.snapToObjects,
        frameBookmarks: s.frameBookmarks,
        pickedDiagramShape: s.pickedDiagramShape,
      }),
    }
  )
);

/**
 * Applies the canvas prefs synced from another device. The tool is left
 * alone on a compact board: there the dock arms a tool on purpose, and a
 * Pen picked on a laptop would arm a phone's board under the user's
 * finger, the first touch drawing a stroke instead of panning.
 */
export function applyCanvasSnapshot(next: unknown): void {
  const v = (next ?? {}) as Partial<CanvasUiState>;
  const s = useCanvasStore.getState();
  useCanvasStore.setState({
    activeBoardId: v.activeBoardId ?? null,
    camera: v.camera ?? s.camera,
    tool: isCompactBoardViewport() ? s.tool : (v.tool ?? s.tool),
    showGrid: v.showGrid ?? s.showGrid,
    showMiniMap: v.showMiniMap ?? s.showMiniMap,
    showAIPanel: v.showAIPanel ?? s.showAIPanel,
    stickyColor: v.stickyColor ?? s.stickyColor,
    snapToGrid: v.snapToGrid ?? s.snapToGrid,
    snapToObjects: v.snapToObjects ?? s.snapToObjects,
    frameBookmarks: v.frameBookmarks ?? s.frameBookmarks,
    pickedDiagramShape: v.pickedDiagramShape ?? s.pickedDiagramShape,
  });
}

// ── Cross-device sync ─────────────────────────────────────────────────
// Mirror the persisted canvas UI prefs (active board, camera, tool, etc.)
// to Supabase so opening the canvas on another device lands on the same
// board at the same zoom. Ephemeral state (selection, drag, marquee) is
// excluded via the same partialize filter as the persist middleware.
if (typeof window !== "undefined") {
  void import("@/lib/sync/register").then(({ registerBlobStore }) => {
    registerBlobStore({
      storeKey: "agile-toolkit:canvas",
      getSnapshot: () => {
        const s = useCanvasStore.getState();
        return {
          activeBoardId: s.activeBoardId,
          camera: s.camera,
          tool: s.tool,
          showGrid: s.showGrid,
          showMiniMap: s.showMiniMap,
          showAIPanel: s.showAIPanel,
          stickyColor: s.stickyColor,
          snapToGrid: s.snapToGrid,
          snapToObjects: s.snapToObjects,
          frameBookmarks: s.frameBookmarks,
          pickedDiagramShape: s.pickedDiagramShape,
        };
      },
      setSnapshot: applyCanvasSnapshot,
      subscribe: (onChange) =>
        useCanvasStore.subscribe((curr, prev) => {
          if (
            curr.activeBoardId !== prev.activeBoardId ||
            curr.camera !== prev.camera ||
            curr.tool !== prev.tool ||
            curr.showGrid !== prev.showGrid ||
            curr.showMiniMap !== prev.showMiniMap ||
            curr.showAIPanel !== prev.showAIPanel ||
            curr.stickyColor !== prev.stickyColor ||
            curr.snapToGrid !== prev.snapToGrid ||
            curr.snapToObjects !== prev.snapToObjects ||
            curr.frameBookmarks !== prev.frameBookmarks ||
            curr.pickedDiagramShape !== prev.pickedDiagramShape
          ) {
            onChange();
          }
        }),
    });
  });
}
