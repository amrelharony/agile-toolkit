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

import type { LineEnd } from "./lib/line-ends";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { otherTabsFollower } from "@/lib/stores/follow-other-tabs";
import { reportStorageWriteFailure, reportStorageWriteSuccess } from "@/lib/stores/storage-health";
import type { Camera, Rect, Vec2 } from "@/lib/geometry/bbox";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import type { AlignmentGuide } from "@/lib/whiteboard/snap";
import { isCompactBoardViewport } from "@/lib/layout/breakpoints";
import { holdsForTypist } from "./lib/board-typing";
import type { GestureStep } from "./lib/gesture-step";
import type { StyleClip } from "./lib/style-clip";
import {
  DEFAULT_TOOL_STYLES,
  mergeStyle,
  readToolStyles,
  type StyleKind,
  type ToolStyles,
} from "./lib/tool-styles";

export { PEN_DEFAULTS } from "./lib/tool-styles";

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
  // The Pen's kit (Canvas round 2, PR 12): a see-through stroke, a stroke
  // eraser, and a pointer whose fading trail is never saved.
  | "highlighter"
  | "eraser"
  | "laser"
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

/**
 * The tools that are modes, like Pan, rather than makers: the Eraser and
 * the Laser. Each stays on until another tool is picked (a mouse's too),
 * a press with one goes over whatever is under it (lib/tool-catalog's
 * drawsOverObjects), and there's nothing of theirs to keep (isCreationTool).
 */
const SWEEPS: ReadonlySet<CanvasTool> = new Set<CanvasTool>(["eraser", "laser"]);

/** The Eraser or the Laser: a mode whose drag sweeps over the board (SWEEPS). */
export function isSweepTool(id: CanvasTool): boolean {
  return SWEEPS.has(id);
}

/**
 * The tool a reload starts on: the one armed, but Select for the Eraser
 * and the Laser (isSweepTool). They stay on for a mouse too, so one
 * restored would erase, or point, at the next click on a board where
 * nobody picked it. The user's other devices aren't sent either, nor this
 * Select: they keep the tool picked before (canvasSnapshot's syncedTool).
 */
export function lastingTool(tool: CanvasTool): CanvasTool {
  return isSweepTool(tool) ? "select" : tool;
}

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
   * touch model): edit the object tapped again, drop objects from the
   * selection in Select more, or pick `only` one of several. `at`: where a tap that edits a table landed
   * (world coords), so the cell under it opens (editPoint). */
  tap?: { edit?: string; at?: Vec2; remove?: string[]; only?: string[] };
  /**
   * The z a dragged object takes as the drag starts moving, when it
   * changes: a frame goes under what it carries (lib/frame-membership),
   * so all of it shows over the frame wherever it lands.
   */
  zAtStart?: Record<string, number>;
  /**
   * An Alt-drag, of copies (lib/drag-copies): "asked" until its first move
   * makes them, then "made", when `initialRects` is the copies'.
   */
  copies?: "asked" | "made";
}

export interface ResizeState {
  handle: ResizeHandle;
  /** The end of a line or an arrow pulled by itself, not its box (lib/line-ends). */
  lineEnd?: LineEnd;
  /** A connector's middle pulled aside, not a box: the way it goes, and its
   * bend as pressed (lib/connector-bend). */
  bend?: { axis: Vec2; from: number };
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

interface CanvasUiState {
  activeBoardId: string | null;
  camera: Camera;
  tool: CanvasTool;
  selection: string[];
  showGrid: boolean;
  /**
   * The mini-map, off until it's turned on (View menu). Not the old
   * `showMiniMap`, which was on by default and so is saved as true in every
   * browser and synced board view.
   */
  miniMapOn: boolean;
  /** The board on light paper instead of dark, for this person alone (hooks/use-board-paper). */
  lightBoard: boolean;
  showAIPanel: boolean;
  /**
   * The style each creating tool gives what it makes, the last picked
   * (lib/tool-styles): a sticky's colour, size and font, a shape's fill
   * and stroke, a text's colour and size, a line's stroke, the Pen's
   * colour and width. Set through rememberStyle; read with
   * selectToolStyles, which lays the three fields below over it.
   */
  toolStyles: ToolStyles;
  /**
   * The new sticky's colour, and the Pen's colour and width: the same as
   * `toolStyles.sticky.color` and `toolStyles.pen`, kept as their own
   * fields because a canvas saved or synced before toolStyles has only
   * these (and an older client still reads and writes them).
   */
  stickyColor: string;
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
  /**
   * The style Copy style took (Cmd+Alt+C, the object menu), for Paste
   * style. Ephemeral: a tab's, never persisted (lib/style-clip).
   */
  styleClip: StyleClip | null;
  /**
   * An export is drawing the whole board (hooks/use-board-export): objects
   * draw in full detail at any zoom while it does. Ephemeral, never persisted.
   */
  exporting: boolean;

