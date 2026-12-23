import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { WhiteboardObject, WhiteboardShape } from "@/lib/stores/workspace-types";
import {
  SHAPE_KINDS,
  isShapeVariant,
  opacityOf,
  shapeKindFields,
  shapeKindOf,
  shapePath,
  shapeTextInset,
} from "@/lib/whiteboard/shape-kinds";
import { isValidObject } from "@/lib/whiteboard/object-validator";
import { describeObject } from "@/lib/whiteboard/search";
import { DiagramShapePicker } from "@/app/(tools)/canvas/components/diagram-shape-picker";
import { BoardPortalHost } from "@/app/(tools)/canvas/components/board-portal-host";
import { PropertyPanel } from "@/app/(tools)/canvas/components/property-panel";
import { ObjectRenderer } from "@/app/(tools)/canvas/components/object-renderer";
import { findShapes, plainShapeOf, shapePick } from "@/app/(tools)/canvas/lib/more-shapes";
import { dragCreates, makeDragDraft, makeForTool } from "@/app/(tools)/canvas/lib/create-object";
import { stylePatchFor, styleOf } from "@/app/(tools)/canvas/lib/style-clip";
import { useCanvasStore } from "@/app/(tools)/canvas/use-canvas-store";
import { imageFixture, shapeFixture, stickyFixture } from "./object-fixtures";

afterEach(() => {
  cleanup();
  useCanvasStore.setState({ tool: "select", pickedDiagramShape: "database" });
});

const ctx = { boardId: "b", z: 1, author: null };
const star = (extra: Partial<WhiteboardShape> = {}) =>
  shapeFixture("rect", { variant: "star", w: 100, h: 100, ...extra });

/** The numbers of a path, but for a curve's control points (the curve never reaches them). */
const numbers = (d: string) =>
  (d.replace(/Q\S+ \S+ /g, "L").match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

describe("shape kinds", () => {
  it("keeps the four plain types, and makes the rest a rectangle's variant", () => {
    for (const { id } of SHAPE_KINDS) {
      const fields = shapeKindFields(id);
      expect(shapeKindOf(fields)).toBe(id);
      // A version from before them knows only the four types.
      expect(["rect", "ellipse", "diamond", "triangle"]).toContain(fields.type);
    }
    expect(shapeKindFields("star")).toEqual({ type: "rect", variant: "star" });
    expect(shapeKindFields("ellipse")).toEqual({ type: "ellipse", variant: undefined });
  });

  it("draws a variant it doesn't know as its rectangle", () => {
    expect(shapeKindOf({ type: "rect", variant: "dodecahedron" })).toBe("rect");
    // A variant left behind on another type means nothing.
    expect(shapeKindOf({ type: "ellipse", variant: "star" })).toBe("ellipse");
  });

  it("draws every outline inside its box, whatever its size", () => {
    for (const { id } of SHAPE_KINDS) {
      for (const [w, h] of [
        [160, 120],
        [40, 200],
        [400, 30],
        [0, 0],
      ]) {
        const d = shapePath(id, 0, 0, w, h);
        expect(d).toMatch(/^M.*Z$/);
        expect(d).not.toMatch(/NaN|Infinity/);
        for (const v of numbers(d)) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(Math.max(w, h, 1));
        }
      }
    }
  });

  it("leaves words room inside every outline", () => {
    for (const { id } of SHAPE_KINDS) {
      const i = shapeTextInset(id, 160, 120);
      expect(160 - i.left - i.right).toBeGreaterThan(60);
      expect(120 - i.top - i.bottom).toBeGreaterThan(40);
    }
  });

  it("lets a variant and an opacity through the validator, but not nonsense", () => {
    expect(isValidObject(star({ opacity: 0.5 }))).toBe(true);
    expect(isValidObject({ ...star(), variant: 7 })).toBe(false);
    expect(isValidObject({ ...star(), variant: "x".repeat(40) })).toBe(false);
    expect(isValidObject({ ...star(), opacity: 0 })).toBe(false);
    expect(isValidObject({ ...imageFixture(), opacity: 2 })).toBe(false);
    expect(isValidObject({ ...imageFixture(), opacity: 0.25 })).toBe(true);
  });

  it("is read out by the shape it's drawn as", () => {
    expect(describeObject(star({ content: "Launch" }))).toBe("Star: Launch");
    expect(describeObject(shapeFixture("rect"))).toMatch(/^Rectangle/);
  });
});

