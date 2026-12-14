"use client";

import { useMemo } from "react";
import {
  ArrowDown,
  ArrowUp,
  BringToFront,
  ClipboardPaste,
  Copy,
  CopyPlus,
  ExternalLink,
  Group,
  Layers,
  Lock,
  LockOpen,
  Paintbrush,
  PaintBucket,
  Scissors,
  Send,
  SendToBack,
  Trash2,
  Ungroup,
  ZoomIn,
  type LucideIcon,
} from "lucide-react";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { ariaKeyShortcuts, shortcutLabel } from "@/lib/whiteboard/keyboard";
import type { Vec2 } from "@/lib/geometry/bbox";
import { objectLink } from "../lib/object-link";
import { isSendable } from "../lib/canvas-handoffs";
import type { CanvasObjectActions } from "./use-canvas-shortcuts";

export type SelectionActionId =
  | "openLink"
  | "cut"
  | "copy"
  | "paste"
  | "duplicate"
  | "copyStyle"
  | "pasteStyle"
  | "group"
  | "ungroup"
  | "forwardOne"
  | "backOne"
  | "bringToFront"
  | "sendToBack"
  | "toggleLock"
  | "zoomToSelection"
  | "sendTo"
  | "delete";

/** One thing to do with the selection, as every surface shows it. */
export interface SelectionAction {
  id: SelectionActionId;
  label: string;
  icon: LucideIcon;
  /** Deletes something: set apart, in the danger colour. */
  destructive: boolean;
  /** The board's own handler, the one its shortcut runs (a no-op without one). */
  run: () => void;
  /** Whether the board gave a handler for it: a surface leaves out one it didn't. */
  available: boolean;
  /** Its key, as the menu prints it ("Ctrl+D", "⌘D"); none for one without. */
  shortcut?: string;
  /** The same key as aria-keyshortcuts names it ("Control+D"), for a screen reader. */
  ariaKeys?: string;
}

/**
 * The object menu's rows by group, a separator between groups, for every
 * surface that lists them: the right-click and long-press menu, and the
 * property bar's ⋯. `submenu` puts a group's rows under one row of its
 * own (Arrange ▸).
 */
export interface ObjectMenuGroup {
  id: string;
  ids: readonly SelectionActionId[];
  submenu?: { label: string; icon: LucideIcon };
}

/** What about the selection decides which rows the menu has. */
export interface ObjectMenuFacts {
  /** A viewer or a commenter: only what changes nothing. */
  readOnly: boolean;
  /** Everything selected is locked: no Cut, Paste style or Delete, and Lock reads Unlock. */
  allLocked: boolean;
  /** Two or more selected, not all one group already. */
  canGroup: boolean;
  /** Something selected is in a group. */
  canUngroup: boolean;
  /** One object with a web link (a link card, an embed). */
  hasLink: boolean;
  /** A sticky or a card selected, which Send to… takes; locked ones too. */
  canSend?: boolean;
}

/** The menu's facts for `selected`, the selected objects. */
export function objectMenuFacts(
  selected: readonly WhiteboardObject[],
  readOnly: boolean
): ObjectMenuFacts {
  const groups = new Set(selected.map((o) => o.groupId ?? null));
  return {
    readOnly,
    allLocked: selected.length > 0 && selected.every((o) => o.locked),
    canGroup: selected.length > 1 && (groups.size > 1 || groups.has(null)),
    canUngroup: selected.some((o) => !!o.groupId),
    hasLink: selected.length === 1 && objectLink(selected[0]) !== null,
    canSend: !readOnly && selected.some(isSendable),
  };
}

const ARRANGE = { label: "Arrange", icon: Layers };

/**
 * The menu's rows for a selection: Open link first when there's one, the
 * clipboard, style, grouping with Arrange ▸ and Lock, Zoom to selection,
 * Send to… for stickies and cards, and Delete set apart last. A viewer or
 * a commenter gets what changes nothing: Open link, Copy and Zoom to
 * selection. A selection that's all locked keeps what a lock doesn't stop
 * (Copy, Duplicate, Copy style, Arrange, Unlock, Send to…), as the board
 * would skip it for the rest.
 */
