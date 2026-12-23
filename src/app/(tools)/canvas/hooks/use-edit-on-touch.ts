"use client";

import { useCallback } from "react";
import { isTextEntryTarget } from "@/lib/whiteboard/keyboard";
import { useCanvasStore } from "../use-canvas-store";
import { typistOf } from "../lib/board-typing";

/**
 * Raising a touch screen's keyboard as an object's editor opens.
 *
 * iOS raises its keyboard only for a field focused in the person's own
 * gesture, inside the tap's event handler. An object's editor mounts a
 * render later (Tiptap's later still) and focuses itself from an effect
 * or a timer: out of the gesture, so the keyboard stayed down and a
 * second tap on the text was needed. beginTouchEdit focuses a hidden
 * 16 px field (components/keyboard-proxy) there and then, in the
 * gesture; the keyboard comes up for it, and stays up as the editor
 * takes focus from it, which iOS allows once a keyboard is up. What is
 * typed into the proxy in between goes on into the editor.
 *
 * Every way into editing calls it: the board's setEditingObjectId goes
 * through useEditOnTouch, and a table moving its cell editor calls it
 * itself. Only a press by a finger or a pen counts: a mouse or a
 * keyboard edits as it always did, the editor focusing itself.
 */

/** Marks the keyboard proxy (tests, and focus traps that let focus go to it). */
export const KEYBOARD_PROXY_ATTR = "data-keyboard-proxy";
export const KEYBOARD_PROXY_SELECTOR = `[${KEYBOARD_PROXY_ATTR}]`;

/** How long the proxy waits for the editor to take focus, ms. */
export const PROXY_HOLD_MS = 1000;

let proxy: HTMLTextAreaElement | null = null;
/** The kind of pointer that last pressed on the page, while a proxy is mounted. */
let lastPointer: string | null = null;
/** The object whose editor the proxy is holding the keyboard for. */
let holdingFor: string | null = null;
let holdTimer: ReturnType<typeof setTimeout> | null = null;

function onPointerDown(e: PointerEvent) {
  lastPointer = e.pointerType || null;
}

/**
 * Puts `el` in as the board's keyboard proxy (KeyboardProxy, while it's
 * mounted), and starts telling a finger's or a pen's press from a mouse's.
 * Returns the undo.
 */
export function registerKeyboardProxy(el: HTMLTextAreaElement): () => void {
  proxy = el;
  document.addEventListener("pointerdown", onPointerDown, true);
  return () => {
    document.removeEventListener("pointerdown", onPointerDown, true);
    if (proxy === el) {
      proxy = null;
      lastPointer = null;
      holdingFor = null;
      clearHold();
    }
  };
}

function clearHold() {
  if (holdTimer !== null) clearTimeout(holdTimer);
  holdTimer = null;
}

/** The proxy gave up focus (to the editor, or anywhere): it holds nothing now. */
export function proxyLetGo(): void {
  clearHold();
  holdingFor = null;
}

/** Whether the last press on the page was a finger's or a pen's. */
export function lastPressWasTouch(): boolean {
  return lastPointer === "touch" || lastPointer === "pen";
}

/** The field an object's editor has, once it's in the page. */
function editorField(id: string): HTMLElement | null {
  const scope = Array.from(document.querySelectorAll("[data-canvas-object-id]")).find(
    (el) => el.getAttribute("data-canvas-object-id") === id
  );
  return (
    scope?.querySelector<HTMLElement>(
      'textarea, input:not([type=checkbox]):not([type=radio]), [contenteditable="true"]'
    ) ?? null
  );
}

/**
 * Lets the keyboard go: the proxy gives up focus, to the object's editor
 * if it's there by now, else to nothing (the board takes it back, as it
 * does when an edit ends).
 */
export function releaseKeyboardProxy(): void {
  clearHold();
  const el = proxy;
  const id = holdingFor;
  holdingFor = null;
  if (!el || document.activeElement !== el) return;
  const field = id && useCanvasStore.getState().editingObjectId === id ? editorField(id) : null;
  if (field) field.focus({ preventScroll: true });
  else el.blur();
}

/**
 * Raises the keyboard for `id`'s editor, now, in the gesture under way:
 * focuses the proxy, if the last press was a finger's or a pen's and a
 * proxy is mounted. Does nothing while a field of `id`'s editor already
 * has focus (a mind-map node promoted as it's edited), unless `force`
 * (a table's cell editor moving on, whose field goes as the next mounts).
 * Returns whether the proxy took focus.
 */
export function beginTouchEdit(id: string, opts: { force?: boolean } = {}): boolean {
  const el = proxy;
  if (!el || !el.isConnected || !lastPressWasTouch()) return false;
  const active = document.activeElement;
  if (
    !opts.force &&
    active !== el &&
    isTextEntryTarget(active) &&
    useCanvasStore.getState().editingObjectId === id
  ) {
    return false;
  }
  holdingFor = id;
  clearHold();
  if (active !== el) {
    el.value = "";
    el.focus({ preventScroll: true });
  }
  // The editor takes focus from the proxy as it mounts; if it hasn't by
  // now, focus it, or let the keyboard go.
  holdTimer = setTimeout(() => {
    holdTimer = null;
    if (proxy === el && document.activeElement === el) releaseKeyboardProxy();
  }, PROXY_HOLD_MS);
  return document.activeElement === el;
}

/**
 * The board's setEditingObjectId, for every way into editing it hands
 * out: an id raises the keyboard first (beginTouchEdit), in the gesture
 * that opens the editor.
 */
export function useEditOnTouch(
  setEditingObjectId: (id: string | null) => void
): (id: string | null) => void {
  return useCallback(
    (id: string | null) => {
      if (id !== null && typistOf(id) === null) beginTouchEdit(id);
      setEditingObjectId(id);
    },
    [setEditingObjectId]
  );
}

/**
 * Types `text` into `field` at its selection, as if typed there: what went
 * into the proxy before the editor took focus. execCommand keeps it on
 * the field's own undo; a field it can't reach gets it set directly, with
 * the input event React's onChange listens for.
 */
export function typeInto(field: Element, text: string): void {
  if (!text) return;
  const exec = typeof document.execCommand === "function";
  if (field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) {
    if (exec && document.activeElement === field && document.execCommand("insertText", false, text))
      return;
    const start = field.selectionStart ?? field.value.length;
    const end = field.selectionEnd ?? field.value.length;
    field.setRangeText(text, start, end, "end");
    field.dispatchEvent(new Event("input", { bubbles: true }));
    return;
  }
  if (field instanceof HTMLElement && field.isContentEditable && exec) {
    document.execCommand("insertText", false, text);
  }
}
