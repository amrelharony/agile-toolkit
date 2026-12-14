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
  Highlighter,
  Eraser,
  WandSparkles,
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
import { useCanvasStore, type CanvasTool } from "../use-canvas-store";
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
      tool("diamond", "Diamond", Diamond, "D"),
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
  { id: "text", label: "Text", tools: [tool("text", "Text", Type, "T")] },
  {
    // The Highlighter draws see-through ink; the Eraser takes away the pen
    // strokes it crosses and nothing else; the Laser points, its trail
    // fading as everyone watches, and is never saved.
    id: "pen",
    label: "Pen",
    tools: [
      tool("freehand", "Pen", PenTool, "P", true),
      tool("highlighter", "Highlighter", Highlighter, "I", true),
      tool("eraser", "Eraser", Eraser, "E", true),
      tool("laser", "Laser", WandSparkles, "X", true),
    ],
  },
  {
    id: "containers",
    label: "Containers",
    tools: [
      tool("frame", "Frame", Frame, "F"),
      tool("kanban", "Kanban", Columns),
      tool("table", "Table", TableIcon),
      tool("mindMap", "Mind map", Network, "M"),
    ],
  },
  {
    id: "interactive",
    label: "Interactive",
    tools: [
      tool("timer", "Timer", TimerIcon, "W"),
      tool("voting", "Vote", Vote, "U"),
      tool("comment", "Comment", MessageCircle),
    ],
  },
];

/**
 * The diagram shapes. Picking it opens the shape picker, which arms the
 * tool with the chosen kind, so it sits apart from the groups.
 */
export const DIAGRAM_TOOL: ToolDef = tool("diagramShape", "Diagram shapes", Boxes);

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
 * The tools that are modes, like Pan, rather than makers: the Eraser and
 * the Laser. Each stays on until another tool is picked (a mouse's too),
 * a press with one goes over whatever is under it (drawsOverObjects), and
 * there's nothing of theirs to keep (isCreationTool).
 */
const SWEEPS: ReadonlySet<CanvasTool> = new Set<CanvasTool>(["eraser", "laser"]);

/** The Eraser or the Laser: a mode whose drag sweeps over the board (SWEEPS). */
export function isSweepTool(id: CanvasTool): boolean {
  return SWEEPS.has(id);
}

/**
 * Whether a used tool stays armed rather than going back to Select: the
 * drawing tools (`touchArmed`) on touch and pen, so a second line or a few
 * pen strokes don't each need the tool picked again; and any tool while
 * it's kept (`keepLocked`): the Tools sheet's "Keep tool selected" on a
 * compact board, a double-click on the rail or Q on the desktop layout.
 * Either layout shows it (the switch, or a lock on the rail's and the
 * dock's tool), so a window resized with it on still says so. With a
 * mouse and nothing kept, every tool goes back to Select, as it always did,
 * but the Eraser and the Laser (isSweepTool), which are modes.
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
 * included, still selects the object, as it always did. The Eraser's and
 * the Laser's always go over (they stay armed): they never select, move or
 * open what they cross. So does the Highlighter's, a mouse's one-shot
 * included: it's for marking the text on a sticky, a card or a table row,
 * which its press would otherwise pick up.
 */
export function drawsOverObjects(use: ToolUse): boolean {
  if (use.tool === "highlighter") return true;
  return placesOnBoard(use.tool) && toolStaysArmed(use);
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
