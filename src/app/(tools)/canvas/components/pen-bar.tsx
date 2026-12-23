"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  ROVING_TOOLBAR_ATTR,
  keepBoardFocus,
  rovingToolbarKeyDown,
} from "@/lib/whiteboard/keyboard";
import { useBoardPaper } from "../hooks/use-board-paper";
import { BOARD_Z } from "../lib/layers";
import { DEFAULT_TOOL_STYLES } from "../lib/tool-styles";
import { useCanvasStore } from "../use-canvas-store";
import {
  HIGHLIGHTER_COLORS,
  HIGHLIGHTER_WIDTHS,
  PAINT_COLORS,
  colorName,
  inksOn,
  onColor,
  type PaletteInk,
} from "./property-sections/shared";
import { PEN_WIDTHS } from "./tools-sheet";

const CELL =
  "flex h-7 w-8 shrink-0 items-center justify-center rounded-md hover:bg-surface-deep pointer-coarse:h-11 pointer-coarse:w-11";

/**
 * The armed Pen's or Highlighter's colours and widths, beside the rail for
 * as long as it's armed: what the next stroke is drawn in, a click away
 * between two strokes. A pick is that tool's own from then on
 * (lib/tool-styles). A compact board has them in the Pen's peek
 * (tools-sheet).
 */
export function PenBar() {
  const tool = useCanvasStore((s) => s.tool);
  const paper = useBoardPaper();
  const penColor = useCanvasStore((s) => s.penColor);
  const penWidth = useCanvasStore((s) => s.penWidth);
  const setPenColor = useCanvasStore((s) => s.setPenColor);
  const setPenWidth = useCanvasStore((s) => s.setPenWidth);
  const highlighter = useCanvasStore(
    (s) => s.toolStyles.highlighter ?? DEFAULT_TOOL_STYLES.highlighter
  );
  const rememberStyle = useCanvasStore((s) => s.rememberStyle);

  if (tool === "freehand") {
    return (
      <StrokeOptions
        name="Pen"
        inks={inksOn(paper, PAINT_COLORS)}
        color={penColor}
        onColor={setPenColor}
        widths={PEN_WIDTHS}
        width={penWidth}
        line={(w) => w}
        onWidth={setPenWidth}
      />
    );
  }
  if (tool === "highlighter") {
    return (
      <StrokeOptions
        name="Highlighter"
        inks={HIGHLIGHTER_COLORS.map((c) => ({ color: c, shown: c, name: colorName(c) }))}
        color={highlighter.color}
        onColor={(c) => rememberStyle("highlighter", { color: c })}
        widths={HIGHLIGHTER_WIDTHS}
        width={highlighter.width}
        line={(w) => Math.round(w / 2.5)}
        onWidth={(w) => rememberStyle("highlighter", { width: w })}
      />
    );
  }
  return null;
}

function StrokeOptions({
  name,
  inks,
  color,
  onColor: pickColor,
  widths,
  width,
  line,
  onWidth,
}: {
  name: string;
  inks: readonly PaletteInk[];
  color: string;
  onColor: (c: string) => void;
  widths: readonly number[];
  width: number;
  /** How thick each width's line is drawn. */
  line: (w: number) => number;
  onWidth: (w: number) => void;
}) {
  return (
    <div
      role="toolbar"
      aria-label={`${name} colour and width`}
      aria-orientation="vertical"
      {...{ [ROVING_TOOLBAR_ATTR]: "" }}
      onKeyDown={rovingToolbarKeyDown}
      className={cn(
        "pointer-events-auto absolute left-[4.25rem] top-[4.25rem] bottom-3 my-auto flex h-max max-h-[calc(100%-5rem)] flex-col gap-px overflow-y-auto overscroll-contain rounded-lg border border-border bg-surface/95 p-1 shadow-lg backdrop-blur-sm [scrollbar-width:none] pointer-coarse:left-[4.75rem] pointer-coarse:top-[4.75rem] pointer-coarse:max-h-[calc(100%-5.5rem)] compact-board:!hidden",
        BOARD_Z.toolRail
      )}
      data-canvas-export-ignore="true"
      data-board-chrome="left"
    >
      {inks.map((ink) => {
        const on = ink.color.toLowerCase() === color.toLowerCase();
        return (
          <button
            key={ink.color}
            type="button"
            aria-label={`${name} colour ${ink.name}`}
            aria-pressed={on}
            title={ink.name}
            onMouseDown={keepBoardFocus}
            onClick={() => pickColor(ink.color)}
            className={CELL}
          >
            <span
              aria-hidden="true"
              className={cn(
                "flex h-[1.125rem] w-[1.125rem] items-center justify-center rounded-full border border-sub/50 pointer-coarse:h-6 pointer-coarse:w-6",
                on && "ring-2 ring-accent"
              )}
              style={{ background: ink.shown }}
            >
              {on && <Check className={cn("h-3 w-3", onColor(ink.shown))} strokeWidth={3.5} />}
            </span>
          </button>
        );
      })}
      <div aria-hidden="true" className="mx-1.5 my-1 h-px shrink-0 bg-border" />
      {widths.map((w) => (
        <button
          key={w}
          type="button"
          aria-label={`${name} width ${w} px`}
          aria-pressed={width === w}
          title={`${w} px`}
          onMouseDown={keepBoardFocus}
          onClick={() => onWidth(w)}
          className={cn(CELL, width === w && "bg-accent/20 text-accent")}
        >
          <span
            aria-hidden="true"
            className="block w-5 rounded-full bg-current"
            style={{ height: line(w) }}
          />
        </button>
      ))}
    </div>
  );
}
