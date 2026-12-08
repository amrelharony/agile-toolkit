import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

/**
 * The board's tools live in one catalog (lib/tool-catalog). The tool rail
 * draws from it now, and the phone's dock and Tools sheet will too, so a
 * label, icon or shortcut can't differ between them. resetToolAfterUse is
 * the one place a used tool gives way to Select, or stays armed: the
 * drawing tools on touch and pen (test/canvas/armed-tools.test.tsx).
 */

import {
  DIAGRAM_TOOL,
  TOOL_CATALOG,
  TOOL_GROUPS,
  resetToolAfterUse,
  toolDef,
} from "@/app/(tools)/canvas/lib/tool-catalog";
import { ToolbarLeft } from "@/app/(tools)/canvas/components/toolbar-left";
import type { CanvasTool } from "@/app/(tools)/canvas/use-canvas-store";
import { defaultCanvasShortcuts } from "@/lib/whiteboard/keyboard";

// Every CanvasTool, typed so a new tool fails here until it's catalogued.
const EVERY_TOOL: Record<CanvasTool, true> = {
  select: true,
  hand: true,
  sticky: true,
  rect: true,
  ellipse: true,
  diamond: true,
  triangle: true,
  line: true,
  arrow: true,
  text: true,
  freehand: true,
  connector: true,
  frame: true,
  comment: true,
  card: true,
  timer: true,
  voting: true,
  kanban: true,
  table: true,
  mindMap: true,
  diagramShape: true,
};

describe("the tool catalog", () => {
  it("holds 20 grouped tools plus the diagram shapes, each once", () => {
    const grouped = TOOL_GROUPS.flatMap((g) => g.tools);
    expect(grouped).toHaveLength(20);
    expect(TOOL_CATALOG).toEqual([...grouped, DIAGRAM_TOOL]);
    const ids = TOOL_CATALOG.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(Object.keys(EVERY_TOOL).sort());
  });

  it("keeps the rail's order and groups", () => {
    expect(TOOL_GROUPS.map((g) => g.tools.map((t) => t.id))).toEqual([
      ["select", "hand"],
      ["sticky", "card"],
      ["rect", "ellipse", "diamond", "triangle"],
      ["line", "arrow", "connector"],
      ["text", "freehand"],
      ["frame", "kanban", "table", "mindMap"],
      ["timer", "voting", "comment"],
    ]);
    expect(TOOL_GROUPS.every((g) => g.label.length > 0)).toBe(true);
  });

  it("calls the pen `freehand`, labelled Pen", () => {
    expect(toolDef("freehand")).toMatchObject({ label: "Pen", shortcut: "P" });
  });

  it("arms only the drawing tools on touch", () => {
    expect(TOOL_CATALOG.filter((t) => t.touchArmed).map((t) => t.id)).toEqual([
      "line",
      "arrow",
      "connector",
      "freehand",
    ]);
  });

  it("shows the shortcut the keymap really binds", () => {
    const picked: string[] = [];
    const keys = defaultCanvasShortcuts({ setTool: (t) => picked.push(t) });
    for (const t of TOOL_CATALOG.filter((d) => d.shortcut)) {
      picked.length = 0;
      keys[t.shortcut.toLowerCase()]?.(new KeyboardEvent("keydown"));
      expect(picked, t.label).toEqual([t.id]);
    }
    // And every tool letter the keymap binds is shown on its tool.
    const shown = TOOL_CATALOG.filter((d) => d.shortcut).map((d) => d.shortcut.toLowerCase());
    const bound = Object.keys(keys).filter((k) => {
      picked.length = 0;
      if (k.length !== 1) return false;
      keys[k]?.(new KeyboardEvent("keydown"));
      return picked.length === 1;
    });
    expect(shown.sort()).toEqual(bound.sort());
  });

  it("is what the tool rail draws, in order", () => {
    render(<ToolbarLeft />);
    const buttons = within(screen.getByRole("toolbar", { name: "Canvas tools" })).getAllByRole(
      "button"
    );
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(
      TOOL_CATALOG.map((t) => t.label)
    );
    const sticky = screen.getByRole("button", { name: "Sticky" });
    expect(sticky).toHaveAttribute("title", "Sticky (N)");
    expect(screen.getByRole("button", { name: "Triangle" })).toHaveAttribute("title", "Triangle");
  });
});

describe("resetToolAfterUse", () => {
  it("puts every tool back on Select with a mouse, as before the catalog", () => {
    for (const t of TOOL_CATALOG) {
      for (const pointerType of [undefined, "mouse"]) {
        const setTool = vi.fn();
        expect(resetToolAfterUse(setTool, { tool: t.id, pointerType })).toBe(true);
        expect(setTool).toHaveBeenCalledTimes(1);
        expect(setTool).toHaveBeenCalledWith("select");
      }
    }
  });

  it("leaves the drawing tools armed on touch and pen, and puts the rest back", () => {
    for (const t of TOOL_CATALOG) {
      for (const pointerType of ["touch", "pen"]) {
        const setTool = vi.fn();
        const reset = resetToolAfterUse(setTool, { tool: t.id, pointerType });
        expect(reset, `${t.id} ${pointerType}`).toBe(!t.touchArmed);
        expect(setTool).toHaveBeenCalledTimes(t.touchArmed ? 0 : 1);
      }
    }
  });
});
