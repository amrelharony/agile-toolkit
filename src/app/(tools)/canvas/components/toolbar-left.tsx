"use client";

import { useCallback, useRef, useState, type ReactNode, type RefObject } from "react";
import { Check, Image as ImageIcon, Lock, Rows3 } from "lucide-react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import {
  ROVING_TOOLBAR_ATTR,
  keepBoardFocus,
  rovingToolbarKeyDown,
} from "@/lib/whiteboard/keyboard";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { useCanvasStore, type CanvasTool } from "../use-canvas-store";
import {
  COARSE_SCROLL_FADE,
  scrollFadeMask,
  scrollFadeStyle,
  useScrollEdges,
} from "../hooks/use-scroll-edges";
import { BOARD_Z } from "../lib/layers";
import {
  DIAGRAM_TOOL,
  isCreationTool,
  keepTool,
  keptToolTitle,
  releaseToolLock,
  type ToolDef,
} from "../lib/tool-catalog";
import { MORE_SHAPES } from "../lib/more-shapes";
import { RAIL, type RailSlot } from "../lib/tool-rail";
import { useOpenCanvasActions } from "../hooks/use-canvas-shortcuts";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { useBoardPortal } from "./board-portal-host";
import { DiagramShapePicker, MoreShapeIcon } from "./diagram-shape-picker";
import { ImagePickerInput } from "./image-picker-input";
import { PenBar } from "./pen-bar";
import { STICKY_COLORS, colorName, onColor } from "./property-sections/shared";
import { StickyShapePicker } from "./sticky-options";

/**
 * A rail button: 40 x 38 px with a mouse, 44 px on a touch screen (a
 * tablet; a phone's board is compact, with no rail). Sized by pointer, not
 * width, so a narrow window with a mouse keeps the dense rail.
 */
const RAIL_BUTTON =
  "w-10 h-[2.375rem] pointer-coarse:w-11 pointer-coarse:h-11 rounded-md flex items-center justify-center transition-colors shrink-0";
const RAIL_ICON = "h-[1.125rem] w-[1.125rem]";
const RAIL_ON = "bg-accent/20 text-accent";
const RAIL_OFF = "text-text/85 hover:text-text hover:bg-surface-deep";

/**
 * The lock in the corner of a kept tool's button (a double-click on the
 * rail, or Q), on whichever button shows the armed tool: its own or its
 * group's. Its name says so too (KEPT_NAME).
 */
function KeptLock() {
  return (
    <Lock
      aria-hidden="true"
      data-testid="rail-lock"
      className="absolute left-0.5 top-0.5 h-2.5 w-2.5"
      strokeWidth={2.5}
    />
  );
}

type RailGroup = Extract<RailSlot, { kind: "group" }>;

/** What a kept tool's button adds to its name. */
const KEPT_NAME = " (kept selected)";

/** A row of a group's flyout: the tool, its name and its key. */
const FLYOUT_ROW =
  "flex h-[2.375rem] w-full items-center gap-3 rounded-md px-2.5 text-left text-sm transition-colors pointer-coarse:h-11";

/**
 * A group of tools on one button, which opens them beside the rail. The
 * button wears the tool of its that's on, or was last, and a click turns
 * that on as it opens the rest, so the usual one is a single click away; a
 * group with an icon of its own (the widgets) only opens. A press on the
 * board closes it and draws with what's on. A double-click keeps the tool
 * on, as on the rail's other tools.
 */
