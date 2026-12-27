/**
 * Tidy tree layout for mind maps, and what follows from the tree: which
 * way each branch grows, what a collapsed topic hides, each branch's
 * colour and the curves between topics.
 *
 * The layout is a Reingold-Tilford "tidy tree":
 *   - Sibling subtrees never overlap
 *   - The whole tree is as compact as possible while preserving 1
 *   - Each parent sits centred relative to its children
 *
 * A map grows the way its root says (`layout`): to the right (the
 * default, and all an older client knows), to the left, both ways from
 * the root, or down. Going both ways, each of the root's own topics says
 * its side (`side`), and everything under it follows. The root stays
 * where the user put it, and a collapsed topic's branch is left out.
 *
 * Siblings keep the order they stand in on the board, so a new topic goes
 * where it was made (just after the one it came from) and one dragged
 * past another trades places with it at the next change; those in the
 * same spot go oldest first.
 *
 * Pure data in and out: the caller saves the new places.
 */

import type { WhiteboardMindMapNode, WhiteboardObject } from "@/lib/stores/workspace-types";

/** The ways a map can grow from its root. */
export type MindMapDirection = "right" | "left" | "both" | "down";
/** The way one branch grows. */
export type BranchDirection = "right" | "left" | "down";

const DIRECTIONS: readonly MindMapDirection[] = ["right", "left", "both", "down"];

/** Between a topic and its own topics, sideways. */
const COL_GAP = 64;
/** Between two topics one over the other: the + that adds one below fits. */
const ROW_GAP = 28;
/** Growing down: between levels, and between two topics side by side. */
const LEVEL_GAP = 56;
const SIDE_GAP = 28;

/** Default size for a new mind-map node. */
export const MIND_MAP_NODE_DEFAULT = { w: 180, h: 56 } as const;

/** The way `root`'s map grows; one this version doesn't know grows right. */
export function mindMapDirection(
  root: Pick<WhiteboardMindMapNode, "layout"> | undefined
): MindMapDirection {
  return DIRECTIONS.find((d) => d === root?.layout) ?? "right";
}

/** The map's root: its topic with no parent. */
export function mindMapRoot(
  nodes: readonly WhiteboardMindMapNode[]
): WhiteboardMindMapNode | undefined {
  return nodes.find((n) => !n.parentNodeId);
}

/** Every topic of one map. */
export function mindMapFamily(
  objects: readonly WhiteboardObject[],
  mindMapId: string
): WhiteboardMindMapNode[] {
  return objects.filter(
    (o): o is WhiteboardMindMapNode => o.type === "mindMapNode" && o.mindMapId === mindMapId
  );
}

type ChildrenOf = Map<string, WhiteboardMindMapNode[]>;

/** Topics by their parent's id. One whose parent is gone hangs from nothing. */
function childrenOf(nodes: readonly WhiteboardMindMapNode[]): ChildrenOf {
  const out: ChildrenOf = new Map();
  for (const n of nodes) {
    if (!n.parentNodeId || n.parentNodeId === n.id) continue;
    const kids = out.get(n.parentNodeId);
    if (kids) kids.push(n);
    else out.set(n.parentNodeId, [n]);
  }
  return out;
}

/** The way `node`'s branch grows, from its map's root and the topic under it the branch starts at. */
export function branchDirection(
  node: WhiteboardMindMapNode,
  byId: ReadonlyMap<string, WhiteboardObject>
): BranchDirection {
  let top = node;
  let root = node;
  const seen = new Set<string>([node.id]);
  while (root.parentNodeId) {
    const parent = byId.get(root.parentNodeId);
    if (parent?.type !== "mindMapNode" || seen.has(parent.id)) break;
    seen.add(parent.id);
    top = root;
    root = parent;
  }
  const map = mindMapDirection(root);
  if (map !== "both") return map;
  return top.side === "left" ? "left" : "right";
}

// ── Layout ──────────────────────────────────────────────────────────────

interface TreeNode {
  node: WhiteboardMindMapNode;
  children: TreeNode[];
  /** Its branch's reach across the way it grows: a height, or a width growing down. */
  span: number;
}

const centreX = (n: WhiteboardMindMapNode) => n.x + n.w / 2;
const centreY = (n: WhiteboardMindMapNode) => n.y + n.h / 2;

/** Siblings in the order they stand: top to bottom, or left to right in a map that grows down. */
function byPlace(down: boolean) {
  const [first, second] = down ? [centreX, centreY] : [centreY, centreX];
  return (a: WhiteboardMindMapNode, b: WhiteboardMindMapNode) =>
    first(a) - first(b) ||
    second(a) - second(b) ||
    (a.createdAt ?? "").localeCompare(b.createdAt ?? "");
}

const spanOf = (children: readonly TreeNode[], gap: number) =>
  children.reduce((sum, c, i) => sum + c.span + (i > 0 ? gap : 0), 0);

