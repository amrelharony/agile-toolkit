"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { WhiteboardObject, WhiteboardSticky } from "@/lib/stores/workspace-types";
import {
  hiddenNotes,
  isMyPrivate,
  newPrivateWriting,
  revealedCopy,
  revealedPrivateWriting,
} from "@/lib/whiteboard/private-writing";
import {
  nextPrivateStash,
  privateStashKey,
  readPrivateStash,
  writePrivateStash,
} from "@/lib/whiteboard/private-stash";
import { privateWritingOn } from "@/lib/whiteboard/session";
import { changeBoardSession, useBoardSessionStore } from "@/lib/whiteboard/session-store";
import { startSessionTimer } from "@/lib/whiteboard/session-timer";
import type { UndoToken } from "../use-undo-stack";
import { useBoardPeopleStore } from "../lib/board-people";
import { sayBoardNote } from "../lib/board-note";
import type { PrivateWritingStatusInput } from "../lib/pick-status";
import { useBoardChromeStore } from "./use-board-chrome-store";

/**
 * Private writing on the canvas (Canvas round 2, PR 16): the session's
 * slot (lib/whiteboard/private-writing) as the board runs it.
 *
 * - A facilitator starts it (the Board menu, the board's own menu, a
 *   phone's Board sheet: private-writing-sheet), with the session timer
 *   if they like, and reveals it (the sheet, the status slot's Reveal).
 *   It never starts over a dot vote, nor a vote over it (use-dot-vote).
 * - The reveal is each writer's own: every client sends its own private
 *   notes again, `privateBy` gone and one version on, as one change, for
 *   as long as the record says revealed (an old client that hid one again
 *   is answered with it revealed again).
 * - A guest's words wait in its stash (lib/whiteboard/private-stash) for
 *   a reload. Only its own: the stash takes notes by `privateBy`, and
 *   lets each go once it is on the board revealed. Never all at once on
 *   the reveal: a guest back after it has the record before its notes
 *   (a join's answer), and they take their words from the stash.
 * - The status slot's line: a facilitator's count and Reveal while it is
 *   on; once it is off (a reload alone, a room that emptied: nothing is
 *   revealed by accident), what it left hidden, with Reveal while their
 *   writers are here and Delete once all have gone (their words went with
 *   them). Everyone else's says only they see theirs, until put away.
 * - A reveal takes its writers a moment (each client sends its own), so
 *   for REVEAL_GRACE_MS after one comes no note whose writer is here
 *   counts as left hidden; and everyone who saw the run end hears "Notes
 *   revealed", in the slot, for as long.
 */

/** A refusal: private writing doesn't start over a dot vote. */
export const END_VOTE_FIRST_NOTE = "End the dot vote first";
/** A refusal: a teammate's private note doesn't open in an editor here. */
export const HIDDEN_EDIT_NOTE = "Hidden until reveal: only its writer edits";
/**
 * A blank note a teammate wrote in first, while this person wrote in it
 * too: the teammate's now, and what was written here is a new note.
 */
export const WROTE_FIRST_NOTE = "Someone wrote first: yours is a new note";
/** A copy, a cut or a duplicate that left a teammate's private notes out. */
export const HIDDEN_COPY_NOTE = "Hidden until reveal: not copied";
/** What the session timer says it times, started with private writing. */
export const PRIVATE_WRITING_TIMER_LABEL = "Private writing";
/**
 * How long a reveal waits for its writers' copies (ms): a note whose
 * writer is here counts as left hidden only after it, and the slot says
 * "Notes revealed" for as long.
 */
export const REVEAL_GRACE_MS = 5_000;

/** The run this client revealed last, by id: its own reveal is one it saw happen. */
let ownReveal: string | null = null;

/**
 * Starts private writing for everyone, and the session timer with it
 * (`timerMs`) if asked, in one change: the slot keeps that run's id, for
 * the reveal to stop. Refused over a dot vote (END_VOTE_FIRST_NOTE).
 */
export function startPrivateWriting(timerMs?: number | null): boolean {
  const st = useBoardSessionStore.getState();
  if (!st.selfId || privateWritingOn(st.session)) return false;
  if (st.session?.vote) {
    sayBoardNote(END_VOTE_FIRST_NOTE);
    return false;
  }
  const timer = timerMs ? startSessionTimer(timerMs, PRIVATE_WRITING_TIMER_LABEL) : undefined;
  return changeBoardSession({
    privateWriting: newPrivateWriting(st.selfId, Date.now(), timer?.id),
    ...(timer ? { timer } : {}),
  });
}

