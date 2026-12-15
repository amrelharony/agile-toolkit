"use client";

import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { panRectIntoView } from "@/lib/whiteboard/canvas-transform";
import { isCompactBoardViewport } from "@/lib/layout/breakpoints";
import { useCanvasStore } from "../use-canvas-store";
import { readBoardSafeRect } from "../lib/board-safe-rect";
import { noteFits, noteName, sayBoardNote } from "../lib/board-note";
import { keptNote, keptWho } from "../lib/scoped-undo";
import { selectionBox } from "../lib/selection-box";
import type { UndoOutcome } from "../use-undo-stack";

/**
 * What an undo or a redo says: "Undone: moved 3 stickies"; "Undone · 1
 * kept: Sam changed it" when a teammate's later edit kept one of the
 * step's objects as it is; or "Nothing undone: Sam changed it" when it
 * kept every one. Where something was kept, whose change kept it is the
 * news, and the step's name gives way to it (the board shows what changed),
 * so the note fits its two lines on a 320 px phone: a long name is cut
 * short (lib/board-note's noteName), and two names that still don't fit
 * are "teammates". Nothing for a step that names nothing (a live card's
 * move, which its board lays out again).
 */
export function undoStepText(
  outcome: UndoOutcome,
  way: "undo" | "redo",
  nameOf: (id: string) => string | null
): string | null {
  const named = stepText(outcome, way, (id) => {
    const name = nameOf(id);
    return name ? noteName(name) : null;
  });
  return named === null || noteFits(named) ? named : stepText(outcome, way, () => null);
}

function stepText(
  outcome: UndoOutcome,
  way: "undo" | "redo",
  nameOf: (id: string) => string | null
): string | null {
  const { kept } = outcome;
  if (!outcome.changed && kept.length > 0) {
    const them = kept.length === 1 ? "it" : "them";
    const nothing = way === "undo" ? "Nothing undone" : "Nothing redone";
    return `${nothing}: ${keptWho(kept, nameOf)} changed ${them}`;
  }
  const note = keptNote(kept, nameOf);
  const named = outcome.label !== "the last change";
  if (!named && !note) return null;
  const done = way === "undo" ? "Undone" : "Redone";
  return note ? `${done} · ${note}` : `${done}: ${outcome.label}`;
}

/**
 * After Cmd+Z (the pill, a toast's Undo) or Cmd+Shift+Z: the board note
 * that names the step (lib/board-note: a newer undo's takes its place),
 * and what it put back brought into view and selected when it is
 * off-screen (a pan only, never a zoom, clear of the chrome:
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
    // Said on the board, in its status slot, as the board changes: not a
    // toast, which /canvas (a quiet route) would hold for the next page.
    if (text) sayBoardNote(text);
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
    const restored = outcome.restored.flatMap((id): WhiteboardObject[] => {
      const o = byId.get(id);
      return o ? [o] : [];
    });
    // Where they are: a connector by the ends it joins (it is stored at
    // 0,0 with no size), as Zoom to selection finds it.
    const box = selectionBox(restored, byId);
    if (!box) return;
    const ids = restored.map((o) => o.id);
    const safe = readBoardSafeRect(viewport, size, isCompactBoardViewport());
    const next = panRectIntoView(s.camera, box, safe, { oversize: "keep" });
    if (next === s.camera) return;
    s.setCamera(next);
    s.setSelection(ids);
  }, []);
}
