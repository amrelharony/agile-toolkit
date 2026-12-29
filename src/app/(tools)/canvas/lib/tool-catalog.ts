import type { LucideIcon } from "lucide-react";
import {
  ArrowMark,
  CardMark,
  CommentMark,
  ConnectorMark,
  DiamondMark,
  EllipseMark,
  EraserMark,
  FrameMark,
  HighlighterMark,
  KanbanMark,
  LaserMark,
  LineMark,
  MindMapMark,
  PanMark,
  PenMark,
  RectMark,
  SelectMark,
  ShapesMark,
  StickyMark,
  TableMark,
  TextMark,
  TimerMark,
  TriangleMark,
  VoteMark,
} from "../components/tool-marks";
import { isSweepTool, useCanvasStore, type CanvasTool } from "../use-canvas-store";
import { isCompactBoardViewport } from "@/lib/layout/breakpoints";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";
import { announceOnBoard } from "../hooks/use-board-announcer";

/**
 * Every board tool, in one list.
 *
 * The tool rail (ToolbarLeft), a compact board's dock (thumb-dock) and
 * its Tools sheet all draw from here, so a tool's label, icon and shortcut
 * can't drift apart between them. The shortcut letters are the ones
 * defaultCanvasShortcuts binds (lib/whiteboard/keyboard).
 */
export interface ToolDef {
  id: CanvasTool;
  label: string;
  /** Drawn (components/tool-marks); it takes what a Lucide icon takes. */
  icon: LucideIcon;
  /** The key that picks it, as the rail's tooltip shows it; "" for none. */
  shortcut: string;
  /**
   * On touch and pen the tool stays armed after a stroke, so a second
   * line or a few pen strokes don't each need the tool picked again
   * (the drawing tools).
   */
  touchArmed: boolean;
  /**
   * With a mouse too: the inks. A word or a sketch is many strokes, and
   * going back to Select after each one turned the next into a marquee.
   * Every other tool goes back to Select after a mouse's use.
   */
  mouseArmed: boolean;
}

/** A run of related tools; the rail puts a hairline between groups. */
export interface ToolGroup {
  id: string;
  label: string;
  tools: readonly ToolDef[];
}

const tool = (
  id: CanvasTool,
  label: string,
  icon: LucideIcon,
  shortcut = "",
  touchArmed = false,
  mouseArmed = false
): ToolDef => ({ id, label, icon, shortcut, touchArmed, mouseArmed });

/**
 * Tool groups, chunked by purpose so a known tool is quick to find:
 *
 *   1. Cursor — Select + Pan (modes, not creation tools)
 *   2. Notes — Sticky + Card (the two text-bearing primitives)
 *   3. Shapes — Rectangle / Ellipse / Diamond / Triangle
 *   4. Lines — Line / Arrow / Connector
 *   5. Text
 *   6. Pen — Pen / Highlighter / Eraser / Laser (the drawing kit)
 *   7. Containers — Frame / Kanban / Table / Mind map
 *   8. Interactive — Timer / Vote / Comment
 *
 * Without the grouping every tool sat in a single column with no visual
 * hierarchy, making it harder to find a known tool quickly and creating
 * decision overload for new users.
 */
export const TOOL_GROUPS: readonly ToolGroup[] = [
  {
    id: "cursor",
    label: "Cursor",
    tools: [tool("select", "Select", SelectMark, "V"), tool("hand", "Pan", PanMark, "H")],
  },
  {
    id: "notes",
    label: "Notes",
    tools: [tool("sticky", "Sticky", StickyMark, "N"), tool("card", "Card", CardMark, "K")],
  },
  {
    id: "shapes",
    label: "Shapes",
    tools: [
      tool("rect", "Rectangle", RectMark, "R"),
      tool("ellipse", "Ellipse", EllipseMark, "O"),
      tool("diamond", "Diamond", DiamondMark, "D"),
      tool("triangle", "Triangle", TriangleMark),
    ],
  },
  {
    id: "lines",
    label: "Lines",
    tools: [
      tool("line", "Line", LineMark, "L", true),
      tool("arrow", "Arrow", ArrowMark, "A", true),
      tool("connector", "Connector", ConnectorMark, "C", true),
    ],
  },
  { id: "text", label: "Text", tools: [tool("text", "Text", TextMark, "T")] },
  {
    // The Highlighter draws see-through ink; the Eraser takes away the pen
    // strokes it crosses and nothing else; the Laser points, its trail
    // fading as everyone watches, and is never saved.
    id: "pen",
    label: "Pen",
    tools: [
      tool("freehand", "Pen", PenMark, "P", true, true),
      tool("highlighter", "Highlighter", HighlighterMark, "I", true, true),
      tool("eraser", "Eraser", EraserMark, "E", true),
      tool("laser", "Laser", LaserMark, "X", true),
    ],
  },
  {
    id: "containers",
    label: "Containers",
    tools: [
      tool("frame", "Frame", FrameMark, "F"),
      tool("kanban", "Kanban", KanbanMark),
      tool("table", "Table", TableMark),
      tool("mindMap", "Mind map", MindMapMark, "M"),
    ],
  },
  {
    id: "interactive",
    label: "Interactive",
    tools: [
      tool("timer", "Timer", TimerMark, "W"),
      tool("voting", "Vote", VoteMark, "U"),
      tool("comment", "Comment", CommentMark),
    ],
  },
];