/**
 * Reveals everyone's private notes: the run on now, or with none (notes
 * a run the board no longer has left hidden) a revealed one of its own.
 * The session timer the run's start sheet started goes with it, paused
 * or nudged since or not (the same run, by its id): it timed the writing.
 * One started on its own since is another run, and runs on.
 */
export function revealPrivateWriting(): boolean {
  const st = useBoardSessionStore.getState();
  if (!st.selfId) return false;
  const slot = st.session?.privateWriting;
  const on = slot && !slot.revealed ? slot : undefined;
  const next = revealedPrivateWriting(on, st.selfId, Date.now());
  const itsTimer = !!on?.timerId && st.session?.timer?.id === on.timerId;
  ownReveal = next.id;
  return changeBoardSession({ privateWriting: next, ...(itsTimer ? { timer: undefined } : {}) });
}

/**
 * Opens the Private writing sheet (a facilitator's): its start, or its
 * Reveal while it is on. Not over a dot vote, as startPrivateWriting says.
 */
export function openPrivateWritingSheet(): void {
  const session = useBoardSessionStore.getState().session;
  if (session?.vote && !privateWritingOn(session)) {
    sayBoardNote(END_VOTE_FIRST_NOTE);
    return;
  }
  useBoardChromeStore.getState().openSheet("privateWriting");
}

/** The room ids of the people here, this client's own among them. */
function useRoomIdsHere(selfId: string): ReadonlySet<string> {
  const people = useBoardPeopleStore((s) => s.people);
  return useMemo(() => {
    const out = new Set<string>([selfId]);
    people.forEach((p) => out.add(p.roomId ?? p.id));
    return out;
  }, [people, selfId]);
}

export interface PrivateWritingView {
  /** On: started and not yet revealed. */
  on: boolean;
  /** The private notes on the board (everyone's). */
  hidden: number;
  /**
   * Once off, the notes left hidden whose writers are here, for Reveal
   * (none while a reveal's copies are coming).
   */
  leftHere: number;
  /** Once off, the notes left hidden whose writers have all gone, for Delete (an editor's). */
  leftGone: number;
  /** Deletes those, as one undo step. */
  deleteGone: () => void;
  /** The status slot's input, or null for none. */
  status: PrivateWritingStatusInput | null;
  /** Its button: Reveal, Delete or OK. */
  onStatusAction: () => void;
}

