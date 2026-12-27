"use client";

import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import type { CanvasObjectActions } from "../hooks/use-canvas-shortcuts";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { useStylePatch } from "../hooks/use-style-patch";
import { CanvasSheet } from "./canvas-sheet";
import { PropertySections, type CardEdit, type PatchStyles } from "./property-sections";

/**
 * A compact board's Style peek, opened from the selection bar's Style: the
 * property bar's controls (PropertySections, the same sections) for the
 * selection, in a strip at most 45% of the board tall, in the bottom
 * row's place. Not modal: the board stays in use under it, and a tap on
 * another object makes the peek that one's; it closes with the selection
 * (WhiteboardCanvas). The board keeps the selection clear of it
 * (`boardChrome`, the touch reveal).
 *
 * Laid out for a phone (layout "sheet"): a titled row per section
 * (Colour, Size, Text colour, Font, Tags …), 44 px swatches and buttons
 * that wrap inside a 375 px screen, where the bar's row of unlabelled
 * dots read as one palette.
 */
export function StyleSheet({
  selection,
  onPatch,
  onOpenCardDetail,
  onAddKanbanCard,
  cardEdit,
  lockedIds,
  liveIds,
  actions,
}: {
  /** The selected objects. */
  selection: readonly WhiteboardObject[];
  onPatch: PatchStyles;
  onOpenCardDetail?: (cardId: string) => void;
  /** A plain kanban column's "+ Add card". */
  onAddKanbanCard?: (kanbanId: string, col: number) => void;
  /** Cards' assignee, due date, points and column (lib/card-edit). */
  cardEdit?: CardEdit;
  /** The selected objects that are locked (their style is left as it is). */
  lockedIds?: ReadonlySet<string>;
  /** The selected objects a live board lays out, whose lock is the board's. */
  liveIds?: ReadonlySet<string>;
  /** The board's handlers: Unlock for a locked selection. */
  actions?: CanvasObjectActions;
}) {
  const open = useBoardChromeStore((s) => s.sheet === "style");
  const closeSheet = useBoardChromeStore((s) => s.closeSheet);
  // A style picked for one kind becomes its tool's next (use-style-patch).
  const patchAndRemember = useStylePatch(selection, onPatch);
  const what =
    selection.length === 1 ? "the selected object" : `the ${selection.length} selected objects`;
  return (
    <CanvasSheet
      open={open && selection.length > 0}
      onOpenChange={(next) => {
        if (!next) closeSheet("style");
      }}
      size="peek"
      title="Style"
      description={`Colours, text and tags of ${what}.`}
      closeLabel="Close style"
      boardChrome
      data-testid="style-sheet"
      bodyClassName="px-3 pb-3 pt-1"
    >
      <div data-bar-fields="">
        <PropertySections
          selection={selection}
          onPatch={patchAndRemember}
          onOpenCardDetail={onOpenCardDetail}
          onAddKanbanCard={onAddKanbanCard}
          cardEdit={cardEdit}
          layout="sheet"
          lockedIds={lockedIds}
          liveIds={liveIds}
          actions={actions}
        />
      </div>
    </CanvasSheet>
  );
}
