"use client";

import { useCallback, useEffect, useRef } from "react";
import { rectUnion, type Rect, type Vec2 } from "@/lib/geometry/bbox";
import { panRectIntoView } from "@/lib/whiteboard/canvas-transform";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { eventOrigin } from "@/lib/utils/deep-active";
import {
  extractImageFiles,
  fileToImage,
  imageToObject,
  layOutImages,
  storageHasRoom,
  type ImageImportResult,
} from "@/lib/whiteboard/image-import";
import { pdfToImages, pdfPagesToObjects } from "@/lib/whiteboard/pdf-import";
import { wbId } from "@/lib/whiteboard/clipboard";
import { withAuthor } from "@/lib/whiteboard/object-author";
import { CANVAS_ACTIONS } from "@/lib/history/event-actions";
import { useHistoryLogger } from "@/lib/history/use-history-logger";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { dismissBoardNote, getBoardNote, sayBoardNote } from "../lib/board-note";
import { safeRectToWorld } from "../lib/board-safe-rect";
import { canvasAuthor } from "../lib/canvas-author";
import { stampNewObjects } from "../lib/create-object";
import { useCanvasStore } from "../use-canvas-store";

type LogFn = ReturnType<typeof useHistoryLogger>["log"];

/** What holds other objects: a picture goes on one, not clear of it. */
const CONTAINERS: ReadonlySet<string> = new Set(["frame", "kanban"]);

/** Room left in storage for the words written after the pictures, in characters. */
const SPARE_CHARS = 60_000;

/** The board's highest z now: it may have changed while a file was read. */
function topZOf(boardId: string): number {
  let top = 0;
  for (const o of useWorkspaceStore.getState().whiteboardObjects ?? []) {
    if (o.boardId === boardId && o.z > top) top = o.z;
  }
  return top;
}

/** What the board says of the pictures it couldn't add (null: it added them all). */
export function pictureNote(asked: number, added: number, full: boolean): string | null {
  if (added >= asked) return null;
  if (full) {
    return added === 0
      ? "Storage is full: remove pictures first"
      : `Storage is full: ${added} of ${asked} pictures added`;
  }
  if (asked === 1) return "This browser can't open that picture";
  return added === 0
    ? "This browser can't open those pictures"
    : `${asked - added} of ${asked} pictures couldn't be opened`;
}

/**
 * Image + PDF import callbacks, plus the window-level paste listener.
 *
 * - `importImagesAt(files, at?)` — adds each as a
 *   `WhiteboardImage`, made small enough to keep and to send (a camera's
 *   photo is; lib/whiteboard/image-import), side by side and all in view,
 *   around `at` or else clear of what's on the board.
 *   What can't be opened, or finds the storage full, is said in a note.
 *
 * - `importPdfAt(files, worldOrigin)` — rasterises pages of the FIRST
 *   PDF only (multi-PDF drops are rare and blocking). Pages land
 *   locked-by-default so freehand-over-PDF doesn't accidentally drag
 *   the page around. pdfjs-dist is dynamic-imported on first use so
 *   the bundle cost is opt-in.
 *
 * - Window paste listener for an image. Skips when focus is inside a
 *   form field, an object is in inline-edit mode, or the cursor-chat
 *   composer is open — those owners should get first dibs on the paste.
 *   Cmd+V itself is the board keymap's (use-canvas-shortcuts reads the
 *   clipboard's text), and handling that key cancels the browser's own
 *   paste, so an image pasted with it never arrives here; this catches
 *   a paste the browser sends some other way, such as its Edit menu.
 *
 * All three are no-ops in read-only mode (defense-in-depth — the
 * shortcut layer is also gated, but a future code path could
 * forget the check).
 */
