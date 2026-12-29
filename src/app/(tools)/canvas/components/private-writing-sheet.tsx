"use client";

import { useState } from "react";
import { Eye, EyeOff, Trash2 } from "lucide-react";
import { InkArt } from "@/components/ink/ink-art";
import { Tally } from "@/components/ink/tally";
import { PRIVATE_NOTE } from "@/lib/ink/drawings/options/canvas-people";
import { cn } from "@/lib/utils";
import { SESSION_TIMER_PRESETS_MIN } from "@/lib/whiteboard/session-timer";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { useBoardTimer } from "../hooks/use-session-timer";
import { revealPrivateWriting, startPrivateWriting } from "../hooks/use-private-writing";
import { CanvasSheet } from "./canvas-sheet";
import { PRESET_BUTTON, PresetDial } from "./session-timer-sheet";

/** A 44 px button in the sheet. */
const BUTTON =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-border px-3 text-sm text-text hover:bg-surface-deep focus-visible:outline-2 focus-visible:outline-accent";
/** The sheet's one main action. */
const PRIMARY =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-semibold text-bg hover:bg-accent/90 focus-visible:outline-2 focus-visible:outline-accent";

function notes(n: number): string {
  return `${n} ${n === 1 ? "note" : "notes"}`;
}

/** The hidden notes, face down: one each, up to a dozen. */
function FaceDown({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <Tally
      shape="card"
      count={count}
      tone="accent2"
      limit={12}
      // A line of its own: one note alone would stand beside the button.
      className="flex"
      itemClassName="h-7 w-7"
    />
  );
}

/**
 * Private writing (hooks/use-private-writing), for the board's
 * facilitators: its start, with the session timer if they like (a
 * preset, or none; not offered over a timer already running, which it
 * would replace), and while it is on its count of hidden notes and
 * Reveal. Notes it left hidden, as the status slot has them: Reveal for
 * those whose writers are here (only their devices have the words), and
 * Delete, one undo step, for those whose writers have all gone. A sheet
 * from the bottom on a phone, the panel on wider screens. Opened from the
 * Board menu (a phone's too) and the board's own menu.
 */
export function PrivateWritingSheet({
  boardId,
  on,
  hidden,
  leftHere,
  leftGone,
  onDeleteGone,
}: {
  boardId: string;
  /** Private writing is on. */
  on: boolean;
  /** The private notes on the board. */
  hidden: number;
  /** Once off, the notes left hidden whose writers are here. */
  leftHere: number;
  /** Once off, the notes left hidden whose writers have gone (none for a non-editor). */
  leftGone: number;
  /** Deletes those. */
  onDeleteGone: () => void;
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
  const deleteGone = () => {
    onDeleteGone();
    close();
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
      bodyClassName="space-y-4 px-3 pb-4 pt-3"
    >
      {on ? (
        <section aria-label="Private writing on" className="space-y-3">
          <p className="text-sm text-text" data-testid="private-writing-count">
            {notes(hidden)} hidden. Authors stay hidden too until the reveal.
          </p>
          <FaceDown count={hidden} />
          <button type="button" className={PRIMARY} onClick={reveal}>
            <Eye className="h-4 w-4" aria-hidden="true" />
            Reveal everyone&apos;s notes
          </button>
        </section>
      ) : (
        <>
          {leftHere > 0 && (
            <section aria-label="Notes still hidden" className="space-y-2">
              <p className="text-sm text-text">{notes(leftHere)} still hidden.</p>
              <FaceDown count={leftHere} />
              <button type="button" className={BUTTON} onClick={reveal}>
                <Eye className="h-4 w-4" aria-hidden="true" />
                {leftHere === 1 ? "Reveal it" : "Reveal them"}
              </button>
            </section>
          )}
          {leftGone > 0 && (
            <section aria-label="Notes whose writers left" className="space-y-2">
              <p className="text-sm text-text">
                {leftGone === 1
                  ? "1 note stays hidden: its writer left, and only they had its words."
                  : `${leftGone} notes stay hidden: their writers left, and only they had the words.`}
              </p>
              <FaceDown count={leftGone} />
              <button type="button" className={BUTTON} onClick={deleteGone}>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {leftGone === 1 ? "Delete it" : "Delete them"}
              </button>
            </section>
          )}
          <section aria-label="Start private writing" className="space-y-3">
            <div className="flex items-center gap-3">
              <InkArt drawing={PRIVATE_NOTE} still rich className="h-16 w-16 shrink-0" />
              <p className="text-sm text-sub">
                New stickies show as colour only to everyone but their writer, with no names.
              </p>
            </div>
            {!timer && (
              <div role="group" aria-label="Session timer" className="flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-pressed={minutes === null}
                  onClick={() => setMinutes(null)}
                  className={cn(
                    BUTTON,
                    minutes === null && "border-accent bg-accent/20 text-accent hover:bg-accent/20"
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
                        PRESET_BUTTON,
                        picked && "border-accent bg-accent/20 text-accent hover:bg-accent/20"
                      )}
                    >
                      <PresetDial min={min} />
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
