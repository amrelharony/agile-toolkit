"use client";

import { useMemo } from "react";
import {
  ArrowDown,
  ArrowUp,
  BringToFront,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Crop,
  Download,
  ExternalLink,
  FileCode,
  FileImage,
  FileText,
  Grid2x2Check,
  Group,
  Layers,
  Lock,
  LockOpen,
  MessageCircle,
  Move,
  Paintbrush,
  PaintBucket,
  Pin,
  Scissors,
  Send,
  SendToBack,
  Smile,
  SquareDashedMousePointer,
  StickyNote,
  Trash2,
  Ungroup,
  Vote,
  ZoomIn,
  type LucideIcon,
} from "lucide-react";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { ariaKeyShortcuts, shortcutLabel } from "@/lib/whiteboard/keyboard";
import type { Vec2 } from "@/lib/geometry/bbox";
import { takesPin } from "@/lib/whiteboard/comment-pin";
import { takesCrop } from "@/lib/whiteboard/image-crop";
import { preloadImageExport } from "@/lib/whiteboard/export";
import { STAMPS, hasStamp, takesStamps, type StampEmoji } from "@/lib/whiteboard/stamps";
import { canvasAuthorInPublic } from "../lib/canvas-author";
import { objectLink } from "../lib/object-link";
import { isSendable } from "../lib/canvas-handoffs";
import { isHoldingFrame } from "../lib/frame-membership";
import { STICKY_COLORS, colorName } from "../components/property-sections/shared";
import { useBoardChromeStore } from "./use-board-chrome-store";
import type { CanvasObjectActions } from "./use-canvas-shortcuts";

/**
 * New sticky colour's choices for a frame: the sticky tool's own colour
 * (null), then the six pastels, each an action of its own.
 */
export const FRAME_STICKY_CHOICES = [
  { id: "stickyColorTool", color: null },
  ...STICKY_COLORS.map((color) => ({
    id: `stickyColor${colorName(color)}` as FrameStickyChoiceId,
    color,
  })),
] as const satisfies readonly { id: FrameStickyChoiceId; color: string | null }[];

export type FrameStickyChoiceId =
  | "stickyColorTool"
  | "stickyColorYellow"
  | "stickyColorCoral"
  | "stickyColorLime"
  | "stickyColorAqua"
  | "stickyColorPink"
  | "stickyColorLavender";

/** A stamp put on the selection, or taken off (lib/whiteboard/stamps). */
export type StampActionId = `stamp:${StampEmoji}`;

/** The six stamps' actions, in order. */
export const STAMP_ACTIONS: readonly StampActionId[] = STAMPS.map(
  (s): StampActionId => `stamp:${s.emoji}`
);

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
  | "comment"
  | "crop"
  | "exportPng"
  | "exportPdf"
  | "exportSvg"
  | "pinTimer"
  | "dotVote"
  | "moveFrameAlone"
  | "tidyContents"
  | "selectContents"
  | FrameStickyChoiceId
  | StampActionId
  | "delete"
  | "deleteWithContents";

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
  /** A colour choice's colour, shown as a swatch in place of the icon. */
  swatch?: string;
  /** A stamp's emoji, shown in place of the icon and the label. */
  glyph?: string;
  /** One of a set of choices: whether it's the one now (a menu's radio row). */
  checked?: boolean;
  /** Something it turns on and off: whether it's on now (a menu's checkbox row). */
  pressed?: boolean;
}

/**
 * The object menu's rows by group, a separator between groups, for every
 * surface that lists them: the right-click and long-press menu, and the
 * property bar's ⋯. `submenu` puts a group's rows under one row of its
 * own (Arrange ▸); `inline` lays them side by side in one row, and names it.
 */
export interface ObjectMenuGroup {
  id: string;
  ids: readonly SelectionActionId[];
  /** `onOpen` runs each time the submenu opens. */
  submenu?: { label: string; icon: LucideIcon; onOpen?: () => void };
  inline?: string;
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
  /** Only frames that hold things selected: their rows (Tidy contents and the rest). */
  frames?: boolean;
  /** One thing a comment can be pinned to: Comment, for an editor or a commenter. */
  comment?: boolean;
  /** One timer selected: Pin to header (the board's session timer), for a facilitator. */
  timer?: boolean;
  /**
   * Two stickies or more selected, or only frames: Dot vote… on them (the
   * board offers it to its facilitators only).
   */
  dotVote?: boolean;
  /** Something a stamp goes on: the row of six, for an editor. */
  stamps?: boolean;
  /** One unlocked picture: Crop, for an editor. */
  crop?: boolean;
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
    frames: selected.length > 0 && selected.every(isHoldingFrame),
    comment: selected.length === 1 && takesPin(selected[0]),
    timer: selected.length === 1 && selected[0].type === "timer",
    dotVote:
      selected.filter((o) => o.type === "sticky").length >= 2 ||
      (selected.length > 0 && selected.every(isHoldingFrame)),
    stamps: !readOnly && selected.some(takesStamps),
    crop: !readOnly && selected.length === 1 && takesCrop(selected[0]),
  };
}

