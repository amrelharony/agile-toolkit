/**
 * The one line a board's status slot shows (components/board-status-slot):
 * what the board is doing now that the visitor may want to stop. A
 * compact board has no room for a banner, a pill and a chip each, so it
 * shows one at a time, the most pressing first:
 *
 *   1. a connector waiting for its target (or its source), or a
 *      Reconnect for its object
 *   2. the mic open
 *   3. a timer's time up, for a few seconds (hooks/use-timer-alarm)
 *   4. a board note, for a few seconds (lib/board-note)
 *   5. following someone
 *   6. a spotlight from someone
 *   7. Move frame alone, waiting for the frame's drag
 *   8. Select more
 *   9. the session timer's last minute, for a facilitator (PR 14)
 *  10. what is selected
 *  11. a tool armed
 *  12. a tag filter
 *
 * The session timer's last minute ("0:42 · +1m") comes under the modes
 * whose one way out on a compact board is the slot's button (following,
 * a spotlight, Move frame alone, Select more: a minute without it would
 * strand them), and under a timer object's time's up and a board note,
 * which last seconds and answer something just done; it comes over the
 * selection, an armed tool and a tag filter, which last and have other
 * ways out (a tap on bare board, the dock, the tag row), while the minute
 * runs out once.
 *
 * Each has one action (Cancel, Stop, +1m, OK, Done, Clear). Wider
 * screens keep their own banner, pill and chips, so there only Move frame
 * alone, Select more, a Reconnect (which has no banner), a timer's time up
 * and a board note show here, as Select more's pill always did; on a
 * touch screen (a tablet) the connector's too, as the banner says click
 * and Esc and has no button, and the one sticky selected with who wrote
 * it (no hover there to say). A note shows on a viewer's board too. While
 * presenting, the slides are the board: only an open mic shows.
 *
 * Pure: the slot works the input out and announces what this returns.
 */

import { formatTimerLeft } from "@/lib/whiteboard/session-timer";

/** What the board is doing, as the slot reads it. */
export interface BoardStatusInput {
  /** A viewer or commenter: nothing to cancel but following and spotlights. */
  readOnly: boolean;
  /** The connector tool is on; `from` once its source is picked. */
  connector: { from: boolean } | null;
  /** Reconnect start or end waits for a tap on an object. */
  reconnect?: "start" | "end" | null;
  /** The mic: opening, open, or neither. */
  voice: "connecting" | "listening" | null;
  /** The name of the person followed, or null. */
  following: string | null;
  /** Someone's spotlight is up. */
  spotlight: boolean;
  /** Select more is on. */
  selectMore: boolean;
  /** Move frame alone (the More sheet's) waits for the frame's next drag. */
  frameAlone?: boolean;
  /** Objects selected. */
  selectionCount: number;
  /**
   * Who wrote the one sticky selected, where the board shows who wrote
   * stickies (the board session's setting): "1 selected · by Sam".
   */
  selectionAuthor?: string | null;
  /** The armed tool's label (null on Select or Pan). */
  armedTool: string | null;
  /** The tags the board is filtered by. */
  tagFilter: readonly string[];
  /** A timer's time just ran out: its label ("" for none). */
  timesUp?: { label: string } | null;
  /**
   * The board's session timer in its last minute, or just up, for a
   * facilitator (hooks/use-session-timer's useSessionTimerStatus, which
   * decides when and for whom): the time left (0: up), and while it runs
   * the moment it ends on this client's clock, for the slot to count to.
   */
  sessionTimer?: { leftMs: number; endsAt: number | null } | null;
  /**
   * A board note (lib/board-note): its words, and its button's label and
   * name in place of OK.
   */
  note?: { text: string; action?: { label: string; name: string } } | null;
  /**
   * Presentation mode is on: the slides are all the board shows, so the
   * slot keeps off them, but for an open mic (nothing else shows it on a
   * compact board).
   */
  presenting?: boolean;
}

export type BoardStatusId =
  | "reconnect"
  | "connector"
  | "voice"
  | "timesUp"
  | "note"
  | "following"
  | "spotlight"
  | "frameAlone"
  | "selectMore"
  | "sessionTimer"
  | "selection"
  | "tool"
  | "tagFilter";

export interface BoardStatus {
  id: BoardStatusId;
  /** What the slot says. */
  text: string;
  /**
   * Its one button: the visible label, and its accessible name. The name
   * starts with the label (WCAG 2.5.3), so "tap Done" works by voice.
   */
  action: { label: string; name: string };
  /**
   * What the board's live region says once as it appears, or null where
   * a live region of its own speaks already (the selection, the mic).
   */
  announce: string | null;
  /**
   * A clock the slot counts down each second in place of `text` (the
   * session timer's): when it reaches zero, on this client's clock (ms).
   */
  countdown?: number;
}

/** What the board's live region says as Select more turns on. */
export const SELECT_MORE_ANNOUNCEMENT = "Selecting more. Tap objects to add them, then Done.";

function plural(n: number, one: string): string {
  return `${n} ${one}${n === 1 ? "" : "s"}`;
}

/** The session timer's +1m, named in full (WCAG 2.5.3: it starts with what it shows). */
export const SESSION_TIMER_ADD_NAME = "+1m, add a minute to the session timer";