/** Places `kids` and everything under them to one side of `parent`. */
function placeBeside(
  parent: WhiteboardMindMapNode,
  at: { x: number; y: number },
  kids: readonly TreeNode[],
  dir: BranchDirection,
  out: Map<string, { x: number; y: number }>
) {
  const down = dir === "down";
  const gap = down ? SIDE_GAP : ROW_GAP;
  const middle = down ? at.x + parent.w / 2 : at.y + parent.h / 2;
  let from = middle - spanOf(kids, gap) / 2;
  for (const kid of kids) {
    const centre = from + kid.span / 2;
    const spot = down
      ? { x: centre - kid.node.w / 2, y: at.y + parent.h + LEVEL_GAP }
      : {
          x: dir === "left" ? at.x - COL_GAP - kid.node.w : at.x + parent.w + COL_GAP,
          y: centre - kid.node.h / 2,
        };
    out.set(kid.node.id, spot);
    placeBeside(kid.node, spot, kid.children, dir, out);
    from += kid.span + gap;
  }
}

/**
 * Compute new positions for every topic of one mind map (all of them in
 * `nodes`), its root at `rootAnchor`, or where it is. Topics that don't
 * move are in the map too, for the caller to skip; those under a
 * collapsed one, or hanging from nothing, aren't.
 *
 * `orderBy`: the way the map grew when its topics were last placed, when
 * that isn't the way it grows now (it's just been changed).
 */
export function layoutMindMap(
  nodes: readonly WhiteboardMindMapNode[],
  rootAnchor: { x: number; y: number } | null,
  orderBy?: MindMapDirection
): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  const root = mindMapRoot(nodes);
  if (!root) return out;
  const direction = mindMapDirection(root);
  const down = direction === "down";
  const gap = down ? SIDE_GAP : ROW_GAP;
  const order = byPlace((orderBy ?? direction) === "down");
  const kidsOf = childrenOf(nodes);
  // A guard against a loop two peers' moves could make between them.
  const seen = new Set<string>();
  const visit = (n: WhiteboardMindMapNode): TreeNode => {
    seen.add(n.id);
    const children = n.collapsed
      ? []
      : (kidsOf.get(n.id) ?? [])
          .filter((k) => !seen.has(k.id))
          .sort(order)
          .map(visit);
    return { node: n, children, span: Math.max(down ? n.w : n.h, spanOf(children, gap)) };
  };
  const tree = visit(root);
  const at = rootAnchor ?? { x: root.x, y: root.y };
  out.set(root.id, { x: at.x, y: at.y });
  if (direction === "both") {
    const left = tree.children.filter((c) => c.node.side === "left");
    const right = tree.children.filter((c) => c.node.side !== "left");
    placeBeside(root, at, right, "right", out);
    placeBeside(root, at, left, "left", out);
  } else {
    placeBeside(root, at, tree.children, direction, out);
  }
  return out;
}

// ── Branches ────────────────────────────────────────────────────────────

/** Every topic under `id`, in no order: its branch, but for itself. */
export function mindMapBranch(id: string, nodes: readonly WhiteboardMindMapNode[]): string[] {
  const kidsOf = childrenOf(nodes);
  const out = new Set<string>();
  const queue = [id];
  for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
    for (const kid of kidsOf.get(next) ?? []) {
      if (kid.id === id || out.has(kid.id)) continue;
      out.add(kid.id);
      queue.push(kid.id);
    }
  }
  return Array.from(out);
}

/**
 * `ids` with the branch of every topic among them: a topic is moved,
 * copied and deleted with what hangs from it. Locked topics are left out.
 */
export function withBranches(
  ids: readonly string[],
  objects: readonly WhiteboardObject[]
): string[] {
  const wanted = new Set(ids);
  const nodes = objects.filter((o): o is WhiteboardMindMapNode => o.type === "mindMapNode");
  const locked = new Set(nodes.filter((n) => n.locked).map((n) => n.id));
  const out = new Set(ids);
  for (const n of nodes) {
    if (!wanted.has(n.id)) continue;
    for (const id of mindMapBranch(n.id, nodes)) if (!locked.has(id)) out.add(id);
  }
  return Array.from(out);
}

/**
 * True when `descendantId` appears anywhere in the subtree rooted at
 * `ancestorId`, or is it. Used to keep a topic dropped on another from
 * becoming its own descendant, which would make a loop.
 */
export function isMindMapDescendant(
  ancestorId: string,
  descendantId: string,
  nodes: readonly WhiteboardMindMapNode[]
): boolean {
  return ancestorId === descendantId || mindMapBranch(ancestorId, nodes).includes(descendantId);
}

/** What collapsed topics hide on a board. */
export interface HiddenTopics {
  /** The topics hidden. */
  ids: ReadonlySet<string>;
  /** How many each collapsed topic hides, by its id. */
  counts: ReadonlyMap<string, number>;
}

const NOTHING_HIDDEN: HiddenTopics = { ids: new Set(), counts: new Map() };
const hiddenOn = new WeakMap<readonly WhiteboardObject[], HiddenTopics>();

