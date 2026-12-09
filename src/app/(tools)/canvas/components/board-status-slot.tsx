"use client";

import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { CANVAS_BOARD_ATTR, keepBoardFocus } from "@/lib/whiteboard/keyboard";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { announceOnBoard, clearBoardAnnouncement } from "../hooks/use-board-announcer";
import type { VoiceInput } from "../hooks/use-voice-input";
import { useCanvasStore, type CanvasTool } from "../use-canvas-store";
import { BOARD_Z } from "../lib/layers";
import { toolDef } from "../lib/tool-catalog";
import { pickStatus, type BoardStatus, type BoardStatusId } from "../lib/pick-status";
import { CONNECTOR_BANNER_PLACE } from "./canvas-overlays";

/** The slot's width: its text's, kept inside the board (see below). */
export const STATUS_SLOT_WIDTH =
  "w-max max-w-[calc(100%-1.5rem)] pointer-coarse:max-w-[calc(100%-5.25rem)]";

const noSubscribe = () => () => {};
const noVoice = () => null;

/** The mic's state, as a word: re-renders on opening and closing only,
 *  never for each word heard (the board is far too big for that). */
function useVoicePhase(voice: VoiceInput | undefined): "connecting" | "listening" | null {
  return useSyncExternalStore(
    voice?.subscribe ?? noSubscribe,
    voice
      ? () => {
          const s = voice.getState();
          return s.listening ? "listening" : s.connecting ? "connecting" : null;
        }
      : noVoice,
    noVoice
  );
}

/** The board's status now (lib/pick-status), or null. */
export function useBoardStatus(params: {
  readOnly: boolean;
  tool: CanvasTool;
  pendingConnectorFromId: string | null;
  /** The page's dictation (the /canvas page; the guest board has none). */
  voice?: VoiceInput;
  /** The name of the person followed. */
  following: string | null;
  spotlight: boolean;
  selectionCount: number;
  /** Presentation mode is on (only an open mic shows over the slides). */
  presenting: boolean;
}): BoardStatus | null {
  const {
    readOnly,
    tool,
    pendingConnectorFromId,
    voice,
    following,
    spotlight,
    selectionCount,
    presenting,
  } = params;
  const compact = useCompactBoard();
  const selectMore = useBoardChromeStore((s) => s.selectMore);
  const tagFilter = useCanvasStore((s) => s.tagFilter);
  const voicePhase = useVoicePhase(voice);
  const armedTool = tool === "select" || tool === "hand" ? null : toolDef(tool).label;
  return useMemo(
    () =>
      pickStatus(
        {
          readOnly,
          connector: tool === "connector" ? { from: pendingConnectorFromId !== null } : null,
          voice: voicePhase,
          following,
          spotlight,
          selectMore,
          selectionCount,
          armedTool,
          tagFilter,
          presenting,
        },
        { compact }
      ),
    [
      readOnly,
      tool,
      pendingConnectorFromId,
      voicePhase,
      following,
      spotlight,
      selectMore,
      selectionCount,
      armedTool,
      tagFilter,
      presenting,
      compact,
    ]
  );
}

/**
 * The board's status slot: one line over the board's bottom edge saying
 * what it is doing now, with the one button that stops it ("Selecting
 * more · Done", "Following Sam · Stop", "Pen on · Done"). A compact board
 * shows every kind there, one at a time (lib/pick-status); wider screens
 * only Select more, as its pill did before.
 *
 * It sits where the connector banner does (CONNECTOR_BANNER_PLACE): above
 * the zoom controls on touch, bottom-centre with a mouse. Each status is
 * said once by the board's live region as it appears. A press on its
 * button leaves focus on the board, so the board's keys still work once
 * the slot is gone.
 */
export function BoardStatusSlot({
  status,
  onAction,
}: {
  status: BoardStatus | null;
  onAction: (id: BoardStatusId) => void;
}) {
  const said = useRef<string | null>(null);
  // What is said, not what shows: Select more's count changes with each
  // tap, and saying its instruction again would talk over the selection.
  const key = status ? `${status.id}:${status.announce}` : null;
  useEffect(() => {
    if (key === said.current) return;
    // The status went: its words leave the region, so the same status
    // coming back is heard again. Not on unmount: the edit bar swaps the
    // slot out while a status still stands.
    if (key === null && said.current !== null) clearBoardAnnouncement();
    said.current = key;
    if (status?.announce) announceOnBoard(status.announce);
    // Said once per status: `key` is what changes it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!status) return null;
  return (
    <div
      data-canvas-export-ignore="true"
      data-testid="board-status-slot"
      data-status={status.id}
      // Fits keep above it on a compact board (board-safe-rect).
      data-board-chrome="bottom"
      // As wide as it says, up to the board less its margins. On touch it
      // starts 4.5rem in (CONNECTOR_BANNER_PLACE), where a width of its
      // own outranks its `right`, so the cap counts that start too: a
      // long status truncates rather than run its button off the board.
      className={`absolute ${CONNECTOR_BANNER_PLACE} ${STATUS_SLOT_WIDTH} flex items-center gap-1 rounded-full border border-accent/50 bg-card/95 py-0 pl-3 pr-0 text-xs font-mono text-text shadow-lg backdrop-blur-sm`}
      style={{ zIndex: BOARD_Z.statusSlot }}
    >
      <span className="min-w-0 truncate">{status.text}</span>
      <button
        type="button"
        aria-label={status.action.name === status.action.label ? undefined : status.action.name}
        onMouseDown={keepBoardFocus}
        onClick={(e) => {
          // Pressed from the keyboard (or a screen reader), the button has
          // focus as it goes: hand it to the board, not <body>.
          if (document.activeElement === e.currentTarget) {
            document
              .querySelector<HTMLElement>(`[${CANVAS_BOARD_ATTR}]`)
              ?.focus({ preventScroll: true });
          }
          onAction(status.id);
        }}
        className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full px-3 font-semibold text-accent hover:bg-accent/10 focus-visible:outline-2 focus-visible:outline-accent"
      >
        {status.action.label}
      </button>
    </div>
  );
}
