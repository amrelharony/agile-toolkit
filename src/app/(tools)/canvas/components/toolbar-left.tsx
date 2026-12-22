"use client";

import { useCallback, useRef, useState, type ReactNode, type RefObject } from "react";
import { Check, Lock } from "lucide-react";
import { createPortal } from "react-dom";
import { DiagramShapePicker } from "./diagram-shape-picker";
import { cn } from "@/lib/utils";
import {
  ROVING_TOOLBAR_ATTR,
  keepBoardFocus,
  rovingToolbarKeyDown,
} from "@/lib/whiteboard/keyboard";
import { useMediaQuery } from "@/hooks/use-media-query";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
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
  TOOL_GROUPS,
  isCreationTool,
  keepTool,
  keptToolTitle,
  releaseToolLock,
  type ToolDef,
  type ToolGroup,
} from "../lib/tool-catalog";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { useBoardPortal } from "./board-portal-host";
import { STICKY_COLORS, colorName, onColor } from "./property-sections/shared";

/**
 * A rail button: 36 px with a mouse, 44 px on a touch screen (a tablet;
 * a phone's board is compact, with no rail). Sized by pointer, not width,
 * so a narrow window with a mouse keeps the dense rail.
 */
const RAIL_BUTTON =
  "w-9 h-9 pointer-coarse:w-11 pointer-coarse:h-11 rounded-md flex items-center justify-center transition-colors shrink-0";
const RAIL_ON = "bg-accent/20 text-accent";
const RAIL_OFF = "text-sub hover:text-text hover:bg-surface-deep";

/**
 * On a touch screen, a group of more than two tools is one button, the
 * group's armed tool (or its first), that opens the group beside the rail:
 * at 44 px a button, the full rail is far taller than a tablet's board.
 */
const FLYOUT_FROM = 3;

/**
 * The lock in the corner of a kept tool's button (a double-click on the
 * rail, or Q), on whichever button shows the armed tool: its own, its
 * group's flyout, or More shapes. Its name says so too (KEPT_NAME).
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

/** What a kept tool's button adds to its name. */
const KEPT_NAME = " (kept selected)";

