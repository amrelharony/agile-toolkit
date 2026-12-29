/**
 * The strategy tree as a drawing: the thumbnail has a box for every part, each in
 * its level's column and inside the picture, and the map shows a dashed place where a
 * level has nothing yet.
 */

import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { thumbLayout, TreeThumb } from "@/app/(tools)/strategy-tree/tree-thumb";
import { LevelTree } from "@/components/strategy-map/level-tree";
import { NodeCard } from "@/components/strategy-map/node-card";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { StrategyMap, StrategyMapNode } from "@/lib/stores/workspace-types";
import { STRATEGY_NODES_MAX } from "@/lib/strategy-map/model";

const node = (
  id: string,
  parentId: string | null,
  level: StrategyMapNode["level"],
  extra: Partial<StrategyMapNode> = {}
): StrategyMapNode => ({ id, parentId, level, text: id, status: "proposed", ...extra });

const tree = (nodes: StrategyMapNode[]): StrategyMap => ({
  id: "strategyMap_1",
  format: "lean-value-tree",
  title: "Good dinners",
  nodes,
  createdAt: "2026-11-20T09:00:00.000Z",
  updatedAt: "2026-11-20T09:00:00.000Z",
});

const TREE = tree([
  node("Vision", null, 0),
  node("Reorder", "Vision", 1),
  node("Favourites", "Reorder", 2),
  node("Home screen", "Favourites", 3),
  node("Leaflet", "Reorder", 2, { status: "dropped" }),
  node("On time", "Vision", 1),
]);

describe("the thumbnail", () => {
  it("puts each part in its level's column, level with the first one under it", () => {
    const parts = thumbLayout(TREE);
    expect(parts.map((p) => p.level)).toEqual([1, 2, 3, 2, 1]);
    const [reorder, favourites, home, leaflet, onTime] = parts;
    expect(new Set([reorder.x, favourites.x, home.x]).size).toBe(3);
    expect(leaflet.x).toBe(favourites.x);
    expect(onTime.x).toBe(reorder.x);
    expect([favourites.y, home.y]).toEqual([reorder.y, reorder.y]);
    expect(leaflet.y).toBeGreaterThan(favourites.y);
    expect(onTime.y).toBeGreaterThan(leaflet.y);
  });

  it("has nothing but a dashed place for a root alone, and nothing at all to lay out", () => {
    expect(thumbLayout(tree([node("Vision", null, 0)]))).toEqual([]);
    expect(thumbLayout(tree([]))).toEqual([]);
    const { container } = render(
      <TreeThumb tree={tree([node("Vision", null, 0)])} chosen={false} />
    );
    expect(container.querySelectorAll("[stroke-dasharray]")).toHaveLength(1);
    expect(container.querySelector("[data-thumb]")).toHaveAttribute("data-thumb", "0");
  });

  it("keeps a full tree's parts apart and inside the picture", () => {
    const many = [node("Vision", null, 0)];
    for (let i = 0; many.length < STRATEGY_NODES_MAX; i++) many.push(node(`g${i}`, "Vision", 1));
    const parts = thumbLayout(tree(many));
    expect(parts).toHaveLength(STRATEGY_NODES_MAX - 1);
    parts.forEach((p, i) => {
      expect(p.y - p.h / 2).toBeGreaterThanOrEqual(0);
      expect(p.y + p.h / 2).toBeLessThanOrEqual(36);
      if (i > 0) expect(p.y - p.h / 2).toBeGreaterThan(parts[i - 1].y + parts[i - 1].h / 2);
    });
  });

  it("leaves a part whose parent is gone without a way to it, and ends on a loop", () => {
    const lost = thumbLayout(tree([node("Vision", null, 0), node("Lost", "gone", 2)]));
    const loop = thumbLayout(tree([node("Vision", null, 0), node("a", "b", 1), node("b", "a", 2)]));
    expect(lost).toHaveLength(1);
    expect(loop.length).toBeLessThanOrEqual(2);
  });
});

describe("the map", () => {
  const empty = (map: StrategyMap) => {
    const { container } = render(
      <LevelTree map={map} label="Strategy tree" renderNode={(n) => <p>{n.text}</p>} />
    );
    return Array.from(container.querySelectorAll<HTMLElement>("[data-empty]"), (e) => [
      e.closest("li")?.querySelector("p")?.textContent,
      e.dataset.empty,
    ]);
  };

  it("shows the next level's place under a part with nothing under it, but not a dropped one", () => {
    expect(empty(TREE)).toEqual([["On time", "2"]]);
  });

  it("shows none once the tree is full", () => {
    const full = [node("Vision", null, 0)];
    while (full.length < STRATEGY_NODES_MAX) full.push(node(`g${full.length}`, "Vision", 1));
    expect(empty(tree(full))).toEqual([]);
  });
});

describe("a part's status", () => {
  const status = (extra: Partial<StrategyMapNode>) => {
    render(
      <TooltipProvider>
        <NodeCard
          format="lean-value-tree"
          node={node("Reorder", "Vision", 1, extra)}
          canAdd
          example={false}
          validate={() => ({ errors: {} }) as never}
          onSave={() => {}}
          onAdd={() => {}}
          onDelete={() => {}}
        />
      </TooltipProvider>
    );
    return within(screen.getByRole("article", { name: "Reorder" }));
  };

  it("is stamped once something was decided, and still reads as one line", () => {
    const card = status({ status: "questioned", note: "How late?" });
    expect(card.getByText("Has questions")).toHaveClass("ink-stamp");
    expect(card.getByText("Has questions").closest("p")).toHaveTextContent(
      "Has questions: How late?"
    );
  });

  it("is a plain word while it is proposed", () => {
    expect(status({ note: "Ask sales" }).getByText("Proposed")).not.toHaveClass("ink-stamp");
  });
});
