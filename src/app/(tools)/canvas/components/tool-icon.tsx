"use client";

import type { CSSProperties } from "react";
import { inkOnLight } from "@/lib/whiteboard/paper-ink";
import { useCanvasStore, type CanvasTool } from "../use-canvas-store";
import { useBoardPaper } from "../hooks/use-board-paper";
import { DEFAULT_TOOL_STYLES } from "../lib/tool-styles";
import type { ToolDef } from "../lib/tool-catalog";
import { MARK_PAINT } from "./tool-marks";

/** The colour a tool lays down next, as this board shows it: the Sticky's, the Pen's or the Highlighter's. */
function useToolPaint(id: CanvasTool): string | undefined {
  const paper = useBoardPaper();
  const color = useCanvasStore((s) =>
    id === "sticky"
      ? s.stickyColor
      : id === "freehand"
        ? s.penColor
        : id === "highlighter"
          ? (s.toolStyles.highlighter ?? DEFAULT_TOOL_STYLES.highlighter).color
          : undefined
  );
  return color && id === "freehand" && paper === "light" ? inkOnLight(color) : color;
}

/** A tool's picture (tool-marks), painted in the colour it lays down next. */
export function ToolIcon({ tool, className }: { tool: ToolDef; className?: string }) {
  const paint = useToolPaint(tool.id);
  const Icon = tool.icon;
  return (
    <Icon
      className={className}
      style={paint ? ({ [MARK_PAINT]: paint } as CSSProperties) : undefined}
      aria-hidden="true"
    />
  );
}