  setActiveBoard: (id: string | null) => void;
  setCamera: (c: Camera) => void;
  setTool: (t: CanvasTool) => void;
  setSelection: (ids: string[]) => void;
  toggleSelection: (id: string, additive?: boolean) => void;
  clearSelection: () => void;
  /** Make `patch` part of `kind`'s style for the next object it makes. */
  rememberStyle: <K extends StyleKind>(kind: K, patch: Partial<ToolStyles[K]>) => void;
  setStickyColor: (color: string) => void;
  setPenColor: (color: string) => void;
  setPenWidth: (width: number) => void;
  setShowGrid: (v: boolean) => void;
  setMiniMapOn: (v: boolean) => void;
  setLightBoard: (v: boolean) => void;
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
  setStyleClip: (clip: StyleClip | null) => void;
  setExporting: (v: boolean) => void;
}

// Frames bookmarked in another tab are kept here too, or this tab's next pan
// would save its older list over them.
const otherTabs = otherTabsFollower("agile-toolkit:canvas");

export const useCanvasStore = create<CanvasUiState>()(
  persist(
    (set, get) => ({
      activeBoardId: null,
      camera: { x: 0, y: 0, zoom: 1 },
      tool: "select",
      selection: [],
      showGrid: true,
      miniMapOn: false,
      lightBoard: false,
      showAIPanel: false,
      toolStyles: DEFAULT_TOOL_STYLES,
      stickyColor: DEFAULT_TOOL_STYLES.sticky.color,
      penColor: DEFAULT_TOOL_STYLES.pen.color,
      penWidth: DEFAULT_TOOL_STYLES.pen.width,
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
      styleClip: null,
      exporting: false,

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
      rememberStyle: (kind, patch) =>
        set((state) => {
          const current = selectToolStyles(state);
          const next = { ...current, [kind]: mergeStyle(kind, current[kind], patch) };
          return withStyleAliases(next);
        }),
      setStickyColor: (c) => get().rememberStyle("sticky", { color: c }),
      setPenColor: (c) => get().rememberStyle("pen", { color: c }),
      setPenWidth: (w) => get().rememberStyle("pen", { width: w }),
      setShowGrid: (v) => set({ showGrid: v }),
      setMiniMapOn: (v) => set({ miniMapOn: v }),
      setLightBoard: (v) => set({ lightBoard: v }),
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
      setEditingObjectId: (id) => {
        if (id !== null && id !== get().editingObjectId && holdsForTypist(id)) return;
        set({ editingObjectId: id });
      },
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
      setStyleClip: (clip) => set({ styleClip: clip }),
      setExporting: (v) => set({ exporting: v }),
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
            // Another tab's bookmarks, not a change made here.
            if (otherTabs.applying) return;
            try {
              localStorage.setItem(k, v);
              reportStorageWriteSuccess(k);
            } catch (err) {
              // eslint-disable-next-line no-console
              console.warn(
                "[canvas-store] localStorage write failed — UI state held in memory only.",
                err
              );
              reportStorageWriteFailure(k, v);
            }
            otherTabs.wrote(v);
          },
          removeItem: (k: string) => {
            try {
              localStorage.removeItem(k);
              reportStorageWriteSuccess(k);
            } catch (err) {
              // eslint-disable-next-line no-console
              console.warn("[canvas-store] localStorage.removeItem blocked.", err);
              reportStorageWriteFailure(k, null);
            }
            otherTabs.wrote(null);
          },
        };
      }),
      // Selection is per-session; don't persist it.
      partialize: (s) => ({
        activeBoardId: s.activeBoardId,
        camera: s.camera,
        tool: lastingTool(s.tool),
        showGrid: s.showGrid,
        miniMapOn: s.miniMapOn,
        lightBoard: s.lightBoard,
        showAIPanel: s.showAIPanel,
        toolStyles: selectToolStyles(s),
        stickyColor: s.stickyColor,
        penColor: s.penColor,
        penWidth: s.penWidth,
        snapToGrid: s.snapToGrid,
        snapToObjects: s.snapToObjects,
        frameBookmarks: s.frameBookmarks,
        pickedDiagramShape: s.pickedDiagramShape,
      }),
      // A copy saved before toolStyles has only the single fields, and
      // either may hold a value no peer would take: read both through
      // readToolStyles, and set the single fields from what it keeps.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<CanvasUiState>;
        if (otherTabs.applying) return withBookmarks(current, p.frameBookmarks);
        const styles = readToolStyles(p.toolStyles, p, DEFAULT_TOOL_STYLES);
        // A copy saved with the Eraser or the Laser on opens on Select (lastingTool).
        const tool = lastingTool(p.tool ?? current.tool);
        return { ...current, ...p, tool, ...withStyleAliases(styles) };
      },
    }
  )
);

