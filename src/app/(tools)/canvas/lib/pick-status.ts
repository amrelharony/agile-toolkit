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
 *  10. private writing on: a facilitator's count of hidden notes and
 *      Reveal, everyone else's word that only they see theirs (PR 16)
 *  11. a dot vote: a voter's dots left, a facilitator's count of who
 *      voted, the reveal (PR 15)
 *  12. private writing's "Notes revealed", a moment as it ends; then the
 *      notes it left hidden, for a facilitator: Reveal while their
 *      writers are here, Delete once they have gone
 *  13. what is selected
 *  14. a tool armed
 *  15. a tag filter
 *  16. a dot vote this person has said Done to, with the way back in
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
 * A dot vote is a mode too, and the slot's button is its one way on
 * (Done, Reveal) on a compact board, but it lasts minutes where those
 * above it last seconds or were just turned on by this person (Select
 * more, Move frame alone) or by someone they follow: it waits under them,
 * as it does under the session timer's last minute, which runs out once
 * and is often the vote's own clock. It comes over the selection, an
 * armed tool and a tag filter, which have other ways out: while a phone
 * votes its selection bar steps aside, and the slot says what is going
 * on. Once this person says Done, the vote only waits for the way back
 * in ("Dot vote on · Vote"), under everything else.
 *
 * Private writing sits where a dot vote does, and for the same reasons:
 * it lasts minutes, under what lasts seconds or was just turned on, and
 * under the session timer's last minute (often its own clock); over the
 * selection, an armed tool and a tag filter, whose ways out are
 * elsewhere (a phone's selection bar stays, as it does for a
 * facilitator's vote: writing is editing). The two never run together
 * (each refuses to start while the other is on), so while it is on it
 * simply comes first. What it leaves hidden once it is off (a reload, a
 * room that emptied) is a facilitator's to clear, and waits under a dot
 * vote, which runs once and is everyone's. Everyone but a facilitator
 * puts their line away with OK; it says nothing they need again.
 *
 * Each has one action (Cancel, Stop, +1m, OK, Done, Reveal, Delete,
 * Clear). Wider screens keep their own banner, pill and chips, so there
 * only Move frame alone, Select more, a dot vote, private writing, a
 * Reconnect (which has no banner),
 * a timer's time up and a board note show here, as Select more's pill
 * always did; private writing's gives way to the connector's banner,
 * which stands in the slot's place and shows only while it is empty (with
 * a mouse, the connector armed: Esc or the tool rail puts it away). A dot
 * vote's stays, the banner just above it (PR 17): its Reveal, Results or
 * Done is the vote's one way on, and a vote outlasts a connector; on a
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
  /** A dot vote running (hooks/use-dot-vote's), as this person takes part in it. */
  dotVote?: DotVoteStatusInput | null;
  /** Private writing on, or notes it left hidden (hooks/use-private-writing's). */
  privateWriting?: PrivateWritingStatusInput | null;
  /**
   * Presentation mode is on: the slides are all the board shows, so the
   * slot keeps off them, but for an open mic (nothing else shows it on a
   * compact board).
   */
  presenting?: boolean;
}

/** A dot vote, as the slot reads it. */
export interface DotVoteStatusInput {
  /** Runs it (the owner, a co-facilitator): who voted, and Reveal. */
  facilitator: boolean;
  /** Places dots (an editor or a commenter; a viewer doesn't). */
  canVote: boolean;
  /** Placing dots now: from the start until Done, or the reveal. */
  voting: boolean;
  /** This person's dots left. */
  left: number;
  /** Who has voted, of those who can (lib/whiteboard/dot-vote's dotVoteTurnout). */
  voted: number;
  voters: number;
  revealed: boolean;
  /** The reveal's line put away here (its OK). */
  dismissed?: boolean;
}

