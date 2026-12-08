/**
 * The selection's handles: how big they are. A mouse's handle is an 8 px
 * square, which is its own target. A finger's is a 12 px dot in the
 * middle of a 44 px target, and its rotation knob sits further out.
 */

/** A mouse's handle: an 8 px square, its own target. */
export const HANDLE_SIZE_FINE = 8;
/** A finger's handle: a 12 px dot ... */
export const HANDLE_DOT_COARSE = 12;
/** ... in the middle of a 44 px target. */
export const HANDLE_HIT_COARSE = 44;
/** The rotation knob's centre, px over the selection's top edge, with a mouse. */
export const ROTATE_OFFSET_FINE = 24;
/**
 * The same on touch: far enough out that the knob's dot sits clear of the
 * top edge's handle targets, which reach 22 px over the edge.
 */
export const ROTATE_OFFSET_COARSE = 36;
/**
 * How far a finger's handles reach out of the selection, px: the knob's
 * target over its top edge, a corner's or an edge's under its bottom edge.
 * The handles are over the property and align bars in z, so those keep
 * clear of this.
 */
export const HANDLE_REACH_COARSE = {
  above: ROTATE_OFFSET_COARSE + HANDLE_HIT_COARSE / 2,
  below: HANDLE_HIT_COARSE / 2,
} as const;
