"use client";

import { useRef, useState } from "react";
import {
  ChevronDown,
  EyeOff,
  Plus,
  Trash2,
  Sparkles,
  Map,
  Magnet,
  Grid3X3,
  PlayCircle,
  Pencil,
  Timer,
  Vote,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { keepBoardFocus } from "@/lib/whiteboard/keyboard";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCanvasStore } from "../use-canvas-store";
import { useAiPanel } from "../hooks/use-ai-panel";
import { useBoardManagement } from "../hooks/use-board-management";
import {
  setShowAuthors,
  useIsBoardOwner,
  useIsFacilitator,
  useShowAuthorsSetting,
} from "../hooks/use-board-session";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { openDotVoteSheet } from "../hooks/use-dot-vote";
import { openPrivateWritingSheet } from "../hooks/use-private-writing";
import type { VoiceInput } from "../hooks/use-voice-input";
import {
  COARSE_SCROLL_FADE,
  scrollFadeMask,
  scrollFadeStyle,
  useScrollEdges,
} from "../hooks/use-scroll-edges";
import { BOARD_Z } from "../lib/layers";
import { WHEEL_MODES, useWheelMode, type WheelMode } from "../lib/wheel-input";
import { useBoardPortal } from "./board-portal-host";
import { DeleteBoardDialog } from "./delete-board-dialog";
import { VoiceTrigger } from "./voice-input-button";

/**
 * The board toolbar on wider screens: the board picker and its Board menu
 * (Rename, New, Delete, what scrolling does, and for its facilitators the session timer and
 * the dot vote), then
 * the view toggles, the session timer's Timer (its facilitators') and the
 * mic. A compact board has its top bar instead (board-top-bar), so this
 * one is hidden there from the first paint.
 */
