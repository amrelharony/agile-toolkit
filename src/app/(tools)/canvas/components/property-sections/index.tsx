"use client";

/**
 * The style controls for a selection, split by what they edit so a
 * second surface (the phone's Style sheet) can lay out the same sections
 * the floating property bar shows.
 *
 * What's editable per type:
 *   sticky    → color, textColor, fontSize, fontFamily
 *   shape     → fill, stroke, strokeWidth, dashed
 *   text      → color, fontSize, fontWeight, align, fontFamily
 *   line/arrow→ stroke, strokeWidth, dashed
 *   connector → stroke, strokeWidth, dashed, routing, arrowStart, arrowEnd
 *   freehand  → stroke, strokeWidth
 *   frame     → fill (label edited via inline-edit)
 *   card      → accent, details
 *   timer / voting / kanban → presets
 *   embed     → (no style)
 * Tags are common to everything but embeds.
 */

import type { WhiteboardObject } from "@/lib/stores/workspace-types";
import { groupSelection, type PatchStyles } from "./shared";
import {
  ConnectorSection,
  DashedToggle,
  FrameFillSection,
  ShapePaintSection,
  StickyColorSection,
  StrokeColorSection,
  StrokeWidthSection,
} from "./paint-sections";
import {
  FontFamilySection,
  FontSizeSection,
  StickyTextColorSection,
  TextColorSection,
  TextStyleSection,
} from "./text-sections";
import {
  CardSection,
  EmbedNote,
  KanbanSection,
  TimerSection,
  VotingSection,
} from "./widget-sections";
import { TagsEditor } from "./tags-editor";

export { groupSelection, type PatchStyles, type SelectionGroups } from "./shared";

/** Every section, in the property bar's order. */
export function PropertySections({
  selection,
  onPatch,
  onOpenCardDetail,
}: {
  selection: readonly WhiteboardObject[];
  onPatch: PatchStyles;
  onOpenCardDetail?: (cardId: string) => void;
}) {
  const sel = groupSelection(selection);
  return (
    <>
      <StickyColorSection sel={sel} onPatch={onPatch} />
      <ShapePaintSection sel={sel} onPatch={onPatch} />
      <StrokeColorSection sel={sel} onPatch={onPatch} />
      <StrokeWidthSection sel={sel} onPatch={onPatch} />
      <DashedToggle sel={sel} onPatch={onPatch} />
      <ConnectorSection sel={sel} onPatch={onPatch} />
      <TextColorSection sel={sel} onPatch={onPatch} />
      <StickyTextColorSection sel={sel} onPatch={onPatch} />
      <FontSizeSection sel={sel} onPatch={onPatch} />
      <FontFamilySection sel={sel} onPatch={onPatch} />
      <TextStyleSection sel={sel} onPatch={onPatch} />
      <FrameFillSection sel={sel} onPatch={onPatch} />
      <CardSection sel={sel} onPatch={onPatch} onOpenCardDetail={onOpenCardDetail} />
      <TimerSection sel={sel} onPatch={onPatch} />
      <VotingSection sel={sel} onPatch={onPatch} />
      <KanbanSection sel={sel} onPatch={onPatch} />
      <EmbedNote sel={sel} />
      {/* Tags (Phase 26) — common to all object types. Tags are read
          across the union of selected objects' tags. When a single object
          is selected we show its tags; when multiple objects with mixed
          tag sets are selected, we still show the full union and each
          add/remove fans out across all of them. The same tag namespace
          is shared with Story.tags / Risk.tags so a sticky tagged
          "blocker" surfaces in the same filter. */}
      {selection.length > 0 && !sel.types.has("embed") && (
        <TagsEditor selection={selection} onPatch={onPatch} />
      )}
    </>
  );
}
