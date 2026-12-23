"use client";

/**
 * Align, on the property bar of two objects or more: a popover with the
 * six aligns, the two that space three or more out evenly, and Tidy up (a
 * grid in reading order: use-align-distribute). One bar stands by the
 * selection, then, its styles and its layout together. A compact board
 * has the same in its More sheet.
 *
 * Aligns and spacing leave it open, as one often follows another (left,
 * then spaced down); Tidy up, which does it all, closes it.
 */

import { useState } from "react";
import { AlignStartVertical, Grid2x2Check } from "lucide-react";
import type { AlignOp, DistributeOp } from "@/lib/whiteboard/align";
import { ALIGN_CHOICES, DISTRIBUTE_CHOICES, type AlignChoice } from "../lib/align-ops";
import { BarPopover, ChipButton } from "./property-sections/primitives";

export interface AlignActions {
  onAlign: (op: AlignOp) => void;
  onDistribute: (op: DistributeOp) => void;
  onTidyUp: () => void;
}

/** 28 px with a mouse, 44 px on touch. */
const BTN =
  "min-touch-coarse flex h-7 w-7 items-center justify-center rounded text-sub transition-colors hover:bg-surface-deep hover:text-text";

function Row<Op extends string>({
  name,
  choices,
  onPick,
}: {
  name: string;
  choices: readonly AlignChoice<Op>[];
  onPick: (op: Op) => void;
}) {
  return (
    <div role="group" aria-label={name} className="flex items-center gap-0.5">
      {choices.map(({ op, label, icon: Icon }) => (
        <button
          key={op}
          type="button"
          className={BTN}
          aria-label={label}
          title={label}
          onClick={() => onPick(op)}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

export function AlignMenu({
  onAlign,
  onDistribute,
  onTidyUp,
  canDistribute,
}: AlignActions & {
  /** Three objects or more: with two there's one gap, so nothing to space. */
  canDistribute: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <BarPopover
      label="Align"
      open={open}
      onOpenChange={setOpen}
      // Clear of the objects, which move as its buttons are pressed.
      side="top"
      trigger={
        <ChipButton label="Align" title="Align, space out or tidy up">
          <AlignStartVertical className="h-4 w-4" aria-hidden="true" />
          Align
        </ChipButton>
      }
    >
      <div className="flex flex-col gap-1">
        <Row name="Align to an edge or the middle" choices={ALIGN_CHOICES} onPick={onAlign} />
        <div className="flex items-center gap-0.5 border-t border-border pt-1">
          {canDistribute && (
            <Row name="Space out evenly" choices={DISTRIBUTE_CHOICES} onPick={onDistribute} />
          )}
          <button
            type="button"
            className="min-touch-coarse flex h-7 items-center justify-center gap-1 whitespace-nowrap rounded px-2 text-xs font-medium text-sub transition-colors hover:bg-surface-deep hover:text-text"
            title="Tidy up: a grid in reading order, 16 px apart"
            onClick={() => {
              onTidyUp();
              setOpen(false);
            }}
          >
            <Grid2x2Check className="h-4 w-4" aria-hidden="true" />
            Tidy up
          </button>
        </div>
      </div>
    </BarPopover>
  );
}
