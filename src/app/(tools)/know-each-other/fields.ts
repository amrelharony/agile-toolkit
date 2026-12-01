/**
 * Know Each Other's small shared pieces for its tabs: the native select's
 * classes (as tall as an Input on touch), the tabs' classes (Picker's: 44 px
 * on touch, the selected tab outlined in the accent and bold, which high
 * contrast still shows), and a British short date.
 */

/** A native select beside Inputs: 44 px and 16 px text on touch, shrinking only for a mouse at md+. */
export const SELECT_CLASS =
  "flex h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-base text-text focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring pointer-fine:md:h-9 pointer-fine:md:text-sm";

/** One of the four tabs: a label that may wrap to two lines on a phone. */
export const KNOW_TAB =
  "min-w-0 gap-1 whitespace-normal border border-transparent px-1.5 text-center leading-tight text-sub pointer-coarse:min-h-11 sm:gap-1.5 sm:px-3 data-[state=active]:border-accent data-[state=active]:bg-surface data-[state=active]:font-semibold data-[state=active]:text-text";

/** "3 Dec" from an ISO time, in this browser's day. */
export function shortDay(iso: string): string {
  const d = new Date(iso);
  return Number.isFinite(d.getTime())
    ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })
    : "";
}
