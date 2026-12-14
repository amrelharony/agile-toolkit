"use client";

import { useSyncExternalStore } from "react";

/**
 * The board's notes: a word on what a press did to the board, or why it
 * did nothing ("Already tidy", "Nothing to tidy: a group moves as one").
 * They show in the board's status slot (components/board-status-slot,
 * lib/pick-status), not as toasts: /canvas is a quiet route, where an info
 * toast is held until the visitor leaves the page (lib/notify/policy), so
 * a toast would say it on another page, out of context. The slot shows on
 * every width and on the guest board, keeps clear of Amr, and is said by
 * the board's live region.
 *
 * Notes said in the same task (before a microtask runs) are one line,
 * joined with " · ", each text once, keeping the first action. A note
 * shows for NOTE_MS, or NOTE_ACTION_MS with an action to press; a newer
 * note takes its place and starts the clock again. The board takes it away
 * as it changes boards or goes (WhiteboardCanvas). Its clock stops while
 * the pointer is on the slot or its button has focus (holdBoardNote), as
 * a toast's did, so it never goes from under a hand reaching for it.
 */

/** How long a note shows, ms. */
export const NOTE_MS = 5000;
/** How long a note with an action shows, ms: time to reach its button. */
export const NOTE_ACTION_MS = 8000;

/** A note's one button ("Tidy up instead"), in place of its OK. */
export interface BoardNoteAction {
  /** The visible label. */
  label: string;
  /** Its accessible name, starting with the label (WCAG 2.5.3). */
  name: string;
  onClick: () => void;
}

export interface BoardNote {
  /** What the slot says. */
  text: string;
  action?: BoardNoteAction;
  /**
   * Which note this is: each one shown has its own, so the same words said
   * again (Tidy twice, "Already tidy") are a new note, which the board's
   * live region says again.
   */
  seq: number;
}

let current: BoardNote | null = null;
let shown = 0;
/** Notes said in this task, shown as one when it ends. */
let pending: { texts: string[]; action?: BoardNoteAction } | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
/** When the showing note's clock runs out (Date.now()). */
let endsAt = 0;
/** The time its clock had left as it was held, or null while it runs. */
let heldLeft: number | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function emit() {
  listeners.forEach((listener) => listener());
}

function startClock(ms: number) {
  endsAt = Date.now() + ms;
  timer = setTimeout(() => {
    timer = null;
    current = null;
    emit();
  }, ms);
}

function show(note: BoardNote | null) {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  heldLeft = null;
  current = note;
  if (note) startClock(note.action ? NOTE_ACTION_MS : NOTE_MS);
  emit();
}

function flush() {
  const said = pending;
  pending = null;
  // Taken away before it showed (the board went).
  if (!said) return;
  shown += 1;
  show({
    text: said.texts.join(" · "),
    ...(said.action ? { action: said.action } : {}),
    seq: shown,
  });
}

/**
 * Says `text` in the board's status slot, with `action` as its button
 * (else OK). Shown once this task ends, with whatever else it says.
 */
export function sayBoardNote(text: string, action?: BoardNoteAction): void {
  if (!pending) {
    pending = { texts: [] };
    queueMicrotask(flush);
  }
  if (!pending.texts.includes(text)) pending.texts.push(text);
  if (action && !pending.action) pending.action = action;
}

/**
 * Takes the note away: `note` only if it still shows (a note its own
 * button replaced stays), or with none given, whatever shows or is about
 * to (the board changed).
 */
export function dismissBoardNote(note?: BoardNote): void {
  if (note) {
    if (current === note) show(null);
    return;
  }
  pending = null;
  if (current) show(null);
}

/**
 * Stops the showing note's clock: the pointer is on the slot, or its
 * button has focus. A newer note starts its own clock (the slot holds
 * that one too, if it still has the pointer or focus).
 */
export function holdBoardNote(): void {
  if (!current || timer === null) return;
  clearTimeout(timer);
  timer = null;
  heldLeft = Math.max(0, endsAt - Date.now());
}

/** Starts a held note's clock again, with the time it had left. */
export function releaseBoardNote(): void {
  if (!current || heldLeft === null) return;
  const left = heldLeft;
  heldLeft = null;
  startClock(left);
}

/** The note showing, or null. */
export function getBoardNote(): BoardNote | null {
  return current;
}

/** The note showing, or null, for the board's status. */
export function useBoardNote(): BoardNote | null {
  return useSyncExternalStore(subscribe, getBoardNote, () => null);
}