export function objectMenuGroups(f: ObjectMenuFacts): ObjectMenuGroup[] {
  const link: ObjectMenuGroup[] = f.hasLink ? [{ id: "link", ids: ["openLink"] }] : [];
  if (f.readOnly) {
    return [...link, { id: "clipboard", ids: ["copy"] }, { id: "view", ids: ["zoomToSelection"] }];
  }
  const grouping: SelectionActionId[] = [];
  if (f.canGroup) grouping.push("group");
  if (f.canUngroup) grouping.push("ungroup");
  return [
    ...link,
    {
      id: "clipboard",
      ids: f.allLocked ? ["copy", "paste", "duplicate"] : ["cut", "copy", "paste", "duplicate"],
    },
    { id: "style", ids: f.allLocked ? ["copyStyle"] : ["copyStyle", "pasteStyle"] },
    ...(grouping.length > 0 ? [{ id: "group", ids: grouping }] : []),
    {
      id: "arrange",
      ids: ["forwardOne", "backOne", "bringToFront", "sendToBack"],
      submenu: ARRANGE,
    },
    { id: "lock", ids: ["toggleLock", "zoomToSelection"] },
    ...(f.canSend ? [{ id: "send", ids: ["sendTo"] as SelectionActionId[] }] : []),
    ...(f.allLocked ? [] : [{ id: "delete", ids: ["delete"] as SelectionActionId[] }]),
  ];
}

/** `groups` with only the rows `items` has a handler for; a group left empty goes. */
export function availableGroups(
  groups: readonly ObjectMenuGroup[],
  items: Record<SelectionActionId, SelectionAction>
): ObjectMenuGroup[] {
  return groups
    .map((g) => ({ ...g, ids: g.ids.filter((id) => items[id].available) }))
    .filter((g) => g.ids.length > 0);
}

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
 * The selection's actions, with their labels, icons and keys, for every
 * surface that offers them: the object menu (right-click, long-press),
 * the property bar's ⋯, and a compact board's selection bar and More
 * sheet. Each one runs the board's own handler (useCanvasShortcuts), so a
 * menu item and its key can't drift.
 *
 * `allLocked`: everything selected is locked, so the lock action reads
 * "Unlock". `pasteAt`: where a right-click was, so Paste reads "Paste
 * here" and lands there.
 */
export function useSelectionActions(
  actions: CanvasObjectActions,
  { allLocked, pasteAt }: { allLocked: boolean; pasteAt?: Vec2 | null }
): Record<SelectionActionId, SelectionAction> {
  return useMemo(() => {
    const make = (
      id: SelectionActionId,
      label: string,
      icon: LucideIcon,
      handler: (() => void) | undefined,
      key?: string,
      destructive = false
    ): SelectionAction => ({
      id,
      label,
      icon,
      destructive,
      run: handler ?? noop,
      available: !!handler,
      ...(key ? { shortcut: shortcutLabel(key), ariaKeys: ariaKeyShortcuts(key) } : {}),
    });
    const paste = actions.paste;
    return {
      openLink: make("openLink", "Open link", ExternalLink, actions.openLink),
      cut: make("cut", "Cut", Scissors, actions.cut, "Mod+x"),
      copy: make("copy", "Copy", Copy, actions.copy, "Mod+c"),
      paste: make(
        "paste",
        pasteAt ? "Paste here" : "Paste",
        ClipboardPaste,
        paste && (pasteAt ? () => paste(pasteAt) : () => paste()),
        "Mod+v"
      ),
      duplicate: make("duplicate", "Duplicate", CopyPlus, actions.duplicate, "Mod+d"),
      copyStyle: make("copyStyle", "Copy style", Paintbrush, actions.copyStyle, "Mod+Alt+c"),
      pasteStyle: make("pasteStyle", "Paste style", PaintBucket, actions.pasteStyle, "Mod+Alt+v"),
      group: make("group", "Group", Group, actions.group, "Mod+g"),
      ungroup: make("ungroup", "Ungroup", Ungroup, actions.ungroup, "Mod+Shift+g"),
      forwardOne: make("forwardOne", "Bring forward", ArrowUp, actions.forwardOne),
      backOne: make("backOne", "Send backward", ArrowDown, actions.backOne),
      bringToFront: make(
        "bringToFront",
        "Bring to front",
        BringToFront,
        actions.bringToFront,
        "Mod+]"
      ),
      sendToBack: make("sendToBack", "Send to back", SendToBack, actions.sendToBack, "Mod+["),
      toggleLock: make(
        "toggleLock",
        allLocked ? "Unlock" : "Lock",
        allLocked ? LockOpen : Lock,
        actions.toggleLock,
        "Mod+l"
      ),
      zoomToSelection: make(
        "zoomToSelection",
        "Zoom to selection",
        ZoomIn,
        actions.zoomToSelection,
        "Shift+2"
      ),
      sendTo: make("sendTo", "Send to…", Send, actions.sendTo),
      delete: make("delete", "Delete", Trash2, actions.deleteSelected, "Delete", true),
    };
  }, [actions, allLocked, pasteAt]);
}