/** A group's flyout on a touch screen: the button, and the group beside the rail. */
function ToolFlyout({
  group,
  tool,
  setTool,
  kept,
}: {
  group: ToolGroup;
  tool: CanvasTool;
  setTool: (t: CanvasTool) => void;
  kept: boolean;
}) {
  const [open, setOpen] = useState(false);
  const host = useBoardPortal();
  const armed = group.tools.find((t) => t.id === tool);
  const shown = armed ?? group.tools[0];
  const locked = !!armed && kept && isCreationTool(armed.id);
  const Icon = shown.icon;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${group.label}: ${shown.label}${locked ? KEPT_NAME : ""}`}
          title={locked ? keptToolTitle(`${group.label}: ${shown.label}`) : group.label}
          data-tool-flyout={group.id}
          className={cn("relative", RAIL_BUTTON, armed ? RAIL_ON : RAIL_OFF)}
        >
          <Icon className="w-4 h-4" aria-hidden="true" />
          {locked && <KeptLock />}
        </button>
      </PopoverTrigger>
      <PopoverContent
        container={host}
        side="right"
        align="start"
        sideOffset={8}
        // Radix makes it a dialog: named, so focus lands somewhere that says what.
        aria-label={group.label}
        className="w-auto p-1"
        style={{ zIndex: BOARD_Z.chromeMenu }}
        data-canvas-export-ignore="true"
      >
        <div
          role="toolbar"
          aria-label={group.label}
          {...{ [ROVING_TOOLBAR_ATTR]: "" }}
          onKeyDown={(e) => {
            rovingToolbarKeyDown(e);
          }}
          className="flex gap-0.5"
        >
          {group.tools.map((t) => {
            const ToolIcon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                aria-label={t.label}
                aria-pressed={tool === t.id}
                title={t.label}
                onClick={() => {
                  setTool(t.id);
                  setOpen(false);
                }}
                className={cn(RAIL_BUTTON, tool === t.id ? RAIL_ON : RAIL_OFF)}
              >
                <ToolIcon className="w-4 h-4" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * A rail tool. A click arms it; a double-click arms it and keeps it on
 * after each use (as Q does: lib/tool-catalog's keepTool), shown by
 * a lock in its corner until Esc, V or Select lets go. The Sticky shows
 * the colour it places as a dot, and a click on it while it's armed opens
 * its six colours beside the rail (StickyColors).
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
  // the armed Sticky, that a click opens its colours.
  const title = locked
    ? keptToolTitle(named)
    : sticky && active
      ? `${named} · click again for its colours`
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
      // RAIL_BUTTON: 36 px with a mouse, 44 px on touch.
      // shrink-0 protects the row from squashing when the
      // toolbar's scrollable height fights for space.
      className={cn("relative", RAIL_BUTTON, active ? RAIL_ON : RAIL_OFF)}
    >
      <Icon className="w-4 h-4" aria-hidden="true" />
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
 * The armed Sticky's six colours, beside the rail: a pick is the colour
 * of every sticky after (lib/tool-styles), and closes them.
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
  const pressedOutside = useRef(false);
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverAnchor asChild>{children}</PopoverAnchor>
      <PopoverContent
        container={host}
        side="right"
        align="start"
        sideOffset={8}
        aria-label="Sticky colour"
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
      </PopoverContent>
    </Popover>
  );
}

/**
 * The tool rail, top-left at `top-3`, beside the board toolbar (which keeps
 * 4.5rem clear of it). A compact board (every board under `sm`, and a
 * short touch one) has no rail: its thumb dock and Tools sheet hold the
 * tools.
 */
export function ToolbarLeft() {
  const tool = useCanvasStore((s) => s.tool);
  const setTool = useCanvasStore((s) => s.setTool);
  // A kept tool (a double-click on the rail, or Q): the armed one shows a lock.
  const kept = useBoardChromeStore((s) => s.keepToolLocked);
  const coarse = useMediaQuery("(pointer: coarse)");
  const DiagramIcon = DIAGRAM_TOOL.icon;
  const diagramKept = kept && tool === DIAGRAM_TOOL.id;
  // The shape picker — anchored on the More shapes button. We capture the
  // button's bounding rect on open so the popover renders next to it
  // (rather than at a fixed viewport position).
  const [pickerAnchor, setPickerAnchor] = useState<DOMRect | null>(null);
  const diagramBtnRef = useRef<HTMLButtonElement | null>(null);
  // The picker takes focus when it opens (it is portalled to the end of
  // <body>, far from this button in Tab order). When it closes with focus
  // inside (Escape, or a shape picked), focus comes back to its
  // button; a press elsewhere moves focus on by itself.
  const pickerHostRef = useRef<HTMLDivElement | null>(null);
  const closePicker = useCallback(() => {
    const active = document.activeElement;
    const focusInPicker = !!active && !!pickerHostRef.current?.contains(active);
    setPickerAnchor(null);
    if (focusInPicker) diagramBtnRef.current?.focus({ preventScroll: true });
  }, []);
  // The 22-tool rail scrolls where the board is too short for it, and
  // touch browsers hide its scrollbar, so a faded end shows there is more
  // above / below.
  const railRef = useRef<HTMLDivElement | null>(null);
  const fadeMask = scrollFadeMask("y", useScrollEdges(railRef, "y"));

  return (
    <div
      ref={railRef}
      // Responsive layout:
      //   - Top-anchored with a max-height ceiling (was top:50% +
      //     -translate-y-50%) so the 18-tool column never overflows
      //     the canvas viewport on portrait phones (375x667 viewports
      //     can't host a 648px column centred-vertically — the bottom
      //     tools would clip below the canvas bottom)
      //   - overflow-y-auto so any remaining overflow scrolls instead
      //     of clipping silently
      //   - overscroll-contain so toolbar scrolling doesn't bubble out
      //     to the canvas pan, which would cause a confusing combined
      //     gesture on touch devices
      //   - thin custom scrollbar so the rail doesn't look stuffy
      //     when scrolling
      // Buttons are RAIL_BUTTON's size, and a touch screen folds the
      // bigger groups into flyouts (ToolFlyout). A compact board hides
      // the rail: its thumb dock and Tools sheet hold the tools.
      className={cn(
        // pointer-events-auto: the guest board wraps the rail in a
        // full-size box that lets presses through to the board.
        "pointer-events-auto absolute left-3 top-3 max-h-[calc(100%-1.5rem)] flex flex-col gap-0.5 bg-surface/95 border border-border rounded-lg p-1 shadow-lg backdrop-blur-sm overflow-y-auto overscroll-contain [scrollbar-width:thin] compact-board:!hidden",
        BOARD_Z.toolRail,
        COARSE_SCROLL_FADE
      )}
      // Faded ends (touch only) while there is more to scroll that way.
      style={scrollFadeStyle(fadeMask)}
      role="toolbar"
      aria-label="Canvas tools"
      // PNG export filters out anything carrying this attribute so the
      // exported image shows the board, not the toolbar overlay.
      data-canvas-export-ignore="true"
      // The property bar keeps right of it (use-stage-chrome-insets).
      data-board-chrome="left"
    >
      {TOOL_GROUPS.map((group, gi) => (
        <div key={group.id} className="contents">
          {gi > 0 && <div aria-hidden="true" className="h-px bg-border/50 mx-1.5 my-1" />}
          {coarse && group.tools.length >= FLYOUT_FROM ? (
            <ToolFlyout group={group} tool={tool} setTool={setTool} kept={kept} />
          ) : null}
          {(!coarse || group.tools.length < FLYOUT_FROM) &&
            group.tools.map((t) => (
              <RailTool key={t.id} def={t} tool={tool} setTool={setTool} kept={kept} />
            ))}
        </div>
      ))}
      {/* The More shapes picker — separate from the regular tool grid
          because clicking it opens a popover rather than directly
          setting the tool. The popover then picks a shape kind and
          sets the tool to "diagramShape" with that kind primed in
          the store. */}
      <div aria-hidden="true" className="h-px bg-border/50 mx-1.5 my-1" />
      <button
        ref={diagramBtnRef}
        type="button"
        title={diagramKept ? keptToolTitle(DIAGRAM_TOOL.label) : DIAGRAM_TOOL.label}
        aria-label={`${DIAGRAM_TOOL.label}${diagramKept ? KEPT_NAME : ""}`}
        aria-pressed={tool === DIAGRAM_TOOL.id}
        onClick={() => {
          // Toggle: re-click closes the picker if it's already open.
          if (pickerAnchor) {
            setPickerAnchor(null);
            return;
          }
          const rect = diagramBtnRef.current?.getBoundingClientRect() ?? null;
          setPickerAnchor(rect);
        }}
        className={cn("relative", RAIL_BUTTON, tool === DIAGRAM_TOOL.id ? RAIL_ON : RAIL_OFF)}
      >
        <DiagramIcon className="w-4 h-4" aria-hidden="true" />
        {diagramKept && <KeptLock />}
      </button>
      {/* Portalled to <body>: the picker is position:fixed beside the
          rail, and inside the rail it would be cut off by the rail's
          scroll box, its touch fade mask and its backdrop-filter (which
          makes the rail the containing block for fixed children). A
          sibling of the rail would not do either: the tool page's
          entrance animation leaves a transform on an ancestor, which
          would offset a fixed picker from the button's viewport rect. */}
      {pickerAnchor &&
        createPortal(
          // The board's theme, as its other menus have (BoardPortalHost).
          <div ref={pickerHostRef} className="board-stage contents">
            <DiagramShapePicker anchorRect={pickerAnchor} onClose={closePicker} />
          </div>,
          document.body
        )}
    </div>
  );
}