/**
 * More shapes: the plain ones with no tool of their own and the diagram
 * shapes (lib/more-shapes). Picking it opens the shape picker, which arms
 * the tool with the chosen one, so it sits apart from the groups.
 */
export const DIAGRAM_TOOL: ToolDef = tool("diagramShape", "More shapes", ShapesMark);

/**
 * The Pen's kit: the Pen, the Highlighter, the Eraser and the Laser. A
 * compact board's dock has one slot for them (the Pen's, showing the one
 * armed), whose peek switches between them.
 */
export const PEN_KIT: readonly CanvasTool[] = ["freehand", "highlighter", "eraser", "laser"];

/** Whether `id` is one of the Pen's kit (PEN_KIT). */
export function isPenKitTool(id: CanvasTool): boolean {
  return PEN_KIT.includes(id);
}

/** Every tool: the grouped ones in order, then More shapes. */
export const TOOL_CATALOG: readonly ToolDef[] = [
  ...TOOL_GROUPS.flatMap((g) => g.tools),
  DIAGRAM_TOOL,
];

const byId = new Map<CanvasTool, ToolDef>(TOOL_CATALOG.map((t) => [t.id, t]));

/** The catalog entry for a tool. */
export function toolDef(id: CanvasTool): ToolDef {
  return byId.get(id) ?? TOOL_CATALOG[0];
}

/** The tool that has just placed or committed something, and how. */
export interface ToolUse {
  tool: CanvasTool;
  /** The pointer that used it ("mouse" | "touch" | "pen"), when one did. */
  pointerType?: string;
}

// The Eraser or the Laser: modes whose drags sweep over the board. Defined
// with the store, whose saved and synced tool leaves them out (lastingTool).
export { isSweepTool };

/**
 * Whether a used tool stays armed rather than going back to Select: the
 * drawing tools (`touchArmed`) on touch and pen, so a second line or a few
 * pen strokes don't each need the tool picked again; and any tool while
 * it's kept (`keepLocked`): the Tools sheet's "Keep tool selected" on a
 * compact board, a double-click on the rail or Q on the desktop layout.
 * Either layout shows it (the switch, or a lock on the rail's and the
 * dock's tool), so a window resized with it on still says so. With a
 * mouse and nothing kept, every tool goes back to Select but the Pen and
 * the Highlighter (`mouseArmed`), and the Eraser and the Laser
 * (isSweepTool), which are modes. Esc or V puts any of them away.
 *
 * While a tool stays armed, what it made isn't selected: the selection's
 * handles and bars show only on Select, and a pen's next stroke would
 * otherwise start on a selected stroke's box.
 */
export function toolStaysArmed(
  use: ToolUse,
  keepLocked: boolean = useBoardChromeStore.getState().keepToolLocked
): boolean {
  if (keepLocked || isSweepTool(use.tool)) return true;
  const def = toolDef(use.tool);
  const touchOrPen = use.pointerType === "touch" || use.pointerType === "pen";
  return touchOrPen ? def.touchArmed : def.mouseArmed;
}

/** Tools whose press on an object is about that object: picking, panning, a thread on it. */
const PRESSES_OBJECTS: ReadonlySet<CanvasTool> = new Set<CanvasTool>([
  "select",
  "hand",
  "connector",
  "comment",
]);

