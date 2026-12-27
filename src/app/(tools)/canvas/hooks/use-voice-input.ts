"use client";

/**
 * Voice input → sticky (Phase 33).
 *
 * Tap the mic, dictate, and a sticky note with the transcript appears at
 * the centre of the current viewport. Built on the browser's built-in Web
 * Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) — no
 * external service, no network cost, no API key.
 *
 * Browser support:
 *   - Chrome / Edge: ✅ full support
 *   - Safari 14.1+: ✅ behind `webkit` prefix
 *   - Firefox: ❌ no support — the mic shows as a disabled button
 *
 * UX rules:
 *   - Start once to record → the mic glows red and announces
 *     "Listening…" via aria-live.
 *   - Stop (or Esc) commits the current transcript as a sticky.
 *   - Auto-stops on silence after ~2s — speech API fires `onend` and
 *     we commit whatever we got. If transcript is empty, no sticky.
 *
 * One owner: canvas-client calls this once and hands the result to the
 * mic's views, so a second trigger (the phone's top bar, say) can never
 * open a second recognizer. The views read the live state through
 * useVoiceInputState, so a dictation re-renders them, not the board
 * page that owns it. The recognizer lives as long as the board
 * page; it is dropped, uncommitted, when the board goes read-only or
 * away, as it was when the mic button unmounted.
 *
 * Why agile: retros and standups are the canonical "one person types
 * while everyone talks" scenario. Voice-to-sticky removes the bottleneck
 * — anyone can dictate their own card without context-switching.
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useWorkspaceStore } from "@/lib/stores/workspace-store";
import { emitSignal } from "@/lib/signals/signal-bus";
import { claimPanelEscape, escapeTakenAbove } from "@/lib/whiteboard/keyboard";
import { stickyContent } from "@/lib/whiteboard/paste-text";
import { selectToolStyles, useCanvasStore } from "../use-canvas-store";
import { pushBoardSnapshot } from "../use-undo-stack";
import { canvasAuthor } from "../lib/canvas-author";
import { centredRect, makeSticky } from "../lib/create-object";
import { placedNew } from "../lib/frame-membership";

// The Web Speech API surface is two interfaces (`SpeechRecognition`
// and `SpeechRecognitionEvent`) that TypeScript's lib.dom only ships
// behind unstable flags. We declare a tiny structural type that
// captures only what we use — narrower than `any` and tolerant of the
// `webkit` prefix.
interface MinimalSpeechRecognition extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((ev: { results: ArrayLike<SpeechResult> }) => void) | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: { error?: string; message?: string }) => void) | null;
}

/** One stretch of speech: the browser's guesses at it, best first, and
 * whether it is done with them. `isFinal` is on the stretch, never on a
 * guess. */
type SpeechResult = ArrayLike<{ transcript: string }> & { isFinal: boolean };

type SpeechRecognitionCtor = new () => MinimalSpeechRecognition;

/**
 * All the words heard since the mic opened: the final ones and those still
 * being worked out. An event carries every result so far, so they are read
 * afresh each time and none is counted twice. Chrome on Android may call a
 * half-heard stretch final and then send it again, longer, as the next one
 * ("we need", "we need a plan"): only the longer is kept.
 */
