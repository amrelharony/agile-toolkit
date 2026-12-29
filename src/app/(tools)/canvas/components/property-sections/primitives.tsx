"use client";

/**
 * The property bar's building blocks, shared by every section so the bar
 * and the phone's Style sheet look and behave alike:
 *
 *   ToolbarSeparator  the one pen tick between two groups of controls
 *   ToggleButton      an on/off control that shows when it's on (aria-pressed)
 *   Segmented         one of a few (a radiogroup: one tab stop, arrows move)
 *   ChipButton        a button that opens a popover (colour, text colour, size)
 *   BarPopover        that popover, in the board's portal host
 *
 * Each reads its layout from BarLayoutContext: "bar", the dense desktop
 * row (44 px targets on a touch screen), or "sheet", the phone's Style
 * sheet, where every target is 44 px and rows wrap.
 */

import {
  createContext,
  forwardRef,
  useContext,
  useRef,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { isTextEntryTarget } from "@/lib/whiteboard/keyboard";
import { BOARD_Z } from "../../lib/layers";
import { BAR_CORNERS, BOARD_PAPER, BarDivider } from "../bar-parts";
import { useBoardPortal } from "../board-portal-host";

/**
 * Touch size for the bar's small buttons: 44 px on coarse pointers, the
 * dense desktop size unchanged. (Utilities, so they also beat a button's
 * own `min-w-[…]`.)
 */
export const TOUCH = "pointer-coarse:min-h-11 pointer-coarse:min-w-11";

/** Where the sections are drawn: the floating bar, or the phone's Style sheet. */
export type BarLayout = "bar" | "sheet";

const BarLayoutContext = createContext<BarLayout>("bar");

/** Gives the sections inside it their layout. */
export const BarLayoutProvider = BarLayoutContext.Provider;

/** The layout the sections are drawn in. */
export function useBarLayout(): BarLayout {
  return useContext(BarLayoutContext);
}

/** Marks what holds the sections' fields: the bar, its popovers and the Style sheet. */
export const BAR_FIELDS_ATTR = "data-bar-fields";

/**
 * Leaves the section's field being typed in (a timer's length, a column's
 * name, a text size), which saves it. For a press on the board: that press
 * takes the field away as it lands, by clearing the selection or closing
 * the popover, and focus would only move after it. React calls no onBlur
 * for a field it takes away.
 */
export function leaveBarField(): void {
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !isTextEntryTarget(active)) return;
  if (active.closest(`[${BAR_FIELDS_ATTR}]`)) active.blur();
}

const InBarPopoverContext = createContext(false);

/**
 * Inside a BarPopover, whose width is capped: a row of controls wraps
 * there. On the bar's strip it stays one line, and the strip scrolls.
 */
export function useInBarPopover(): boolean {
  return useContext(InBarPopoverContext);
}

/** A control that is on: the accent pill. */
export const PRESSED = "bg-accent/20 text-accent";
/** A control that is off. */
export const IDLE = "text-sub hover:text-text hover:bg-surface-deep";

/** A small control's box: dense with a mouse, 44 px on touch and in the sheet. */
export function controlBox(layout: BarLayout): string {
  return layout === "sheet"
    ? "min-h-11 min-w-11 px-2 text-sm"
    : `${TOUCH} h-6 min-w-6 px-1 text-xs`;
}

/**
 * The pen's tick between two groups of the bar's controls. The bar puts one
 * between groups that render, never at an end (PropertySections), so a
 * section never draws its own.
 */
export function ToolbarSeparator() {
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      data-bar-separator=""
      className="mx-0.5 flex shrink-0"
    >
      <BarDivider className="h-4" />
    </div>
  );
}

interface ToggleButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-pressed"> {
  /** On now: the accent pill, and aria-pressed for a screen reader. */
  pressed: boolean;
  /** Its name, read out and shown as the tooltip unless `title` says more. */
  label: string;
}

