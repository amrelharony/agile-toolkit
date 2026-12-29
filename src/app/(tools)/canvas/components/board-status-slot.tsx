"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";
import { CANVAS_BOARD_ATTR, keepBoardFocus } from "@/lib/whiteboard/keyboard";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { announceOnBoard, clearBoardAnnouncement } from "../hooks/use-board-announcer";
import type { VoiceInput } from "../hooks/use-voice-input";
import { useCanvasStore, type CanvasTool } from "../use-canvas-store";
import { BOARD_Z } from "../lib/layers";
import { toolDef } from "../lib/tool-catalog";
import { holdBoardNote, releaseBoardNote, type BoardNote } from "../lib/board-note";
import {
  pickStatus,
  type BoardStatus,
  type BoardStatusId,
  type DotVoteStatusInput,
  type PrivateWritingStatusInput,
} from "../lib/pick-status";
import { useSecondTicks } from "../hooks/use-session-timer";
import { formatTimerLeft } from "@/lib/whiteboard/session-timer";
import { BOARD_PAPER, PILL_CORNERS } from "./bar-parts";
import { hasToolStrip } from "./tool-strip";
import { CONNECTOR_BANNER_PLACE } from "./canvas-overlays";

/** The slot's width: its text's, kept inside the board (see below). */
export const STATUS_SLOT_WIDTH =
  "w-max max-w-[calc(100%-1.5rem)] pointer-coarse:max-w-[calc(100%-5.25rem)]";

/**
 * On a compact board: right over its bottom row (the dock and the utility
 * pill: the room they take, --board-dock-room, which the stage measures),
 * from the row's start and no wider than the row, so it's never under
 * Amr. Important: the touch and width placements above set the same
 * properties.
 */
export const STATUS_SLOT_COMPACT =
  "compact-board:!bottom-[calc(var(--board-dock-room,4.125rem)+0.5rem)] compact-board:!left-[var(--board-row-left,0.5rem)] compact-board:!right-auto compact-board:!translate-x-0 compact-board:!max-w-[calc(100%-var(--board-row-left,0.5rem)-var(--board-row-right,0.5rem))]";

/** Focus to the board, so its keys work (the slot's buttons go). */
function focusBoard() {
  document.querySelector<HTMLElement>(`[${CANVAS_BOARD_ATTR}]`)?.focus({ preventScroll: true });
}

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
  /** Who wrote the one sticky selected, where the board shows authors. */
  selectionAuthor?: string | null;
  /** Presentation mode is on (only an open mic shows over the slides). */
  presenting: boolean;
  /** A timer's time just ran out (hooks/use-timer-alarm): its label. */
  timesUp?: { label: string } | null;
  /**
   * The session timer's last minute, or just up, for a facilitator
   * (hooks/use-session-timer's useSessionTimerStatus).
   */
  sessionTimer?: { leftMs: number; endsAt: number | null } | null;
  /** The board's note showing (lib/board-note's useBoardNote). */
  note?: BoardNote | null;
  /** A dot vote running, as this person takes part (hooks/use-dot-vote). */
  dotVote?: DotVoteStatusInput | null;
  /** Private writing on, or notes it left hidden (hooks/use-private-writing). */
  privateWriting?: PrivateWritingStatusInput | null;
}): BoardStatus | null {
  const {
    readOnly,
    tool,
    pendingConnectorFromId,
    voice,
    following,
    spotlight,
    selectionCount,
    selectionAuthor = null,
    presenting,
    timesUp = null,
    sessionTimer = null,
    note = null,
    dotVote = null,
    privateWriting = null,
  } = params;
  const compact = useCompactBoard();
  const coarse = useMediaQuery("(pointer: coarse)");
  const selectMore = useBoardChromeStore((s) => s.selectMore);
  const frameAlone = useBoardChromeStore((s) => s.frameAloneId !== null);
  const tagFilter = useCanvasStore((s) => s.tagFilter);
  const reconnectEnd = useCanvasStore((s) => s.reconnecting?.end ?? null);
  const voicePhase = useVoicePhase(voice);
  // Pan too ("Pan on · Done"): on a compact board it's picked from Tools,
  // and with it on a tap pans rather than selects. Not the ones whose
  // colours stand over the dock there: that strip says what's on.
  const armedTool =
    tool === "select" || (compact && hasToolStrip(tool)) ? null : toolDef(tool).label;
  return useMemo(
    () =>
      pickStatus(
        {
          readOnly,
          connector: tool === "connector" ? { from: pendingConnectorFromId !== null } : null,
          reconnect: reconnectEnd === null ? null : reconnectEnd === "from" ? "start" : "end",
          voice: voicePhase,
          following,
          spotlight,
          selectMore,
          frameAlone,
          selectionCount,
          selectionAuthor,
          armedTool,
          tagFilter,
          presenting,
          timesUp,
          sessionTimer,
          dotVote,
          privateWriting,
          note: note
            ? {
                text: note.text,
                ...(note.action
                  ? { action: { label: note.action.label, name: note.action.name } }
                  : {}),
              }
            : null,
        },
        { compact, coarse }
      ),
    [
      readOnly,
      tool,
      pendingConnectorFromId,
      reconnectEnd,
      voicePhase,
      following,
      spotlight,
      selectMore,
      frameAlone,
      selectionCount,
      selectionAuthor,
      armedTool,
      tagFilter,
      presenting,
      timesUp,
      sessionTimer,
      note,
      dotVote,
      privateWriting,
      compact,
      coarse,
    ]
  );
}