/**
 * Whether a press on an object goes on through it to the board, to draw or
 * place there: while a tool that puts something on the board stays armed
 * (toolStaysArmed), its next stroke or shape goes over whatever is under
 * it (an eye inside a drawn circle, a note over a sticky) rather than
 * selecting that. A mouse's one-shot tool still selects the object it
 * presses, as it always did. A finger's or a pen's never does: a phone's
 * screen is mostly objects, and a tool picked there that then only
 * selected what it was tapped on looked broken. The Eraser's and
 * the Laser's always go over (they stay armed): they never select, move or
 * open what they cross. So do the Pen's and the Highlighter's, which stay
 * armed with every pointer: a stroke starts on a sticky's text or on the
 * stroke before it as well as on bare board. And a line or an arrow goes
 * from one object to another, sticking to both (lib/stuck-ends).
 */
export function drawsOverObjects(use: ToolUse): boolean {
  if (use.tool === "line" || use.tool === "arrow") return true;
  if (!placesOnBoard(use.tool)) return false;
  return use.pointerType === "touch" || use.pointerType === "pen" || toolStaysArmed(use);
}

/** Whether `tool`'s press puts something on the board, rather than picking what's there. */
export function placesOnBoard(tool: CanvasTool): boolean {
  return !PRESSES_OBJECTS.has(tool);
}

/**
 * Puts the board back on Select after a tool has been used, unless the
 * tool stays armed (toolStaysArmed). Every place that does so (a comment
 * dropped, a shape, line or stroke committed, a click-created widget, a
 * connector's second click) calls this, so the rule for which tools stay
 * armed lives in one place. True when the tool went back to Select.
 */
export function resetToolAfterUse(setTool: (t: CanvasTool) => void, use: ToolUse): boolean {
  if (toolStaysArmed(use)) return false;
  setTool("select");
  return true;
}

/**
 * Select, Pan, the Eraser and the Laser: modes, never "kept" (there is
 * nothing to place again; the Eraser and the Laser stay on anyway).
 */
export function isCreationTool(id: CanvasTool): boolean {
  return id !== "select" && id !== "hand" && !isSweepTool(id);
}

/**
 * Says the kept tool's change through the board's live region. Q, a
 * double-click on the rail, Esc and V all leave focus where it was (on
 * the board), so a screen reader would hear nothing else of it.
 */
function sayKept(tool: CanvasTool, kept: boolean): void {
  const name = isCreationTool(tool) ? toolDef(tool).label : "Tool";
  announceOnBoard(kept ? `${name} kept selected` : `${name} no longer kept`);
}

/**
 * Keeps `tool` armed after each use: a double-click on the rail, and Q.
 * Only a creation tool can be kept. True when it is.
 */
export function keepTool(tool: CanvasTool): boolean {
  if (!isCreationTool(tool)) return false;
  const chrome = useBoardChromeStore.getState();
  if (!chrome.keepToolLocked) {
    chrome.setKeepToolLocked(true);
    sayKept(tool, true);
  }
  return true;
}

/**
 * Keeps `tool` armed after each use, or lets go of it: Q. With a tool
 * kept, Q lets go whatever is armed. True when the key did something.
 */
export function toggleToolLock(tool: CanvasTool): boolean {
  const chrome = useBoardChromeStore.getState();
  if (chrome.keepToolLocked) {
    chrome.setKeepToolLocked(false);
    sayKept(tool, false);
    return true;
  }
  return keepTool(tool);
}

/**
 * On the desktop layout, lets go of a kept tool (Esc, V, the rail's
 * Select) and puts the board back on Select. A compact board's lock is
 * its Tools sheet's switch, which stays on through Select until it's
 * turned off there. True when there was a kept tool to let go of.
 */
export function releaseToolLock(setTool: (t: CanvasTool) => void): boolean {
  const chrome = useBoardChromeStore.getState();
  if (!chrome.keepToolLocked || isCompactBoardViewport()) return false;
  const was = useCanvasStore.getState().tool;
  chrome.setKeepToolLocked(false);
  setTool("select");
  sayKept(was, false);
  return true;
}

/**
 * A kept tool's tooltip: what's armed, and what lets go of it (the
 * desktop layout's way: releaseToolLock), so a tool kept by a habitual
 * double-click says how to stop.
 */
export function keptToolTitle(title: string): string {
  return `${title} · kept selected until Select, V or Esc`;
}