/** Private writing on the open board, for its status slot and its reveal. */
export function usePrivateWriting(opts: {
  boardId: string;
  /** This client's room id. */
  selfId: string;
  /** The board's objects. */
  objects: readonly WhiteboardObject[];
  /** Runs the board: starts and reveals it. */
  facilitating: boolean;
  /** Edits the board: writes notes, and reveals its own. */
  canEdit: boolean;
  /** Keeps its own words for a reload (a guest, whose board isn't saved here). */
  stash: boolean;
  upsertMany: (objects: WhiteboardObject[]) => void;
  removeMany: (ids: string[]) => void;
  pushSnapshot: () => UndoToken | null;
  /** Offers the undo of a change (Delete's): its label and step. */
  onUndoable?: (label: string, token: UndoToken | null) => void;
}): PrivateWritingView {
  const {
    boardId,
    selfId,
    objects,
    facilitating,
    canEdit,
    stash,
    upsertMany,
    removeMany,
    pushSnapshot,
    onUndoable,
  } = opts;
  const slot = useBoardSessionStore((st) =>
    st.boardId === boardId ? (st.session?.privateWriting ?? null) : null
  );
  const on = slot !== null && slot.revealed !== true;

  // A guest's own words, kept as they change (and as a note comes back
  // from the room after a reload, its words from here).
  const kept = useRef<{
    key: string;
    json: string;
    words: ReturnType<typeof readPrivateStash>;
  } | null>(null);
  useEffect(() => {
    if (!stash || !selfId) return;
    const key = privateStashKey(boardId, selfId);
    let was = kept.current;
    if (was?.key !== key) {
      const words = readPrivateStash(boardId, selfId);
      was = { key, words, json: JSON.stringify(words) };
    }
    const words = nextPrivateStash(was.words, objects, boardId, selfId);
    const json = JSON.stringify(words);
    if (json !== was.json) writePrivateStash(boardId, selfId, words);
    kept.current = { key, words, json };
  }, [stash, boardId, selfId, objects]);

  // The reveal: this client's own notes go out with their words, as one
  // change, whenever the record says revealed and one is still private
  // (a guest's back from the room after a reload too: the stash lets
  // them go once they are out).
  useEffect(() => {
    if (!slot?.revealed || !selfId || !canEdit) return;
    const mine = objects.filter(
      (o): o is WhiteboardSticky => o.type === "sticky" && isMyPrivate(o, selfId)
    );
    if (mine.length === 0) return;
    const now = new Date().toISOString();
    upsertMany(mine.map((o) => revealedCopy(o, selfId, now)));
  }, [slot, selfId, canEdit, objects, upsertMany]);

  const here = useRoomIdsHere(selfId);
  const notes = useMemo(() => hiddenNotes(objects, here), [objects, here]);
  const hidden = notes.here.length + notes.gone.length;

  // A reveal as it comes (its run's id), for REVEAL_GRACE_MS: its writers
  // here are sending their notes, so none counts as left hidden yet. Seen
  // happen (the run was on here, or this client revealed it), the slot
  // says so; one that came revealed (a join after it) goes unsaid.
  const [seenSlot, setSeenSlot] = useState(slot);
  const [reveal, setReveal] = useState<{ id: string; seen: boolean } | null>(null);
  if (slot !== seenSlot) {
    setSeenSlot(slot);
    if (slot?.revealed && !(seenSlot?.id === slot.id && seenSlot.revealed)) {
      setReveal({ id: slot.id, seen: seenSlot?.id === slot.id || ownReveal === slot.id });
    }
  }
  useEffect(() => {
    if (!reveal) return;
    const t = setTimeout(() => setReveal(null), REVEAL_GRACE_MS);
    return () => clearTimeout(t);
  }, [reveal]);
  const revealing = reveal !== null && slot?.revealed === true && reveal.id === slot.id;

  // What it left hidden, once off: their writers here are sending them
  // while a reveal comes, so none of theirs is left yet; deleting those
  // whose writers have gone is an edit.
  const leftHere = on || revealing ? 0 : notes.here.length;
  const leftGone = on || !canEdit ? 0 : notes.gone.length;

  // A line put away (OK): everyone else's while it is on, by its run's
  // id; anyone's "Notes revealed", by `${id}:revealed`.
  const [dismissed, setDismissed] = useState<string | null>(null);

  const status = useMemo((): PrivateWritingStatusInput | null => {
    if (on) {
      return {
        on: true,
        facilitator: facilitating,
        canWrite: canEdit,
        hidden,
        gone: 0,
        ...(dismissed === slot?.id ? { dismissed: true } : {}),
      };
    }
    if (revealing && reveal?.seen && dismissed !== `${slot?.id}:revealed`) {
      return {
        on: false,
        revealed: true,
        facilitator: facilitating,
        canWrite: canEdit,
        hidden: 0,
        gone: 0,
      };
    }
    if (!facilitating || leftHere + leftGone === 0) return null;
    return { on: false, facilitator: true, canWrite: canEdit, hidden: leftHere, gone: leftGone };
  }, [on, facilitating, canEdit, hidden, dismissed, slot, revealing, reveal, leftHere, leftGone]);

  const latest = useRef({ status, slot, gone: notes.gone });
  latest.current = { status, slot, gone: notes.gone };
  // Their words went with their writers: all there is to do is delete
  // what's left (an undo step, as any delete).
  const deleteGone = useCallback(() => {
    const { gone } = latest.current;
    if (gone.length === 0 || !canEdit) return;
    const token = pushSnapshot();
    removeMany(gone.map((o) => o.id));
    onUndoable?.(
      gone.length === 1 ? "Deleted a hidden note" : `Deleted ${gone.length} hidden notes`,
      token
    );
  }, [canEdit, pushSnapshot, removeMany, onUndoable]);
  const onStatusAction = useCallback(() => {
    const { status: now, slot: run } = latest.current;
    if (!now) return;
    if (now.on) {
      if (now.facilitator) revealPrivateWriting();
      else if (run) setDismissed(run.id);
      return;
    }
    if (now.revealed) {
      if (run) setDismissed(`${run.id}:revealed`);
      return;
    }
    if (now.hidden > 0) {
      revealPrivateWriting();
      return;
    }
    deleteGone();
  }, [deleteGone]);

  return { on, hidden, leftHere, leftGone, deleteGone, status, onStatusAction };
}
