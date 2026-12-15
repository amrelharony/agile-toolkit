"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { SESSION_TIMER_PRESETS_MIN } from "@/lib/whiteboard/session-timer";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { useBoardTimer } from "../hooks/use-session-timer";
import { revealPrivateWriting, startPrivateWriting } from "../hooks/use-private-writing";
import { CanvasSheet } from "./canvas-sheet";

/** A 44 px button in the sheet. */
const BUTTON =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-border px-3 text-sm text-text hover:bg-surface-deep focus-visible:outline-2 focus-visible:outline-accent";
/** The sheet's one main action. */
const PRIMARY =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-semibold text-bg hover:bg-accent/90 focus-visible:outline-2 focus-visible:outline-accent";

function notes(n: number): string {
  return `${n} ${n === 1 ? "note" : "notes"}`;
}

/**
 * Private writing (hooks/use-private-writing), for the board's
 * facilitators: its start, with the session timer if they like (a
 * preset, or none; not offered over a timer already running, which it
 * would replace), and while it is on its count of hidden notes and
 * Reveal. Notes a run the board no longer has left hidden (a reload
 * alone) can be revealed here too, while their writers are here. A
 * sheet from the bottom on a phone, the panel on wider screens. Opened
 * from the Board menu (a phone's too) and the board's own menu.
 */
export function PrivateWritingSheet({
  boardId,
  on,
  hidden,
}: {
  boardId: string;
  /** Private writing is on. */
  on: boolean;
  /** The private notes on the board. */
  hidden: number;
}) {
  const open = useBoardChromeStore((s) => s.sheet === "privateWriting");
  const close = () => useBoardChromeStore.getState().closeSheet("privateWriting");
  const timer = useBoardTimer(boardId);
  const [minutes, setMinutes] = useState<number | null>(null);

  const start = () => {
    const ms = !timer && minutes !== null ? minutes * 60_000 : null;
    if (startPrivateWriting(ms)) close();
  };
  const reveal = () => {
    if (revealPrivateWriting()) close();
  };

  return (
    <CanvasSheet
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
      size="half"
      title={
        <>
          <EyeOff className="h-4 w-4 text-accent" aria-hidden="true" />
          Private writing
        </>
      }
      label="Private writing"
      description="Everyone writes their own notes, hidden from the rest until you reveal them."
      closeLabel="Close private writing"
      data-testid="private-writing-sheet"
      bodyClassName="space-y-4 px-3 pb-4"
    >
      {on ? (
        <section aria-label="Private writing on" className="space-y-3">
          <p className="text-sm text-text" data-testid="private-writing-count">
            {notes(hidden)} hidden. Authors stay hidden too until the reveal.
          </p>
          <button type="button" className={PRIMARY} onClick={reveal}>
            <Eye className="h-4 w-4" aria-hidden="true" />
            Reveal everyone&apos;s notes
          </button>
        </section>
      ) : (
        <>
          {hidden > 0 && (
            <section aria-label="Notes still hidden" className="space-y-2">
              <p className="text-sm text-text">
                {notes(hidden)} still hidden from an earlier round.
              </p>
              <button type="button" className={BUTTON} onClick={reveal}>
                <Eye className="h-4 w-4" aria-hidden="true" />
                Reveal them
              </button>
            </section>
          )}
          <section aria-label="Start private writing" className="space-y-3">
            <p className="text-sm text-sub">
              New stickies show as colour only to everyone but their writer, with no names.
            </p>
            {!timer && (
              <div role="group" aria-label="Session timer" className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={minutes === null}
                  onClick={() => setMinutes(null)}
                  className={cn(
                    BUTTON,
                    minutes === null &&
                      "border-accent/50 bg-accent/20 text-accent hover:bg-accent/20"
                  )}
                >
                  No timer
                </button>
                {SESSION_TIMER_PRESETS_MIN.map((min) => {
                  const picked = minutes === min;
                  return (
                    <button
                      key={min}
                      type="button"
                      aria-pressed={picked}
                      // What it shows first, then in full (WCAG 2.5.3).
                      aria-label={`${min}m, a ${min} minute session timer`}
                      onClick={() => setMinutes(min)}
                      className={cn(
                        BUTTON,
                        "font-mono",
                        picked && "border-accent/50 bg-accent/20 text-accent hover:bg-accent/20"
                      )}
                    >
                      {min}m
                    </button>
                  );
                })}
              </div>
            )}
            <button type="button" className={PRIMARY} onClick={start}>
              <EyeOff className="h-4 w-4" aria-hidden="true" />
              Start private writing
            </button>
          </section>
        </>
      )}
    </CanvasSheet>
  );
}
