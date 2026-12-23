"use client";

import { forwardRef, useCallback, useRef, type ReactNode } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";

/**
 * What the bars over a wider board are made of: the board's card top left
 * (board-bar), the session's top right (session-bar) and the view's bottom
 * right (zoom-controls). A compact board has its own (board-top-bar,
 * thumb-dock).
 */

/** A bar: 46 px tall with a mouse, 54 px on touch. */
export const BAR =
  "pointer-events-auto flex min-w-0 items-center gap-0.5 rounded-lg border border-border bg-surface/95 p-1 shadow-lg backdrop-blur-sm";

/** A button on a bar: 36 px with a mouse, 44 px on touch. */
export const BAR_BUTTON =
  "inline-flex h-9 min-w-9 shrink-0 items-center justify-center gap-2 rounded-md text-sm text-text/85 transition-colors hover:bg-surface-deep hover:text-text disabled:opacity-40 disabled:hover:bg-transparent pointer-coarse:h-11 pointer-coarse:min-w-11 data-[state=open]:bg-accent/20 data-[state=open]:text-text";

/** A bar's words, shown where the row of bars (`@container`) has room for them. */
export const BAR_WORDS = "hidden @[58rem]:inline";

/** The hairline between a bar's parts. */
export function BarDivider() {
  return <span aria-hidden="true" className="mx-0.5 h-[1.375rem] w-px shrink-0 bg-border" />;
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
