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
 * joined with " · ", each text once, keeping the first action, as long as
 * that line keeps to two on a 320 px phone (noteFits): beyond that the
 * slot would clamp it and cut the rest, so what doesn't fit is the next
 * note, shown as the one before it goes (its clock, or its OK), and an
 * action keeps to its own words. A note shows for NOTE_MS, or
 * NOTE_ACTION_MS with an action to press; a newer note takes its place,
 * and that of any waiting after it, and starts the clock again. The board
 * takes them away as it changes boards or goes (WhiteboardCanvas). Its
 * clock stops while the pointer is on the slot or its button has focus
 * (holdBoardNote), as a toast's did, so it never goes from under a hand
 * reaching for it.
 */

/** How long a note shows, ms. */
export const NOTE_MS = 5000;
/** How long a note with an action shows, ms: time to reach its button. */
export const NOTE_ACTION_MS = 8000;

/**
 * The characters one line of a note holds on a 320 px phone: the slot is
 * as wide as the bottom row beside Amr's corner there (192 px), 170 px
 * inside its border, pl-3 and pr-2, and its font-mono text-xs advances
 * 7.2 px a character (test/canvas/board-status-slot's fit table).
 */
export const NOTE_LINE_CHARS = 23;

/**
 * The lines `text` wraps to at NOTE_LINE_CHARS a line, broken at spaces
 * as the slot breaks it (a word longer than a line is broken inside it,
 * break-words).
 */
export function noteLines(text: string): number {
  let lines = 0;
  let line = 0;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const w = Array.from(word).length;
    if (line > 0 && line + 1 + w <= NOTE_LINE_CHARS) {
      line += 1 + w;
      continue;
    }
    lines += Math.max(1, Math.ceil(w / NOTE_LINE_CHARS));
    line = w % NOTE_LINE_CHARS || Math.min(w, NOTE_LINE_CHARS);
  }
  return Math.max(1, lines);
}

/** `text` keeps to the slot's two lines on a 320 px phone (it clamps a third away). */
export function noteFits(text: string): boolean {
  return noteLines(text) <= 2;
}

/** The longest name a note says in full, characters (an ellipsis takes the last). */
export const NOTE_NAME_MAX = 10;

/**
 * A teammate's name as a note says it: in full up to NOTE_NAME_MAX
 * characters, else cut there with an ellipsis, so a long name never
 * takes a note to a third line ("Alexandra…").
 */
export function noteName(name: string): string {
  const chars = Array.from(name.trim());
  if (chars.length <= NOTE_NAME_MAX) return chars.join("");
  return `${chars
    .slice(0, NOTE_NAME_MAX - 1)
    .join("")
    .trimEnd()}…`;
}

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

/** A note as said: its words, and its button's action if it has one. */
interface Said {
  text: string;
  action?: BoardNoteAction;
}

let current: BoardNote | null = null;
let shown = 0;
/** Notes said in this task, shown as one (or more, noteFits) when it ends. */
let pending: Said[] | null = null;
/** Notes said with the one showing that didn't fit beside it: each shows as the one before goes. */
let waiting: Said[][] = [];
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
    showNext();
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

/** One note of what was said together: as one line, with its first action. */
function showSaid(said: readonly Said[] | undefined) {
  if (!said || said.length === 0) {
    show(null);
    return;
  }
  shown += 1;
  const action = said.find((s) => s.action)?.action;
  show({
    text: said.map((s) => s.text).join(" · "),
    ...(action ? { action } : {}),
    seq: shown,
  });
}

/** The note waiting after the one that went, or none. */
function showNext() {
  showSaid(waiting.shift());
}

/**
 * What was said together, as the notes it shows as: in order, each joined
 * to the one before while the line still fits (noteFits) and has at most
 * one action, so a second action keeps to its own words.
 */
function asNotes(said: readonly Said[]): Said[][] {
  const notes: Said[][] = [];
  for (const s of said) {
    const last = notes[notes.length - 1];
    const joined = last ? [...last, s].map((x) => x.text).join(" · ") : "";
    if (last && noteFits(joined) && !(s.action && last.some((x) => x.action))) last.push(s);
    else notes.push([s]);
  }
  return notes;
}

function flush() {
  const said = pending;
  pending = null;
  // Taken away before it showed (the board went).
  if (!said) return;
  const [first, ...rest] = asNotes(said);
  waiting = rest;
  showSaid(first);
}

/**
 * Says `text` in the board's status slot, with `action` as its button
 * (else OK). Shown once this task ends, with whatever else it says.
 */
export function sayBoardNote(text: string, action?: BoardNoteAction): void {
  if (!pending) {
    pending = [];
    queueMicrotask(flush);
  }
  const same = pending.find((s) => s.text === text);
  if (!same) pending.push(action ? { text, action } : { text });
  else if (action && !same.action) same.action = action;
}

/**
 * Takes the note away: `note` only if it still shows (a note its own
 * button replaced stays), the next said with it in its place; or with
 * none given, whatever shows or is about to, and what waits (the board
 * changed).
 */
export function dismissBoardNote(note?: BoardNote): void {
  if (note) {
    if (current !== note) return;
    // A newer note is said in this task (its button's action said it):
    // it takes the place of what waited too.
    if (pending) {
      waiting = [];
      show(null);
    } else showNext();
    return;
  }
  pending = null;
  waiting = [];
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
