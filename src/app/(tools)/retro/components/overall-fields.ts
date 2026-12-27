/**
 * The overall retro's form classes, shared by its start form and its teams
 * panel. A native select the size of the other fields: 44 px and 16 px text
 * on a phone (no iOS zoom on focus), smaller only for a mouse at md+.
 */
export const SELECT_CLASS =
  "flex h-11 w-full min-w-0 rounded-md border border-input bg-background px-2 text-base text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 pointer-fine:md:h-9 pointer-fine:md:text-sm";

/** A team chip's toggle: 44 px on a touch screen, the pressed one filled. */
export const CHIP_CLASS =
  "min-touch-coarse inline-flex min-h-8 min-w-0 max-w-full items-center rounded-full border px-3 py-1 text-sm [overflow-wrap:anywhere] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