/**
 * Says the board's status once, in the board's live region, as it
 * appears. The board says it, not the slot: the slot comes and goes (a
 * compact board's edit bar takes its place while text is edited) while
 * the status it shows stands, and a status that changes while it's away
 * is still heard.
 *
 * `note` is the board's note (lib/board-note's useBoardNote). Each note is
 * said as it comes: the same words again too (Tidy twice, "Already tidy"),
 * and one a more pressing status keeps out of the slot (a connector's
 * prompt, a Reconnect, an open mic, time's up), which would otherwise run
 * out unseen and unheard.
 */
export function useSayBoardStatus(status: BoardStatus | null, note: BoardNote | null = null): void {
  const said = useRef<string | null>(null);
  // What is said, not what shows: Select more's count changes with each
  // tap, and saying its instruction again would talk over the selection.
  // A note is said once per note, not per wording.
  const key = status
    ? `${status.id}:${status.announce}${status.id === "note" && note ? `:${note.seq}` : ""}`
    : null;
  const noteShown = status?.id === "note";
  useEffect(() => {
    if (note && !noteShown) announceOnBoard(note.text);
    // Once per note, as it comes: `note` is what changes it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note]);
  useEffect(() => {
    if (key === said.current) return;
    // The status went: its words leave the region, so the same status
    // coming back is heard again.
    if (key === null && said.current !== null) clearBoardAnnouncement();
    said.current = key;
    if (status?.announce) announceOnBoard(status.announce);
    // Said once per status: `key` is what changes it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  // A board mounted again (React's dev check does it at once) says it
  // afresh: the announcer forgot its words with the board.
  useEffect(
    () => () => {
      said.current = null;
    },
    []
  );
}

/** A status's clock (BoardStatus's `countdown`), counted down each second here, not by the board. */
function Countdown({ endsAt }: { endsAt: number }) {
  useSecondTicks(endsAt);
  return <span className="tabular-nums">{formatTimerLeft(endsAt - Date.now())}</span>;
}

/**
 * The board's status slot: one line over the board's bottom edge saying
 * what it is doing now, with the one button that stops it ("Selecting
 * more · Done", "Following Sam · Stop", "Pen on · Done", "Time's up ·
 * Retro · +1m"). A compact board shows every kind there, one at a time
 * (lib/pick-status); wider screens only Select more, as its pill did
 * before, a Reconnect, a timer's time up and a board note, and on a
 * touch screen the connector's too.
 *
 * A board note ("Already tidy · OK", lib/board-note) wraps to two lines
 * rather than truncate, so its meaning isn't cut, up to 28rem wide (so do
 * private writing's and a dot vote's lines, whose counts are their point,
 * short enough to share a row with their button on a 375 px
 * phone, wrapping only past that); where its
 * words don't fit one line beside its button (a phone, a long action like
 * "Tidy up instead"), the button goes under them, at the end, and the
 * words take the slot's whole width.
 *
 * It sits where the connector banner does (CONNECTOR_BANNER_PLACE): above
 * the zoom controls on touch, bottom-centre with a mouse; on a compact
 * board, over its dock (STATUS_SLOT_COMPACT). Each status is
 * said once by the board's live region as it appears. A press on its
 * button leaves focus on the board, so the board's keys still work once
 * the slot is gone; so does a button that goes with focus on it (a note
 * running out, a more pressing status taking its place), and each status
 * has a button of its own, so a focused OK never turns into another
 * status's Done. A note's clock stops while the pointer is on the slot or
 * its button has focus (lib/board-note's holdBoardNote).
 */
export function BoardStatusSlot({
  status,
  onAction,
}: {
  status: BoardStatus | null;
  onAction: (id: BoardStatusId) => void;
}) {
  const note = status?.id === "note";
  // Words that wrap rather than truncate: a note's, and private writing's
  // and a dot vote's, whose counts are their point.
  const wraps = note || status?.id === "privateWriting" || status?.id === "dotVote";
  const slotRef = useRef<HTMLDivElement>(null);
  // The pointer is on the slot; focus is in it; a note shows; and whether
  // the slot holds that note's clock.
  const hovered = useRef(false);
  const focused = useRef(false);
  const noteShows = useRef(false);
  const holding = useRef(false);
  const syncHold = useCallback(() => {
    const want = noteShows.current && (hovered.current || focused.current);
    if (want === holding.current) return;
    holding.current = want;
    if (want) holdBoardNote();
    else releaseBoardNote();
  }, []);
  useLayoutEffect(() => {
    noteShows.current = note;
    // The slot went: the pointer went with it, with no leave to say so.
    if (!status) hovered.current = false;
    // Its button went with focus on it (no blur says so either): focus to
    // the board, as a press hands it, not <body>.
    if (focused.current && !slotRef.current?.contains(document.activeElement)) {
      focused.current = false;
      if (!document.activeElement || document.activeElement === document.body) focusBoard();
    }
    // A newer note under the pointer or focus is held as the last was.
    if (note && holding.current) holdBoardNote();
    syncHold();
  }, [status, note, syncHold]);
  // Taken off the board (a compact board's edit bar takes its place): a
  // held note's clock runs again.
  useLayoutEffect(
    () => () => {
      if (holding.current) releaseBoardNote();
      holding.current = false;
    },
    []
  );
  if (!status) return null;
  return (
    // Its pointer and focus handlers only hold a note's clock: the slot's
    // one control is its button.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      ref={slotRef}
      onPointerEnter={() => {
        hovered.current = true;
        syncHold();
      }}
      onPointerLeave={() => {
        hovered.current = false;
        syncHold();
      }}
      onFocus={() => {
        focused.current = true;
        syncHold();
      }}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        focused.current = false;
        syncHold();
      }}
      data-canvas-export-ignore="true"
      data-testid="board-status-slot"
      data-status={status.id}
      // Fits keep above it on a compact board (board-safe-rect).
      data-board-chrome="bottom"
      // As wide as it says, up to the board less its margins. On touch it
      // starts 4.5rem in (CONNECTOR_BANNER_PLACE), where a width of its
      // own outranks its `right`, so the cap counts that start too: a
      // long status truncates rather than run its button off the board (a
      // note wraps instead, its button going under it).
      className={`absolute ${CONNECTOR_BANNER_PLACE} ${STATUS_SLOT_WIDTH} ${STATUS_SLOT_COMPACT} flex items-center gap-1 ${wraps ? "flex-wrap pr-2" : "pr-0"} ${PILL_CORNERS} ${BOARD_PAPER} py-0 pl-3 text-xs font-mono text-text`}
      style={{ zIndex: BOARD_Z.statusSlot }}
    >
      <span
        // A note's (and the other wrapping lines') room above and below is margin,
        // not padding: the clamp clips at the padding box, where a third
        // line's tops would show.
        className={
          wraps ? "min-w-0 max-w-[28rem] my-1.5 line-clamp-2 break-words" : "min-w-0 truncate"
        }
      >
        {status.countdown === undefined ? status.text : <Countdown endsAt={status.countdown} />}
      </span>
      <button
        // Each status its own, and each of its buttons (a dot vote's Done,
        // then Vote): focus never stays on a button whose words changed
        // under it.
        key={`${status.id}:${status.action.label}`}
        type="button"
        aria-label={status.action.name === status.action.label ? undefined : status.action.name}
        onMouseDown={keepBoardFocus}
        onClick={(e) => {
          // Pressed from the keyboard (or a screen reader), the button has
          // focus as it goes: hand it to the board, not <body>.
          if (document.activeElement === e.currentTarget) focusBoard();
          onAction(status.id);
        }}
        // A note's (and the other wrapping lines') button reaches the slot's end
        // (its pr-2), beside the words or under them.
        className={`${wraps ? "-mr-2 ml-auto " : ""}inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full px-3 font-semibold text-accent hover:bg-accent/10 focus-visible:outline-2 focus-visible:outline-accent`}
      >
        {status.action.label}
      </button>
    </div>
  );
}
