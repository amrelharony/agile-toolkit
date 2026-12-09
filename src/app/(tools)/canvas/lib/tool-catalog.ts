import {
  MousePointer2,
  StickyNote,
  Square,
  Circle,
  Diamond,
  Triangle,
  Slash,
  ArrowRight,
  Type,
  PenTool,
  GitBranch,
  Frame,
  Hand,
  MessageCircle,
  CreditCard,
  Timer as TimerIcon,
  Vote,
  Columns,
  Table as TableIcon,
  Network,
  Boxes,
  type LucideIcon,
} from "lucide-react";
import type { CanvasTool } from "../use-canvas-store";
import { isCompactBoardViewport } from "@/lib/layout/breakpoints";
import { useBoardChromeStore } from "../hooks/use-board-chrome-store";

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
  icon: LucideIcon;
  /** The key that picks it, as the rail's tooltip shows it; "" for none. */
  shortcut: string;
  /**
   * On touch and pen the tool stays armed after a stroke, so a second
   * line or a few pen strokes don't each need the tool picked again
   * (the drawing tools). With a mouse every tool goes back to Select.
   */
  touchArmed: boolean;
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
  touchArmed = false
): ToolDef => ({ id, label, icon, shortcut, touchArmed });

/**
 * Tool groups, chunked by purpose so a known tool is quick to find:
 *
 *   1. Cursor — Select + Pan (modes, not creation tools)
 *   2. Notes — Sticky + Card (the two text-bearing primitives)
 *   3. Shapes — Rectangle / Ellipse / Diamond / Triangle
 *   4. Lines — Line / Arrow / Connector
 *   5. Text & Pen — Text / Pen
 *   6. Containers — Frame / Kanban / Table / Mind map
 *   7. Interactive — Timer / Vote / Comment
 *
 * Without the grouping every tool sat in a single column with no visual
 * hierarchy, making it harder to find a known tool quickly and creating
 * decision overload for new users.
 */
export const TOOL_GROUPS: readonly ToolGroup[] = [
  {
    id: "cursor",
    label: "Cursor",
    tools: [tool("select", "Select", MousePointer2, "V"), tool("hand", "Pan", Hand, "H")],
  },
  {
    id: "notes",
    label: "Notes",
    tools: [tool("sticky", "Sticky", StickyNote, "N"), tool("card", "Card", CreditCard, "K")],
  },
  {
    id: "shapes",
    label: "Shapes",
    tools: [
      tool("rect", "Rectangle", Square, "R"),
      tool("ellipse", "Ellipse", Circle, "O"),
      tool("diamond", "Diamond", Diamond),
      tool("triangle", "Triangle", Triangle),
    ],
  },
  {
    id: "lines",
    label: "Lines",
    tools: [
      tool("line", "Line", Slash, "L", true),
      tool("arrow", "Arrow", ArrowRight, "A", true),
      tool("connector", "Connector", GitBranch, "C", true),
    ],
  },
  {
    id: "text",
    label: "Text & pen",
    tools: [tool("text", "Text", Type, "T"), tool("freehand", "Pen", PenTool, "P", true)],
  },
  {
    id: "containers",
    label: "Containers",
    tools: [
      tool("frame", "Frame", Frame, "F"),
      tool("kanban", "Kanban", Columns),
      tool("table", "Table", TableIcon),
      tool("mindMap", "Mind map", Network),
    ],
  },
  {
    id: "interactive",
    label: "Interactive",
    tools: [
      tool("timer", "Timer", TimerIcon),
      tool("voting", "Vote", Vote),
      tool("comment", "Comment", MessageCircle),
    ],
  },
];

/**
 * The diagram shapes. Picking it opens the shape picker, which arms the
 * tool with the chosen kind, so it sits apart from the groups.
 */
export const DIAGRAM_TOOL: ToolDef = tool("diagramShape", "Diagram shapes", Boxes);

/** Every tool: the grouped ones in order, then the diagram shapes. */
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

/**
 * Whether a used tool stays armed rather than going back to Select: the
 * drawing tools (`touchArmed`) on touch and pen, so a second line or a few
 * pen strokes don't each need the tool picked again; and any tool while
 * the Tools sheet's "Keep tool selected" (`keepLocked`) is on. That switch
 * counts only on a compact board, where it can be seen and turned off: a
 * window widened past compact with it on would otherwise keep a mouse's
 * tools armed with nothing on the desktop layout to say so. With a mouse
 * and the switch off, every tool goes back to Select, as it always did.
 *
 * While a tool stays armed, what it made isn't selected: the selection's
 * handles and bars show only on Select, and a pen's next stroke would
 * otherwise start on a selected stroke's box.
 */
export function toolStaysArmed(
  use: ToolUse,
  keepLocked: boolean = useBoardChromeStore.getState().keepToolLocked && isCompactBoardViewport()
): boolean {
  if (keepLocked) return true;
  const touchOrPen = use.pointerType === "touch" || use.pointerType === "pen";
  return touchOrPen && toolDef(use.tool).touchArmed;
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
 * selecting that. A one-shot tool's press on an object, a mouse's
 * included, still selects the object, as it always did.
 */
export function drawsOverObjects(use: ToolUse): boolean {
  return !PRESSES_OBJECTS.has(use.tool) && toolStaysArmed(use);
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
