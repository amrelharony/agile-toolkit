"use client";

import { useCallback, type RefObject } from "react";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { selectToolStyles, useCanvasStore, type CanvasTool } from "../use-canvas-store";
import { resetToolAfterUse } from "../lib/tool-catalog";
import { canvasAuthor } from "../lib/canvas-author";
import { makeForTool } from "../lib/create-object";
import { withKanbanColumn } from "../lib/kanban-columns";
import { settledNew } from "../lib/kanban-layout";
import { placedNew } from "../lib/frame-membership";
import type { UndoToken } from "../use-undo-stack";
import { useBoardChromeStore } from "./use-board-chrome-store";

/**
 * Click-to-create factory: spawns a tool-appropriate object at the
 * given world point with default size, centred on the click.
 *
 * Used for tools that don't support drag-to-create (kanban, timer,
 * voting — composite widgets whose proportions only make sense at
 * known sizes), and as the single-click branch for tools that DO
 * support drag (when the user clicks without dragging).
 *
 * After creating, the tool reverts to `select` so the user doesn't
 * keep spawning duplicates. Text-bearing objects (sticky / text /
 * card) auto-enter inline edit mode so users can type immediately
 * — without this, users complained "I can't type in stickies"
 * because they assumed creating one gave focus to it.
 *
 * `kind` creates that object instead of the current tool's, leaving the
 * tool as it is (the board menu's "Add sticky here" / "Add text here").
 *
 * The object comes from lib/create-object, in the tool's remembered
 * style (a sticky in the colour last picked) and stamped with its maker.
 * A card made in a plain kanban's column is in that column (its status
 * and frameId), as one dropped there would be (lib/kanban-columns); else
 * what is made in a frame is in it, a sticky in the frame's sticky colour
 * (lib/frame-membership).
 *
 * `topZRef.current` is read directly so this stays O(1) — previously
 * a full `nextZAbove(objects)` scan ran on every click, which got
 * hot when stamping rows of widgets quickly.
 */
export function useAddObjectAt(params: {
  boardId: string;
  tool: CanvasTool;
  topZRef: RefObject<number>;
  pickedDiagramShape: string;
  upsert: (obj: WhiteboardObject) => void;
  setTool: (t: CanvasTool) => void;
  setSelection: (ids: string[]) => void;
  setEditingObjectId: (id: string | null) => void;
  /** Snapshots the board slice for undo — see the call below. */
  pushSnapshot: () => UndoToken | null | void;
  logActivity: (kind: string, summary: string) => void;
  /**
   * A sticky or text box made here opens for its text: it's fresh
   * (hooks/use-fresh-edits), with `token` the step that made it.
   */
  markFresh?: (id: string, token: UndoToken | null) => void;
  /** An object was just placed, selected: what's typed next goes into it (useTypeAfterPlacing). */
  markPlaced?: (id: string) => void;
}) {
  const {
    boardId,
    tool,
    topZRef,
    pickedDiagramShape,
    upsert,
    setTool,
    setSelection,
    setEditingObjectId,
    pushSnapshot,
    logActivity,
    markFresh,
    markPlaced,
  } = params;

  return useCallback(
    (worldX: number, worldY: number, kind?: CanvasTool) => {
      const make = kind ?? tool;
      // The one creation path (lib/create-object): this board, the next z,
      // its maker, and the tool's style as last picked.
      const made = makeForTool(
        { boardId, z: (topZRef.current ?? 0) + 1, author: canvasAuthor() },
        make,
        { x: worldX, y: worldY },
        selectToolStyles(useCanvasStore.getState()),
        { diagramKind: pickedDiagramShape }
      );
      const board = (useWorkspaceStore.getState().whiteboardObjects ?? []).filter(
        (o) => o.boardId === boardId
      );
      // A card in the kanban column it's made in, else anything in the
      // frame there, a sticky in its colour (lib/frame-membership).
      const obj = made
        ? placedNew(made.type === "card" ? withKanbanColumn(made, board) : made, board)
        : null;
      if (obj) {
        // Snapshot the PRE-creation slice, like every sibling mutation
        // hook does. `undo()` restores the whole board slice, so a
        // click-created widget with no snapshot of its own meant Cmd+Z
        // rolled the board back past the previous edit as well.
        const token = pushSnapshot();
        // A card made in a kanban's column joins its stack (lib/kanban-layout).
        for (const o of settledNew(obj, board)) upsert(o);
        logActivity("added", `Created ${obj.type}`);
        if (obj.type === "sticky" || obj.type === "text") {
          markFresh?.(obj.id, typeof token === "number" ? token : null);
        }
        // Revert to select so we don't keep spawning more.
        const oneShot = kind !== undefined || resetToolAfterUse(setTool, { tool });
        // Auto-enter edit mode for text-bearing objects so the user
        // can type immediately after creation (Miro/Figma convention). A
        // table opens in its first cell.
        if (
          obj.type === "table" ||
          obj.type === "sticky" ||
          obj.type === "text" ||
          obj.type === "card" ||
          obj.type === "mindMapNode"
        ) {
          setSelection([obj.id]);
          setEditingObjectId(obj.id);
        } else if (oneShot) {
          // Selected as a drawn shape is, its bar and handles to hand. A
          // kept tool leaves what it made unselected.
          setSelection([obj.id]);
          markPlaced?.(obj.id);
          // It asks what kind of vote it is (objects/voting-object).
          if (obj.type === "voting") useBoardChromeStore.getState().setVoteSetupId(obj.id);
        }
      }
    },
    // `topZRef` is identity-stable; reading `.current` doesn't need it
    // in deps but include it so react-hooks/exhaustive-deps doesn't
    // grumble about the destructured-ref access.
    [
      boardId,
      tool,
      upsert,
      setTool,
      setSelection,
      setEditingObjectId,
      pushSnapshot,
      logActivity,
      markFresh,
      markPlaced,
      topZRef,
      pickedDiagramShape,
    ]
  );
}
