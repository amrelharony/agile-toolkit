/**
 * The Management Kit's small shared pieces for its tabs: the native
 * select's classes (as tall as an Input on touch), the tabs' classes
 * (Picker's: 44 px on touch, the selected tab outlined in the accent and
 * bold, which high contrast still shows, and a label that may wrap), and
 * the picker's reason while a live round is open.
 */

/** A native select beside Inputs: 44 px and 16 px text on touch, shrinking only for a mouse at md+. */
export const SELECT_CLASS =
  "flex h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-base text-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring pointer-fine:md:h-9 pointer-fine:md:text-sm";

/** One of the five tabs: 3 + 2 on a phone, a label that may wrap to two lines. */
export const MK_TAB =
  "min-w-0 gap-1 whitespace-normal border border-transparent px-1.5 text-center leading-tight text-sub pointer-coarse:min-h-11 sm:gap-1.5 sm:px-3 data-[state=active]:border-accent data-[state=active]:bg-surface data-[state=active]:font-semibold data-[state=active]:text-text";

/** Why a picker is off while a live round runs (the subject stays the room's). */
export const LIVE_PICKER_REASON = "End the live round to change this.";