/** The status to show, or null for none. */
export function pickStatus(
  input: BoardStatusInput,
  opts: { compact: boolean; coarse?: boolean }
): BoardStatus | null {
  const { compact } = opts;
  // A finger taps; a mouse (wider screens, fine pointer) clicks.
  const touch = compact || opts.coarse === true;
  const micOpen = compact && input.voice !== null && !input.readOnly;
  if (input.presenting && !micOpen) return null;
  if (input.reconnect && !input.readOnly && !input.presenting) {
    const text = `${touch ? "Tap" : "Click"} the new ${input.reconnect} object`;
    return {
      id: "reconnect",
      text,
      action: { label: "Cancel", name: "Cancel the reconnect" },
      announce: text,
    };
  }
  if (touch && input.connector && !input.readOnly && !input.presenting) {
    // With a source picked (and ringed), Cancel drops it, the tool staying
    // on; with none, Cancel puts the tool away.
    const text = input.connector.from
      ? "Tap a second object"
      : "Tap the source object, then the target";
    return {
      id: "connector",
      text,
      action: { label: "Cancel", name: "Cancel the connector" },
      announce: text,
    };
  }
  if (micOpen) {
    return {
      id: "voice",
      text: input.voice === "connecting" ? "Opening mic" : "Listening",
      action: { label: "Stop", name: "Stop voice input" },
      announce: null,
    };
  }
  if (input.timesUp) {
    const { label } = input.timesUp;
    // A viewer can't add the minute: its button only puts the line away.
    return {
      id: "timesUp",
      text: label ? `Time's up · ${label}` : "Time's up",
      action: input.readOnly
        ? { label: "OK", name: "OK, dismiss" }
        : { label: "+1m", name: "+1m, add a minute" },
      announce: label ? `Time's up: ${label}` : "Time's up",
    };
  }
  if (input.note && !input.presenting) {
    const { text, action } = input.note;
    return {
      id: "note",
      text,
      action: action
        ? { label: action.label, name: action.name }
        : { label: "OK", name: "OK, dismiss the note" },
      announce: text,
    };
  }
  if (compact && input.following) {
    const text = `Following ${input.following}`;
    return {
      id: "following",
      text,
      action: { label: "Stop", name: `Stop following ${input.following}` },
      announce: text,
    };
  }
  if (compact && input.spotlight) {
    return {
      id: "spotlight",
      text: "Spotlight on",
      action: { label: "Dismiss", name: "Dismiss the spotlight" },
      announce: "Someone spotlighted part of the board.",
    };
  }
  if (input.frameAlone && !input.readOnly) {
    return {
      id: "frameAlone",
      text: "Frame moves alone",
      action: { label: "Cancel", name: "Cancel, the frame moves with its contents" },
      announce: "The frame's next move leaves its contents where they are.",
    };
  }
  if (input.selectMore && !input.readOnly) {
    return {
      id: "selectMore",
      text:
        compact && input.selectionCount > 0
          ? `Selecting more · ${input.selectionCount}`
          : "Selecting more",
      action: { label: "Done", name: "Done" },
      announce: SELECT_MORE_ANNOUNCEMENT,
    };
  }
  // A facilitator's: the board passes it only to one, on a compact board
  // (where the pill's own +1m is a tap away in its sheet), never while
  // presenting. Its time's up is said by its alarm (use-session-timer),
  // its countdown never: a second's change would talk over the board.
  if (compact && input.sessionTimer) {
    const { leftMs, endsAt } = input.sessionTimer;
    return {
      id: "sessionTimer",
      text: leftMs > 0 ? formatTimerLeft(leftMs) : "Time's up",
      action: { label: "+1m", name: SESSION_TIMER_ADD_NAME },
      announce: leftMs > 0 ? "Under a minute left on the session timer" : null,
      ...(leftMs > 0 && endsAt !== null ? { countdown: endsAt } : {}),
    };
  }
  // A touch screen wider than a phone (a tablet) has no hover to say who
  // wrote a sticky, so the one selected says it here, as on a phone.
  const authorHere = touch && input.selectionCount === 1 && !!input.selectionAuthor;
  if (!compact && !authorHere) return null;
  if (input.selectionCount > 0) {
    return {
      id: "selection",
      text:
        input.selectionCount === 1 && input.selectionAuthor
          ? `1 selected · by ${input.selectionAuthor}`
          : `${input.selectionCount} selected`,
      action: { label: "Done", name: "Done, clear the selection" },
      announce: null,
    };
  }
  if (input.armedTool && !input.readOnly) {
    const text = `${input.armedTool} on`;
    return {
      id: "tool",
      text,
      action: { label: "Done", name: `Done, put ${input.armedTool} away` },
      announce: text,
    };
  }
  if (input.tagFilter.length > 0) {
    const text =
      input.tagFilter.length === 1
        ? `Filtered by ${input.tagFilter[0]}`
        : `Filtered by ${plural(input.tagFilter.length, "tag")}`;
    return {
      id: "tagFilter",
      text,
      action: { label: "Clear", name: "Clear the tag filter" },
      announce: text,
    };
  }
  return null;
}
