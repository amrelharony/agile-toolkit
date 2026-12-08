"use client";

import { useMemo } from "react";
import {
  BringToFront,
  Copy,
  CopyPlus,
  Lock,
  LockOpen,
  SendToBack,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import type { CanvasObjectActions } from "./use-canvas-shortcuts";

export type SelectionActionId =
  | "duplicate"
  | "copy"
  | "bringToFront"
  | "sendToBack"
  | "toggleLock"
  | "delete";

/** One thing to do with the selection, as every surface shows it. */
export interface SelectionAction {
  id: SelectionActionId;
  label: string;
  icon: LucideIcon;
  /** Deletes something: set apart, in the danger colour. */
  destructive: boolean;
  /** The board's own handler, the one its shortcut runs. */
  run: () => void;
}

/** The long-press object menu's items, in order (Delete set apart last). */
export const OBJECT_MENU_ACTIONS: readonly SelectionActionId[] = [
  "duplicate",
  "copy",
  "bringToFront",
  "sendToBack",
  "toggleLock",
  "delete",
];

const noop = () => {};
/** Actions that do nothing: useSelectionActions' input before a board's edit API is up. */
export const NO_SELECTION_ACTIONS: CanvasObjectActions = {
  deleteSelected: noop,
  duplicate: noop,
  copy: noop,
  bringToFront: noop,
  sendToBack: noop,
  toggleLock: noop,
  undo: noop,
  redo: noop,
};

/**
 * The selection's actions, with their labels and icons, for every surface
 * that offers them: the long-press object menu, and a compact board's
 * selection bar and More sheet. Each one runs the board's own
 * handler (useCanvasShortcuts), so a menu item and its key can't drift.
 *
 * `allLocked`: everything selected is locked, so the lock action reads
 * "Unlock".
 */
export function useSelectionActions(
  actions: CanvasObjectActions,
  { allLocked }: { allLocked: boolean }
): Record<SelectionActionId, SelectionAction> {
  return useMemo(
    () => ({
      duplicate: {
        id: "duplicate",
        label: "Duplicate",
        icon: CopyPlus,
        destructive: false,
        run: actions.duplicate,
      },
      copy: { id: "copy", label: "Copy", icon: Copy, destructive: false, run: actions.copy },
      bringToFront: {
        id: "bringToFront",
        label: "Bring to front",
        icon: BringToFront,
        destructive: false,
        run: actions.bringToFront,
      },
      sendToBack: {
        id: "sendToBack",
        label: "Send to back",
        icon: SendToBack,
        destructive: false,
        run: actions.sendToBack,
      },
      toggleLock: {
        id: "toggleLock",
        label: allLocked ? "Unlock" : "Lock",
        icon: allLocked ? LockOpen : Lock,
        destructive: false,
        run: actions.toggleLock,
      },
      delete: {
        id: "delete",
        label: "Delete",
        icon: Trash2,
        destructive: true,
        run: actions.deleteSelected,
      },
    }),
    [actions, allLocked]
  );
}
