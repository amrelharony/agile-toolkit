"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";

const Dialog = DialogPrimitive.Root;

const DialogTrigger = DialogPrimitive.Trigger;

const DialogPortal = DialogPrimitive.Portal;

const DialogClose = DialogPrimitive.Close;

const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      "fixed inset-0 z-modal bg-black/80  data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className
    )}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

interface DialogContentProps extends React.ComponentPropsWithoutRef<
  typeof DialogPrimitive.Content
> {
  /**
   * Classes for the scrolling body that holds `children`: padding, gap and
   * layout. `className` styles the dialog box itself (width, height cap,
   * colours, border).
   */
  bodyClassName?: string;
  /**
   * Classes for the close button. It masks whatever scrolls under it with the
   * box's own background; a caller whose X sits over a different fill (the
   * command palette's input row) can pass `bg-transparent`.
   */
  closeClassName?: string;
  /**
   * Where the dialog (and its overlay) is portalled. Left out it goes to
   * <body>; a board passes its own host so the dialog takes the board's
   * theme and input sizes.
   */
  container?: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Portal>["container"];
}

/** What holds focus as a dialog opens: an element on the page, never <body>. */
function heldFocus(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const el = document.activeElement;
  return el instanceof HTMLElement && el !== document.body ? el : null;
}

/** Input types that raise no keyboard when they take focus. */
const KEYLESS_INPUTS = /^(?:button|checkbox|color|file|image|radio|range|reset|submit)$/;

/** A field that would raise a touch screen's keyboard by taking focus. */
function raisesKeyboard(el: HTMLElement): boolean {
  if (window.matchMedia?.("(pointer: coarse)").matches !== true) return false;
  if (el.isContentEditable || el.tagName === "TEXTAREA") return true;
  return el.tagName === "INPUT" && !KEYLESS_INPUTS.test((el as HTMLInputElement).type);
}

/**
 * Focus back on what held it when the dialog opened, if the close left it on
 * <body> (nothing else took it) and that element is still on the page. True
 * when it took focus.
 */
function returnFocusTo(opener: HTMLElement | null): boolean {
  const held = document.activeElement;
  if (held && held !== document.body) return false;
  if (!opener?.isConnected || raisesKeyboard(opener)) return false;
  opener.focus({ preventScroll: true });
  return document.activeElement === opener;
}

/**
 * Radix's dialog box, which on closing puts focus back where it was when it
 * opened. Radix itself only returns focus to a Dialog.Trigger, and most
 * dialogs here open from state (a shortcut, the header, a menu, another
 * panel), so focus fell to <body> and the next Tab started again at "Skip to
 * content". A caller's own onCloseAutoFocus goes first: one that places
 * focus, or prevents the default, keeps the say. On a touch screen a text
 * field isn't refocused, which would raise the keyboard. This holds for a box
 * with an autoFocus child too (ConfirmDialog's Cancel), as the opener is taken
 * when the box first renders, before that child takes focus.
 */
const ReturningContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>
>(({ onOpenAutoFocus, onCloseAutoFocus, ...props }, ref) => {
  // Taken at the first render, while focus is still on the opener. React
  // focuses an autoFocus child as it commits the box, before Radix's open
  // autofocus, which then doesn't fire at all. The box mounts afresh on each
  // open, and React's development double mount keeps this state.
  const [opener] = React.useState(heldFocus);
  // Radix's open autofocus, for when nothing held focus at the first render.
  // Not cleared on close, as the development double mount closes the first
  // mount after the second one has opened.
  const lateOpener = React.useRef<HTMLElement | null>(null);
  return (
    <DialogPrimitive.Content
      ref={ref}
      {...props}
      onOpenAutoFocus={(e) => {
        // Radix fires this before it moves focus in.
        lateOpener.current = heldFocus();
        onOpenAutoFocus?.(e);
      }}
      onCloseAutoFocus={(e) => {
        onCloseAutoFocus?.(e);
        if (!e.defaultPrevented && returnFocusTo(opener ?? lateOpener.current)) {
          e.preventDefault();
        }
      }}
    />
  );
});
ReturningContent.displayName = "ReturningContent";