const ARRANGE = { label: "Arrange", icon: Layers };
// Export ▸ starts fetching the image library as it opens, so a picture
// format's click doesn't wait for the download.
const EXPORT = { label: "Export", icon: Download, onOpen: () => preloadImageExport() };
const STICKY_COLOUR = { label: "New sticky colour", icon: StickyNote };

/**
 * The menu's rows for a selection: Open link first when there's one, the
 * stamps in one row, the clipboard, Comment (on one object), style, grouping with Arrange ▸ and Lock, Zoom to selection,
 * Export ▸ (the selection as a picture or a PDF), Send to… for stickies and cards, and Delete set apart last. A viewer or
 * a commenter gets what changes nothing: Open link, Copy and Zoom to
 * selection, and a commenter Comment. A selection that's all locked keeps what a lock doesn't stop
 * (Copy, Duplicate, Copy style, Arrange, Unlock, Send to…), as the board
 * would skip it for the rest. Frames get their own rows (Move frame alone,
 * Tidy contents, Select contents, New sticky colour ▸), and Delete with
 * contents beside Delete, which leaves what they hold. One timer gets Pin
 * to header (the board's session timer), which the board offers only its
 * facilitators, a viewer co-facilitator too: a lock doesn't stop it, and
 * it changes nothing on the board. Two stickies or more, or frames, get
 * Dot vote… the same way. One picture gets Crop.
 */
export function objectMenuGroups(f: ObjectMenuFacts): ObjectMenuGroup[] {
  const link: ObjectMenuGroup[] = f.hasLink ? [{ id: "link", ids: ["openLink"] }] : [];
  const timer: ObjectMenuGroup[] = f.timer ? [{ id: "timer", ids: ["pinTimer"] }] : [];
  const comment: ObjectMenuGroup[] = f.comment ? [{ id: "comment", ids: ["comment"] }] : [];
  const saveAs: ObjectMenuGroup = {
    id: "export",
    ids: ["exportPng", "exportPdf", "exportSvg"],
    submenu: EXPORT,
  };
  const vote: ObjectMenuGroup[] = f.dotVote ? [{ id: "vote", ids: ["dotVote"] }] : [];
  if (f.readOnly) {
    return [
      ...link,
      { id: "clipboard", ids: ["copy"] },
      ...comment,
      { id: "view", ids: ["zoomToSelection"] },
      saveAs,
      ...timer,
      ...vote,
    ];
  }
  const grouping: SelectionActionId[] = [];
  if (f.canGroup) grouping.push("group");
  if (f.canUngroup) grouping.push("ungroup");
  return [
    ...link,
    ...(f.stamps ? [{ id: "stamps", ids: STAMP_ACTIONS, inline: "Stamp" }] : []),
    {
      id: "clipboard",
      ids: f.allLocked ? ["copy", "paste", "duplicate"] : ["cut", "copy", "paste", "duplicate"],
    },
    ...(f.crop ? [{ id: "crop", ids: ["crop"] as SelectionActionId[] }] : []),
    ...comment,
    { id: "style", ids: f.allLocked ? ["copyStyle"] : ["copyStyle", "pasteStyle"] },
    ...(grouping.length > 0 ? [{ id: "group", ids: grouping }] : []),
    {
      id: "arrange",
      ids: ["forwardOne", "backOne", "bringToFront", "sendToBack"],
      submenu: ARRANGE,
    },
    { id: "lock", ids: ["toggleLock", "zoomToSelection"] },
    ...timer,
    ...vote,
    ...(f.frames
      ? [
          {
            id: "frame",
            ids: ["moveFrameAlone", "tidyContents", "selectContents"] as SelectionActionId[],
          },
          // A lock keeps a frame's colour, as it keeps its style.
          ...(f.allLocked
            ? []
            : [
                {
                  id: "frameStickyColor",
                  ids: FRAME_STICKY_CHOICES.map((c) => c.id),
                  submenu: STICKY_COLOUR,
                },
              ]),
        ]
      : []),
    saveAs,
    ...(f.canSend ? [{ id: "send", ids: ["sendTo"] as SelectionActionId[] }] : []),
    ...(f.allLocked
      ? []
      : [
          {
            id: "delete",
            ids: (f.frames ? ["delete", "deleteWithContents"] : ["delete"]) as SelectionActionId[],
          },
        ]),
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
  {
    allLocked,
    pasteAt,
    frames = 0,
    stickyColor,
    frameId,
    stamped = "",
  }: {
    allLocked: boolean;
    pasteAt?: Vec2 | null;
    /** How many frames are selected (only frames): Delete reads "Delete frame". */
    frames?: number;
    /** The selected frames' sticky colour ("" or none: the tool's), for New sticky colour's tick. */
    stickyColor?: string | null;
    /** The one frame selected, alone: Move frame alone's, on for it or not. */
    frameId?: string;
    /** The stamps this person has on all of it, one after another. */
    stamped?: string;
  }
): Record<SelectionActionId, SelectionAction> {
  const aloneId = useBoardChromeStore((s) => s.frameAloneId);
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
    const setColor = actions.setFrameStickyColor;
    const current = stickyColor === undefined ? undefined : stickyColor || null;
    const choices = Object.fromEntries(
      FRAME_STICKY_CHOICES.map(({ id, color }) => [
        id,
        {
          ...make(
            id,
            color ? colorName(color) : "Sticky tool's colour",
            StickyNote,
            setColor && (() => setColor(color))
          ),
          ...(color ? { swatch: color } : {}),
          ...(current === undefined ? {} : { checked: current === color }),
        },
      ])
    ) as Record<FrameStickyChoiceId, SelectionAction>;
    const stamp = actions.stamp;
    const stamps = Object.fromEntries(
      STAMPS.map(({ emoji, name }) => [
        `stamp:${emoji}`,
        {
          ...make(`stamp:${emoji}`, `Stamp ${name}`, Smile, stamp && (() => stamp(emoji))),
          glyph: emoji,
          pressed: stamped.includes(emoji),
        },
      ])
    ) as Record<StampActionId, SelectionAction>;
    return {
      ...stamps,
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
      comment: make("comment", "Comment", MessageCircle, actions.comment),
      crop: make("crop", "Crop", Crop, actions.crop, "Enter"),
      exportPng: make(
        "exportPng",
        "PNG image",
        FileImage,
        actions.exportAs && (() => actions.exportAs?.("png"))
      ),
      exportPdf: make(
        "exportPdf",
        "PDF document",
        FileText,
        actions.exportAs && (() => actions.exportAs?.("pdf"))
      ),
      exportSvg: make(
        "exportSvg",
        "SVG vector",
        FileCode,
        actions.exportAs && (() => actions.exportAs?.("svg"))
      ),
      pinTimer: make("pinTimer", "Pin to header", Pin, actions.pinTimer),
      dotVote: make("dotVote", "Dot vote…", Vote, actions.dotVote),
      // Alt-drag's, for a finger or a menu: the frame's next move leaves
      // what it holds. On and off; a locked frame doesn't move.
      moveFrameAlone: {
        ...make(
          "moveFrameAlone",
          "Move frame alone",
          Move,
          frameId !== undefined && !allLocked ? actions.toggleFrameAlone : undefined
        ),
        pressed: frameId !== undefined && aloneId === frameId,
      },
      tidyContents: make("tidyContents", "Tidy contents", Grid2x2Check, actions.tidyContents),
      selectContents: make(
        "selectContents",
        "Select contents",
        SquareDashedMousePointer,
        actions.selectContents
      ),
      ...choices,
      // A frame's Delete leaves what it holds; Delete with contents takes it too.
      delete: make(
        "delete",
        frames === 1 ? "Delete frame" : frames > 1 ? "Delete frames" : "Delete",
        Trash2,
        actions.deleteSelected,
        "Delete",
        true
      ),
      deleteWithContents: make(
        "deleteWithContents",
        "Delete with contents",
        Trash2,
        actions.deleteWithContents,
        undefined,
        true
      ),
    };
  }, [actions, allLocked, pasteAt, frames, stickyColor, frameId, aloneId, stamped]);
}