/** Private writing, as the slot reads it. */
export interface PrivateWritingStatusInput {
  /** On (started, not yet revealed); else notes it left hidden. */
  on: boolean;
  /** Runs it (the owner, a co-facilitator): the count, and Reveal or Delete. */
  facilitator: boolean;
  /** Writes notes of their own (an editor); a viewer or commenter only reads. */
  canWrite: boolean;
  /** Private notes on the board while it is on; once off, those whose writers are here. */
  hidden: number;
  /** Once off, the hidden notes whose writers have all gone (their words went with them). */
  gone: number;
  /** Just revealed, as this person saw it happen: the line that says so, for a moment. */
  revealed?: boolean;
  /** Its line put away here (OK). */
  dismissed?: boolean;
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
  | "privateWriting"
  | "dotVote"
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

/** What the board's live region says as a dot vote reaches a voter. */
export const DOT_VOTE_ANNOUNCEMENT = "Dot vote on. Add your dots to the stickies, then Done.";

/**
 * A dot vote's line while it holds the slot: a voter's dots left, a
 * facilitator's count of who voted and Reveal, then the reveal. Null when
 * it waits (a voter who said Done) or there is nothing to show.
 *
 * It lasts the vote beside Amr on a phone, so, as private writing's, each
 * line shares one row with its button on a 375 px phone at two-digit
 * counts: a facilitator who votes too reads "12/15 voted · 10 left" (the
 * Find bar's "3/12" count). The slot wraps it as it does a note's
 * (board-status-slot), never cutting its counts, should one run longer.
 */
function dotVoteStatus(vote: DotVoteStatusInput): BoardStatus | null {
  if (vote.revealed) {
    if (vote.facilitator) {
      return {
        id: "dotVote",
        text: "Votes revealed",
        action: { label: "Results", name: "Results: sort or pick the top voted" },
        announce: "Votes revealed",
      };
    }
    if (vote.dismissed) return null;
    return {
      id: "dotVote",
      text: "Votes revealed",
      action: { label: "OK", name: "OK, dismiss" },
      announce: "Votes revealed",
    };
  }
  const left = `${vote.left} left`;
  if (vote.facilitator) {
    const voted = `${vote.voted}/${vote.voters} voted`;
    return {
      id: "dotVote",
      text: vote.canVote && vote.voting ? `${voted} · ${left}` : voted,
      action: { label: "Reveal", name: "Reveal everyone's votes" },
      announce: "Dot vote on",
    };
  }
  if (!vote.canVote || !vote.voting) return null;
  return {
    id: "dotVote",
    text: `Voting · ${left}`,
    action: { label: "Done", name: "Done voting" },
    announce: DOT_VOTE_ANNOUNCEMENT,
  };
}

/** A dot vote this person said Done to: the way back in, under everything else. */
function dotVoteWaiting(vote: DotVoteStatusInput | null | undefined): BoardStatus | null {
  if (!vote || vote.revealed || vote.facilitator || !vote.canVote || vote.voting) return null;
  return {
    id: "dotVote",
    text: "Dot vote on",
    action: { label: "Vote", name: "Vote, change your dots" },
    announce: null,
  };
}

/** What the board's live region says as private writing reaches a writer. */
export const PRIVATE_WRITING_ANNOUNCEMENT =
  "Private writing on. Only you see your new notes until the reveal.";

/** Reveal, named in full (WCAG 2.5.3: it starts with what it shows). */
export const PRIVATE_REVEAL_NAME = "Reveal everyone's private notes";

/** What the slot says, and the board's live region with it, as the notes are revealed. */
export const NOTES_REVEALED = "Notes revealed";

/**
 * Private writing's line: a facilitator's count of hidden notes and
 * Reveal while it is on, then what it left hidden (Reveal while their
 * writers are here, Delete once they've gone); everyone else's word that
 * only they see theirs, until they put it away; and everyone's "Notes
 * revealed" as it ends. Null for nothing to say.
 *
 * It lasts minutes beside Amr on a phone, so each line is short enough
 * to share one row with its button on a 375 px phone; the slot wraps it
 * as it does a note's (board-status-slot), never cutting its count.
 */
function privateWritingStatus(pw: PrivateWritingStatusInput): BoardStatus | null {
  if (pw.on) {
    if (pw.facilitator) {
      return {
        id: "privateWriting",
        text: `Writing · ${pw.hidden} hidden`,
        action: { label: "Reveal", name: PRIVATE_REVEAL_NAME },
        announce: "Private writing on",
      };
    }
    if (pw.dismissed) return null;
    return pw.canWrite
      ? {
          id: "privateWriting",
          text: "Only you see your notes",
          action: { label: "OK", name: "OK, dismiss" },
          announce: PRIVATE_WRITING_ANNOUNCEMENT,
        }
      : {
          id: "privateWriting",
          text: "Notes hidden until reveal",
          action: { label: "OK", name: "OK, dismiss" },
          announce: "Private writing on. Notes stay hidden until the reveal.",
        };
  }
  if (pw.revealed) {
    return {
      id: "privateWriting",
      text: NOTES_REVEALED,
      action: { label: "OK", name: "OK, dismiss" },
      announce: NOTES_REVEALED,
    };
  }
  if (!pw.facilitator) return null;
  if (pw.hidden > 0) {
    const text = `${plural(pw.hidden, "note")} still hidden`;
    return {
      id: "privateWriting",
      text,
      action: { label: "Reveal", name: PRIVATE_REVEAL_NAME },
      announce: text,
    };
  }
  if (pw.gone > 0) {
    const text = pw.gone === 1 ? "A writer left 1 hidden" : `Writers left ${pw.gone} hidden`;
    return {
      id: "privateWriting",
      text,
      action: {
        label: "Delete",
        name: `Delete ${pw.gone === 1 ? "the hidden note" : "the hidden notes"}`,
      },
      announce: text,
    };
  }
  return null;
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
  // Every width's, as Select more is: a wider screen has no other line
  // for it. Private writing's not over a mouse's connector banner, in the
  // slot's place; a dot vote's is, the banner above it (WhiteboardCanvas).
  const mouseConnector = !touch && !!input.connector && !input.readOnly;
  // Private writing on first: a dot vote never runs with it. What it left
  // hidden waits under a vote.
  const writing =
    input.privateWriting && !mouseConnector ? privateWritingStatus(input.privateWriting) : null;
  if (writing && input.privateWriting?.on) return writing;
  const vote = input.dotVote ? dotVoteStatus(input.dotVote) : null;
  if (vote) return vote;
  if (writing) return writing;
  const waiting = dotVoteWaiting(input.dotVote);
  // A touch screen wider than a phone (a tablet) has no hover to say who
  // wrote a sticky, so the one selected says it here, as on a phone.
  const authorHere = touch && input.selectionCount === 1 && !!input.selectionAuthor;
  if (!compact && !authorHere) return waiting;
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
  return waiting;
}