const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  DialogContentProps
>(({ className, bodyClassName, closeClassName, container, children, ...props }, ref) => (
  <DialogPortal container={container}>
    <DialogOverlay />
    <ReturningContent
      ref={ref}
      className={cn(
        // Mobile-first: keep the dialog inside the safe area with side gutters
        // and cap its height so tall content scrolls inside it instead of
        // running off-screen. The box itself never scrolls: the body below
        // does, so the close button stays in view however far you scroll.
        "fixed left-[50%] top-[50%] z-modal flex flex-col translate-x-[-50%] translate-y-[-50%]",
        "w-[calc(100vw-1.5rem)] max-w-lg max-h-[calc(100dvh-2rem)] overflow-hidden",
        "panel bg-background shadow-modal",
        "duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[state=closed]:slide-out-to-left-1/2 data-[state=closed]:slide-out-to-top-[48%] data-[state=open]:slide-in-from-left-1/2 data-[state=open]:slide-in-from-top-[48%]",
        className
      )}
      {...props}
    >
      <div
        data-dialog-body=""
        // A click on plain text focuses the nearest focusable ancestor. Without
        // this that is the box, which doesn't scroll, so PageDown, Space and
        // the arrows did nothing after a click. -1 keeps it out of the Tab
        // order and out of Radix's first-focus pick.
        tabIndex={-1}
        className={cn(
          // `minmax(0,1fr)` bounds the single track to the body's width: an
          // auto track grows to its widest child (a nowrap tab list, a long
          // select value) and pushes everything past the dialog's right edge.
          // `min-h-0 flex-1` lets the body shrink to the box's height cap and
          // scroll; tighter padding on phones. `relative` makes the body the
          // containing block of absolutely positioned children (sr-only text,
          // hidden file inputs), so they scroll and clip with it instead of
          // stretching the box into a second scroller.
          "relative grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto overscroll-contain p-4 outline-none sm:p-6",
          bodyClassName
        )}
      >
        {children}
      </div>
      {/* Outside the scroll body, so it never scrolls away. Last in the DOM, so
          Radix still focuses the first control in the body on open, and it
          paints over positioned content scrolling under it. `bg-inherit` takes
          the box's fill so that content doesn't show through the X; the icon,
          not the button, is dimmed, and the hover tint is a one-colour gradient
          layered on that fill, so the button stays opaque in every state. */}
      <DialogPrimitive.Close
        aria-label="Close dialog"
        className={cn(
          "group/close absolute right-3 top-3 sm:right-4 sm:top-4 min-touch-coarse inline-flex items-center justify-center rounded-md bg-inherit p-1.5 ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:pointer-events-none hover:bg-gradient-to-r hover:from-accent/10 hover:to-accent/10",
          closeClassName
        )}
      >
        <X className="h-4 w-4 opacity-70 transition-opacity group-hover/close:opacity-100" />
        <span className="sr-only">Close</span>
      </DialogPrimitive.Close>
    </ReturningContent>
  </DialogPortal>
));
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogHeader = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  // Right padding keeps a wrapped title clear of the close button, which is
  // opaque and 44px on touch screens.
  <div
    className={cn(
      "flex flex-col space-y-1.5 pr-8 text-center pointer-coarse:pr-11 sm:text-left",
      className
    )}
    {...props}
  />
);
DialogHeader.displayName = "DialogHeader";

const DialogFooter = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    className={cn("flex flex-col-reverse sm:flex-row sm:justify-end sm:space-x-2", className)}
    {...props}
  />
);
DialogFooter.displayName = "DialogFooter";

const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn("font-display text-lg font-semibold leading-tight", className)}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn("text-sm text-muted-foreground", className)}
    {...props}
  />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogTrigger,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
