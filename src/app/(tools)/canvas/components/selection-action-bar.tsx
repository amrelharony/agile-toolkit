"use client";

import { useMemo, useRef } from "react";
import { Crop, Ellipsis, GitBranchPlus, Palette, Pencil, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { useDotVoting } from "@/lib/whiteboard/dot-vote-store";
import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import {
  ROVING_TOOLBAR_ATTR,
  keepBoardFocus,
  rovingToolbarKeyDown,
} from "@/lib/whiteboard/keyboard";
import { takesCrop } from "@/lib/whiteboard/image-crop";
import { useCanvasStore } from "../use-canvas-store";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { useOpenCanvasActions } from "../hooks/use-canvas-shortcuts";
import {
  NO_SELECTION_ACTIONS,
  selectionMenuOptions,
  useSelectionActions,
} from "../hooks/use-selection-actions";
import { useBottomBarFocus } from "../hooks/use-bottom-bar-focus";
import { useIsFacilitator } from "../hooks/use-board-session";
import { isInlineEditable } from "../hooks/use-contextual-shortcuts";
import { DOCK_SLOT_REM, dockWidthRem } from "../lib/thumb-dock-layout";
import { isUserLocked } from "../lib/locked-background";
import { SelectionStrip } from "./tool-strip";
import {
  BOTTOM_BAR,
  BOTTOM_BAR_WIDE,
  BarStack,
  DOCK_SLOT_CLASSES as S,
  ThumbDock,
} from "./thumb-dock";

/** One of the bar's slots. */
export type SelectionBarSlot = "style" | "edit" | "duplicate" | "addChild" | "more" | "delete";

/**
 * The bar's slots for a selection, in order: [Style] [Edit] [Duplicate]
 * [More], set apart [Delete]. A mind-map node has Add child where
 * Duplicate goes (Duplicate is in More); several objects have no Edit.
 */
export function selectionBarSlots(objects: readonly WhiteboardObject[]): SelectionBarSlot[] {
  if (objects.length !== 1) return ["style", "duplicate", "more", "delete"];
  const middle = objects[0].type === "mindMapNode" ? "addChild" : "duplicate";
  return ["style", "edit", middle, "more", "delete"];
}

/** Whether Edit can open `objects`' inline editor: one unlocked object with text. */
export function canEditSelection(objects: readonly WhiteboardObject[]): boolean {
  return objects.length === 1 && isInlineEditable(objects[0]) && !objects[0].locked;
}

/** What the Edit slot does to `objects`: opens the text, or a picture's crop, which it's named for. */
function editSlot(objects: readonly WhiteboardObject[]) {
  if (objects.length === 1 && objects[0].type === "image") {
    const on = takesCrop(objects[0]);
    return { label: "Crop", icon: Crop, on, title: on ? "Crop the picture" : "Unlock to crop" };
  }
  const on = canEditSelection(objects);
  return { label: "Edit", icon: Pencil, on, title: on ? "Edit text" : "Nothing to edit here" };
}

/**
 * The middle slot's width, rem: "Duplicate" and "Add child" are wider
 * than a 44 px slot at text-xs (about 52 px), so it is 60 px, its name,
 * pressed tint and focus ring all inside it.
 */
export const SELECTION_MIDDLE_REM = 3.75;
/** The gap set before Delete (ml-1), rem. */
const DELETE_GAP_REM = 0.25;

/**
 * The row width (rem) from which each slot that can go shows: Edit with
 * four slots, Duplicate or Add child with all five, its wider slot and
 * the gap before Delete counted. Several objects have no Edit, so their
 * Duplicate makes four slots (`middleNoEdit`).
 */
export const SELECTION_SHOW_FROM = {
  edit: dockWidthRem(4) + DELETE_GAP_REM,
  middle: dockWidthRem(5) - DOCK_SLOT_REM + SELECTION_MIDDLE_REM + DELETE_GAP_REM,
  middleNoEdit: dockWidthRem(4) - DOCK_SLOT_REM + SELECTION_MIDDLE_REM + DELETE_GAP_REM,
} as const;

/**
 * When each slot that can go shows: from the row's width (it is the
 * container, as for the dock), SELECTION_SHOW_FROM written out so the
 * content scan sees the classes. Duplicate or Add child goes first (at a
 * large text size), then Edit; both are a tap
 * away still (a double tap edits; More has Duplicate and Add child).
 * Style, More and Delete always show.
 */
export const SELECTION_SLOT_SHOW = {
  edit: "hidden @[12.25rem]:flex",
  middle: "hidden @[16.125rem]:flex",
  middleNoEdit: "hidden @[13.25rem]:flex",
} as const;

/** The selected objects, as the board holds them now. */
export function useSelectedObjects(): WhiteboardObject[] {
  const selection = useCanvasStore((s) => s.selection);
  const all = useWorkspaceStore((s) => s.whiteboardObjects);
  return useMemo(() => {
    if (selection.length === 0) return [];
    const byId = new Map((all ?? []).map((o) => [o.id, o]));
    return selection.map((id) => byId.get(id)).filter((o): o is WhiteboardObject => !!o);
  }, [selection, all]);
}

/**
 * Whether any selected object is still on the board. The selection can
 * hold ids whose objects went (an Undo of a Duplicate, a collaborator's
 * delete): those count for nothing, as useSelectedObjects drops them. A
 * yes or no, so a drag's moves don't render the row again.
 */
export function useHasSelectedObjects(): boolean {
  const selection = useCanvasStore((s) => s.selection);
  const ids = useMemo(() => new Set(selection), [selection]);
  return useWorkspaceStore(
    (s) => ids.size > 0 && (s.whiteboardObjects ?? []).some((o) => ids.has(o.id))
  );
}

/**
 * Whether a compact board's bottom row has the selection bar in place of
 * the thumb dock: something is selected with the Select tool, on a board
 * this person can edit (a commenter or a viewer gets no edit actions;
 * the status slot's Done still clears their selection). Not while they
 * place dots in a dot vote (hooks/use-dot-vote): that is a mode of its
 * own, whose status and Done are in the status slot over the dock. A
 * facilitator's slot has Reveal there, not Done, so theirs stays: they
 * run the board while the room votes, and place dots on it the same.
 */
export function useSelectionBarShown(): boolean {
  const edit = useOpenCanvasActions();
  const selected = useHasSelectedObjects();
  const select = useCanvasStore((s) => s.tool === "select");
  const voting = useDotVoting();
  const facilitating = useIsFacilitator();
  return edit !== null && selected && select && !(voting && !facilitating);
}

/**
 * The bar at the start of a compact board's bottom row for this person
 * now: the selection bar while an editor has something selected, else the
 * thumb dock (a commenter's Pan and Comment); a viewer has neither.
 */
export function BottomRowBar({
  role,
  amr = false,
}: {
  role: "editor" | "commenter" | "viewer";
  /** Amr is on the page: his head ends the dock. */
  amr?: boolean;
}) {
  const selecting = useSelectionBarShown();
  if (role === "viewer") return null;
  if (role === "editor" && selecting) return <SelectionActionBar />;
  return <ThumbDock commenter={role === "commenter"} amr={amr} />;
}

/**
 * A compact board's selection bar: in the thumb dock's place on the
 * bottom row (BoardBottomRow) while something is selected, as wide as the
 * dock is, and a roving toolbar of 44 px named slots as the dock
 * is. Style opens the selection's style peek (StyleSheet), More the rest
 * of what can be done to it (MoreSheet); Edit, Duplicate, Add child and
 * Delete run the board's own handlers, the ones their keys run. The status
 * slot over it says "N selected · Done".
 */
export function SelectionActionBar() {
  const edit = useOpenCanvasActions();
  const objects = useSelectedObjects();
  const sheet = useBoardChromeStore((s) => s.sheet);
  const openSheet = useBoardChromeStore((s) => s.openSheet);
  const closeSheet = useBoardChromeStore((s) => s.closeSheet);
  const ref = useRef<HTMLDivElement>(null);
  useBottomBarFocus(ref);
  const allLocked = objects.length > 0 && objects.every((o) => o.locked);
  const frameOptions = selectionMenuOptions(objects);
  const actions = useSelectionActions(edit ?? NO_SELECTION_ACTIONS, { allLocked, ...frameOptions });
  // Delete passes by what its user locked (lib/locked-background): with
  // only that selected it would do nothing, so it's off, and says why. A
  // live board's cards keep it, as it says where to change them.
  const board = useWorkspaceStore((s) => (allLocked ? s.whiteboardObjects : null));
  const nothingDeletes = useMemo(() => {
    if (!board) return false;
    const byId = new Map(board.map((o) => [o.id, o]));
    return objects.every((o) => isUserLocked(o, byId));
  }, [board, objects]);
  if (!edit || objects.length === 0) return null;

  const slots = selectionBarSlots(objects);
  const one = objects.length === 1 ? objects[0] : null;
  // With no Edit beside it (several objects), the middle slot fits sooner.
  const middleShow = slots.includes("edit")
    ? SELECTION_SLOT_SHOW.middle
    : SELECTION_SLOT_SHOW.middleNoEdit;
  const toggle = (id: "style" | "more") => (sheet === id ? closeSheet(id) : openSheet(id));

  const bar = (
    <div
      ref={ref}
      role="toolbar"
      aria-label="Selection"
      {...{ [ROVING_TOOLBAR_ATTR]: "" }}
      onKeyDown={(e) => {
        rovingToolbarKeyDown(e);
      }}
      data-testid="selection-action-bar"
      // Fits keep above it (board-safe-rect); the toasts go over it.
      data-board-chrome="bottom"
      data-canvas-export-ignore="true"
      className={cn(BOTTOM_BAR, BOTTOM_BAR_WIDE)}
    >
      {slots.map((slot) => {
        switch (slot) {
          case "style":
            return (
              <Slot
                key={slot}
                label="Style"
                icon={Palette}
                popup={{ open: sheet === "style" }}
                onClick={() => toggle("style")}
              />
            );
          case "edit": {
            const editing = editSlot(objects);
            return (
              <Slot
                key={slot}
                label={editing.label}
                icon={editing.icon}
                className={SELECTION_SLOT_SHOW.edit}
                disabled={!editing.on}
                title={editing.title}
                onClick={() => {
                  if (one) edit.editObject(one.id);
                }}
              />
            );
          }
          case "duplicate":
            return (
              <Slot
                key={slot}
                label={actions.duplicate.label}
                icon={actions.duplicate.icon}
                className={middleShow}
                wide
                onClick={actions.duplicate.run}
              />
            );
          case "addChild":
            return (
              <Slot
                key={slot}
                label="Add child"
                icon={GitBranchPlus}
                className={middleShow}
                wide
                disabled={!!one?.locked}
                onClick={() => {
                  if (one) edit.mindMapStructural(one.id, "child");
                }}
              />
            );
          case "more":
            return (
              <Slot
                key={slot}
                label="More"
                title="More actions"
                icon={Ellipsis}
                popup={{ open: sheet === "more" }}
                onClick={() => toggle("more")}
              />
            );
          case "delete":
            // A frame's Delete leaves what it holds, which its name says to
            // a screen reader and in its tooltip; the slot shows "Delete",
            // as "Delete frame" is wider than it.
            return (
              <Slot
                key={slot}
                label={
                  frameOptions.frames === 0
                    ? actions.delete.label
                    : `${actions.delete.label}, ${frameOptions.frames === 1 ? "its" : "their"} contents stay`
                }
                name="Delete"
                icon={actions.delete.icon}
                destructive
                disabled={nothingDeletes}
                title={nothingDeletes ? "Unlock to delete" : undefined}
                onClick={actions.delete.run}
              />
            );
        }
      })}
    </div>
  );
  return (
    <BarStack>
      <SelectionStrip objects={objects} />
      {bar}
    </BarStack>
  );
}

function Slot({
  label,
  name = label,
  icon: Icon,
  title,
  popup,
  className,
  wide = false,
  disabled = false,
  destructive = false,
  onClick,
}: {
  /** Its name: its aria-label, and shown under the icon unless `name` is given. */
  label: string;
  /** A shorter name to show under the icon, where `label` wouldn't fit. */
  name?: string;
  icon: LucideIcon;
  title?: string;
  /** It opens a sheet (Style, More), open now or not. */
  popup?: { open: boolean };
  className?: string;
  /** The middle slot: SELECTION_MIDDLE_REM wide, for its longer name. */
  wide?: boolean;
  disabled?: boolean;
  /** Delete: set apart, in the danger colour. */
  destructive?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-haspopup={popup ? "dialog" : undefined}
      aria-expanded={popup ? popup.open : undefined}
      title={title ?? label}
      disabled={disabled}
      data-selection-slot={name}
      // A slot that opens a sheet takes focus, for the sheet to give back.
      onMouseDown={popup ? undefined : keepBoardFocus}
      onClick={onClick}
      className={cn(
        className ?? "flex",
        S.slot,
        wide ? "w-[3.75rem]" : S.width,
        popup?.open ? S.on : S.off,
        destructive && "ml-1 text-danger hover:bg-danger/10 hover:text-danger",
        "disabled:opacity-40 disabled:hover:bg-transparent"
      )}
    >
      <Icon className="h-5 w-5" aria-hidden="true" />
      <span aria-hidden="true" className={S.name}>
        {name}
      </span>
    </button>
  );
}
