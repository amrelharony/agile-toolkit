"use client";

import type { RefObject } from "react";
import { fitToRects } from "@/lib/whiteboard/canvas-transform";
import {
  capturePdfPage,
  exportCsv,
  exportJpg,
  exportJson,
  exportPdf,
  exportPng,
  exportPptx,
  exportSvg,
  type CaptureOptions,
} from "@/lib/whiteboard/export";
import { leftOutOfDrawing } from "@/lib/whiteboard/drawing-gaps";
import { orderedFrames } from "@/lib/whiteboard/frame-order";
import type { PdfPage } from "@/lib/whiteboard/pdf-file";
import type {
  Whiteboard,
  WhiteboardCommentThread,
  WhiteboardObject,
} from "@/lib/stores/workspace-types";
import { toast } from "@/lib/utils/toast";
import {
  WHOLE_BOARD,
  exportArea,
  exportObjects,
  frameArea,
  type ExportArea,
  type ExportScope,
} from "../lib/export-area";
import { placeNames } from "../lib/board-list";
import { sayBoardNote } from "../lib/board-note";
import { screenBox } from "../lib/handle-subset";
import { useCanvasStore } from "../use-canvas-store";
import type { BoardExportFormat } from "../lib/export-formats";

/** Exports the board, or `scope` of it, in `format`. */
export type ExportBoard = (format: BoardExportFormat, scope?: ExportScope) => void;

/** A picture's longer side, px: at least 2 and at most 4 to a px on screen. */
const PICTURE_PX = 4000;

/** Said when the board's frames are to be a PDF and it has none. */
export const NO_FRAMES_NOTE = "Draw a frame first: each is a page";

/** `raw` as a file's name: "Goals / Q1" would be a folder and a file on Windows. */
export function fileName(raw: string, ext: string): string {
  // eslint-disable-next-line no-control-regex
  const safe = raw.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").trim();
  return `${(safe || "canvas").slice(0, 100)}.${ext}`;
}

/** Says what of `taken` a drawn format leaves out, if anything. */
function sayLeftOut(taken: readonly WhiteboardObject[]): void {
  const note = leftOutOfDrawing(taken);
  if (note) sayBoardNote(note);
}

/** The DOM once React has moved the board and the browser has laid it out. */
const painted = () =>
  // Two rAFs: the first lands React's state→DOM transform, the second gives
  // the browser a paint tick so html-to-image reads the post-transform
  // layout. One was occasionally insufficient on Chromium with DevTools open.
  new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));

/**
 * Exports the open board, one frame of it or the selection, in one of the
 * Export menu's formats.
 *
 * The image formats (PNG, JPG, PDF) capture `viewportRef`'s DOM, fitted to
 * what's exported first; the rest are written from the board's data. The
 * desktop Export menu, the phone's Board menu, the Frames panel and the
 * object menu all call the function this returns, so no two of them can
 * export differently.
 */
export function useBoardExport(params: {
  board: Whiteboard | undefined;
  objects: readonly WhiteboardObject[];
  comments: readonly WhiteboardCommentThread[];
  viewportSize: { w: number; h: number };
  /** The board stage: what the image formats capture. */
  viewportRef: RefObject<HTMLElement | null>;
}): ExportBoard {
  const { board, objects, comments, viewportSize, viewportRef } = params;

  /**
   * Takes a picture of each of `areas` in turn with `take`: the camera
   * fitted to it, since html-to-image captures the DOM as it is, and
   * nothing selected, so no outline is in it. The camera and the selection
   * come back after, an error or not. An empty board is taken as it
   * stands (`null`).
   *
   * While it draws, `exporting` keeps every object in full detail: a big
   * board fits at well under 25%, where the live board draws stickies as
   * their colour and first line (low detail, whiteboard-canvas).
   */
  const picture = async (
    areas: readonly (ExportArea | null)[],
    take: (node: HTMLElement, opts: CaptureOptions, i: number) => Promise<void>
  ): Promise<void> => {
    const node = viewportRef.current;
    if (!node) return;
    const { camera, selection, setCamera, setSelection, setExporting } = useCanvasStore.getState();
    try {
      setExporting(true);
      setSelection([]);
      for (let i = 0; i < areas.length; i++) {
        const area = areas[i];
        const fitted = area && fitToRects([area.rect], viewportSize.w, viewportSize.h, 0.02);
        if (fitted) setCamera(fitted);
        await painted();
        const crop = area && fitted ? screenBox(area.rect, fitted) : undefined;
        await take(
          node,
          crop
            ? {
                crop,
                only: area?.only,
                pixelRatio: Math.min(4, Math.max(2, PICTURE_PX / Math.max(crop.w, crop.h))),
              }
            : {},
          i
        );
      }
    } finally {
      setCamera(camera);
      setSelection(selection);
      setExporting(false);
    }
  };

  /**
   * Says so when a picture can't be made: a remote image that won't load, one
   * too large, or the image library itself out of reach.
   */
  const attempt = async (work: () => Promise<void>) => {
    let ready = false;
    try {
      // The image library loads on the first picture export (lib/whiteboard/
      // export): fetch it before the camera moves, so the board doesn't sit
      // fitted while it downloads. One that can't load fails the export here,
      // the board as it was.
      await import("html-to-image");
      ready = true;
      await work();
    } catch (err) {
      console.warn("[canvas] export failed:", err);
      toast.error("The export didn’t work", {
        description: ready
          ? "An image on the board may not allow it. SVG and JSON still work."
          : "Part of the app didn’t load. Check your connection or reload the page, then try again. SVG and JSON still work.",
      });
    }
  };

  const run = async (format: BoardExportFormat, scope: ExportScope): Promise<void> => {
    if (!board) return;
    const label =
      scope.kind === "frame"
        ? objects.find((o) => o.type === "frame" && o.id === scope.id && o.label)
        : undefined;
    const part =
      scope.kind === "objects"
        ? " selection"
        : label?.type === "frame"
          ? ` ${label.label}`
          : scope.kind === "frame"
            ? " frame"
            : "";
    const name = (ext: string) => fileName(`${board.name.trim() || "canvas"}${part}`, ext);
    const taken = exportObjects(scope, objects);
    const area = exportArea(scope, objects);

    switch (format) {
      case "png":
        return attempt(() => picture([area], (node, o) => exportPng(node, name("png"), o)));
      case "jpg":
        return attempt(() => picture([area], (node, o) => exportJpg(node, name("jpg"), o)));
      case "pdf":
        return attempt(() =>
          picture([area], async (node, o) =>
            exportPdf([await capturePdfPage(node, o)], name("pdf"))
          )
        );
      case "frames": {
        const frames = orderedFrames(objects);
        if (frames.length === 0) {
          sayBoardNote(NO_FRAMES_NOTE);
          return;
        }
        return attempt(async () => {
          const pages: PdfPage[] = [];
          await picture(frames.map(frameArea), async (node, o) => {
            pages.push(await capturePdfPage(node, o));
          });
          exportPdf(pages, name("pdf"));
        });
      }
      case "svg":
        exportSvg(board, taken, name("svg"), objects);
        return sayLeftOut(taken);
      case "csv":
        // Named from the whole board, as the drawings are: a selection is
        // still in its frame, taken or not.
        return exportCsv(taken, placeNames(objects), name("csv"));
      case "pptx":
        exportPptx(board, taken, name("html"), objects);
        return sayLeftOut(taken);
      case "json":
        return exportJson(board, taken, comments, name("json"));
    }
  };

  return (format, scope = WHOLE_BOARD) => void run(format, scope);
}
