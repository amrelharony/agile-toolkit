import type { WhiteboardObject } from "@/lib/stores/workspace-types";

/**
 * Whether a corner resize keeps the selection's proportions.
 *
 * A photo or an embedded video stretched out of shape is a broken one, and
 * a finger has no Shift to hold, so under a finger a selection with one of
 * those in it keeps its shape by default. A pen resizes as a mouse does,
 * as before: the default is a finger's. The More sheet's "Keep
 * proportions" switch (compact boards, where it is) overrides that either
 * way: the board chrome store holds null until it's used, then the user's
 * on or off. So "off" is an explicit false: a photo then stretches freely
 * under a finger too, until it's switched on again or the page is
 * reloaded (the store isn't persisted). A tablet has no switch: there a
 * finger stretches a photo by an edge handle, which never keeps the shape.
 * Shift keeps it whatever the rest says, and a mouse needs it, as before.
 */

type Typed = Pick<WhiteboardObject, "type">;

/** A selection whose shape is its content's: a photo, or an embed. */
export function keepsShapeByDefault(objects: readonly Typed[]): boolean {
  return objects.some((o) => o.type === "image" || o.type === "embed");
}

/** A finger or a pen: no Shift to hold. */
export function isTouchOrPen(pointerType: string | null | undefined): boolean {
  return pointerType === "touch" || pointerType === "pen";
}

export function keepsProportions(input: {
  shiftKey: boolean;
  /** What is resizing: "touch", "pen" or "mouse". */
  pointerType: string | null | undefined;
  objects: readonly Typed[];
  /** The More sheet's switch: null until the user sets it. */
  choice: boolean | null;
  /** The switch only counts on a compact board, where it is. */
  compact: boolean;
}): boolean {
  if (input.shiftKey) return true;
  if (input.compact && input.choice !== null) return input.choice;
  return input.pointerType === "touch" && keepsShapeByDefault(input.objects);
}

/**
 * What the More sheet's switch shows for `objects`: the user's choice, or
 * else what a resize by the pointer working the board would do (`touch`:
 * a finger's).
 */
export function keepProportionsShown(
  choice: boolean | null,
  objects: readonly Typed[],
  touch: boolean
): boolean {
  return choice ?? (touch && keepsShapeByDefault(objects));
}