/** The topics collapsed ones hide among `objects`; worked out once per list. */
export function hiddenTopics(objects: readonly WhiteboardObject[]): HiddenTopics {
  const held = hiddenOn.get(objects);
  if (held) return held;
  let out = NOTHING_HIDDEN;
  if (objects.some((o) => o.type === "mindMapNode" && o.collapsed)) {
    const nodes = objects.filter((o): o is WhiteboardMindMapNode => o.type === "mindMapNode");
    const ids = new Set<string>();
    const counts = new Map<string, number>();
    for (const n of nodes) {
      if (!n.collapsed) continue;
      const branch = mindMapBranch(n.id, nodes);
      if (branch.length > 0) counts.set(n.id, branch.length);
      for (const id of branch) ids.add(id);
    }
    out = { ids, counts };
  }
  hiddenOn.set(objects, out);
  return out;
}

/**
 * What the board shows of `o` among `objects`: a topic a collapsed one
 * hides shows as that one (the nearest above it still drawn), which
 * unfolds to it. Anything else is itself.
 */
export function shownFor(
  o: WhiteboardObject,
  objects: readonly WhiteboardObject[]
): WhiteboardObject {
  const { ids } = hiddenTopics(objects);
  let at = o;
  // No topic is hidden by more than there are hidden: a loop of parents ends.
  for (let i = 0; i < ids.size && at.type === "mindMapNode" && ids.has(at.id); i++) {
    const up = at.parentNodeId;
    at = objects.find((x) => x.id === up) ?? at;
  }
  return at;
}

// ── Colours ─────────────────────────────────────────────────────────────

/** The colours new branches take, in turn. */
export const BRANCH_COLORS = [
  "#60a5fa",
  "#34d399",
  "#f59e0b",
  "#f472b6",
  "#a78bfa",
  "#f87171",
] as const;

/** The colour for a new branch of `rootId`: the one its branches use least, the first of those. */
export function nextBranchColor(nodes: readonly WhiteboardMindMapNode[], rootId: string): string {
  const uses = new Map<string, number>();
  for (const n of nodes) {
    if (n.parentNodeId === rootId && n.color) uses.set(n.color, (uses.get(n.color) ?? 0) + 1);
  }
  let best: string = BRANCH_COLORS[0];
  for (const c of BRANCH_COLORS) if ((uses.get(c) ?? 0) < (uses.get(best) ?? 0)) best = c;
  return best;
}

/**
 * Each topic's colour: its own, or the nearest one's above it, up to its
 * branch's first topic. The root's colour is the root's alone. None for a
 * branch from before branches had colours.
 */
export function branchColors(nodes: readonly WhiteboardMindMapNode[]): Map<string, string> {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const out = new Map<string, string>();
  for (const n of nodes) {
    let at: WhiteboardMindMapNode | undefined = n;
    // As many steps as there are topics, at most: a loop ends.
    for (let i = 0; at && i < nodes.length; i++) {
      if (at.color) {
        if (at === n || at.parentNodeId) out.set(n.id, at.color);
        break;
      }
      at = at.parentNodeId ? byId.get(at.parentNodeId) : undefined;
    }
  }
  return out;
}

// ── Lines ───────────────────────────────────────────────────────────────

export interface MindMapEdge {
  /** The topic it leads to. */
  id: string;
  d: string;
  /** Its branch's colour, if it has one. */
  color: string | undefined;
  /** It leads to one of the root's own topics, and is drawn heavier. */
  main: boolean;
}

/**
 * The curve from each topic to its parent. Which sides it joins follows
 * where the two stand, not only the way the map grows, so a topic dragged
 * across keeps a line that reads. None into a collapsed branch.
 */
export function mindMapEdges(nodes: readonly WhiteboardMindMapNode[]): MindMapEdge[] {
  if (nodes.length === 0) return [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const hidden = hiddenTopics(nodes).ids;
  const colors = branchColors(nodes);
  const out: MindMapEdge[] = [];
  for (const n of nodes) {
    const parent = n.parentNodeId ? byId.get(n.parentNodeId) : undefined;
    if (!parent || parent === n || hidden.has(n.id)) continue;
    out.push({
      id: n.id,
      d: curve(parent, n, branchDirection(n, byId) === "down"),
      color: colors.get(n.id),
      main: !parent.parentNodeId,
    });
  }
  return out;
}

function curve(parent: WhiteboardMindMapNode, child: WhiteboardMindMapNode, down: boolean): string {
  const beside = child.x >= parent.x + parent.w || child.x + child.w <= parent.x;
  const under = child.y >= parent.y + parent.h;
  if (under && (down || !beside)) {
    const [px, py] = [centreX(parent), parent.y + parent.h];
    const [cx, cy] = [centreX(child), child.y];
    const mid = (py + cy) / 2;
    return `M ${px} ${py} C ${px} ${mid}, ${cx} ${mid}, ${cx} ${cy}`;
  }
  const right = centreX(child) >= centreX(parent);
  const px = right ? parent.x + parent.w : parent.x;
  const cx = right ? child.x : child.x + child.w;
  const [py, cy] = [centreY(parent), centreY(child)];
  const mid = (px + cx) / 2;
  return `M ${px} ${py} C ${mid} ${py}, ${mid} ${cy}, ${cx} ${cy}`;
}
