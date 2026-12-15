"use client";

import { useState, type RefObject } from "react";
import {
  ClipboardPaste,
  EyeOff,
  Keyboard,
  LockOpen,
  Maximize2,
  MessageCircle,
  MessageSquareText,
  SquareDashedMousePointer,
  StickyNote,
  Timer,
  Type,
  Vote,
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
import { useBoardPortal } from "./board-portal-host";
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
 * Radix keeps it clear of them as it slides the menu on screen. These
 * fixed sizes are the page layout's; a compact board passes its measured
 * safe area instead (lib/board-safe-rect: its top bar, bottom row and
 * Amr), with a gap.
 */
export const BOARD_MENU_COLLISION_PADDING = { top: 64, right: 8, bottom: 72, left: 64 };

/** Room kept clear on each edge of the board, px. */
export type BoardMenuPadding = typeof BOARD_MENU_COLLISION_PADDING;

/** The gap the menu keeps from a compact board's measured chrome. */
const SAFE_GAP = 8;

/** The menu's padding for a board whose chrome reaches `insets` in. */
export function boardMenuPadding(insets: BoardMenuPadding): BoardMenuPadding {
  return {
    top: insets.top + SAFE_GAP,
    right: insets.right + SAFE_GAP,
    bottom: insets.bottom + SAFE_GAP,
    left: insets.left + SAFE_GAP,
  };
}

/** A row is 44 px on touch; the gap to the finger is the menu's sideOffset. */
const ROW_H = 44;
const SIDE_OFFSET = 12;

/** Rows a menu has beyond its role's (BoardContextMenu's own). */
export interface BoardMenuExtras {
  /** A facilitator's Session timer…, after a separator. */
  sessionTimer?: boolean;
  /** A facilitator's Dot vote…, with the session timer's row. */
  dotVote?: boolean;
  /** A facilitator's Private writing…, with the session timer's row. */
  privateWriting?: boolean;
}

/**
 * The menu's size on touch: its 44 px rows, a separator between groups
 * and its padding; as wide as an editor's six 44 px reactions, which
 * are its widest row.
 */
export function boardMenuSize(
  role: BoardRole,
  extras: BoardMenuExtras = {}
): { width: number; height: number } {
  const groups = boardMenuItems(role);
  const rows = groups.reduce((n, g) => n + g.length, 0);
  const reacts = groups.some((g) => g.includes("react"));
  return {
    width: reacts ? 6 * ROW_H + 10 : 160,
    height:
      rows * ROW_H +
      (groups.length - 1) * 9 +
      8 +
      (extras.sessionTimer || extras.dotVote || extras.privateWriting ? 9 : 0) +
      (extras.sessionTimer ? ROW_H : 0) +
      (extras.dotVote ? ROW_H : 0) +
      (extras.privateWriting ? ROW_H : 0),
  };
}

/** Where the board menu opens around the finger (BoardContextMenu's `at`). */
export interface BoardMenuPlacement {
  side: "top" | "right";
  /**
   * "board": inside the board, clear of its chrome. "screen": anywhere
   * on screen 8 px from its edges, for a board too small to hold the
   * menu once its chrome is taken off (a phone's), as the object menu.
   */
  within: "board" | "screen";
  /** The room kept clear inside the board (BOARD_MENU_COLLISION_PADDING
   *  when left out). */
  padding?: BoardMenuPadding;
}

/**
 * Which side of the finger the menu opens on, from the room there is:
 * above it, so the hand doesn't hide it, when the whole menu fits above
 * or below (Radix flips it); beside it when it fits to one side instead
 * (Radix flips it left, and slides it up or down); and above again when
 * it fits neither way, as on a portrait phone, where the menu is too
 * wide to sit beside a finger: Radix keeps it on screen and it scrolls.
 */
export function boardMenuPlacement(
  role: BoardRole,
  at: { clientX: number; clientY: number },
  board: { left: number; top: number; width: number; height: number },
  screen: { width: number; height: number },
  pad: BoardMenuPadding = BOARD_MENU_COLLISION_PADDING,
  extras: BoardMenuExtras = {}
): BoardMenuPlacement {
  const { width, height } = boardMenuSize(role, extras);
  // The board on screen, less its chrome.
  const inBoard = {
    left: Math.max(board.left, 0) + pad.left,
    top: Math.max(board.top, 0) + pad.top,
    right: Math.min(board.left + board.width, screen.width) - pad.right,
    bottom: Math.min(board.top + board.height, screen.height) - pad.bottom,
  };
  const within =
    inBoard.right - inBoard.left >= width && inBoard.bottom - inBoard.top >= height
      ? "board"
      : "screen";
  const area =
    within === "board"
      ? inBoard
      : { left: 8, top: 8, right: screen.width - 8, bottom: screen.height - 8 };
  const above = at.clientY - SIDE_OFFSET - area.top;
  const below = area.bottom - at.clientY - SIDE_OFFSET;
  const padding = pad === BOARD_MENU_COLLISION_PADDING ? {} : { padding: pad };
  if (Math.max(above, below) >= height) return { side: "top", within, ...padding };
  const right = area.right - at.clientX - SIDE_OFFSET;
  const left = at.clientX - SIDE_OFFSET - area.left;
  if (Math.max(right, left) >= width) return { side: "right", within, ...padding };
  return { side: "top", within, ...padding };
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
  /** Where the finger was held, in board viewport px, and where the menu
   * goes around it (boardMenuPlacement; inside the board unless said);
   * null while closed. `by: "pointer"`: a mouse's right-click or a key
   * opened it, so it opens below and right of the point, as a desktop
   * menu does. */
  at:
    | ({ x: number; y: number; by?: "touch" | "pointer" } & Pick<BoardMenuPlacement, "side"> &
        Partial<BoardMenuPlacement>)
    | null;
  onClose: () => void;
  role: BoardRole;
  actions: BoardMenuActions;
  /** Select more is on (use-board-chrome-store). */
  selectMore: boolean;
  onSelectMoreChange: (on: boolean) => void;
  /** The board viewport: the menu stays inside it and focus returns to it. */
  viewportRef: RefObject<HTMLDivElement | null>;
  /**
   * The hold landed on a locked object, which a finger can't select (it
   * stays in the background): an Unlock row for it, first.
   */
  onUnlock?: () => void;
  /** Opens the keyboard shortcuts: a row for it, last (a mouse's menu only). */
  onShowShortcuts?: () => void;
  /**
   * Opens the board's session timer (session-timer-sheet): a row for it,
   * before the keyboard shortcuts, for the board's facilitators. A guest
   * co-facilitator has no board toolbar or Board menu: this is their way
   * to start one.
   */
  onSessionTimer?: () => void;
  /** Opens the dot vote's sheet (dot-vote-sheet): a row for it, the board's facilitators'. */
  onDotVote?: () => void;
  /** Opens private writing's sheet (private-writing-sheet): a row for it, the board's facilitators'. */
  onPrivateWriting?: () => void;
}

/**
 * The menu for bare board: a finger held on the board (the pointer
 * machine's touch press) opens it where it was held, as the object menu
 * opens for a selection, and so does a mouse's right-click there on a
 * wider board, or Shift+F10 with nothing selected. Its rows: paste, add
 * a sticky or text there, comment, cursor chat and reactions, select all
 * or Select more, fit; Unlock first for a hold on a locked object (a
 * finger's way to it), the session timer, the dot vote and private
 * writing for a facilitator, and the keyboard shortcuts last for a mouse.
 *
 * Portalled into the board's portal host (board-portal-host), which
 * carries the board's theme; it keeps the theme class (`board-stage`) for
 * a board with no host, portalled to <body>: on the comic's paper it stays
 * dark, like the board.
 */
export function BoardContextMenu({
  at,
  onClose,
  role,
  actions,
  selectMore,
  onSelectMoreChange,
  viewportRef,
  onUnlock,
  onShowShortcuts,
  onSessionTimer,
  onDotVote,
  onPrivateWriting,
}: BoardContextMenuProps) {
  const groups = boardMenuItems(role);
  // The point it opened at, kept as it closes: Radix plays the menu's way
  // out after `at` goes null, and an anchor back at 0,0 sent the closing
  // menu to the board's corner.
  const [shown, setShown] = useState(at);
  if (at !== null && at !== shown) setShown(at);
  const place = at ?? shown;
  const onScreen = place?.within === "screen";
  const byPointer = place?.by === "pointer";
  const host = useBoardPortal();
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
          style={{ left: place?.x ?? 0, top: place?.y ?? 0 }}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        container={host ?? undefined}
        className="board-stage"
        // Over the board's own layers; inline for the reason the object
        // menu gives (cn() doesn't know the theme's named z values).
        style={{ zIndex: BOARD_Z.boardMenu }}
        side={byPointer ? "bottom" : (place?.side ?? "top")}
        align={byPointer ? "start" : "center"}
        sideOffset={byPointer ? 2 : SIDE_OFFSET}
        collisionBoundary={onScreen ? undefined : viewportRef.current}
        collisionPadding={onScreen ? 8 : (place?.padding ?? BOARD_MENU_COLLISION_PADDING)}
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
        {onUnlock && (
          <>
            <DropdownMenuItem className={ITEM} onSelect={onUnlock}>
              <LockOpen aria-hidden="true" />
              Unlock
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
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
        {(onSessionTimer || onDotVote || onPrivateWriting) && <DropdownMenuSeparator />}
        {onSessionTimer && (
          <DropdownMenuItem className={ITEM} onSelect={onSessionTimer}>
            <Timer aria-hidden="true" />
            Session timer…
          </DropdownMenuItem>
        )}
        {onDotVote && (
          <DropdownMenuItem className={ITEM} onSelect={onDotVote}>
            <Vote aria-hidden="true" />
            Dot vote…
          </DropdownMenuItem>
        )}
        {onPrivateWriting && (
          <DropdownMenuItem className={ITEM} onSelect={onPrivateWriting}>
            <EyeOff aria-hidden="true" />
            Private writing…
          </DropdownMenuItem>
        )}
        {onShowShortcuts && (
          <DropdownMenuItem className={ITEM} onSelect={onShowShortcuts}>
            <Keyboard aria-hidden="true" />
            Keyboard shortcuts
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
