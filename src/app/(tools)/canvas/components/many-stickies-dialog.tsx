"use client";

import { useId, useRef, useState } from "react";
import { StickyNote, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCompactBoard } from "@/hooks/use-compact-board";
import { PASTE_LINES_MAX, pastedLines } from "@/lib/whiteboard/paste-text";
import { useDialogEscape, useDialogFocus } from "../hooks/use-board-dialog";
import { BOARD_Z } from "../lib/layers";
import { useCanvasStore } from "../use-canvas-store";
import { BoardDialogFrame } from "./board-dialog-frame";
import { BoardSurface } from "./board-portal-host";
import { STICKY_COLORS, colorName } from "./property-sections/shared";
import { StickyShapePicker } from "./sticky-options";
import { PeekSwatch } from "./tools-sheet";

/** "Add 12 stickies", as the button and the count say it. */
const stickies = (n: number) => `${n} ${n === 1 ? "sticky" : "stickies"}`;

/**
 * Many stickies at once: a list typed or pasted, a sticky for each line,
 * in the Sticky's colour and size (picked here too, and kept as the
 * tool's). Bullets and numbering come off and blank lines are skipped, as
 * a paste on the board reads them (lib/whiteboard/paste-text), but here a
 * line with commas or a link is still a sticky. Ctrl/Cmd+Enter adds them.
 *
 * Out of the board viewport (BoardSurface), so its keys never reach the
 * board's shortcuts.
 */
export function ManyStickiesDialog({
  onAdd,
  onClose,
}: {
  /** Puts them on the board; closes on true. */
  onAdd: (text: string) => boolean;
  onClose: () => void;
}) {
  const compact = useCompactBoard();
  const uid = useId();
  const [text, setText] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  useDialogFocus(boxRef, textRef, !compact);
  useDialogEscape(onClose, !compact);
  const stickyColor = useCanvasStore((s) => s.stickyColor);
  const setStickyColor = useCanvasStore((s) => s.setStickyColor);

  const { lines, dropped } = pastedLines(text);
  const n = lines.length;
  const add = () => {
    if (n > 0 && onAdd(text)) onClose();
  };

  return (
    <BoardSurface>
      <BoardDialogFrame
        label="Add many stickies"
        title="Many stickies"
        closeLabel="Close many stickies"
        onClose={onClose}
        dialogRef={boxRef}
        compactSize="half"
        layer={BOARD_Z.boardDialog}
        className="relative w-[min(28rem,calc(100vw-1.5rem))] rounded-xl border border-border bg-surface p-4 sm:p-6"
        footer={
          <div className="flex items-center justify-end gap-2 pt-4 compact-board:border-t compact-board:border-border compact-board:px-4 compact-board:py-3">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" variant="toolkit" onClick={add} disabled={n === 0}>
              {n > 0 ? `Add ${stickies(n)}` : "Add stickies"}
            </Button>
          </div>
        }
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close many stickies"
          className="compact-board:hidden absolute top-3 right-3 text-sub hover:text-text min-touch-coarse inline-flex items-center justify-center"
        >
          <X className="w-5 h-5" />
        </button>
        <h2 className="compact-board:hidden text-lg font-semibold text-text flex items-center gap-2 mb-3">
          <StickyNote className="w-5 h-5 text-accent" aria-hidden="true" />
          Many stickies
        </h2>
        <label htmlFor={`${uid}-lines`} className="mb-1.5 block text-sm text-sub">
          One line, one sticky. Type them or paste a list.
        </label>
        <textarea
          ref={textRef}
          id={`${uid}-lines`}
          aria-describedby={`${uid}-count`}
          value={text}
          rows={8}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
              e.preventDefault();
              add();
            }
          }}
          placeholder={"Standups ran long\nGood pairing on the login bug\nReviews took two days"}
          className="w-full resize-y rounded-lg border border-border bg-surface-deep p-3 text-sm text-text placeholder:text-sub/70 focus:border-accent focus:outline-none pointer-coarse:text-base"
        />
        <p id={`${uid}-count`} aria-live="polite" className="mt-1 text-xs text-sub">
          {dropped > 0
            ? `The first ${PASTE_LINES_MAX} of ${n + dropped} lines`
            : n > 0
              ? stickies(n)
              : "Bullets and numbers are taken off."}
        </p>
        <div role="group" aria-label="Sticky colour" className="mt-3 flex flex-wrap gap-1">
          {STICKY_COLORS.map((c) => (
            <PeekSwatch
              key={c}
              color={c}
              label={`Sticky colour ${colorName(c)}`}
              on={stickyColor.toLowerCase() === c}
              onPick={() => setStickyColor(c)}
            />
          ))}
        </div>
        <StickyShapePicker touch className="mt-1" />
      </BoardDialogFrame>
    </BoardSurface>
  );
}
