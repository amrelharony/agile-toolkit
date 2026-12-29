"use client";

import { forwardRef, useCallback, useRef, type ReactNode } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { nib } from "@/lib/ink/draft";
import { cn } from "@/lib/utils";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";

/**
 * What the bars over a wider board are made of: the board's card top left
 * (board-bar), the session's top right (session-bar) and the view's bottom
 * right (zoom-controls). A compact board has its own (board-top-bar,
 * thumb-dock).
 */

/**
 * The paper every bar, pill and dock over the board is cut from: solid, so
 * nothing on the board shows through, a pen line round it and one flat
 * shadow. High contrast has no shadow: there the shade is the ground's black.
 */
export const BOARD_PAPER =
  "border-[1.5px] border-[color:color-mix(in_srgb,var(--text)_72%,var(--surface))] bg-surface shadow-[3px_3px_0_color-mix(in_srgb,var(--ink-shade)_calc(var(--ink-shade-opacity)_*_100%_+_12%),transparent)]";

/** Its corners, as a hand rounds them: no two alike. A bar's, a phone's dock's and a pill's. */
export const BAR_CORNERS = "rounded-[9px_6px_10px_7px/7px_10px_6px_9px]";
export const DOCK_CORNERS = "rounded-[14px_11px_15px_12px/12px_15px_11px_14px]";
export const PILL_CORNERS =
  "rounded-[1.5rem_1.25rem_1.625rem_1.125rem/1.25rem_1.5rem_1.125rem_1.625rem]";

/** A card on such a sheet: cut from the same paper, a pen line round it and no shadow. */
export const PAPER_CARD =
  "rounded-[8px_6px_9px_5px/6px_9px_5px_8px] border-[1.5px] border-[color:color-mix(in_srgb,var(--text)_50%,var(--surface))] bg-card";

/**
 * What says a tool is on: a dab of paint under its picture, and under a row
 * or a tile with words the same paint in one broad stroke.
 */
export const DAB = "rounded-[58%_42%_55%_45%/47%_60%_40%_53%] bg-accent/20 text-accent";
export const SWIPE = "rounded-[13px_8px_16px_7px/8px_15px_7px_13px] bg-accent/20 text-accent";

/** A bar: 46 px tall with a mouse, 54 px on touch, its pen line counted. */
export const BAR = `pointer-events-auto flex min-w-0 items-center gap-0.5 p-[3.5px] ${BAR_CORNERS} ${BOARD_PAPER}`;

/** A button on a bar: 36 px with a mouse, 44 px on touch. */
export const BAR_BUTTON =
  "inline-flex h-9 min-w-9 shrink-0 items-center justify-center gap-2 rounded-md text-sm text-text/85 transition-colors hover:bg-surface-deep hover:text-text disabled:opacity-40 disabled:hover:bg-transparent pointer-coarse:h-11 pointer-coarse:min-w-11 data-[state=open]:bg-accent/20 data-[state=open]:text-text";

/** A bar's words, shown where the row of bars (`@container`) has room for them. */
export const BAR_WORDS = "hidden @[58rem]:inline";

/** A stroke of the pen, down and across: heavier under the hand, fine at its ends. */
const TICK_DOWN = nib("M3 1.2Q2.6 11 2.1 20.8", 1.8, 4);
const TICK_ACROSS = nib("M1 2.7Q13.5 1.9 27 2.5", 1.7, 6);

/** The pen's tick between a bar's parts; across a bar that stands upright (`across`). */
export function BarDivider({
  across = false,
  className,
}: {
  across?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox={across ? "0 0 28 5" : "0 0 5 22"}
      // Its box is what the hairline and its margins took.
      className={cn(
        "shrink-0 fill-sub",
        across ? "mx-1.5 my-0.5 h-[5px]" : "h-[1.375rem] w-[5px]",
        className
      )}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
      data-bar-divider=""
    >
      <path d={across ? TICK_ACROSS : TICK_DOWN} />
    </svg>
  );
}

interface BarMenuButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  icon?: LucideIcon;
  /** The words beside the icon, hidden in a narrow row; its name says them either way. */
  words: string;
}

/** A bar's menu button: an icon, its words and a chevron (a DropdownMenuTrigger's child). */
export const BarMenuButton = forwardRef<HTMLButtonElement, BarMenuButtonProps>(
  function BarMenuButton({ icon: Icon, words, className, ...props }, ref) {
    return (
      <button
        ref={ref}
        type="button"
        aria-label={words}
        className={cn(BAR_BUTTON, "px-2.5", className)}
        {...props}
      >
        {Icon && <Icon className="h-4 w-4" aria-hidden="true" />}
        <span className={BAR_WORDS}>{words}</span>
        <ChevronDown className="h-3.5 w-3.5 text-sub" aria-hidden="true" />
      </button>
    );
  }
);

/** A row of a bar's menu. */
export function MenuRow({
  icon: Icon,
  children,
  className,
  end,
  ...props
}: React.ComponentPropsWithoutRef<typeof DropdownMenuItem> & {
  icon: LucideIcon;
  /** At the row's end: its key. */
  end?: ReactNode;
}) {
  return (
    <DropdownMenuItem className={cn("cursor-pointer gap-2.5 text-text", className)} {...props}>
      <Icon className="text-sub" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {end}
    </DropdownMenuItem>
  );
}

/**
 * For a menu whose picks open something that takes focus (a dialog, a
 * sheet, the name's field): the pick runs once the menu has closed, with
 * focus back on the menu's button. Run from the row, what it opened took
 * focus and then lost it to the menu handing focus back; and the row it
 * came from is gone, so its close had nowhere to give focus.
 */
export function useAfterMenu() {
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const pending = useRef<(() => void) | null>(null);
  const after = useCallback(
    (run: () => void) => () => {
      pending.current = run;
    },
    []
  );
  const onCloseAutoFocus = useCallback((e: Event) => {
    const run = pending.current;
    pending.current = null;
    if (!run) return;
    e.preventDefault();
    buttonRef.current?.focus({ preventScroll: true });
    run();
  }, []);
  return { buttonRef, after, onCloseAutoFocus };
}
