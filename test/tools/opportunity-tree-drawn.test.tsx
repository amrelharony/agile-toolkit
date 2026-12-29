import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { PICTURE_LEVELS, planTree } from "@/app/(tools)/opportunity-tree/tree-map";
import { TreePicture, hasBranches, treeSizes } from "@/app/(tools)/opportunity-tree/tree-picture";
import { drawTree } from "@/app/(tools)/opportunity-tree/view";
import type { Hypothesis, TreeNode, TreeNodeKind } from "@/lib/stores/workspace-types";

/** The tree drawn over the list: where every node stands, and what it is drawn as. */

const node = (
  id: string,
  kind: TreeNodeKind,
  parentId: string | null,
  more: Partial<TreeNode> = {}
): TreeNode => ({ id, kind, parentId, text: `The ${id}`, ...more });

const TREE = [
  node("goal", "outcome", null),
  node("one", "opportunity", "goal"),
  node("deep", "opportunity", "one", { target: true }),
  node("a", "solution", "deep"),
  node("b", "solution", "deep"),
  node("two", "opportunity", "goal"),
];
const planOf = (nodes: TreeNode[]) => {
  const plan = planTree(drawTree(nodes));
  return { ...plan, by: new Map(plan.nodes.map((n) => [n.node.id, n])) };
};

describe("where the nodes stand", () => {
  it("gives a leaf a place, and puts a parent over the middle of its children", () => {
    const { by, places, levels } = planOf(TREE);
    expect([places, levels]).toEqual([3, 4]);
    expect(["a", "b", "two"].map((id) => by.get(id)?.at)).toEqual([0.5, 1.5, 2.5]);
    expect(by.get("deep")?.at).toBe(1);
    expect(by.get("goal")?.at).toBe(1.75);
    expect(by.get("goal")?.places).toBe(3);
  });

  it("marks the way down to the target and nothing else", () => {
    const on = planOf(TREE).nodes.filter((n) => n.onPath);
    expect(on.map((n) => n.node.id)).toEqual(["goal", "one", "deep"]);
  });

  it("draws nothing for no nodes, and one place for one", () => {
    expect(planOf([])).toMatchObject({ nodes: [], places: 1, levels: 0 });
    expect(planOf([node("goal", "outcome", null)])).toMatchObject({ places: 1, levels: 1 });
    expect(hasBranches(drawTree([node("goal", "outcome", null)]))).toBe(false);
    expect(hasBranches(drawTree(TREE))).toBe(true);
  });

  it("stops at its last level and says so, and draws a cycle once", () => {
    const chain = Array.from({ length: PICTURE_LEVELS + 3 }, (_, i) =>
      node(`c${i}`, "opportunity", i ? `c${i - 1}` : null)
    );
    const { nodes, levels } = planOf(chain);
    expect(levels).toBe(PICTURE_LEVELS);
    expect(nodes.filter((n) => n.more).map((n) => n.node.id)).toEqual([`c${PICTURE_LEVELS - 1}`]);
    const round = planOf([node("x", "opportunity", "y"), node("y", "opportunity", "x")]);
    expect(round.nodes).toHaveLength(2);
  });
});

describe("how a node is drawn", () => {
  it("has names while there is room, then pictures, then dots that never touch", () => {
    expect(treeSizes(300, 900).look).toBe("box");
    expect(treeSizes(100, 900).look).toBe("name");
    expect(treeSizes(100, 330).look).toBe("picture");
    const picture = treeSizes(30, 900);
    expect([picture.look, picture.side <= 30]).toEqual(["picture", true]);
    const dot = treeSizes(6, 800);
    expect([dot.look, dot.side < 6]).toEqual(["dot", true]);
  });

  describe("on the page", () => {
    afterEach(() => vi.restoreAllMocks());

    it("fills an experiment's flask as far as its test is, and hides the lot from a screen reader", () => {
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
        width: 900,
      } as DOMRect);
      const sent = (id: string): Partial<TreeNode> => ({
        sentTo: [{ route: "hypothesis", targetId: id, at: "2026-10-20T09:00:00.000Z" }],
      });
      const nodes = [
        node("goal", "outcome", null),
        node("need", "opportunity", "goal", { target: true }),
        node("idea", "solution", "need"),
        node("new", "experiment", "idea"),
        node("busy", "experiment", "idea", sent("h1")),
        node("done", "experiment", "idea", sent("h2")),
      ];
      const hypotheses = [
        { id: "h1", status: "running" },
        { id: "h2", status: "invalidated" },
      ] as Pick<Hypothesis, "id" | "status">[];
      const { container } = render(<TreePicture tree={drawTree(nodes)} hypotheses={hypotheses} />);
      expect(
        Array.from(container.querySelectorAll("[data-ink]"), (el) => el.getAttribute("data-ink"))
      ).toEqual([
        "outcome-peak",
        "target-hit",
        "solution-sketch",
        "ost-flask-empty",
        "ost-flask-running",
        "ost-flask-answered",
      ]);
      expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
      expect(screen.queryByRole("img")).toBeNull();
    });
  });
});