/**
 * `s` with the frames bookmarked in another tab, and nothing else of that
 * tab's: each tab has its own board, view and tool, and moves its own. The
 * same bookmarks leave `s` as it is (another tab saves with every pan).
 */
function withBookmarks(
  s: CanvasUiState,
  saved: CanvasUiState["frameBookmarks"] | undefined
): CanvasUiState {
  const frameBookmarks = saved ?? {};
  if (JSON.stringify(frameBookmarks) === JSON.stringify(s.frameBookmarks ?? {})) return s;
  return { ...s, frameBookmarks };
}

otherTabs.follow<CanvasUiState>({
  // Cleared in another tab: the bookmarks go, this tab's view stays.
  getInitialState: () => withBookmarks(useCanvasStore.getState(), undefined),
  setState: (next) => useCanvasStore.setState(next),
  persist: useCanvasStore.persist,
});

/**
 * Every tool's style as new objects take it: `toolStyles`, with the new
 * sticky's colour and the Pen's from their own fields (which code and
 * older copies may set on their own).
 */
export function selectToolStyles(
  s: Pick<CanvasUiState, "toolStyles" | "stickyColor" | "penColor" | "penWidth">
): ToolStyles {
  const styles = s.toolStyles ?? DEFAULT_TOOL_STYLES;
  if (
    styles.sticky.color === s.stickyColor &&
    styles.pen.color === s.penColor &&
    styles.pen.width === s.penWidth
  ) {
    return styles;
  }
  return {
    ...styles,
    sticky: { ...styles.sticky, color: s.stickyColor ?? styles.sticky.color },
    pen: { color: s.penColor ?? styles.pen.color, width: s.penWidth ?? styles.pen.width },
  };
}

/** `styles`, with the single fields that mirror it. */
function withStyleAliases(
  styles: ToolStyles
): Pick<CanvasUiState, "toolStyles" | "stickyColor" | "penColor" | "penWidth"> {
  return {
    toolStyles: styles,
    stickyColor: styles.sticky.color,
    penColor: styles.pen.color,
    penWidth: styles.pen.width,
  };
}

/**
 * Applies the canvas prefs synced from another device. The tool is left
 * alone on a compact board: there the dock arms a tool on purpose, and a
 * Pen picked on a laptop would arm a phone's board under the user's
 * finger, the first touch drawing a stroke instead of panning. Nor is the
 * Eraser or the Laser ever taken (lastingTool: they're never sent, but a
 * copy from before that may still hold one).
 */
