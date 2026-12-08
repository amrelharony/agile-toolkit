"use client";

import type { RefObject } from "react";
import {
  ClipboardPaste,
  Maximize2,
  MessageCircle,
  MessageSquareText,
  SquareDashedMousePointer,
  StickyNote,
  Type,
  type LucideIcon,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { REACTION_EMOJI } from "../hooks/use-cursor-chat-and-reactions";
import { BOARD_Z } from "../lib/layers";

/** Who is on the board: what its long-press menu offers follows from it. */
export type BoardRole = "editor" | "commenter" | "viewer";

/** One row of the board menu (the reactions are one row of six). */
export type BoardMenuItemId =
  | "paste"
  | "addSticky"
  | "addText"
  | "comment"
  | "say"
  | "react"
  | "selectAll"
  | "selectMore"
  | "fit";

/** What each row runs: the board's own handlers (WhiteboardCanvas). */
export interface BoardMenuActions {
  paste: () => void;
  addSticky: () => void;
  addText: () => void;
  comment: () => void;
  say: () => void;
  react: (emoji: string) => void;
  selectAll: () => void;
  fit: () => void;
}

/**
 * The rows for a role, in groups (a separator between each). An editor
 * gets the lot; a commenter can only view and comment, a viewer only
 * view, so their menus keep just those rows.
 */
export function boardMenuItems(role: BoardRole): BoardMenuItemId[][] {
  if (role === "viewer") return [["fit"]];
  if (role === "commenter") return [["comment"], ["fit"]];
  return [
    ["paste", "addSticky", "addText"],
    ["comment", "say", "react"],
    ["selectAll", "selectMore"],
    ["fit"],
  ];
}

/** What a screen reader calls each quick reaction (REACTION_EMOJI order). */
export const REACTION_NAMES = ["thumbs up", "heart", "laughing", "party", "thinking", "eyes"];

/**
 * Where the menu may not go: the board's chrome along its edges (the
 * toolbar above, the tool rail on the left, the zoom controls below), so
 * Radix keeps it clear of them as it slides the menu on screen. Fixed
 * sizes for now; the board's measured safe area replaces them later.
 */
export const BOARD_MENU_COLLISION_PADDING = { top: 64, right: 8, bottom: 72, left: 64 };

/** Height of a 44 px row, with the menu's padding and a separator's share. */
const ROW_H = 44;
const MENU_GAP = 12 + 8;

/**
 * Which side of the finger the menu opens on: above it, so the hand
 * doesn't hide it, whenever the whole menu fits above or below (Radix
 * flips it). On a short screen it fits neither way, so it opens beside
 * the finger and Radix slides it up or down (as objectMenuSide does).
 */
export function boardMenuSide(
  role: BoardRole,
  clientY: number,
  viewportHeight: number
): "top" | "right" {
  const groups = boardMenuItems(role);
  const rows = groups.reduce((n, g) => n + g.length, 0);
  const height = rows * ROW_H + (groups.length - 1) * 9 + 8;
  const room = Math.max(clientY, viewportHeight - clientY) - MENU_GAP;
  return room >= height ? "top" : "right";
}

const ITEM = "pointer-coarse:min-h-11";

const ROWS: Record<
  Exclude<BoardMenuItemId, "react" | "selectMore">,
  { label: string; icon: LucideIcon; run: (a: BoardMenuActions) => void }
> = {
  paste: { label: "Paste", icon: ClipboardPaste, run: (a) => a.paste() },
  addSticky: { label: "Add sticky here", icon: StickyNote, run: (a) => a.addSticky() },
  addText: { label: "Add text here", icon: Type, run: (a) => a.addText() },
  comment: { label: "Comment here", icon: MessageCircle, run: (a) => a.comment() },
  say: { label: "Say something", icon: MessageSquareText, run: (a) => a.say() },
  selectAll: { label: "Select all", icon: SquareDashedMousePointer, run: (a) => a.selectAll() },
  fit: { label: "Fit", icon: Maximize2, run: (a) => a.fit() },
};

interface BoardContextMenuProps {
  /** Where the finger was held, in board viewport px; null while closed. */
  at: { x: number; y: number; side: "top" | "right" } | null;
  onClose: () => void;
  role: BoardRole;
  actions: BoardMenuActions;
  /** Select more is on (use-board-chrome-store). */
  selectMore: boolean;
  onSelectMoreChange: (on: boolean) => void;
  /** The board viewport: the menu stays inside it and focus returns to it. */
  viewportRef: RefObject<HTMLDivElement | null>;
}

/**
 * The long-press menu for bare board on touch screens: a finger held on
 * the board (the pointer machine's touch press) opens it where it was
 * held, as the object menu opens for a selection. Its rows reach what a
 * mouse user does by right-click, shortcut or toolbar: paste, add a
 * sticky or text there, comment, cursor chat and reactions, select all
 * or Select more, fit.
 *
 * Portalled to <body> for now, so it carries the board's theme class
 * (`board-stage`): on the comic's paper it stays dark, like the board.
 */
export function BoardContextMenu({
  at,
  onClose,
  role,
  actions,
  selectMore,
  onSelectMoreChange,
  viewportRef,
}: BoardContextMenuProps) {
  const groups = boardMenuItems(role);
  return (
    <DropdownMenu
      open={at !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      // Non-modal, like the object menu: the finger that opened it lifts
      // on the board, and a modal menu's `pointer-events: none` on <body>
      // could swallow it.
      modal={false}
    >
      <DropdownMenuTrigger asChild>
        {/* Anchor only: a 1 px point where the finger was held. */}
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          // Names the menu too (Radix labels the content by its trigger).
          aria-label="Board actions"
          data-canvas-export-ignore="true"
          className="pointer-events-none absolute h-px w-px opacity-0"
          style={{ left: at?.x ?? 0, top: at?.y ?? 0 }}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className="board-stage"
        // Over the board's own layers; inline for the reason the object
        // menu gives (cn() doesn't know the theme's named z values).
        style={{ zIndex: BOARD_Z.boardMenu }}
        side={at?.side ?? "top"}
        align="center"
        sideOffset={12}
        collisionBoundary={viewportRef.current}
        collisionPadding={BOARD_MENU_COLLISION_PADDING}
        onFocusOutside={(e) => e.preventDefault()}
        // Back to the board, unless a row opened something that took
        // focus (Say something's composer): Radix moves focus after the
        // row has run, and would pull it out of that field.
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          const active = document.activeElement;
          if (!active || active === document.body) {
            viewportRef.current?.focus({ preventScroll: true });
          }
        }}
      >
        {groups.map((group, i) => (
          <DropdownMenuGroup key={group.join("-")}>
            {i > 0 && <DropdownMenuSeparator />}
            {group.map((id) => {
              if (id === "react") {
                return (
                  <div key={id} role="group" aria-label="React" className="flex">
                    {REACTION_EMOJI.map((emoji, n) => (
                      <DropdownMenuItem
                        key={emoji}
                        aria-label={`React ${REACTION_NAMES[n]}`}
                        className="flex-1 justify-center px-1 text-base pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                        onSelect={() => actions.react(emoji)}
                      >
                        <span aria-hidden="true">{emoji}</span>
                      </DropdownMenuItem>
                    ))}
                  </div>
                );
              }
              if (id === "selectMore") {
                return (
                  <DropdownMenuCheckboxItem
                    key={id}
                    className={ITEM}
                    checked={selectMore}
                    onCheckedChange={(v) => onSelectMoreChange(v === true)}
                  >
                    Select more
                  </DropdownMenuCheckboxItem>
                );
              }
              const row = ROWS[id];
              const Icon = row.icon;
              return (
                <DropdownMenuItem key={id} className={ITEM} onSelect={() => row.run(actions)}>
                  <Icon aria-hidden="true" />
                  {row.label}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
