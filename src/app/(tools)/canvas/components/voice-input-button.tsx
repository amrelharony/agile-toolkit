"use client";

/**
 * The mic on the board (Phase 33): tap to dictate a sticky note, tap
 * again (or Esc) to commit it. A view of the board's one dictation,
 * which canvas-client owns (hooks/use-voice-input): the recognizer, the
 * transcript and the sticky it makes all live there, so this button,
 * the listening pill and the error notice only show that state.
 */

import { useEffect } from "react";
import { Mic, MicOff } from "lucide-react";
import { claimPanelEscape, escapeTakenAbove } from "@/lib/whiteboard/keyboard";
import { useVoiceInputState, type VoiceInput } from "../hooks/use-voice-input";
import { BOARD_Z } from "../lib/layers";

interface Props {
  /** The board's dictation (useVoiceInput in canvas-client). */
  voice: VoiceInput;
}

export function VoiceInputButton({ voice }: Props) {
  const { supported, readOnly, start, stop, dismissError } = voice;
  const { connecting, listening, active, liveText, interim, error } = useVoiceInputState(voice);

  // Esc key cancels and commits whatever we have. Bubble phase so that
  // any open modal / inline editor / form field gets first shot at the
  // key — voice input is a passive overlay and shouldn't pre-empt the
  // user's text-input dismissal flow. (Capture-phase Esc here was
  // closing voice recording even when the user was trying to clear an
  // IME composition in a comment textarea.)
  useEffect(() => {
    if (!listening && !connecting) return;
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
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [listening, connecting, stop]);

  if (!supported) {
    return (
      <button
        type="button"
        disabled
        title="Voice input is not supported in this browser (try Chrome, Edge, or Safari)."
        className="min-touch-coarse inline-flex items-center justify-center w-8 h-8 rounded text-sub cursor-not-allowed"
        aria-label="Voice input (not supported)"
        data-canvas-export-ignore="true"
      >
        <MicOff className="w-4 h-4" aria-hidden="true" />
      </button>
    );
  }

  if (readOnly) {
    return (
      <button
        type="button"
        disabled
        title="View-only — voice input disabled."
        className="min-touch-coarse inline-flex items-center justify-center w-8 h-8 rounded text-sub cursor-not-allowed"
        aria-label="Voice input (view-only)"
        data-canvas-export-ignore="true"
      >
        <Mic className="w-4 h-4" aria-hidden="true" />
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => (active ? stop() : start())}
        title={
          connecting
            ? "Opening microphone…"
            : listening
              ? "Stop dictating — Esc also commits"
              : "Dictate a sticky note"
        }
        aria-label={active ? "Stop voice input" : "Start voice input"}
        aria-pressed={active}
        aria-busy={connecting}
        className={`inline-flex items-center justify-center w-8 h-8 rounded transition-colors ${
          listening
            ? "bg-danger/20 text-danger ring-2 ring-red-500/60 motion-safe:animate-pulse"
            : connecting
              ? "bg-warning/20 text-warning ring-2 ring-amber-500/60"
              : "text-sub hover:text-text hover:bg-surface-deep"
        }`}
        data-canvas-export-ignore="true"
      >
        <Mic className="w-4 h-4" aria-hidden="true" />
      </button>
      {/* aria-live region announces transcript progress for screen readers.
          It, the pill and the error notice are `visible`: the board's
          corner goes invisible while presenting (canvas-client), and an
          open mic stays on show over the slides. */}
      <span className="sr-only visible" role="status" aria-live="polite">
        {connecting
          ? "Opening microphone."
          : listening
            ? `Listening: ${liveText}${interim ? " " + interim : ""}`
            : ""}
      </span>
      {active && (
        <div
          // z-[9999] (not z-50) so the listening indicator stays
          // visible while a card-detail modal or comment drawer is
          // open — those use z-[9999]. An open mic is sensitive
          // state; hiding it behind a modal makes users forget they
          // are still recording.
          className={`visible fixed bottom-[max(1.5rem,calc(env(safe-area-inset-bottom)+0.75rem))] left-1/2 -translate-x-1/2 ${BOARD_Z.voiceListening} bg-surface border border-danger/40 rounded-full px-4 py-2 shadow-xl flex items-center gap-2 max-w-[80vw]`}
          data-canvas-export-ignore="true"
        >
          {/* Distinct animation per state so users can tell at a glance
              whether the mic is actively listening (steady pulse) vs.
              still opening the mic (ping ripple). Sharing the pulse
              between both states made the amber-connecting dot
              indistinguishable from the red-listening dot. */}
          <span
            // R11-fix: gate animations on prefers-reduced-motion. Plain
            // `animate-pulse` runs `infinite` indefinitely; the global
            // motion-reduce CSS clamps duration but keeps infinite
            // iterations — producing a high-frequency near-zero-duration
            // strobe (WCAG 2.3.1 risk). `motion-safe:` opts the animation
            // OUT for users with the preference set.
            className={`w-2 h-2 rounded-full ${listening ? "bg-red-500 motion-safe:animate-pulse" : "bg-amber-400 motion-safe:animate-ping"}`}
            aria-hidden="true"
          />
          <span className="text-xs text-danger font-mono uppercase tracking-wider">
            {connecting ? "Opening mic" : "Listening"}
          </span>
          <span className="text-xs text-text truncate max-w-[60vw]">
            {liveText}
            {interim && <span className="text-sub italic"> {interim}</span>}
          </span>
          <button
            type="button"
            onClick={stop}
            className="text-xs uppercase font-mono text-sub hover:text-text ml-1"
          >
            Stop
          </button>
        </div>
      )}
      {error && (
        <div
          role="alert"
          className={`visible fixed bottom-[max(1.5rem,calc(env(safe-area-inset-bottom)+0.75rem))] left-1/2 -translate-x-1/2 ${BOARD_Z.modal} bg-surface border border-warning/40 rounded-full px-4 py-2 shadow-xl`}
          data-canvas-export-ignore="true"
        >
          <span className="text-xs text-warning">{error}</span>
          <button
            type="button"
            onClick={dismissError}
            className="text-xs uppercase font-mono text-sub hover:text-text ml-2"
          >
            Dismiss
          </button>
        </div>
      )}
    </>
  );
}
