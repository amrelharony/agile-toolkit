"use client";

import { useCallback, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DiagramShapePicker } from "./diagram-shape-picker";
import { cn } from "@/lib/utils";
import {
  ROVING_TOOLBAR_ATTR,
  keepBoardFocus,
  rovingToolbarKeyDown,
} from "@/lib/whiteboard/keyboard";
import { useMediaQuery } from "@/hooks/use-media-query";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useCanvasStore, type CanvasTool } from "../use-canvas-store";
import {
  COARSE_SCROLL_FADE,
  scrollFadeMask,
  scrollFadeStyle,
  useScrollEdges,
} from "../hooks/use-scroll-edges";
import { BOARD_Z } from "../lib/layers";
import { DIAGRAM_TOOL, TOOL_GROUPS, type ToolGroup } from "../lib/tool-catalog";
import { useBoardPortal } from "./board-portal-host";

/**
 * Rail top below `sm` when the board toolbar (ToolbarTop) shares the
 * stage: that bar starts at the stage's left edge at `top-2` (it stops
 * short of the corner voice button) and is 54 px tall on touch
 * (44 px controls + padding + border), so the rail starts under it
 * (8 + 54 + a 6 px gap = 68 px = 4.25rem). From `sm` up the board
 * toolbar is narrowed to clear the rail, and both sit at `top-3`. A
 * compact board has no rail: its thumb dock and Tools sheet hold the tools.
 */
export const RAIL_TOP_UNDER_BOARD_BAR = "top-[4.25rem] sm:top-3";
const RAIL_TOP_ALONE = "top-2 sm:top-3";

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

/** A group's flyout on a touch screen: the button, and the group beside the rail. */
function ToolFlyout({
  group,
  tool,
  setTool,
}: {
  group: ToolGroup;
  tool: CanvasTool;
  setTool: (t: CanvasTool) => void;
}) {
  const [open, setOpen] = useState(false);
  const host = useBoardPortal();
  const armed = group.tools.find((t) => t.id === tool);
  const shown = armed ?? group.tools[0];
  const Icon = shown.icon;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${group.label}: ${shown.label}`}
          title={group.label}
          data-tool-flyout={group.id}
          className={cn(RAIL_BUTTON, armed ? RAIL_ON : RAIL_OFF)}
        >
          <Icon className="w-4 h-4" aria-hidden="true" />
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

interface ToolbarLeftProps {
  /** The board toolbar shares the stage (the /canvas page; the guest
   * board has none). Below `sm` the rail then starts under it, so that
   * bar never covers Select. */
  clearBoardBar?: boolean;
}

export function ToolbarLeft({ clearBoardBar = false }: ToolbarLeftProps = {}) {
  const tool = useCanvasStore((s) => s.tool);
  const setTool = useCanvasStore((s) => s.setTool);
  const coarse = useMediaQuery("(pointer: coarse)");
  const DiagramIcon = DIAGRAM_TOOL.icon;
  // Diagram picker — anchored on the Diagrams button. We capture the
  // button's bounding rect on open so the popover renders next to it
  // (rather than at a fixed viewport position).
  const [pickerAnchor, setPickerAnchor] = useState<DOMRect | null>(null);
  const diagramBtnRef = useRef<HTMLButtonElement | null>(null);
  // The picker takes focus when it opens (it is portalled to the end of
  // <body>, far from this button in Tab order). When it closes with focus
  // inside (Escape, or a shape picked), focus comes back to the Diagrams
  // button; a press elsewhere moves focus on by itself.
  const pickerHostRef = useRef<HTMLDivElement | null>(null);
  const closePicker = useCallback(() => {
    const active = document.activeElement;
    const focusInPicker = !!active && !!pickerHostRef.current?.contains(active);
    setPickerAnchor(null);
    if (focusInPicker) diagramBtnRef.current?.focus({ preventScroll: true });
  }, []);
  // The 22-tool rail scrolls on phones (about 8 tools fit at 360x640)
  // and touch browsers hide its scrollbar, so a faded end shows there
  // is more above / below.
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
        "pointer-events-auto absolute left-2 sm:left-3 bottom-2 sm:bottom-auto sm:max-h-[calc(100%-1.5rem)] flex flex-col gap-0.5 bg-surface/95 border border-border rounded-lg p-1 shadow-lg backdrop-blur-sm overflow-y-auto overscroll-contain [scrollbar-width:thin] compact-board:!hidden",
        BOARD_Z.toolRail,
        clearBoardBar ? RAIL_TOP_UNDER_BOARD_BAR : RAIL_TOP_ALONE,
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
            <ToolFlyout group={group} tool={tool} setTool={setTool} />
          ) : null}
          {(!coarse || group.tools.length < FLYOUT_FROM) &&
            group.tools.map((t) => {
              const Icon = t.icon;
              const active = tool === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTool(t.id)}
                  // Keep focus on the board so N / R / Delete keep working
                  // after a mouse pick; Tab + Enter still reach the button.
                  onMouseDown={keepBoardFocus}
                  title={t.shortcut ? `${t.label} (${t.shortcut})` : t.label}
                  aria-label={t.label}
                  aria-pressed={active}
                  // RAIL_BUTTON: 36 px with a mouse, 44 px on touch.
                  // shrink-0 protects the row from squashing when the
                  // toolbar's scrollable height fights for space.
                  className={cn(RAIL_BUTTON, active ? RAIL_ON : RAIL_OFF)}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                </button>
              );
            })}
        </div>
      ))}
      {/* Diagram shape picker — separate from the regular tool grid
          because clicking it opens a popover rather than directly
          setting the tool. The popover then picks a shape kind and
          sets the tool to "diagramShape" with that kind primed in
          the store. */}
      <div aria-hidden="true" className="h-px bg-border/50 mx-1.5 my-1" />
      <button
        ref={diagramBtnRef}
        type="button"
        title={DIAGRAM_TOOL.label}
        aria-label={DIAGRAM_TOOL.label}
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
        className={cn(RAIL_BUTTON, tool === DIAGRAM_TOOL.id ? RAIL_ON : RAIL_OFF)}
      >
        <DiagramIcon className="w-4 h-4" aria-hidden="true" />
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
          <div ref={pickerHostRef} className="contents">
            <DiagramShapePicker anchorRect={pickerAnchor} onClose={closePicker} />
          </div>,
          document.body
        )}
    </div>
  );
}