function ToolFlyout({
  group,
  tool,
  setTool,
  kept,
  onMoreShapes,
}: {
  group: RailGroup;
  tool: CanvasTool;
  setTool: (t: CanvasTool) => void;
  kept: boolean;
  /** Opens the More shapes picker level with this button. */
  onMoreShapes: (button: HTMLElement) => void;
}) {
  const [open, setOpen] = useState(false);
  const host = useBoardPortal();
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const armed = group.tools.find((t) => t.id === tool);
  // Whatever turned it on (a key, the menu), the group wears it from then.
  const [last, setLast] = useState<ToolDef>(armed ?? group.tools[0]);
  if (armed && armed !== last) setLast(armed);
  // Another kind of tool picked with its key while the group is open: it closes.
  const [seen, setSeen] = useState(tool);
  if (seen !== tool) {
    setSeen(tool);
    if (open && !armed) setOpen(false);
  }
  const shown = armed ?? (group.icon ? null : last);
  const locked = !!armed && kept && isCreationTool(armed.id);
  const Icon = shown?.icon ?? group.icon ?? last.icon;
  const picked = useCanvasStore((s) => s.pickedDiagramShape);
  const pickedShape =
    shown?.id === DIAGRAM_TOOL.id
      ? MORE_SHAPES.flatMap((g) => g.items).find((m) => m.pick === picked)
      : undefined;
  const name = shown ? `${group.label}: ${shown.label}` : group.label;
  // How it was opened: a mouse leaves focus on the board, so N, R and
  // Delete go on working; the keyboard goes in, and comes back to the button.
  const byKeyRef = useRef(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <button
          ref={buttonRef}
          type="button"
          aria-label={`${name}${locked ? KEPT_NAME : ""}`}
          aria-haspopup="dialog"
          aria-expanded={open}
          title={locked ? keptToolTitle(name) : group.label}
          data-tool-flyout={group.id}
          onMouseDown={keepBoardFocus}
          onClick={(e) => {
            byKeyRef.current = e.detail === 0;
            if (e.detail === 2 && shown && isCreationTool(shown.id)) {
              setTool(shown.id);
              keepTool(shown.id);
              setOpen(false);
              return;
            }
            if (shown && !armed) setTool(shown.id);
            setOpen((was) => !was);
          }}
          className={cn("relative", RAIL_BUTTON, armed || open ? RAIL_ON : RAIL_OFF)}
        >
          {pickedShape ? (
            <MoreShapeIcon shape={pickedShape} className={RAIL_ICON} />
          ) : (
            <Icon className={RAIL_ICON} aria-hidden="true" />
          )}
          {/* There's more behind it. */}
          <svg
            viewBox="0 0 6 6"
            aria-hidden="true"
            className="absolute bottom-1 right-1 h-1.5 w-1.5 fill-current"
          >
            <path d="M6 0v6H0z" />
          </svg>
          {locked && <KeptLock />}
        </button>
      </PopoverAnchor>
      <PopoverContent
        container={host}
        side="right"
        align="start"
        sideOffset={10}
        collisionPadding={8}
        // Radix makes it a dialog: named, so focus lands somewhere that says what.
        aria-label={group.label}
        className="w-[13.5rem] p-1"
        style={{ zIndex: BOARD_Z.chromeMenu }}
        data-canvas-export-ignore="true"
        onOpenAutoFocus={(e) => {
          if (!byKeyRef.current) e.preventDefault();
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (byKeyRef.current) buttonRef.current?.focus({ preventScroll: true });
        }}
        // The button's own click toggles it, rather than closing it here
        // and opening it again.
        onInteractOutside={(e) => {
          if (buttonRef.current?.contains(e.target as Node)) e.preventDefault();
          else byKeyRef.current = false;
        }}
      >
        <div
          role="toolbar"
          aria-label={group.label}
          aria-orientation="vertical"
          {...{ [ROVING_TOOLBAR_ATTR]: "" }}
          onKeyDown={(e) => {
            rovingToolbarKeyDown(e);
          }}
          className="flex flex-col gap-px"
        >
          {group.tools.map((t) => {
            const ToolIcon = t.icon;
            const more = t.id === DIAGRAM_TOOL.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-label={more ? "More shapes…" : t.label}
                aria-pressed={tool === t.id}
                onMouseDown={keepBoardFocus}
                onClick={() => {
                  setOpen(false);
                  if (more) {
                    if (buttonRef.current) onMoreShapes(buttonRef.current);
                    return;
                  }
                  setTool(t.id);
                }}
                className={cn(FLYOUT_ROW, tool === t.id ? RAIL_ON : RAIL_OFF)}
              >
                <ToolIcon className={cn(RAIL_ICON, "shrink-0")} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{more ? "More shapes…" : t.label}</span>
                {t.shortcut && (
                  <span className="font-mono text-xs text-sub" aria-hidden="true">
                    {t.shortcut}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Image: pictures from the device, placed in the middle of the view. */
function RailImage() {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const edit = useOpenCanvasActions();
  return (
    <>
      <button
        type="button"
        aria-label="Image"
        title="Image, from this device (or paste one)"
        disabled={!edit?.importImages}
        onMouseDown={keepBoardFocus}
        onClick={() => fileRef.current?.click()}
        className={cn(RAIL_BUTTON, RAIL_OFF, "disabled:opacity-40")}
      >
        <ImageIcon className={RAIL_ICON} aria-hidden="true" />
      </button>
      <ImagePickerInput ref={fileRef} onPicked={() => {}} data-testid="rail-image-input" />
    </>
  );
}

/**
 * A rail tool. A click arms it; a double-click arms it and keeps it on
 * after each use (as Q does: lib/tool-catalog's keepTool), shown by
 * a lock in its corner until Esc, V or Select lets go. The Sticky shows
 * the colour it places as a dot, and a click on it while it's armed opens
 * its options beside the rail (StickyColors).
 */
function RailTool({
  def,
  tool,
  setTool,
  kept,
}: {
  def: ToolDef;
  tool: CanvasTool;
  setTool: (t: CanvasTool) => void;
  kept: boolean;
}) {
  const Icon = def.icon;
  const active = tool === def.id;
  const locked = active && kept && isCreationTool(def.id);
  const sticky = def.id === "sticky";
  const named = def.shortcut ? `${def.label} (${def.shortcut})` : def.label;
  // The tooltip says what a click does now: a kept tool, how to let go;
  // the armed Sticky, that a click opens its options.
  const title = locked
    ? keptToolTitle(named)
    : sticky && active
      ? `${named} · click again for colours, sizes, many at once`
      : named;
  const stickyColor = useCanvasStore((s) => s.stickyColor);
  const [colorsOpen, setColorsOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const button = (
    <button
      ref={buttonRef}
      type="button"
      onClick={(e) => {
        // The second click of a double-click keeps the tool on.
        if (e.detail === 2 && isCreationTool(def.id)) {
          setTool(def.id);
          keepTool(def.id);
          setColorsOpen(false);
          return;
        }
        if (def.id === "select" && releaseToolLock(setTool)) return;
        if (sticky && active) {
          setColorsOpen((open) => !open);
          return;
        }
        setTool(def.id);
      }}
      // Keep focus on the board so N / R / Delete keep working
      // after a mouse pick; Tab + Enter still reach the button.
      onMouseDown={keepBoardFocus}
      title={title}
      aria-label={locked ? `${def.label}${KEPT_NAME}` : def.label}
      aria-pressed={active}
      aria-haspopup={sticky && active ? "dialog" : undefined}
      aria-expanded={sticky && active ? colorsOpen : undefined}
      // RAIL_BUTTON: 40 px with a mouse, 44 px on touch.
      // shrink-0 protects the row from squashing when the
      // toolbar's scrollable height fights for space.
      className={cn("relative", RAIL_BUTTON, active ? RAIL_ON : RAIL_OFF)}
    >
      <Icon className={RAIL_ICON} aria-hidden="true" />
      {sticky && (
        <span
          aria-hidden="true"
          data-testid="rail-sticky-dot"
          className="absolute bottom-1 right-1 h-2 w-2 rounded-full border border-black/20"
          style={{ background: stickyColor }}
        />
      )}
      {locked && <KeptLock />}
    </button>
  );
  if (!sticky) return button;
  return (
    <StickyColors open={colorsOpen} onOpenChange={setColorsOpen} anchorRef={buttonRef}>
      {button}
    </StickyColors>
  );
}

/**
 * The armed Sticky's options, beside the rail: its six colours (a pick is
 * the colour of every sticky after, lib/tool-styles, and closes them), the
 * size a click gives it, and many of them at once (many-stickies-dialog).
 */
function StickyColors({
  open,
  onOpenChange,
  anchorRef,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  anchorRef: RefObject<HTMLButtonElement | null>;
  children: ReactNode;
}) {
  const host = useBoardPortal();
  const stickyColor = useCanvasStore((s) => s.stickyColor);
  const setStickyColor = useCanvasStore((s) => s.setStickyColor);
  const openSheet = useBoardChromeStore((s) => s.openSheet);
  const canAdd = !!useOpenCanvasActions();
  const pressedOutside = useRef(false);
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverAnchor asChild>{children}</PopoverAnchor>
      <PopoverContent
        container={host}
        side="right"
        align="start"
        sideOffset={8}
        aria-label="Sticky options"
        className="w-auto p-1"
        style={{ zIndex: BOARD_Z.chromeMenu }}
        data-canvas-export-ignore="true"
        // A press on the Sticky itself toggles them (its click), rather
        // than closing them here and opening them again on the click.
        onInteractOutside={(e) => {
          if (anchorRef.current?.contains(e.target as Node)) e.preventDefault();
          else pressedOutside.current = true;
        }}
        // Back to the Sticky after a pick or Escape, as a flyout's trigger
        // gets it back; a press elsewhere keeps the focus it gave.
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (!pressedOutside.current) anchorRef.current?.focus({ preventScroll: true });
          pressedOutside.current = false;
        }}
      >
        <div
          role="toolbar"
          aria-label="Sticky colour"
          {...{ [ROVING_TOOLBAR_ATTR]: "" }}
          onKeyDown={(e) => {
            rovingToolbarKeyDown(e);
          }}
          className="flex gap-0.5"
        >
          {STICKY_COLORS.map((c) => {
            const on = stickyColor.toLowerCase() === c;
            return (
              <button
                key={c}
                type="button"
                aria-label={`Sticky colour ${colorName(c)}`}
                aria-pressed={on}
                title={colorName(c)}
                onClick={() => {
                  setStickyColor(c);
                  onOpenChange(false);
                }}
                className={cn(RAIL_BUTTON, on ? RAIL_ON : RAIL_OFF)}
              >
                <span
                  aria-hidden="true"
                  className="flex h-5 w-5 items-center justify-center rounded-full border border-black/20"
                  style={{ background: c }}
                >
                  {on && <Check className={cn("h-3 w-3", onColor(c))} strokeWidth={3.5} />}
                </span>
              </button>
            );
          })}
        </div>
        <div className="mt-1 border-t border-border pt-1">
          <StickyShapePicker />
          {canAdd && (
            <button
              type="button"
              onClick={() => {
                // The dialog takes the focus; the Sticky doesn't get it back.
                pressedOutside.current = true;
                onOpenChange(false);
                openSheet("manyStickies");
              }}
              className={cn(FLYOUT_ROW, RAIL_OFF, "mt-1")}
            >
              <Rows3 className={cn(RAIL_ICON, "shrink-0")} aria-hidden="true" />
              Many at once…
            </button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * The tool rail down the board's left side, level with its middle and
 * under the board's top bars: twelve buttons (lib/tool-rail), so a laptop's
 * board shows them all. A compact board (every board under `sm`, and a
 * short touch one) has no rail: its thumb dock and Tools sheet hold the
 * tools.
 */
export function ToolbarLeft() {
  const tool = useCanvasStore((s) => s.tool);
  const setTool = useCanvasStore((s) => s.setTool);
  // A kept tool (a double-click on the rail, or Q): the armed one shows a lock.
  const kept = useBoardChromeStore((s) => s.keepToolLocked);
  // The shape picker, level with the Shapes button that opened it.
  const [picker, setPicker] = useState<{ button: HTMLElement; rect: DOMRect } | null>(null);
  // The picker takes focus when it opens (it is portalled to the end of
  // <body>, far from this button in Tab order). When it closes with focus
  // inside (Escape, or a shape picked), focus comes back to its
  // button; a press elsewhere moves focus on by itself.
  const pickerHostRef = useRef<HTMLDivElement | null>(null);
  const openPicker = useCallback(
    (button: HTMLElement) => setPicker({ button, rect: button.getBoundingClientRect() }),
    []
  );
  const closePicker = useCallback(() => {
    const active = document.activeElement;
    const focusInPicker = !!active && !!pickerHostRef.current?.contains(active);
    if (focusInPicker) picker?.button.focus({ preventScroll: true });
    setPicker(null);
  }, [picker]);
  // The rail scrolls where the board is too short for it, and touch
  // browsers hide its scrollbar, so a faded end shows there is more.
  const railRef = useRef<HTMLDivElement | null>(null);
  const fadeMask = scrollFadeMask("y", useScrollEdges(railRef, "y"));

  return (
    <>
      <div
        ref={railRef}
        // Between the top bars and the board's foot, centred in what's there
        // (auto margins), and no taller: a very short window scrolls it,
        // inside itself (overscroll-contain), never on to the board.
        className={cn(
          // pointer-events-auto: the guest board wraps the rail in a
          // full-size box that lets presses through to the board.
          "pointer-events-auto absolute left-3 top-[4.25rem] bottom-3 my-auto h-max max-h-[calc(100%-5rem)] flex flex-col gap-px bg-surface/95 border border-border rounded-lg p-1 shadow-lg backdrop-blur-sm overflow-y-auto overscroll-contain [scrollbar-width:thin] pointer-coarse:top-[4.75rem] pointer-coarse:max-h-[calc(100%-5.5rem)] compact-board:!hidden",
          BOARD_Z.toolRail,
          COARSE_SCROLL_FADE
        )}
        // Faded ends (touch only) while there is more to scroll that way.
        style={scrollFadeStyle(fadeMask)}
        role="toolbar"
        aria-label="Canvas tools"
        aria-orientation="vertical"
        // PNG export filters out anything carrying this attribute so the
        // exported image shows the board, not the toolbar overlay.
        data-canvas-export-ignore="true"
        // The property bar keeps right of it (use-stage-chrome-insets).
        data-board-chrome="left"
      >
        {RAIL.map((section, i) => (
          <div key={section[0].id} className="contents">
            {i > 0 && <div aria-hidden="true" className="h-px shrink-0 bg-border mx-1.5 my-1" />}
            {section.map((slot) =>
              slot.kind === "tool" ? (
                <RailTool key={slot.id} def={slot.tool} tool={tool} setTool={setTool} kept={kept} />
              ) : slot.kind === "group" ? (
                <ToolFlyout
                  key={slot.id}
                  group={slot}
                  tool={tool}
                  setTool={setTool}
                  kept={kept}
                  onMoreShapes={openPicker}
                />
              ) : (
                <RailImage key={slot.id} />
              )
            )}
          </div>
        ))}
        {/* Portalled to <body>: the picker is position:fixed beside the
          rail, and inside the rail it would be cut off by the rail's
          scroll box, its touch fade mask and its backdrop-filter (which
          makes the rail the containing block for fixed children). */}
        {picker &&
          createPortal(
            // The board's theme, as its other menus have (BoardPortalHost).
            <div ref={pickerHostRef} className="board-stage contents">
              <DiagramShapePicker anchorRect={picker.rect} onClose={closePicker} />
            </div>,
            document.body
          )}
      </div>
      <PenBar />
    </>
  );
}
