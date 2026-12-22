"use client";

import { ChevronDown, MoreHorizontal, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { keepBoardFocus } from "@/lib/whiteboard/keyboard";
import { useAiPanel } from "../hooks/use-ai-panel";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { useBoardManagement } from "../hooks/use-board-management";
import { useOpenBoardPresence, type BoardPeer } from "../hooks/use-board-presence";
import type { VoiceInput } from "../hooks/use-voice-input";
import { BOARD_Z } from "../lib/layers";
import { VoiceTrigger } from "./voice-input-button";

/** The most avatars the stack shows before "+N". */
export const TOP_BAR_AVATARS = 3;

/** A 44 px control in the top bar. */
const CONTROL =
  "inline-flex h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-sub hover:text-text hover:bg-surface-deep";

/** Who else is here: 32 px avatars and "+N", a count in a bar row below 22rem. */
export function PresenceStack({
  peers,
  onOpen,
}: {
  peers: readonly BoardPeer[];
  onOpen: () => void;
}) {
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
      <span className="hidden items-center @[22rem]:flex" aria-hidden="true">
        {shown.map((p, i) => (
          <span
            key={p.id}
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-full border-2 border-surface text-xs font-bold text-bg",
              i > 0 && "-ml-2"
            )}
            style={{ background: p.color }}
          >
            {p.name.charAt(0).toUpperCase()}
          </span>
        ))}
        {more > 0 && (
          <span className="-ml-2 flex h-8 min-w-8 items-center justify-center rounded-full border-2 border-surface bg-surface-deep px-1 text-xs font-mono text-text">
            +{more}
          </span>
        )}
      </span>
      <span
        className="flex h-8 min-w-8 items-center justify-center rounded-full bg-surface-deep px-2 text-xs font-mono text-text @[22rem]:hidden"
        aria-hidden="true"
      >
        {peers.length}
      </span>
    </button>
  );
}

/**
 * A compact board's top bar: 44 px across the top of the stage, 8 px in.
 *
 *   [Board name v] (o)(o)+2        [Mic] [AI] [...]
 *
 * The board switcher opens the Boards sheet (a viewer or commenter sees
 * their role there instead); the presence stack opens the People sheet;
 * the mic is the board's one dictation on this layout (shown only where
 * the browser can dictate); AI opens the insights sheet (editors only,
 * like the mic); "..." the Board menu. Shown only on a compact board, where it replaces the board
 * toolbar, the tag row, the presence chips and the role badge, and it
 * steps aside while Find has its place. The stack collapses to a count
 * in a bar narrower than 22rem (a container query: the bar's own width).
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
  const { open: aiOpen, toggle: toggleAi } = useAiPanel();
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
        "@container absolute inset-x-2 top-2 hidden h-11 items-center gap-1 rounded-xl border border-border bg-surface/95 px-1 shadow-lg backdrop-blur-sm",
        BOARD_Z.topBar,
        // Find takes its place while it's open.
        !findOpen && "compact-board:flex"
      )}
    >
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
          className={cn(CONTROL, "min-w-0 max-w-[45%] justify-start gap-1 px-2 text-text")}
        >
          <span className="min-w-0 truncate text-sm font-medium">{board?.name ?? "Boards"}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-sub" aria-hidden="true" />
        </button>
      )}
      {peers.length > 0 && <PresenceStack peers={peers} onOpen={() => openSheet("people")} />}
      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        {voice && voice.supported && !readOnly && (
          <VoiceTrigger voice={voice} className="h-11 w-11 rounded-lg" />
        )}
        {/* Editors only, as the session card's AI is: what it makes
          can't be added to a read-only board. */}
        {!readOnly && (
          <button
            type="button"
            onClick={toggleAi}
            onMouseDown={keepBoardFocus}
            aria-pressed={aiOpen}
            aria-label="AI insights"
            className={cn(CONTROL, aiOpen && "bg-accent/20 text-accent")}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </button>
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
