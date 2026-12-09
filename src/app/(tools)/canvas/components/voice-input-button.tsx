"use client";

/**
 * The mic on the board (Phase 33): tap to dictate a sticky note, tap
 * again (or Esc) to commit it. Views of the board's one dictation, which
 * canvas-client owns (hooks/use-voice-input): the recognizer, the
 * transcript, the sticky it makes and its Escape all live there, so these
 * only show that state.
 *
 * Two parts, so the trigger can sit where each layout wants it while
 * what an open mic shows stays mounted in one place:
 *  - VoiceTrigger, the mic button: in the board toolbar's view group on
 *    wider screens, in the top bar on a compact board. One per layout.
 *  - VoiceStatus, rendered once by the page: the live region, the
 *    Listening pill and the error notice.
 */

import { useSyncExternalStore } from "react";
import { Mic, MicOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { AMR_SHEET_ATTR, isAmrSheetOpen } from "@/lib/layout/amr-sheet";
import { useVoiceInputState, type VoiceInput } from "../hooks/use-voice-input";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { BOARD_Z } from "../lib/layers";
import { BoardSurface } from "./board-portal-host";

interface Props {
  /** The board's dictation (useVoiceInput in canvas-client). */
  voice: VoiceInput;
}

/** The mic button. `className` sizes it for the bar it sits in. */
export function VoiceTrigger({
  voice,
  className = "w-8 h-8",
}: Props & {
  className?: string;
}) {
  const { supported, readOnly, start, stop } = voice;
  const { connecting, listening, active } = useVoiceInputState(voice);

  if (!supported) {
    return (
      <button
        type="button"
        disabled
        title="Voice input is not supported in this browser (try Chrome, Edge, or Safari)."
        className={cn(
          "min-touch-coarse inline-flex items-center justify-center rounded text-sub cursor-not-allowed",
          className
        )}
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
        className={cn(
          "min-touch-coarse inline-flex items-center justify-center rounded text-sub cursor-not-allowed",
          className
        )}
        aria-label="Voice input (view-only)"
        data-canvas-export-ignore="true"
      >
        <Mic className="w-4 h-4" aria-hidden="true" />
      </button>
    );
  }

  return (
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
      className={cn(
        "min-touch-coarse inline-flex items-center justify-center rounded transition-colors",
        className,
        listening
          ? "bg-danger/20 text-danger ring-2 ring-red-500/60 motion-safe:animate-pulse"
          : connecting
            ? "bg-warning/20 text-warning ring-2 ring-amber-500/60"
            : "text-sub hover:text-text hover:bg-surface-deep"
      )}
      data-canvas-export-ignore="true"
    >
      <Mic className="w-4 h-4" aria-hidden="true" />
    </button>
  );
}

function subscribeAmrSheet(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: [AMR_SHEET_ATTR],
  });
  return () => observer.disconnect();
}

/**
 * Where the pill and the error notice stand: centred at the foot of the
 * screen, and on a phone above Amr's band (`--amr-band-bottom`, which
 * counts the home indicator), as the toasts sit, so a pill over a sheet
 * never reaches his corner. On a compact board, right above its bottom
 * row (the dock, the pill and the status slot: `--board-chrome-bottom`,
 * from the screen's bottom, which the board publishes while it's up).
 * Without either, as it always was.
 */
const AT_FOOT = cn(
  "bottom-[max(1.5rem,calc(0.75rem+var(--amr-band-bottom,env(safe-area-inset-bottom,0px))),calc(0.5rem+var(--board-chrome-bottom,0px)))]",
  BOARD_Z.voiceListening
);

/**
 * While Amr's phone sheet is open: it covers the page, foot included, and
 * he docks in its bottom corner, so they go where the toasts go over it
 * (layout/app-toaster's SHEET_OFFSET, `--amr-toast-top`): at the top, over
 * the site header's row, on a layer over his sheet. The same while one of
 * a compact board's own sheets is open: it rises from the foot too.
 */
const OVER_AMR_SHEET = cn(
  "top-[var(--amr-toast-top,max(8px,env(safe-area-inset-top,0px)))]",
  BOARD_Z.voiceOverAmrSheet
);

/**
 * What an open mic shows: its live region, the Listening pill with Stop,
 * and why the last dictation failed. Rendered once, wherever the trigger
 * is. On a compact board the board's status slot shows Listening and
 * Stop instead of the pill (lib/pick-status), and the top bar's mic shows
 * it's on. A sheet over the board (one of its own, or Amr's) covers both,
 * so while one is open the pill shows there too: an open mic is never out
 * of sight.
 *
 * It renders into the board's portal host, beside the sheets. In the page
 * it would be held in the tool page's own stacking context (its root is
 * `isolate`) under every sheet whatever its layer, and in `main`, which
 * Amr's phone sheet makes inert. An open mic is sensitive state: one
 * hidden behind a sheet is one people forget is still recording.
 */
export function VoiceStatus({ voice }: Props) {
  const { stop, dismissError } = voice;
  const { connecting, listening, active, liveText, interim, error } = useVoiceInputState(voice);
  const boardSheetOpen = useBoardChromeStore((s) => s.sheet !== null);
  const amrSheetOpen = useSyncExternalStore(subscribeAmrSheet, isAmrSheetOpen, () => false);
  const compact = useCompactBoard();
  const covered = boardSheetOpen || amrSheetOpen;
  const spot = amrSheetOpen || (compact && boardSheetOpen) ? OVER_AMR_SHEET : AT_FOOT;

  return (
    <BoardSurface>
      {/* aria-live region announces transcript progress for screen readers. */}
      <span className="sr-only" role="status" aria-live="polite">
        {connecting
          ? "Opening microphone."
          : listening
            ? `Listening: ${liveText}${interim ? " " + interim : ""}`
            : ""}
      </span>
      {active && (
        <div
          className={cn(
            "fixed left-1/2 -translate-x-1/2 bg-surface border border-danger/40 rounded-full px-4 py-2 shadow-xl flex items-center gap-2 max-w-[80vw]",
            spot,
            !covered && "compact-board:hidden"
          )}
          data-canvas-export-ignore="true"
          data-testid="voice-listening-pill"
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
            className="text-xs uppercase font-mono text-sub hover:text-text ml-1 min-touch-coarse"
          >
            Stop
          </button>
        </div>
      )}
      {error && (
        <div
          role="alert"
          className={cn(
            "fixed left-1/2 -translate-x-1/2 bg-surface border border-warning/40 rounded-full px-4 py-2 shadow-xl",
            spot
          )}
          data-canvas-export-ignore="true"
        >
          <span className="text-xs text-warning">{error}</span>
          <button
            type="button"
            onClick={dismissError}
            className="text-xs uppercase font-mono text-sub hover:text-text ml-2 min-touch-coarse"
          >
            Dismiss
          </button>
        </div>
      )}
    </BoardSurface>
  );
}