function wordsHeard(results: ArrayLike<SpeechResult>): { final: string; live: string } {
  const finals: string[] = [];
  let live = "";
  for (let i = 0; i < results.length; i++) {
    const text = results[i][0]?.transcript;
    if (!text) continue;
    if (!results[i].isFinal) live += text;
    else if (finals.length > 0 && text.startsWith(finals[finals.length - 1]))
      finals[finals.length - 1] = text;
    else finals.push(text);
  }
  // Desktop Chrome starts a new stretch with a space. Not every browser
  // does, and two sentences said with a pause would run together.
  const apart = (a: string, b: string) => !a || /\s$/.test(a) || /^\s/.test(b);
  const final = finals.reduce(
    (all, text) => (apart(all, text) ? all + text : `${all} ${text}`),
    ""
  );
  return { final, live };
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export interface VoiceInputOptions {
  /** Active board id — the sticky lands on this board. Null: no board, no mic. */
  boardId: string | null;
  /** Centre of the viewport in world coords — used as the drop point
   * so the sticky lands where the user is looking. Captured at the
   * moment the mic is tapped, NOT at commit time, so the sticky drops
   * where the user *was* looking rather than chasing the camera. */
  worldCenter: () => { x: number; y: number };
  /** When true, dictation is disabled (e.g. viewer / share-link mode). */
  readOnly?: boolean;
}

/**
 * What the dictation is doing now. It changes several times a second
 * while someone talks (every interim hypothesis), so it lives in a small
 * store that only the mic's views subscribe to (useVoiceInputState):
 * the owner, canvas-client, renders the whole board and never re-renders
 * for it.
 */
export interface VoiceInputState {
  /** Tapped, waiting for the mic to open (permission prompt, driver).
   * We do NOT claim "Listening" until the recognizer fires `onstart`. */
  connecting: boolean;
  /** The mic is open. */
  listening: boolean;
  /** The final transcript so far: a React-visible mirror, so the
   * `aria-live` region re-renders when new finals arrive. */
  liveText: string;
  /** The words not yet final. */
  interim: string;
  /** Why the last dictation failed, until dismissed or started again. */
  error: string | null;
}

const IDLE: VoiceInputState = {
  connecting: false,
  listening: false,
  liveText: "",
  interim: "",
  error: null,
};

/** The one dictation, as its owner holds it: what rarely changes, and the
 * calls its views make. The live state is read with useVoiceInputState. */
export interface VoiceInput {
  /** The browser can dictate (known once mounted; false on the server). */
  supported: boolean;
  /** Dictation is disabled (viewer / share-link mode). */
  readOnly: boolean;
  start: () => void;
  stop: () => void;
  dismissError: () => void;
  /** The live state's store (for useVoiceInputState). */
  subscribe: (listener: () => void) => () => void;
  getState: () => VoiceInputState;
}

function createVoiceStore() {
  let state = IDLE;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    /** Merges a patch; listeners hear only a real change. */
    set: (patch: Partial<VoiceInputState>) => {
      const keys = Object.keys(patch) as (keyof VoiceInputState)[];
      if (keys.every((k) => patch[k] === state[k])) return;
      state = { ...state, ...patch };
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** A mic view's read of the dictation; re-renders only that view. */
export function useVoiceInputState(voice: VoiceInput): VoiceInputState & {
  /** Connecting or listening: a tap now stops it. */
  active: boolean;
} {
  const state = useSyncExternalStore(voice.subscribe, voice.getState, () => IDLE);
  return { ...state, active: state.listening || state.connecting };
}

export function useVoiceInput({
  boardId,
  worldCenter,
  readOnly = false,
}: VoiceInputOptions): VoiceInput {
  const upsert = useWorkspaceStore((s) => s.upsertWhiteboardObject);
  const setSelection = useCanvasStore((s) => s.setSelection);

  const [supported, setSupported] = useState(false);
  const [store] = useState(createVoiceStore);
  const recognizerRef = useRef<MinimalSpeechRecognition | null>(null);
  const transcriptRef = useRef("");
  // Captured at start() time so commit lands where the user hit the
  // mic, not where they happen to be looking when onend fires.
  const startWorldRef = useRef<{ x: number; y: number } | null>(null);
  // The most recent `commitSticky` callback, refreshed on every render.
  // The recognizer's `onend` runs much later than the render that
  // installed it, so reading from a ref dodges the stale-closure trap
  // where `objects` / `stickyColor` / `worldCenter` snapshot at start().
  const commitStickyRef = useRef<(text: string) => boolean>(() => false);

  // Detect support on mount. The check runs on the client only (the
  // SSR pass would always return false).
  useEffect(() => {
    setSupported(!!getSpeechRecognitionCtor());
  }, []);

  // Commit the transcript as a sticky. Returns true if a sticky was
  // created (so the caller can flash a success indicator).
  const commitSticky = useCallback(
    (text: string): boolean => {
      if (!boardId) return false;
      // Cap to MAX_TEXT_LEN (matches the peer-validator ceiling in
      // diff-sync). Without this, a long dictation session would build
      // a sticky.content that exceeds the validator and silently
      // refuses to replicate — the sticky shows up locally but stays
      // invisible to peers, which feels broken.
      const trimmed = text.trim().slice(0, 50_000);
      if (!trimmed) return false;
      // Snapshot at recording-start, not commit-time. Falls back to
      // a fresh worldCenter() call if for some reason we don't have a
      // snapshot (defensive — shouldn't happen in normal flow).
      const drop = startWorldRef.current ?? worldCenter();
      const { x, y } = drop;
      // z above every existing object ON THIS BOARD so the sticky
      // lands on top of its peers — not above objects on other boards
      // (those z-values are irrelevant and inflating maxZ wastes
      // headroom).
      const objects = useWorkspaceStore.getState().whiteboardObjects;
      let maxZ = 0;
      for (const o of objects ?? []) {
        if (o.boardId === boardId && o.z > maxZ) maxZ = o.z;
      }
      // The one creation path: in the sticky's remembered style, stamped
      // with its maker; in the frame it lands in, in that frame's sticky
      // colour (lib/frame-membership).
      const sticky = placedNew(
        makeSticky(
          { boardId, z: maxZ + 1, author: canvasAuthor() },
          centredRect({ x, y }, { w: 220, h: 180 }),
          {
            content: stickyContent(trimmed),
            style: selectToolStyles(useCanvasStore.getState()).sticky,
          }
        ),
        (objects ?? []).filter((o) => o.boardId === boardId)
      );
      const id = sticky.id;
      const now = sticky.createdAt;
      // Its own undo step, or the next Undo takes back the edit before it too.
      pushBoardSnapshot(boardId);
      upsert(sticky);
      setSelection([id]);
      // Cross-tool signal — activity log + AI insights consume this
      // to surface voice-dictated content alongside typed stickies.
      emitSignal({
        kind: "whiteboard.objectCreated",
        at: now,
        toolId: "canvas",
        payload: { boardId, objectId: id, objectType: "sticky", source: "voice" },
      });
      return true;
    },
    [worldCenter, boardId, upsert, setSelection]
  );

  // Keep the ref pointed at the latest commitSticky so the recognizer's
  // onend callback (installed once at start()) sees current state.
  useEffect(() => {
    commitStickyRef.current = commitSticky;
  }, [commitSticky]);

  const stop = useCallback(() => {
    const r = recognizerRef.current;
    if (r) {
      // Idempotent — the recognizer may already be in a terminal state
      // from a prior stop()/abort() or a natural onend.
      try {
        r.stop();
      } catch {
        /* ignore — race with onend */
      }
    }
  }, []);

  const enabled = !!boardId && !readOnly;

  const start = useCallback(() => {
    if (!enabled) return;
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      store.set({ error: "Voice input not supported in this browser." });
      return;
    }
    transcriptRef.current = "";
    store.set({ error: null, liveText: "", interim: "" });
    // Snapshot the drop point NOW. The user's mental model is "the
    // sticky drops where I hit the mic," not "wherever the viewport
    // ends up 30 seconds later."
    startWorldRef.current = worldCenter();
    const r = new Ctor();
    r.lang = typeof navigator !== "undefined" ? navigator.language || "en-US" : "en-US";
    r.continuous = true;
    r.interimResults = true;
    // Rare driver issue: r.start() returns successfully but neither
    // onstart nor onerror ever fire (Chrome 126 on Linux Wayland with
    // PipeWire was a documented case). Without this timeout, the UI
    // sits at "Opening mic" forever and the only escape is a page
    // reload. Cleared in onstart / onerror so the happy path is
    // unaffected.
    const startTimer = setTimeout(() => {
      // Re-read state via the recognizer reference rather than the
      // captured `connecting`/`listening` (which would be stale by the
      // time the timer fires).
      if (recognizerRef.current === r) {
        store.set({
          error: "Microphone failed to open. Try again.",
          connecting: false,
          listening: false,
        });
        try {
          r.abort();
        } catch {
          /* ignore */
        }
        recognizerRef.current = null;
      }
    }, 5_000);
    r.onresult = (ev) => {
      const { final, live } = wordsHeard(ev.results);
      transcriptRef.current = final;
      // Mirror into state so aria-live actually announces it.
      store.set({ liveText: final, interim: live });
    };
    r.onstart = () => {
      // Mic is actually open now — promote connecting → listening.
      clearTimeout(startTimer);
      store.set({ connecting: false, listening: true });
    };
    r.onerror = (e) => {
      clearTimeout(startTimer);
      const msg =
        e.error === "not-allowed"
          ? "Microphone permission denied."
          : e.error === "no-speech"
            ? "No speech detected."
            : `Voice input error${e.message ? `: ${e.message}` : ""}.`;
      // Clear both, since onerror can fire before onstart promotes us.
      store.set({ error: msg, connecting: false, listening: false });
    };
    r.onend = () => {
      clearTimeout(startTimer);
      // Commit the accumulated FINAL transcript only. Read fresh state
      // via the ref — the closure-captured `commitSticky` at install
      // time may be stale by now.
      commitStickyRef.current(transcriptRef.current);
      transcriptRef.current = "";
      store.set({ connecting: false, listening: false, liveText: "", interim: "" });
      startWorldRef.current = null;
      recognizerRef.current = null;
    };
    // Flip connecting BEFORE start() so the UI shows feedback during
    // the permission prompt. Do NOT flip listening yet — onstart will.
    store.set({ connecting: true });
    try {
      r.start();
      // Only adopt the recognizer if start() didn't throw — otherwise
      // a rapid double-click leaves a stale reference behind.
      recognizerRef.current = r;
    } catch (err) {
      // start() can throw if called while already running on some
      // browsers, or if the user denied permission previously.
      clearTimeout(startTimer);
      recognizerRef.current = null;
      store.set({
        connecting: false,
        listening: false,
        error: err instanceof Error ? err.message : "Voice input failed to start.",
      });
    }
  }, [enabled, worldCenter, store]);

  // Drops the recognizer without committing. Critically, the handlers are
  // nulled BEFORE aborting — abort() still fires onend synchronously on
  // some engines, and that handler would commit a phantom sticky (on the
  // board that just went away, or for a viewer).
  const drop = useCallback(() => {
    const r = recognizerRef.current;
    recognizerRef.current = null;
    if (r) {
      r.onresult = null;
      r.onstart = null;
      r.onend = null;
      r.onerror = null;
      try {
        r.abort();
      } catch {
        /* ignore */
      }
    }
  }, []);

  // No board, or read-only: the mic's views are gone, so the dictation
  // goes with them and the next one starts clean (as a remounted button
  // did before this hook owned the state).
  useEffect(() => {
    if (enabled) return;
    drop();
    transcriptRef.current = "";
    startWorldRef.current = null;
    store.set(IDLE);
  }, [enabled, drop, store]);

  // Stop the recognizer on unmount to avoid leaking an active mic
  // session if the user navigates away mid-recording.
  useEffect(() => drop, [drop]);

  // Esc stops an open mic and commits whatever it has. Here with the
  // dictation, not on a trigger: a layout shows one trigger or another
  // (and none while presenting), and the key must work whichever does.
  // Listened for only while the mic is open, as when the button owned
  // it, so a panel opened before the mic still takes its Escape first.
  // Bubble phase so that any open modal / inline editor / form field gets
  // first shot at the key — voice input is a passive overlay and
  // shouldn't pre-empt the user's text-input dismissal flow. (Capture-
  // phase Esc here was closing voice recording even when the user was
  // trying to clear an IME composition in a comment textarea.)
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // A menu or popover above closed on this Escape (the Export menu,
      // Tags): it was meant for that, so dictation keeps going.
      if (escapeTakenAbove(e)) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      ) {
        return;
      }
      // Marked handled, so the board's own Escape (clear the selection)
      // stands down: stopping dictation keeps the selection.
      claimPanelEscape(e);
      stop();
    };
    // On document, not window: document's listeners run before window's,
    // where the board's shortcuts listen. On window the board's handler
    // could run first and mark the key handled, and this one would skip it.
    let listening = false;
    const sync = () => {
      const s = store.get();
      const open = s.listening || s.connecting;
      if (open === listening) return;
      listening = open;
      if (open) document.addEventListener("keydown", onKey);
      else document.removeEventListener("keydown", onKey);
    };
    sync();
    const unsubscribe = store.subscribe(sync);
    return () => {
      unsubscribe();
      document.removeEventListener("keydown", onKey);
    };
  }, [enabled, stop, store]);

  const dismissError = useCallback(() => store.set({ error: null }), [store]);

  return useMemo(
    () => ({
      supported,
      readOnly,
      start,
      stop,
      dismissError,
      subscribe: store.subscribe,
      getState: store.get,
    }),
    [supported, readOnly, start, stop, dismissError, store]
  );
}
