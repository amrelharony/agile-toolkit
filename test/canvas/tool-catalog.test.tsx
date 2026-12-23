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
  PEN_KIT,
  TOOL_CATALOG,
  TOOL_GROUPS,
  drawsOverObjects,
  isCreationTool,
  isSweepTool,
  keepTool,
  resetToolAfterUse,
  toolDef,
  toolStaysArmed,
} from "@/app/(tools)/canvas/lib/tool-catalog";
import { useBoardChromeStore } from "@/app/(tools)/canvas/hooks/use-board-chrome-store";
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
  highlighter: true,
  eraser: true,
  laser: true,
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
  it("holds 23 grouped tools plus the diagram shapes, each once", () => {
    const grouped = TOOL_GROUPS.flatMap((g) => g.tools);
    expect(grouped).toHaveLength(23);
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
      ["text"],
      ["freehand", "highlighter", "eraser", "laser"],
      ["frame", "kanban", "table", "mindMap"],
      ["timer", "voting", "comment"],
    ]);
    expect(TOOL_GROUPS.every((g) => g.label.length > 0)).toBe(true);
  });

  it("calls the pen `freehand`, labelled Pen", () => {
    expect(toolDef("freehand")).toMatchObject({ label: "Pen", shortcut: "P" });
  });

  it("gives the Pen's group its kit: Highlighter (I), Eraser (E) and Laser (X)", () => {
    const pen = TOOL_GROUPS.find((g) => g.id === "pen");
    expect(pen?.label).toBe("Pen");
    expect(pen?.tools.map((t) => t.id)).toEqual([...PEN_KIT]);
    expect(toolDef("highlighter")).toMatchObject({ label: "Highlighter", shortcut: "I" });
    expect(toolDef("eraser")).toMatchObject({ label: "Eraser", shortcut: "E" });
    expect(toolDef("laser")).toMatchObject({ label: "Laser", shortcut: "X" });
  });

  it("arms only the drawing tools on touch", () => {
    expect(TOOL_CATALOG.filter((t) => t.touchArmed).map((t) => t.id)).toEqual([
      "line",
      "arrow",
      "connector",
      "freehand",
      "highlighter",
      "eraser",
      "laser",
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

  it("is what the tool rail draws its buttons from (tool-rail-phone has them all)", () => {
    render(<ToolbarLeft />);
    const rail = within(screen.getByRole("toolbar", { name: "Canvas tools" }));
    for (const t of TOOL_CATALOG.filter((d) => ["sticky", "card", "frame"].includes(d.id))) {
      const button = rail.getByRole("button", { name: t.label });
      expect(button).toHaveAttribute("title", `${t.label} (${t.shortcut})`);
    }
  });
});

describe("resetToolAfterUse", () => {
  it("puts every tool back on Select with a mouse, but the inks and the modes", () => {
    for (const t of TOOL_CATALOG) {
      // The Eraser and the Laser are modes, as Pan is: they stay on.
      // The Pen and the Highlighter stay on: a word is many strokes.
      if (isSweepTool(t.id) || t.mouseArmed) continue;
      for (const pointerType of [undefined, "mouse"]) {
        const setTool = vi.fn();
        expect(resetToolAfterUse(setTool, { tool: t.id, pointerType })).toBe(true);
        expect(setTool).toHaveBeenCalledTimes(1);
        expect(setTool).toHaveBeenCalledWith("select");
      }
    }
  });

  it("keeps the Eraser and the Laser on for every pointer, and nothing of theirs is kept", () => {
    useBoardChromeStore.setState({ keepToolLocked: false });
    for (const id of ["eraser", "laser"] as const) {
      expect(isSweepTool(id)).toBe(true);
      expect(isCreationTool(id)).toBe(false);
      expect(keepTool(id)).toBe(false);
      for (const pointerType of [undefined, "mouse", "touch", "pen"]) {
        const setTool = vi.fn();
        expect(resetToolAfterUse(setTool, { tool: id, pointerType })).toBe(false);
        expect(setTool).not.toHaveBeenCalled();
        expect(toolStaysArmed({ tool: id, pointerType }, false)).toBe(true);
        // A press on a sticky, a shape or a frame goes on to the board: it
        // never selects, moves or opens what it's on.
        expect(drawsOverObjects({ tool: id, pointerType })).toBe(true);
      }
    }
    // The Pen and the Highlighter stay on for every pointer too, and
    // their press goes over objects: a sticky's text, the last stroke.
    for (const id of ["freehand", "highlighter"] as const) {
      expect(isSweepTool(id)).toBe(false);
      for (const pointerType of [undefined, "mouse", "touch", "pen"]) {
        expect(toolStaysArmed({ tool: id, pointerType }, false)).toBe(true);
        expect(drawsOverObjects({ tool: id, pointerType })).toBe(true);
      }
    }
  });

  it("puts a finger's or a pen's note or shape over what it's tapped on; a mouse's selects that", () => {
    for (const tool of ["sticky", "rect", "text", "kanban"] as const) {
      for (const pointerType of ["touch", "pen"]) {
        expect(drawsOverObjects({ tool, pointerType })).toBe(true);
      }
      expect(drawsOverObjects({ tool, pointerType: "mouse" })).toBe(false);
    }
    // These pick what's there.
    for (const tool of ["select", "hand", "comment", "connector"] as const) {
      expect(drawsOverObjects({ tool, pointerType: "touch" })).toBe(false);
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
