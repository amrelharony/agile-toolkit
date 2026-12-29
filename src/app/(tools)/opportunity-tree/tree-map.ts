import type { DrawnParentTree } from "@/lib/trees/parent-tree";
import type { TreeNode } from "@/lib/stores/workspace-types";

/**
 * Where each node stands when the tree is drawn from the top down: a leaf takes
 * one place across, a parent stands over the middle of its children, and each
 * level is a row. No sizes here: the picture gives a place its width.
 */

export interface PlacedNode {
  node: TreeNode;
  depth: number;
  /** The middle of the node, in places from the left. */
  at: number;
  /** How many places it and what is under it take. */
  places: number;
  parent: PlacedNode | null;
  /** On the way from the top to a target opportunity (the target too). */
  onPath: boolean;
  /** Something under it isn't drawn: the tree goes deeper than the picture. */
  more: boolean;
}

export interface TreePlan {
  /** Parents before their children. */
  nodes: PlacedNode[];
  places: number;
  levels: number;
}

/** Levels the picture draws; the list under it has them all. */
export const PICTURE_LEVELS = 8;
/** The air between two trees, in places. */
const BETWEEN = 0.3;

export function planTree(tree: DrawnParentTree<TreeNode>): TreePlan {
  const nodes: PlacedNode[] = [];
  const seen = new Set<string>();
  let next = 0;
  let levels = 0;
  const place = (node: TreeNode, depth: number, parent: PlacedNode | null): PlacedNode => {
    seen.add(node.id);
    levels = Math.max(levels, depth + 1);
    const start = next;
    const here: PlacedNode = {
      node,
      depth,
      at: 0,
      places: 1,
      parent,
      onPath: node.kind === "opportunity" && Boolean(node.target),
      more: false,
    };
    nodes.push(here);
    const children = tree.childrenOf(node.id).filter((c) => !seen.has(c.id));
    if (children.length === 0 || depth + 1 >= PICTURE_LEVELS) {
      here.more = children.length > 0;
      here.at = next + 0.5;
      next += 1;
      return here;
    }
    // A cycle written by hand could name a child twice: it is drawn once.
    const placed = children.filter((c) => !seen.has(c.id)).map((c) => place(c, depth + 1, here));
    here.at = (placed[0].at + placed[placed.length - 1].at) / 2;
    here.places = next - start;
    here.onPath ||= placed.some((c) => c.onPath);
    return here;
  };
  tree.roots.forEach((root) => {
    if (seen.has(root.id)) return;
    if (next > 0) next += BETWEEN;
    place(root, 0, null);
  });
  return { nodes, places: Math.max(1, next), levels };
}
