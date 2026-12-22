// Default sizes for newly-created objects. Shared between the
// add-object-at factory (single-click create) and the pointer-up
// trivial-drag fallback (drag-to-create that didn't actually drag).
//
// Keep these here rather than in either consumer so the two stay in
// sync — if the sticky default ever bumps to 240×180, both code
// paths pick it up.

export const STICKY_DEFAULT = { w: 200, h: 160 } as const;
/**
 * The sizes a new sticky can take (lib/tool-styles' `shape`): the default,
 * a square, and a wide one for a sentence. A drag draws any other.
 */
export const STICKY_SHAPES = {
  standard: STICKY_DEFAULT,
  square: { w: 200, h: 200 },
  wide: { w: 320, h: 160 },
} as const;
export type StickyShape = keyof typeof STICKY_SHAPES;
export const SHAPE_DEFAULT = { w: 160, h: 120 } as const;
export const TEXT_DEFAULT = { w: 240, h: 40 } as const;
/**
 * A new text box's size, px: the property bar's M step (its S, M, L, XL
 * are 14, 20, 28, 40), so a fresh text marks M there, not "Custom".
 */
export const TEXT_DEFAULT_FONT_SIZE = 20;
