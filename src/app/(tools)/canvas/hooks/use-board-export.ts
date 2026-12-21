"use client";

import type { RefObject } from "react";
import { fitToRects } from "@/lib/whiteboard/canvas-transform";
import {
  exportPng,
  exportSvg,
  exportJson,
  exportJpg,
  exportPdf,
  exportCsv,
  exportPptx,
} from "@/lib/whiteboard/export";
import type {
  Whiteboard,
  WhiteboardCommentThread,
  WhiteboardObject,
} from "@/lib/stores/workspace-types";
import { useCanvasStore } from "../use-canvas-store";
import type { BoardExportFormat } from "../components/export-menu";

/**
 * Exports the open board in one of the Export menu's formats.
 *
 * The image formats (PNG, JPG, PDF) capture `viewportRef`'s DOM, fitted to
 * the whole board first; the rest are written from the board's data. The
 * desktop Export menu and the phone's Board menu both call the function
 * this returns, so the two lists can't export differently.
 */
export function useBoardExport(params: {
  board: Whiteboard | undefined;
  objects: readonly WhiteboardObject[];
  comments: readonly WhiteboardCommentThread[];
  viewportSize: { w: number; h: number };
  /** The board stage: what the image formats capture. */
  viewportRef: RefObject<HTMLElement | null>;
}): (format: BoardExportFormat) => void {
  const { board, objects, comments, viewportSize, viewportRef } = params;
  const setCamera = useCanvasStore((s) => s.setCamera);

  // R5: sanitize the board name when used as a filename. A name like
  // "Goals / Q1" produces "Goals / Q1.png" which Chrome interprets as
  // a path component on Windows, dropping the file in a different
  // directory or failing entirely. Strip the Windows-illegal set plus
  // trim whitespace; fall back to "canvas" for blank/whitespace names.
  const exportFilename = (ext: string) => {
    const raw = (board?.name ?? "").trim();
    // eslint-disable-next-line no-control-regex
    const safe = (raw || "canvas").replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").slice(0, 100);
    return `${safe}.${ext}`;
  };
  /**
   * Fit the camera to the BOARD bounding box, await two animation frames
   * so the CSS transform applied by WhiteboardCanvas actually paints,
   * invoke the rasterise step, then restore the camera. We need the
   * temporary camera change because html-to-image captures the DOM as-
   * is — without fit-to-content the PNG/JPG/PDF would only contain
   * whatever happened to be visible in the viewport at click time.
   *
   * Restore is wrapped in a try/finally so an export error doesn't leave
   * the user looking at a zoomed-out blank canvas.
   *
   * While it draws, `exporting` keeps every object in full detail: a big
   * board fits at well under 25%, where the live board draws stickies as
   * their colour and first line (low detail, whiteboard-canvas).
   *
   * Fit-margin is 10% (matches `onFit`), with a 40px world-space floor
   * baked into `fitToRects` so a tight cluster doesn't crop at the very
   * edge.
   */
  const exportFullBoard = async (
    rasterise: (node: HTMLElement) => Promise<void>
  ): Promise<void> => {
    const node = viewportRef.current;
    if (!node || !board) return;
    // The image library loads on the first image export (lib/whiteboard/
    // export): fetch it before the camera moves, so the board doesn't sit
    // fitted while it downloads.
    await import("html-to-image");
    if (objects.length === 0) {
      // Nothing to capture — fall back to a plain viewport snapshot so
      // the user at least gets the empty board's background.
      await rasterise(node);
      return;
    }
    const savedCamera = useCanvasStore.getState().camera;
    const { setExporting } = useCanvasStore.getState();
    try {
      setExporting(true);
      const rects = objects.map((o) => ({ x: o.x, y: o.y, w: o.w, h: o.h }));
      const fitted = fitToRects(rects, viewportSize.w, viewportSize.h, 0.1);
      if (fitted) {
        setCamera(fitted);
        // Two rAFs: first lands React's state→DOM transform, second
        // gives the browser a paint tick so html-to-image reads the
        // post-transform layout. One rAF was occasionally insufficient
        // on Chromium when DevTools was open (paint debounced).
        await new Promise<void>((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r()))
        );
      }
      await rasterise(node);
    } finally {
      setCamera(savedCamera);
      setExporting(false);
    }
  };

  const doExportPng = async () => {
    if (!viewportRef.current || !board) return;
    try {
      await exportFullBoard((node) => exportPng(node, exportFilename("png")));
    } catch (err) {
      // html-to-image can fail when remote images haven't CORS-loaded.
      // Surface to the user via console only — the toast layer isn't
      // wired here yet.
      console.warn("[canvas] PNG export failed:", err);
    }
  };
  const doExportSvg = () => {
    if (!board) return;
    exportSvg(board, objects, exportFilename("svg"));
  };
  const doExportJson = () => {
    if (!board) return;
    exportJson(board, objects, comments, exportFilename("json"));
  };
  const doExportJpg = async () => {
    if (!viewportRef.current || !board) return;
    try {
      await exportFullBoard((node) => exportJpg(node, exportFilename("jpg")));
    } catch (err) {
      console.warn("[canvas] JPG export failed:", err);
    }
  };
  const doExportPdf = async () => {
    if (!viewportRef.current || !board) return;
    try {
      await exportFullBoard((node) => exportPdf(node, exportFilename("pdf")));
    } catch (err) {
      console.warn("[canvas] PDF export failed:", err);
    }
  };
  const doExportCsv = () => {
    if (!board) return;
    exportCsv(objects, exportFilename("csv"));
  };
  const doExportPptx = () => {
    if (!board) return;
    exportPptx(board, objects, exportFilename("html"));
  };
  return (format: BoardExportFormat) => {
    const run: Record<BoardExportFormat, () => void> = {
      png: () => void doExportPng(),
      svg: doExportSvg,
      jpg: () => void doExportJpg(),
      pdf: () => void doExportPdf(),
      csv: doExportCsv,
      pptx: doExportPptx,
      json: doExportJson,
    };
    run[format]();
  };
}
