"use client";

import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { toast } from "@/lib/utils/toast";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { normalizedRect, rectUnion, type Rect } from "@/lib/geometry/bbox";
import { panRectIntoView } from "@/lib/whiteboard/canvas-transform";
import { isCompactBoardViewport } from "@/lib/layout/breakpoints";
import { DURATION_MS } from "@/lib/notify/policy";
import { useCanvasStore } from "../use-canvas-store";
import { readBoardSafeRect } from "../lib/board-safe-rect";
import { keptNote, keptWho } from "../lib/scoped-undo";
import type { UndoOutcome } from "../use-undo-stack";

/** One toast for every undo and redo: the newest takes its place. */
export const UNDO_STEP_TOAST_ID = "canvas-undo-step";

/**
 * What an undo or a redo says: "Undone: moved 3 stickies", with "· 1
 * kept: Sam changed it" when a teammate's later edit kept one of the
 * step's objects as it is, or "Nothing undone: Sam changed it since"
 * when it kept every one. Nothing for a step that names nothing (a live
 * card's move, which its board lays out again).
 */
export function undoStepText(
  outcome: UndoOutcome,
  way: "undo" | "redo",
  nameOf: (id: string) => string | null
): string | null {
  const { kept } = outcome;
  if (!outcome.changed && kept.length > 0) {
    const them = kept.length === 1 ? "it" : "them";
    const nothing = way === "undo" ? "Nothing undone" : "Nothing redone";
    return `${nothing}: ${keptWho(kept, nameOf)} changed ${them} since`;
  }
  const note = keptNote(kept, nameOf);
  const named = outcome.label !== "the last change";
  if (!named && !note) return null;
  const done = way === "undo" ? "Undone" : "Redone";
  return note ? `${done}: ${outcome.label} · ${note}` : `${done}: ${outcome.label}`;
}

/**
 * After Cmd+Z (the pill, a toast's Undo) or Cmd+Shift+Z: the toast that
 * names the step, and what it put back brought into view and selected
 * when it is off-screen (a pan only, never a zoom, clear of the chrome:
 * lib/board-safe-rect). What's in view stays as it is, and so does the
 * selection. Not mid-gesture, nor while presenting.
 */
export function useUndoFeedback(params: {
  boardId: string;
  viewportRef: RefObject<HTMLElement | null>;
  size: { w: number; h: number };
  /** A teammate's name by id (presence), or null. */
  nameOf: (id: string) => string | null;
}): (outcome: UndoOutcome | null, way: "undo" | "redo") => void {
  const latest = useRef(params);
  useLayoutEffect(() => {
    latest.current = params;
  });
  return useCallback((outcome, way) => {
    if (!outcome) return;
    const { boardId, viewportRef, size, nameOf } = latest.current;
    const text = undoStepText(outcome, way, nameOf);
    // Said at once, as the board changes: an undo's kind, which the
    // notification policy never holds back (a board is a quiet route,
    // where an info toast waits for the next page) nor learns to mute.
    if (text) {
      toast.info(text, { id: UNDO_STEP_TOAST_ID, kind: "undo", duration: DURATION_MS.info });
    }
    if (outcome.restored.length === 0) return;
    const s = useCanvasStore.getState();
    if (s.drag || s.resize || s.rotation || s.presentationFrameIndex !== null) return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    const byId = new Map(
      (useWorkspaceStore.getState().whiteboardObjects ?? [])
        .filter((o) => o.boardId === boardId)
        .map((o) => [o.id, o])
    );
    let box: Rect | null = null;
    const ids: string[] = [];
    for (const id of outcome.restored) {
      const o = byId.get(id);
      if (!o) continue;
      const r = normalizedRect(o);
      box = box ? rectUnion(box, r) : r;
      ids.push(id);
    }
    if (!box) return;
    const safe = readBoardSafeRect(viewport, size, isCompactBoardViewport());
    const next = panRectIntoView(s.camera, box, safe, { oversize: "keep" });
    if (next === s.camera) return;
    s.setCamera(next);
    s.setSelection(ids);
  }, []);
}