export function applyCanvasSnapshot(next: unknown): void {
  const v = (next ?? {}) as Partial<CanvasUiState>;
  const s = useCanvasStore.getState();
  // A snapshot from an older client has only stickyColor (and no Pen):
  // the rest of the styles stay as they are here.
  const styles = readToolStyles(v.toolStyles, v, selectToolStyles(s));
  useCanvasStore.setState({
    ...withStyleAliases(styles),
    activeBoardId: v.activeBoardId ?? null,
    camera: v.camera ?? s.camera,
    tool: isCompactBoardViewport() || !v.tool || isSweepTool(v.tool) ? s.tool : v.tool,
    showGrid: v.showGrid ?? s.showGrid,
    miniMapOn: v.miniMapOn ?? s.miniMapOn,
    lightBoard: v.lightBoard ?? s.lightBoard,
    showAIPanel: v.showAIPanel ?? s.showAIPanel,
    snapToGrid: v.snapToGrid ?? s.snapToGrid,
    snapToObjects: v.snapToObjects ?? s.snapToObjects,
    frameBookmarks: v.frameBookmarks ?? s.frameBookmarks,
    pickedDiagramShape: v.pickedDiagramShape ?? s.pickedDiagramShape,
  });
}

/**
 * The tool the user's other devices take from this one: the last picked
 * here that isn't the Eraser or the Laser (isSweepTool). Those are never
 * sent, and neither is the Select a reload opens them on (lastingTool):
 * picking one after the Pen leaves the other desktops on their Pen, not
 * dropped to Select.
 */
let syncedTool: CanvasTool = lastingTool(useCanvasStore.getState().tool);
useCanvasStore.subscribe((s) => {
  if (!isSweepTool(s.tool)) syncedTool = s.tool;
});

/** The canvas prefs another device takes (applyCanvasSnapshot reads them). */
export function canvasSnapshot(s: CanvasUiState = useCanvasStore.getState()) {
  return {
    activeBoardId: s.activeBoardId,
    camera: s.camera,
    tool: isSweepTool(s.tool) ? syncedTool : s.tool,
    showGrid: s.showGrid,
    miniMapOn: s.miniMapOn,
    lightBoard: s.lightBoard,
    showAIPanel: s.showAIPanel,
    // Both shapes: an older client on another device reads only the
    // single fields (and has no Pen settings, which it leaves alone).
    toolStyles: selectToolStyles(s),
    stickyColor: s.stickyColor,
    penColor: s.penColor,
    penWidth: s.penWidth,
    snapToGrid: s.snapToGrid,
    snapToObjects: s.snapToObjects,
    frameBookmarks: s.frameBookmarks,
    pickedDiagramShape: s.pickedDiagramShape,
  };
}

/**
 * Whether a change of the store is one for the user's other devices
 * (canvasSnapshot's prefs). Picking the Eraser or the Laser isn't: they
 * never go across (syncedTool).
 */
export function canvasPrefsChanged(curr: CanvasUiState, prev: CanvasUiState): boolean {
  return (
    curr.activeBoardId !== prev.activeBoardId ||
    curr.camera !== prev.camera ||
    (curr.tool !== prev.tool && !isSweepTool(curr.tool)) ||
    curr.showGrid !== prev.showGrid ||
    curr.miniMapOn !== prev.miniMapOn ||
    curr.lightBoard !== prev.lightBoard ||
    curr.showAIPanel !== prev.showAIPanel ||
    curr.toolStyles !== prev.toolStyles ||
    curr.stickyColor !== prev.stickyColor ||
    curr.penColor !== prev.penColor ||
    curr.penWidth !== prev.penWidth ||
    curr.snapToGrid !== prev.snapToGrid ||
    curr.snapToObjects !== prev.snapToObjects ||
    curr.frameBookmarks !== prev.frameBookmarks ||
    curr.pickedDiagramShape !== prev.pickedDiagramShape
  );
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
      getSnapshot: () => canvasSnapshot(),
      setSnapshot: applyCanvasSnapshot,
      subscribe: (onChange) =>
        useCanvasStore.subscribe((curr, prev) => {
          // Bookmarks another tab saved go up from there.
          if (canvasPrefsChanged(curr, prev) && !otherTabs.applying) {
            onChange(() => canvasSnapshot(prev));
          }
        }),
    });
  });
}