/**
 * useSelectionActions' options for `selected`: the stamps this person has
 * on all of it (left out with none), how many frames (only frames, else
 * none), the colour their new stickies take, when they share one ("" for
 * the tool's), else undefined, and the frame's id when it's one.
 */
export function selectionMenuOptions(selected: readonly WhiteboardObject[]): {
  frames: number;
  stickyColor?: string | null;
  frameId?: string;
  stamped?: string;
} {
  const stamped = stampedByMe(selected);
  return { ...frameOptions(selected), ...(stamped ? { stamped } : {}) };
}

/** The stamps this person has on everything in `selected` that takes one, one after another. */
function stampedByMe(selected: readonly WhiteboardObject[]): string {
  const me = canvasAuthorInPublic()?.id;
  const on = selected.filter(takesStamps);
  if (!me || on.length === 0) return "";
  return STAMPS.filter((s) => on.every((o) => hasStamp(o, me, s.emoji)))
    .map((s) => s.emoji)
    .join("");
}

function frameOptions(selected: readonly WhiteboardObject[]): {
  frames: number;
  stickyColor?: string | null;
  frameId?: string;
} {
  if (selected.length === 0 || !selected.every(isHoldingFrame)) return { frames: 0 };
  const colors = new Set(selected.map((o) => (o.type === "frame" ? (o.stickyColor ?? "") : "")));
  return {
    frames: selected.length,
    ...(colors.size === 1 ? { stickyColor: Array.from(colors)[0] } : {}),
    ...(selected.length === 1 ? { frameId: selected[0].id } : {}),
  };
}
