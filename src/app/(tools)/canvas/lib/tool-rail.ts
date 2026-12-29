import type { LucideIcon } from "lucide-react";
import { WidgetsMark } from "../components/tool-marks";
import type { CanvasTool } from "../use-canvas-store";
import { toolDef, type ToolDef } from "./tool-catalog";

/**
 * How the tool rail (components/toolbar-left) lays the tools out: twelve
 * buttons, so it fits a laptop's board without scrolling. Tools of one
 * kind share a button that opens them beside the rail; the ones used all
 * the time have their own. A compact board's Tools sheet lists every tool
 * by TOOL_GROUPS instead: it has the room to.
 */
export type RailSlot =
  | { kind: "tool"; id: CanvasTool; tool: ToolDef }
  | {
      kind: "group";
      id: "shapes" | "lines" | "pen" | "widgets";
      label: string;
      tools: readonly ToolDef[];
      /**
       * The button's own icon while none of its tools is on. Such a group
       * only opens: its tools are too unlike for one to stand for all. One
       * without it wears the tool used last, and a click turns that on.
       */
      icon?: LucideIcon;
    }
  /** Picks a picture from the device. Not a tool: nothing is armed. */
  | { kind: "image"; id: "image" };

const one = (id: CanvasTool): RailSlot => ({ kind: "tool", id, tool: toolDef(id) });

/** The rail's sections, a hairline between them. */
export const RAIL: readonly (readonly RailSlot[])[] = [
  [one("select"), one("hand")],
  [one("sticky"), one("card"), one("text")],
  [
    {
      kind: "group",
      id: "shapes",
      label: "Shapes",
      // More shapes opens its picker rather than arming (toolbar-left).
      tools: (["rect", "ellipse", "diamond", "triangle", "diagramShape"] as const).map(toolDef),
    },
    {
      kind: "group",
      id: "lines",
      label: "Lines",
      tools: (["arrow", "line", "connector"] as const).map(toolDef),
    },
    {
      kind: "group",
      id: "pen",
      label: "Pen",
      tools: (["freehand", "highlighter", "eraser", "laser"] as const).map(toolDef),
    },
  ],
  [
    { kind: "image", id: "image" },
    one("frame"),
    {
      kind: "group",
      id: "widgets",
      label: "Widgets",
      icon: WidgetsMark,
      tools: (["kanban", "table", "mindMap", "timer", "voting"] as const).map(toolDef),
    },
  ],
  [one("comment")],
];
