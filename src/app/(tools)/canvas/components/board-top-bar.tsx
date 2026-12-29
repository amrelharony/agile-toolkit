"use client";

import { ChevronDown, Menu, MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { openSiteMenu } from "@/lib/layout/site-menu";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { useBoardManagement } from "../hooks/use-board-management";
import { useOpenBoardPresence, type BoardPeer } from "../hooks/use-board-presence";
import { useBoardOwnerId, useFacilitatorIds } from "../hooks/use-board-session";
import type { VoiceInput } from "../hooks/use-voice-input";
import { BOARD_Z } from "../lib/layers";
import { BOARD_PAPER, DOCK_CORNERS } from "./bar-parts";
import { facilitatorRole } from "./canvas-overlays";
import { PresenceBadge } from "./presence-badge";
import { UndoRedo } from "./undo-redo";
import { VoiceTrigger } from "./voice-input-button";

/** The most avatars the stack shows before "+N". */
export const TOP_BAR_AVATARS = 3;

/** A 44 px control in the top bar. */
const CONTROL =
  "inline-flex h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-sub hover:text-text hover:bg-surface-deep";

/** Who else is here: 32 px avatars and "+N", a count in a bar row below 26rem. */
export function PresenceStack({
  peers,
  onOpen,
}: {
  peers: readonly BoardPeer[];
  onOpen: () => void;
}) {
  const ownerId = useBoardOwnerId();
  const facilitators = useFacilitatorIds();
  const shown = peers.slice(0, TOP_BAR_AVATARS);
  const more = peers.length - shown.length;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`People on this board: ${peers.length}`}
      data-testid="top-bar-presence"
      className={cn(CONTROL, "gap-0 px-1.5")}
    >
      {/* The avatars where the bar has room; a count where it hasn't. */}
      <span className="hidden items-center @[26rem]:flex" aria-hidden="true">
        {shown.map((p, i) => (
          <PresenceBadge
            key={p.id}
            name={p.name}
            color={p.color}
            star={facilitatorRole(p, ownerId, facilitators) !== null}
            className={i > 0 ? "-ml-2" : undefined}
          />
        ))}
        {more > 0 && (
          <span className="-ml-2 flex h-8 min-w-8 items-center justify-center rounded-[50%_46%_52%_48%/47%_52%_48%_53%] border-[1.75px] border-text bg-surface px-1 font-mono text-xs text-text">
            +{more}
          </span>
        )}
      </span>
      <span
        className="flex h-8 min-w-8 items-center justify-center rounded-[50%_46%_52%_48%/47%_52%_48%_53%] border-[1.75px] border-text bg-surface px-1 font-mono text-xs text-text @[26rem]:hidden"
        aria-hidden="true"
      >
        {peers.length}
      </span>
    </button>
  );
}

/**
 * A compact board's top bar: 44 px across the top of the stage, 8 px in.
 * On a phone it's the page's only one: the site's header leaves (globals.css,
 * [data-board-page]) and its menu button is here.
 *
 *   [Site menu] [Board name v] (o)(o)+2     [Undo] [Redo] [Mic] [...]
 *
 * The board switcher opens the Boards sheet (a viewer or commenter sees
 * their role there instead); the presence stack opens the People sheet;
 * the mic is the board's one dictation on this layout (shown only where
 * the browser can dictate, to editors); "..." the Board menu, which has AI
 * insights first. Shown only on a compact board, where it replaces the board
 * toolbar, the tag row, the presence chips and the role badge, and it
 * steps aside while Find has its place. The stack collapses to a count
 * in a bar narrower than 26rem (a container query: the bar's own width).
 */
export function BoardTopBar({
  voice,
  mode,
}: {
  voice?: VoiceInput;
  mode: "editor" | "commenter" | "viewer";
}) {
  const { board } = useBoardManagement();
  const findOpen = useBoardChromeStore((s) => s.findOpen);
  const openSheet = useBoardChromeStore((s) => s.openSheet);
  const presence = useOpenBoardPresence();
  const peers = presence?.snapshot.peers ?? [];
  const readOnly = mode !== "editor";

  return (
    // A group, not a toolbar: a toolbar promises arrow-key movement, and
    // these few buttons are reached with Tab (as in ToolPageWrapper's header).
    <div
      role="group"
      aria-label="Board"
      data-testid="board-top-bar"
      data-canvas-export-ignore="true"
      // Fits keep below it (board-safe-rect), and the selection's bars.
      data-board-chrome="top"
      className={cn(
        "@container absolute inset-x-2 top-2 hidden h-11 items-center gap-1 px-1",
        DOCK_CORNERS,
        BOARD_PAPER,
        BOARD_Z.topBar,
        // Find takes its place while it's open.
        !findOpen && "compact-board:flex"
      )}
    >
      <button
        type="button"
        onClick={openSiteMenu}
        aria-label="Open navigation"
        title="All tools"
        className={cn(CONTROL, "-mr-1")}
      >
        <Menu className="h-5 w-5" aria-hidden="true" />
      </button>
      {readOnly ? (
        <span
          className={cn(
            "ml-1 shrink-0 rounded px-2 py-1 text-xs font-bold uppercase tracking-wider",
            mode === "commenter" ? "bg-accent/10 text-accent" : "bg-warning/10 text-warning"
          )}
        >
          {mode === "commenter" ? "Commenter" : "Read-only"}
        </span>
      ) : (
        <button
          type="button"
          onClick={() => openSheet("boards")}
          aria-label={`Board: ${board?.name ?? "none"}. Switch board`}
          className={cn(CONTROL, "min-w-0 shrink justify-start gap-1 px-2 text-text")}
        >
          <span className="min-w-0 truncate text-sm font-medium">{board?.name ?? "Boards"}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
        </button>
      )}
      {peers.length > 0 && <PresenceStack peers={peers} onOpen={() => openSheet("people")} />}
      <div className="ml-auto flex shrink-0 items-center">
        <UndoRedo boardId={board?.id ?? null} />
        {/* On a narrow phone it gives the board's name the room; the Board
          menu has Dictate there. */}
        {voice && voice.supported && !readOnly && (
          <span className="hidden @[21rem]:block">
            <VoiceTrigger voice={voice} className="h-11 w-11 rounded-lg" />
          </span>
        )}
        <button
          type="button"
          onClick={() => openSheet("board")}
          aria-label="Board menu"
          className={CONTROL}
        >
          <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