export function useCanvasImports(params: {
  boardId: string;
  upsertMany: (objs: WhiteboardObject[]) => void;
  setSelection: (ids: string[]) => void;
  pushSnapshot: () => void;
  log: LogFn;
  logActivity: (kind: string, summary: string) => void;
  readOnly: boolean;
  editingObjectId: string | null;
  chatComposerScreen: { x: number; y: number } | null;
  /** The part of the view nothing covers (lib/board-safe-rect). */
  getSafeRect: () => Rect;
}) {
  const {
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
  } = params;

  // The board on screen: reading files takes seconds, and by then it may be
  // another. They still land on the board they were added to, but this one
  // keeps its selection and its view.
  const openBoard = useRef(boardId);
  openBoard.current = boardId;

  const importImagesAt = useCallback(
    async (files: readonly File[], at?: Vec2) => {
      if (readOnly) return;
      if (files.length === 0) return;
      const { camera: cameraThen } = useCanvasStore.getState();
      const adding = `Adding ${files.length} pictures…`;
      // One is there in a moment; several take a phone a few seconds.
      if (files.length > 1) sayBoardNote(adding);
      const images: ImageImportResult[] = [];
      let chars = SPARE_CHARS;
      let full = false;
      for (const f of files) {
        const result = await fileToImage(f, f.name);
        if (!result.ok) continue;
        chars += result.image.src.length;
        full = !storageHasRoom(chars);
        if (full) break;
        images.push(result.image);
      }
      const shown = getBoardNote();
      if (shown?.text === adding) dismissBoardNote(shown);
      const problem = pictureNote(files.length, images.length, full);
      if (problem) sayBoardNote(problem);
      if (images.length === 0) return;
      const others = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
        (o) => o.boardId === boardId && !CONTAINERS.has(o.type)
      );
      const stillOpen = openBoard.current === boardId;
      const view = safeRectToWorld(
        getSafeRect(),
        stillOpen ? useCanvasStore.getState().camera : cameraThen
      );
      const places = layOutImages(images, view, at ?? null, others);
      const topZ = topZOf(boardId);
      const updates = images.map((image, i) =>
        // Stamped as the importer's, as every new object is (lib/create-object).
        withAuthor(
          {
            ...imageToObject(image, places[i]),
            id: wbId(),
            boardId,
            z: topZ + i + 1,
          } as WhiteboardObject,
          canvasAuthor()
        )
      );
      pushSnapshot();
      upsertMany(updates);
      log(CANVAS_ACTIONS.OBJECT_ADDED, { count: updates.length, action: "image-import" });
      logActivity(
        "image-import",
        `${updates.length} image${updates.length === 1 ? "" : "s"} imported`
      );
      if (!stillOpen) return;
      setSelection(updates.map((u) => u.id));
      // Under a view full of notes they'd be out of sight.
      const { camera, setCamera } = useCanvasStore.getState();
      const all = places.reduce((a, b) => rectUnion(a, b));
      const seen = panRectIntoView(camera, all, getSafeRect());
      if (seen !== camera) setCamera(seen);
    },
    [boardId, upsertMany, log, pushSnapshot, setSelection, logActivity, readOnly, getSafeRect]
  );

  const importPdfAt = useCallback(
    async (files: File[], worldOrigin: { x: number; y: number }) => {
      if (readOnly) return;
      if (files.length === 0) return;
      // PDFs can be heavy — render only the first one if a user drops
      // several. Multi-PDF drop is a niche case and rendering 5 PDFs
      // sequentially blocks the main thread for minutes.
      const file = files[0];
      const result = await pdfToImages(file, {
        onProgress: (current, total) => {
          if (current === 1 || current === total || current % 5 === 0) {
            logActivity("pdf-import", `Rendering PDF page ${current} of ${total}…`);
          }
        },
      });
      if (!result.ok) {
        // eslint-disable-next-line no-console
        console.warn("[canvas] PDF import failed:", result.err);
        logActivity("pdf-import", `PDF import failed: ${result.err}`);
        sayBoardNote("That PDF can't be added: it's too large or can't be read");
        return;
      }
      const seeded = stampNewObjects(
        pdfPagesToObjects(result, boardId, worldOrigin, topZOf(boardId)),
        canvasAuthor()
      );
      if (seeded.length === 0) return;
      // As the board is now: an edit made while the pages rendered has its
      // own step before this one.
      pushSnapshot();
      upsertMany(seeded);
      log(CANVAS_ACTIONS.OBJECT_ADDED, { count: seeded.length, action: "pdf-import" });
      logActivity(
        "pdf-import",
        result.truncated
          ? `${seeded.length} of ${result.totalPages} pages imported from "${result.name}" (truncated at 30 pages)`
          : `${seeded.length} page${seeded.length === 1 ? "" : "s"} imported from "${result.name}"`
      );
      // Pages land locked-by-default so freehand-over-PDF (the killer
      // use case) doesn't accidentally drag the page around. Tell the
      // user how to unlock when they need to reposition.
      logActivity("pdf-import", "PDF pages locked — Cmd+L to unlock if you need to move them.");
      if (openBoard.current === boardId) setSelection([seeded[0].id]);
    },
    [boardId, upsertMany, log, pushSnapshot, setSelection, logActivity, readOnly]
  );

  // Window-level paste listener for an image (not Cmd+V's: see above).
  useEffect(() => {
    if (readOnly) return;
    const onPaste = (e: ClipboardEvent) => {
      const t = eventOrigin(e) as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const active =
        typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;
      if (
        active &&
        (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable)
      )
        return;
      if (editingObjectId || chatComposerScreen) return;
      if (!e.clipboardData) return;
      const files = extractImageFiles(e.clipboardData.items, e.clipboardData.files);
      if (files.length === 0) return;
      e.preventDefault();
      void importImagesAt(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [importImagesAt, editingObjectId, chatComposerScreen, readOnly]);

  return { importImagesAt, importPdfAt };
}