describe("a shape on the board", () => {
  const draw = (object: WhiteboardObject, editing = false) =>
    render(<ObjectRenderer object={object} selected={false} editing={editing} />).container;

  it("draws a variant's outline and keeps its words inside it", () => {
    const el = draw(star({ content: "Launch" }));
    expect(el.querySelector("[data-shape-variant='star'] svg path")).not.toBeNull();
    expect(el.querySelector("svg rect")).toBeNull();
    const words = screen.getByText("Launch").closest<HTMLElement>("[style*='position: absolute']")!;
    expect(words.style.top).toBe("34px");
    expect(words.style.left).toBe("24px");
  });

  it("draws at its opacity, a locked one a little fainter still", () => {
    const at = (o: WhiteboardObject) =>
      Number(draw(o).querySelector<HTMLElement>("[data-canvas-object-id]")!.style.opacity);
    expect(at(shapeFixture("ellipse", { opacity: 0.5 }))).toBe(0.5);
    expect(at(shapeFixture("ellipse", { opacity: 0.5, locked: true }))).toBeCloseTo(0.425);
    expect(at(shapeFixture("ellipse"))).toBe(1);
    expect(at(imageFixture({ opacity: 0.25 }))).toBe(0.25);
    // Out of range (an old import) is as if it had none.
    expect(opacityOf({ opacity: 0 })).toBe(1);
  });
});