/** An on/off button that shows whether it's on. */
export const ToggleButton = forwardRef<HTMLButtonElement, ToggleButtonProps>(function ToggleButton(
  { pressed, label, title, className, children, ...rest },
  ref
) {
  const layout = useBarLayout();
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={title ?? label}
      className={cn(
        controlBox(layout),
        "flex shrink-0 items-center justify-center rounded transition-colors",
        pressed ? PRESSED : IDLE,
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
});

export interface SegmentedOption<T extends string> {
  value: T;
  /** What the segment shows: a short label or an icon. */
  label: ReactNode;
  /** Its name, read out ("Small"). */
  name: string;
  /** Its tooltip, when it says more than the name ("Small · 14 px"). */
  title?: string;
  style?: CSSProperties;
}

/**
 * One of a few choices, as a radiogroup: a single tab stop (the picked
 * segment, or the first when none is), and the arrow keys, Home and End
 * move between the segments and pick as they go. The board's own arrow
 * keys stand down for a radio (controlOwnsKey). Picking the segment that
 * is already picked does nothing, so it adds no undo step.
 */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  /** The group's name ("Font size"). */
  label: string;
  options: readonly SegmentedOption<T>[];
  /** The picked value, or null when none (a mixed selection, a custom value). */
  value: T | null;
  onChange: (value: T) => void;
  className?: string;
}) {
  const layout = useBarLayout();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const picked = options.findIndex((o) => o.value === value);
  const tabStop = picked >= 0 ? picked : 0;
  const pick = (i: number) => {
    if (options[i].value !== value) onChange(options[i].value);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = options.length;
    let next: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (i + 1) % n;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (i - 1 + n) % n;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    if (next === null) return;
    e.preventDefault();
    refs.current[next]?.focus();
    pick(next);
  };
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "flex shrink-0 items-center",
        layout === "sheet" ? "flex-wrap gap-1" : "gap-0.5",
        className
      )}
    >
      {options.map((o, i) => {
        const checked = i === picked;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={o.name}
            title={o.title ?? o.name}
            tabIndex={i === tabStop ? 0 : -1}
            onClick={() => pick(i)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cn(
              controlBox(layout),
              "flex shrink-0 items-center justify-center rounded transition-colors",
              checked ? PRESSED : IDLE
            )}
            style={o.style}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

interface ChipButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Its name, read out with the value it shows ("Sticky colour: Lime"). */
  label: string;
  /** Shows a value the user set, as a pressed control does. */
  pressed?: boolean;
  /** The ▾ that says it opens something; on by default. */
  chevron?: boolean;
}

/**
 * A button that opens a popover (or the ⋯ menu): it shows the current
 * value, and the accent tint while its popover is open (Radix's
 * data-state). Radix's trigger adds aria-haspopup and aria-expanded.
 */
export const ChipButton = forwardRef<HTMLButtonElement, ChipButtonProps>(function ChipButton(
  { label, title, pressed = false, chevron = true, className, children, ...rest },
  ref
) {
  const layout = useBarLayout();
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={title ?? label}
      className={cn(
        layout === "sheet" ? "min-h-11 min-w-11 px-2 text-sm" : `${TOUCH} h-7 min-w-7 px-1 text-xs`,
        "flex shrink-0 items-center justify-center gap-0.5 rounded transition-colors data-[state=open]:bg-accent/10 data-[state=open]:text-text",
        pressed ? PRESSED : IDLE,
        className
      )}
      {...rest}
    >
      {children}
      {chevron && <ChevronDown className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />}
    </button>
  );
});

/**
 * The board viewport a control of the bar sits in (role="application"),
 * or null in the phone's sheet. Focus goes back there when a control
 * takes itself away (Delete, Lock, Unlock): left on <body>, the board's
 * unmodified keys (N, V, Delete, the arrows) would do nothing.
 */
export function boardOf(el: Element | null | undefined): HTMLElement | null {
  return el?.closest<HTMLElement>('[role="application"]') ?? null;
}

/** The picked control in `root`, or its first control: where a popover's focus starts. */
export function pickedOrFirst(root: HTMLElement | null): HTMLElement | null {
  if (!root) return null;
  return (
    root.querySelector<HTMLElement>('[aria-pressed="true"], [aria-checked="true"]') ??
    root.querySelector<HTMLElement>("button:not([disabled]), input:not([disabled])")
  );
}

interface BarPopoverProps {
  /** Names the popover ("Sticky colour"). */
  label: string;
  /** The button that opens it (a ChipButton), or leave it out for `anchorRef`. */
  trigger?: ReactElement;
  /** With no trigger: the element it opens beside (the ⋯ button), focused again as it closes. */
  anchorRef?: RefObject<HTMLButtonElement>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Where focus starts as it opens: the picked control, or the first, unless this says. */
  initialFocus?: (root: HTMLElement | null) => HTMLElement | null;
  /** Runs as Escape closes it, before focus goes back (so before a field in it blurs). */
  onEscape?: () => void;
  /** Which side of the button it opens on, where there's room. */
  side?: "top" | "bottom";
  className?: string;
  "data-testid"?: string;
  children: ReactNode;
}

/**
 * The bar's popover (as the Tags popover did it first): in the board's
 * portal host, so the bar's sideways scroll never cuts it off and it
 * stands over the board's chrome. A press outside closes it; so does
 * Escape, marked handled (Radix's preventDefault) so the board keeps its
 * selection, with focus back on the button that opened it at once (the
 * board's Escape listeners, after this one, would find it on <body>).
 */
export function BarPopover({
  label,
  trigger,
  anchorRef,
  open,
  onOpenChange,
  initialFocus = pickedOrFirst,
  onEscape,
  side = "bottom",
  className,
  "data-testid": testId,
  children,
}: BarPopoverProps) {
  const host = useBoardPortal();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const opener = () => (trigger ? triggerRef.current : (anchorRef?.current ?? null));
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      {trigger ? (
        <PopoverTrigger asChild ref={triggerRef}>
          {trigger}
        </PopoverTrigger>
      ) : (
        anchorRef && <PopoverAnchor virtualRef={anchorRef} />
      )}
      <PopoverContent
        ref={contentRef}
        container={host}
        side={side}
        align="center"
        sideOffset={6}
        collisionPadding={8}
        aria-label={label}
        data-testid={testId}
        data-canvas-export-ignore="true"
        data-bar-fields=""
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          initialFocus(contentRef.current)?.focus();
        }}
        onEscapeKeyDown={() => {
          onEscape?.();
          opener()?.focus();
        }}
        // With no trigger of its own, Radix has nowhere to put focus back.
        onCloseAutoFocus={(e) => {
          if (trigger) return;
          e.preventDefault();
          opener()?.focus();
        }}
        className={cn(
          "w-auto max-w-[min(20rem,calc(100vw-1rem))] p-2",
          BAR_CORNERS,
          BOARD_PAPER,
          className
        )}
        style={{ zIndex: BOARD_Z.barPopover }}
      >
        <InBarPopoverContext.Provider value>{children}</InBarPopoverContext.Provider>
      </PopoverContent>
    </Popover>
  );
}