export function ToolbarTop({
  voice,
}: {
  /** The board's dictation: its mic sits in the view group. */
  voice?: VoiceInput;
} = {}) {
  const { boards, board, switchBoard, createBoard, renameBoard, deleteBoard } =
    useBoardManagement();
  const boardOwner = useIsBoardOwner();
  const facilitator = useIsFacilitator();
  const timerOpen = useBoardChromeStore((s) => s.sheet === "sessionTimer");
  const openTimer = () => useBoardChromeStore.getState().openSheet("sessionTimer");
  const showAuthors = useShowAuthorsSetting();
  // The synced flag on wider screens, a sheet of its own on a compact board.
  const { open: showAIPanel, toggle: toggleAIPanel } = useAiPanel();
  const setPresentationFrameIndex = useCanvasStore((s) => s.setPresentationFrameIndex);
  const showMiniMap = useCanvasStore((s) => s.showMiniMap);
  const setShowMiniMap = useCanvasStore((s) => s.setShowMiniMap);
  const snapToObjects = useCanvasStore((s) => s.snapToObjects);
  const setSnapToObjects = useCanvasStore((s) => s.setSnapToObjects);
  const wheelMode = useWheelMode((s) => s.mode);
  const setWheelMode = useWheelMode((s) => s.setMode);
  const snapToGridEnabled = useCanvasStore((s) => s.snapToGrid);
  const setSnapToGridEnabled = useCanvasStore((s) => s.setSnapToGrid);
  const portal = useBoardPortal();
  // BUG-RD3-toolbar-top-1: hold a controlled draft so a cross-tab /
  // realtime rename landing while the user is mid-edit doesn't silently
  // desync the input's displayed text from board.name. We seed the
  // draft from board.name only on the rising edge of `editing` (entry
  // into rename mode) and never overwrite it mid-edit.
  const [editing, setEditing] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  // Delete asks first, in a dialog (DeleteBoardDialog), on every screen.
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  // A pick that moves focus itself (Rename's field, Delete's dialog, the
  // session timer's panel) starts once the menu has closed: the closing
  // menu would otherwise take focus back to its button, blurring (and so
  // ending) the rename, or pulling it out of the panel, which on a wider
  // screen keeps no hold on focus.
  const pendingRef = useRef<"rename" | "delete" | "timer" | "dotVote" | "privateWriting" | null>(
    null
  );
  // On phones the controls overflow the bar and its scrollbar is hidden,
  // so a faded end shows there is more to scroll to.
  const stripRef = useRef<HTMLDivElement | null>(null);
  const fadeMask = scrollFadeMask("x", useScrollEdges(stripRef, "x"));

  const commitRename = () => {
    renameBoard(nameDraft);
    setEditing(false);
  };

  return (
    <div
      // Two visual groups split by a hairline divider:
      //   [board picker + Board menu] | [view toggles + mic]
      // Rename, New and Delete sit in the Board menu (Delete asks first),
      // so the destructive action is never a press away from the others.
      //
      // Layout: centred (`mx-auto w-max`) between 4.5rem in from the
      // left (the tool rail) and 4.5rem in from the right, or the room
      // the presence chips publish (PRESENCE_ROOM_VAR, canvas-overlays)
      // when that is wider: they stand in the board's own stacking
      // context, under this bar, so it stops short of them and centres
      // in what's left. With no chips a bar that fits sits exactly where
      // it did. It never gets narrower than 10rem, even beside a very
      // wide cluster. A board this narrow is compact, where the top bar
      // takes its place (`compact-board:!hidden`). The controls scroll
      // sideways in an inner strip when they don't fit; `flex-wrap`
      // would split groups across rows, which looks worse than a
      // horizontal scroll — keep it nowrap.
      className={`absolute left-[4.5rem] right-[max(4.5rem,var(--board-presence-room,0px))] mx-auto top-3 w-max max-w-[max(10rem,calc(100%-4.5rem-max(4.5rem,var(--board-presence-room,0px))))] flex items-center bg-surface/95 border border-border rounded-lg shadow-lg backdrop-blur-sm ${BOARD_Z.boardToolbar} compact-board:!hidden`}
      // PNG export filters out anything carrying this attribute.
      data-canvas-export-ignore="true"
      // The selection's bars keep below it (use-stage-chrome-insets).
      data-board-chrome="top"
    >
      <div
        ref={stripRef}
        className={cn(
          "flex min-w-0 items-center gap-1.5 px-2 py-1 flex-nowrap overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          COARSE_SCROLL_FADE
        )}
        style={scrollFadeStyle(fadeMask)}
      >
        {/* Group 1 — board picker and its Board menu */}
        <div className="flex items-center gap-1.5 px-1 shrink-0">
          {editing && board ? (
            <input
              autoFocus
              aria-label="Board name"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitRename();
                if (e.key === "Escape") {
                  // The field's own Escape: the board's (clear the
                  // selection) stands down.
                  e.preventDefault();
                  setEditing(false);
                }
              }}
              className="bg-surface-deep border border-border rounded px-2 py-0.5 text-sm text-text max-w-[160px] pointer-coarse:min-h-11"
            />
          ) : (
            <select
              aria-label="Active board"
              value={board?.id ?? ""}
              onChange={(e) => switchBoard(e.target.value)}
              // 160px fits ~16 chars, which covers most board names ("My
              // first board" was cut to "My first bo" at the old 120px on
              // phones); the bar scrolls sideways if that crowds it. 44 px
              // tall on touch.
              className="bg-transparent text-sm text-text font-mono outline-none cursor-pointer max-w-[160px] pointer-coarse:min-h-11"
            >
              {boards.length === 0 && <option value="">No boards yet</option>}
              {boards.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                ref={menuButtonRef}
                type="button"
                title="Rename, add or delete a board"
                className="min-touch-coarse h-7 px-1.5 rounded inline-flex items-center justify-center gap-1 text-xs text-sub hover:text-text hover:bg-text/[0.04] transition-colors"
              >
                Board
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              container={portal ?? undefined}
              className="min-w-[180px] bg-surface border-border"
              onCloseAutoFocus={(e) => {
                const pending = pendingRef.current;
                pendingRef.current = null;
                if (pending === "timer" || pending === "dotVote" || pending === "privateWriting") {
                  e.preventDefault();
                  // On the menu's button as it opens, so its close gives
                  // focus back there; its own autofocus takes it in.
                  menuButtonRef.current?.focus({ preventScroll: true });
                  if (pending === "timer") openTimer();
                  else if (pending === "dotVote") openDotVoteSheet();
                  else openPrivateWritingSheet();
                  return;
                }
                if (!pending || !board) return;
                e.preventDefault();
                if (pending === "rename") {
                  setNameDraft(board.name);
                  setEditing(true);
                } else {
                  setConfirmingDelete(true);
                }
              }}
            >
              <DropdownMenuItem
                disabled={!board}
                onSelect={() => {
                  pendingRef.current = "rename";
                }}
                className="cursor-pointer text-text"
              >
                <Pencil className="text-sub" aria-hidden="true" />
                Rename…
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={createBoard} className="cursor-pointer text-text">
                <Plus className="text-sub" aria-hidden="true" />
                New board
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={!board}
                onSelect={() => {
                  pendingRef.current = "delete";
                }}
                className="cursor-pointer text-danger"
              >
                <Trash2 aria-hidden="true" />
                Delete board…
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs font-normal text-sub">
                Scrolling
              </DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={wheelMode}
                onValueChange={(mode) => setWheelMode(mode as WheelMode)}
              >
                {WHEEL_MODES.map(({ mode, label }) => (
                  <DropdownMenuRadioItem
                    key={mode}
                    value={mode}
                    className="cursor-pointer text-text"
                  >
                    {label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
              {/* The board's session timer, dot vote and private writing: its facilitators'. */}
              {facilitator && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() => {
                      pendingRef.current = "timer";
                    }}
                    className="cursor-pointer text-text"
                  >
                    <Timer className="text-sub" aria-hidden="true" />
                    Session timer…
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => {
                      pendingRef.current = "dotVote";
                    }}
                    className="cursor-pointer text-text"
                  >
                    <Vote className="text-sub" aria-hidden="true" />
                    Dot vote…
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => {
                      pendingRef.current = "privateWriting";
                    }}
                    className="cursor-pointer text-text"
                  >
                    <EyeOff className="text-sub" aria-hidden="true" />
                    Private writing…
                  </DropdownMenuItem>
                </>
              )}
              {/* The board session's setting: the owner's alone. */}
              {boardOwner && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuCheckboxItem
                    checked={showAuthors}
                    onCheckedChange={(on) => setShowAuthors(on === true)}
                    className="cursor-pointer text-text"
                  >
                    Show who wrote stickies
                  </DropdownMenuCheckboxItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          {board && (
            <DeleteBoardDialog
              open={confirmingDelete}
              onOpenChange={setConfirmingDelete}
              boardName={board.name}
              onConfirm={deleteBoard}
              returnFocus={() => menuButtonRef.current}
            />
          )}
        </div>

        {/* Group 2 — view toggles (snap, minimap, present, AI) and the mic */}
        <div className="w-px h-5 bg-border shrink-0" aria-hidden="true" />
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setSnapToGridEnabled(!snapToGridEnabled)}
            onMouseDown={keepBoardFocus}
            aria-pressed={snapToGridEnabled}
            aria-label="Snap to grid"
            title="Snap to grid (Cmd/Ctrl toggles during drag)"
            className={cn(
              "min-touch-coarse w-7 h-7 rounded flex items-center justify-center transition-colors",
              snapToGridEnabled
                ? "bg-accent/20 text-accent"
                : "text-sub hover:text-text hover:bg-text/[0.04]"
            )}
          >
            <Grid3X3 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setSnapToObjects(!snapToObjects)}
            onMouseDown={keepBoardFocus}
            aria-pressed={snapToObjects}
            aria-label="Snap to objects"
            title="Snap to objects (alignment guides)"
            className={cn(
              "min-touch-coarse w-7 h-7 rounded flex items-center justify-center transition-colors",
              snapToObjects
                ? "bg-accent/20 text-accent"
                : "text-sub hover:text-text hover:bg-text/[0.04]"
            )}
          >
            <Magnet className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setShowMiniMap(!showMiniMap)}
            onMouseDown={keepBoardFocus}
            aria-pressed={showMiniMap}
            aria-label="Show minimap"
            title="Toggle minimap"
            className={cn(
              "min-touch-coarse w-7 h-7 rounded flex items-center justify-center transition-colors",
              showMiniMap
                ? "bg-accent/20 text-accent"
                : "text-sub hover:text-text hover:bg-text/[0.04]"
            )}
          >
            <Map className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setPresentationFrameIndex(0)}
            onMouseDown={keepBoardFocus}
            aria-label="Enter presentation mode"
            title="Present (frame-by-frame)"
            className="min-touch-coarse w-7 h-7 rounded flex items-center justify-center transition-colors text-sub hover:text-text hover:bg-text/[0.04]"
          >
            <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          {/* A timer everyone on the board sees (session-timer-sheet). Its
              sheet takes focus, and gives it back here. */}
          {facilitator && (
            <button
              type="button"
              onClick={openTimer}
              aria-haspopup="dialog"
              aria-expanded={timerOpen}
              aria-label="Session timer"
              title="Session timer, for everyone on the board"
              className={cn(
                "min-touch-coarse w-7 h-7 rounded flex items-center justify-center transition-colors",
                timerOpen
                  ? "bg-accent/20 text-accent"
                  : "text-sub hover:text-text hover:bg-text/[0.04]"
              )}
            >
              <Timer className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={toggleAIPanel}
            onMouseDown={keepBoardFocus}
            aria-pressed={showAIPanel}
            aria-label="Show AI insights panel"
            title="Toggle AI insights panel"
            className={cn(
              "min-touch-coarse w-7 h-7 rounded flex items-center justify-center transition-colors",
              showAIPanel
                ? "bg-accent/20 text-accent"
                : "text-sub hover:text-text hover:bg-text/[0.04]"
            )}
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          {/* The board's one mic on this layout (the top bar's on a
              compact board). Its pill and live region are the page's
              (VoiceStatus), so they stay while this bar is gone. */}
          {voice && <VoiceTrigger voice={voice} className="w-7 h-7" />}
        </div>
      </div>
    </div>
  );
}