describe("the bar", () => {
  const bar = (selection: WhiteboardObject[]) => {
    const onPatch = vi.fn();
    render(
      <BoardPortalHost>
        <PropertyPanel
          selection={selection}
          selectionBbox={{ x: 100, y: 200, w: 200, h: 160 }}
          camera={{ x: 0, y: 0, zoom: 1 }}
          viewportHeight={600}
          onPatch={onPatch}
        />
      </BoardPortalHost>
    );
    return onPatch;
  };

  it("changes a shape to another, keeping everything else", () => {
    const o = shapeFixture("rect", { content: "Ship", fill: "#f59e0b" });
    const onPatch = bar([o]);
    fireEvent.click(screen.getByRole("button", { name: "Change shape: Rectangle" }));
    const tiles = within(screen.getByRole("group", { name: "Shape" }));
    expect(tiles.getAllByRole("button")).toHaveLength(SHAPE_KINDS.length);
    expect(tiles.getByRole("button", { name: "Rectangle" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    fireEvent.click(tiles.getByRole("button", { name: "Star" }));
    expect(onPatch).toHaveBeenCalledTimes(1);
    expect(onPatch).toHaveBeenCalledWith([{ id: o.id, patch: { type: "rect", variant: "star" } }]);
    // The popover closes on a pick.
    expect(screen.queryByRole("group", { name: "Shape" })).toBeNull();
  });

  it("changes only the shapes that differ, and none of a mix's others", () => {
    const a = star();
    const b = shapeFixture("ellipse");
    const onPatch = bar([a, b, stickyFixture()]);
    fireEvent.click(screen.getByRole("button", { name: "Change shape: Mixed" }));
    fireEvent.click(screen.getByRole("button", { name: "Star" }));
    expect(onPatch).toHaveBeenCalledWith([{ id: b.id, patch: { type: "rect", variant: "star" } }]);
  });

  it("sets the opacity of a shape and an image together, 100% being none of its own", () => {
    const a = shapeFixture("rect");
    const b = imageFixture({ opacity: 0.5 });
    const onPatch = bar([a, b]);
    fireEvent.click(screen.getByRole("button", { name: "Opacity: Mixed" }));
    fireEvent.click(screen.getByRole("radio", { name: "25%" }));
    expect(onPatch).toHaveBeenLastCalledWith([
      { id: a.id, patch: { opacity: 0.25 } },
      { id: b.id, patch: { opacity: 0.25 } },
    ]);
    fireEvent.click(screen.getByRole("radio", { name: "100%" }));
    expect(onPatch).toHaveBeenLastCalledWith([
      { id: a.id, patch: { opacity: undefined } },
      { id: b.id, patch: { opacity: undefined } },
    ]);
  });

  it("copies a shape's opacity with its style, and to nothing else", () => {
    const clip = styleOf(shapeFixture("rect", { opacity: 0.5 }))!;
    expect(stylePatchFor(shapeFixture("ellipse"), clip)).toMatchObject({ opacity: 0.5 });
    expect(stylePatchFor(stickyFixture(), clip) ?? {}).not.toHaveProperty("opacity");
  });
});

describe("More shapes", () => {
  const open = () => {
    const onClose = vi.fn();
    render(<DiagramShapePicker anchorRect={null} onClose={onClose} />);
    return onClose;
  };

  it("finds a shape by its name or by what else it's called", () => {
    const found = (q: string) => findShapes(q).flatMap((g) => g.items.map((s) => s.label));
    expect(found("database")).toEqual(["Database"]);
    expect(found("parallelogram")).toEqual(["Data"]);
    expect(found("FLOWCHART pill")).toEqual(["Start or end"]);
    expect(found("zzz")).toEqual([]);
    expect(found("").length).toBeGreaterThan(20);
  });

  it("arms the picked shape and closes", () => {
    const onClose = open();
    fireEvent.click(screen.getByRole("button", { name: "Star" }));
    expect(useCanvasStore.getState()).toMatchObject({
      tool: "diagramShape",
      pickedDiagramShape: shapePick("star"),
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("sends typing to the search, and Enter takes the first found", () => {
    const onClose = open();
    const search = screen.getByRole("searchbox", { name: "Search shapes" });
    const tile = screen.getByRole("button", { name: "Database" });
    expect(document.activeElement).toBe(tile);
    fireEvent.keyDown(tile, { key: " " });
    expect(document.activeElement).toBe(tile);
    fireEvent.keyDown(tile, { key: "h" });
    expect(document.activeElement).toBe(search);
    fireEvent.change(search, { target: { value: "hex" } });
    expect(screen.queryByRole("button", { name: "Database" })).toBeNull();
    fireEvent.keyDown(search, { key: "Enter" });
    expect(useCanvasStore.getState().pickedDiagramShape).toBe(shapePick("hexagon"));
    expect(onClose).toHaveBeenCalled();
  });

  it("stays below the site header where the app's notices push it to", () => {
    open();
    // Moved up to fit the window, its search went under the header, where a press closed it.
    expect(screen.getByRole("dialog", { name: "More shapes" }).style.maxHeight).toBe(
      "calc(100dvh - var(--shell-notice-h, 0px) - 6rem)"
    );
  });

  it("says when nothing is found", () => {
    open();
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zzz" } });
    expect(screen.getByRole("status")).toHaveTextContent("No shape by that name.");
    fireEvent.keyDown(screen.getByRole("searchbox"), { key: "Enter" });
    expect(useCanvasStore.getState().tool).toBe("select");
  });

  it("places the picked plain shape, clicked or dragged, in the shapes' style", () => {
    const pick = shapePick("star");
    const made = makeForTool(ctx, "diagramShape", { x: 0, y: 0 }, undefined, {
      diagramKind: pick,
    }) as WhiteboardShape;
    expect(made).toMatchObject({ type: "rect", variant: "star", w: 140, h: 134, x: -70 });
    expect(isValidObject(made)).toBe(true);
    expect(dragCreates("diagramShape", pick)).toBe("star");
    expect(makeDragDraft(ctx, "star", { x: 5, y: 6 })).toMatchObject({ variant: "star", x: 5 });
    // A diagram shape is placed by a click only, as before.
    expect(dragCreates("diagramShape", "database")).toBeNull();
    expect(plainShapeOf("database")).toBeNull();
    expect(plainShapeOf("shape:nope")).toBeNull();
    expect(isShapeVariant("rect")).toBe(false);
  });
});
