/**
 * The Hiring Kit page's small shared pieces: the native select's classes
 * (as tall as an Input on touch), the tabs' classes (44 px on touch, the
 * selected tab outlined in the accent and bold, which high contrast still
 * shows), and the page's own sentences.
 */

/** A native select beside Inputs: 44 px and 16 px text on touch, shrinking only for a mouse at md+. */
export const SELECT_CLASS =
  "flex h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-base text-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring pointer-fine:md:h-9 pointer-fine:md:text-sm";

/** One of the page's tabs: a label that may wrap on a phone. */
export const HIRING_TAB =
  "min-w-0 gap-1.5 whitespace-normal border border-transparent px-2 text-center leading-tight text-sub pointer-coarse:min-h-11 sm:px-3 data-[state=active]:border-accent data-[state=active]:bg-surface data-[state=active]:font-semibold data-[state=active]:text-text";

/** A plan that went away while it was being changed. */
export const PLAN_GONE = "That plan isn't here any more.";

/** A `?plan=` link to a plan that isn't here. */
export const PLAN_LINK_GONE = "That plan isn't here any more. It may have been deleted.";
