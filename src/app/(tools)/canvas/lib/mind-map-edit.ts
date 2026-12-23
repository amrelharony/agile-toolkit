import type { WhiteboardMindMapNode } from "@/lib/stores/workspace-types";
import {
  MIND_MAP_NODE_DEFAULT,
  branchDirection,
  layoutMindMap,
  mindMapBranch,
  mindMapDirection,
  mindMapRoot,
  nextBranchColor,
  type MindMapDirection,
} from "@/lib/whiteboard/mind-map-layout";
import { textHeight } from "./fit-text";
import type { NextStickyDir } from "./next-sticky";

/**
 * What each change to a mind map saves: every topic it alters, the ones
 * the tidy-up moves among them, for one write and one undo step. Pure:
 * `family` is the whole map (every topic with its mindMapId) and comes
 * back as the topics to save, their versions raised.
 */

type Topic = WhiteboardMindMapNode;
export type TopicSide = "left" | "right";

// ── A topic's size ──────────────────────────────────────────────────────

/** How a topic sets its text; the root's is larger. */
export const TOPIC_FONT = "ui-sans-serif, system-ui, sans-serif";
export const TOPIC_LINE_HEIGHT = 1.4;
export const TOPIC_PADDING = 8;
/** The heaviest border one draws, px: what's left for its text doesn't change as it's selected. */
const TOPIC_BORDER = 2;

export const topicFont = (root: boolean) => ({
  fontSize: root ? 14 : 12,
  fontWeight: root ? 600 : 400,
});

/** The height `text` needs in a topic `w` wide; never under a new topic's. */
function heightFor(text: string, w: number, root: boolean): number {
  const inset = (TOPIC_PADDING + TOPIC_BORDER) * 2;
  const natural = textHeight(text, {
    width: w - inset,
    fontFamily: TOPIC_FONT,
    lineHeight: TOPIC_LINE_HEIGHT,
    ...topicFont(root),
  });
  return Math.max(MIND_MAP_NODE_DEFAULT.h, Math.ceil(natural + inset));
}

/**
 * `node` saying `text`, tall enough for it. One still at the height its
 * old words gave it follows the new ones both ways; one its user made
 * taller only grows.
 */
export function withTopicText(node: Topic, text: string, now: string): Topic {
  const root = !node.parentNodeId;
  const needs = heightFor(text, node.w, root);
  const own = node.h === heightFor(node.text, node.w, root);
  return bump(node, { text, h: own ? needs : Math.max(node.h, needs) }, now);
}

// ── Changing the tree ───────────────────────────────────────────────────

const bump = (node: Topic, patch: Partial<Topic>, now: string): Topic => ({
  ...node,
  ...patch,
  version: node.version + 1,
  updatedAt: now,
});

/** `node` without the fields in `drop`: one left undefined would still travel. */
function without(node: Topic, drop: readonly ("side" | "color")[]): Topic {
  const next = { ...node };
  for (const key of drop) delete next[key];
  return next;
}

/**
 * The topics to save once `before` has become `after` (the same objects,
 * but for those changed, whose versions are already raised) and the map is
 * tidied round its root.
 */
export function tidied(
  before: readonly Topic[],
  after: readonly Topic[],
  now: string,
  orderBy?: MindMapDirection
): Topic[] {
  const was = new Map(before.map((n) => [n.id, n]));
  const root = mindMapRoot(before);
  const places = layoutMindMap(after, root ? { x: root.x, y: root.y } : null, orderBy);
  const out: Topic[] = [];
  for (const n of after) {
    const changed = was.get(n.id) !== n;
    const at = places.get(n.id);
    if (at && (at.x !== n.x || at.y !== n.y)) {
      out.push(changed ? { ...n, x: at.x, y: at.y } : bump(n, { x: at.x, y: at.y }, now));
    } else if (changed) {
      out.push(n);
    }
  }
  return out;
}

const swap = (nodes: readonly Topic[], next: Topic) =>
  nodes.map((n) => (n.id === next.id ? next : n));

const kidsOf = (nodes: readonly Topic[], id: string) => nodes.filter((n) => n.parentNodeId === id);

const middleX = (n: Topic) => n.x + n.w / 2;
const middleY = (n: Topic) => n.y + n.h / 2;

/** `node` standing just past `prev`, so the tidy-up orders it right after. */
const justAfter = (node: Topic, prev: Topic): Topic => ({
  ...node,
  x: middleX(prev) + 0.5 - node.w / 2,
  y: middleY(prev) + 0.5 - node.h / 2,
});

/** `node` standing past the last of `siblings`, or where it is with none. */
function afterLast(node: Topic, siblings: readonly Topic[], down: boolean): Topic {
  const middle = down ? middleX : middleY;
  let last: Topic | undefined;
  for (const s of siblings) if (!last || middle(s) >= middle(last)) last = s;
  return last ? justAfter(node, last) : node;
}

const sideOf = (n: Topic): TopicSide => (n.side === "left" ? "left" : "right");

/** The side of a map that grows both ways with less on it. */
function lighterSide(nodes: readonly Topic[], rootId: string): TopicSide {
  const on = { left: 0, right: 0 };
  for (const n of kidsOf(nodes, rootId)) on[sideOf(n)] += 1 + mindMapBranch(n.id, nodes).length;
  return on.left < on.right ? "left" : "right";
}

/** What a new topic starts with: where it hangs, and its branch's side and colour if it starts one. */
export type NewTopic = Pick<Topic, "parentNodeId" | "side" | "color">;

/**
 * Adds a topic under `fromId` ("child") or right after it ("sibling").
 * `make` makes the object; `side` is the way it was asked for, which a
 * root growing the other way takes as growing both ways from now on.
 */
export function addTopic(
  family: readonly Topic[],
  fromId: string,
  kind: "child" | "sibling",
  make: (start: NewTopic) => Topic,
  now: string,
  side?: TopicSide
): { save: Topic[]; id: string } | null {
  let nodes: Topic[] = [...family];
  const from = nodes.find((n) => n.id === fromId);
  if (!from) return null;
  const parentId = kind === "child" ? from.id : from.parentNodeId;
  const parent = nodes.find((n) => n.id === parentId);
  if (!parent) return null;
  // What a collapsed topic hides would hide the new one too.
  if (parent.collapsed) nodes = swap(nodes, bump(parent, { collapsed: false }, now));

  const start: NewTopic = { parentNodeId: parent.id };
  const root = mindMapRoot(nodes);
  if (root && parent.id === root.id) {
    let direction = mindMapDirection(root);
    if (side && direction !== "both" && direction !== "down" && direction !== side) {
      const were = direction;
      nodes = nodes.map((n) => {
        if (n.id === root.id) return bump(n, { layout: "both" }, now);
        return n.parentNodeId === root.id && sideOf(n) !== were ? bump(n, { side: were }, now) : n;
      });
      direction = "both";
    }
    if (direction === "both") {
      start.side = side ?? (kind === "sibling" ? sideOf(from) : lighterSide(nodes, root.id));
    }
    start.color = nextBranchColor(nodes, root.id);
  }

  const down = mindMapDirection(root) === "down";
  const made = make(start);
  const placed =
    kind === "sibling" ? justAfter(made, from) : afterLast(made, kidsOf(nodes, parent.id), down);
  return { save: tidied(family, [...nodes, placed], now), id: made.id };
}

/** Hangs `node` from `parent`: a branch's first topic has a colour and a side, one inside it neither. */
function hung(node: Topic, parent: Topic, nodes: readonly Topic[], side: TopicSide, now: string) {
  const next = bump(node, { parentNodeId: parent.id }, now);
  const root = mindMapRoot(nodes);
  if (!root || parent.id !== root.id) {
    const wasFirst = node.parentNodeId === root?.id;
    return without(next, wasFirst ? ["side", "color"] : ["side"]);
  }
  next.color ??= nextBranchColor(nodes, root.id);
  if (mindMapDirection(root) === "both") next.side = side;
  return next;
}

/** Moves `id` up a level, right after the topic it hung from; null when it can't go. */
export function promoteTopic(family: readonly Topic[], id: string, now: string): Topic[] | null {
  const byId = new Map(family.map((n) => [n.id, n]));
  const node = byId.get(id);
  const parent = node?.parentNodeId ? byId.get(node.parentNodeId) : undefined;
  const above = parent?.parentNodeId ? byId.get(parent.parentNodeId) : undefined;
  if (!node || !parent || !above) return null;
  const next = justAfter(hung(node, above, family, sideOf(parent), now), parent);
  return tidied(family, swap(family, next), now);
}

/**
 * Hangs `id` (and its branch with it) from `parentId`, last there. Null
 * when it's there already, or under itself.
 */
export function moveTopic(
  family: readonly Topic[],
  id: string,
  parentId: string,
  now: string
): Topic[] | null {
  const node = family.find((n) => n.id === id);
  const parent = family.find((n) => n.id === parentId);
  if (!node || !parent || id === parentId || node.parentNodeId === parentId) return null;
  if (mindMapBranch(id, family).includes(parentId)) return null;
  const root = mindMapRoot(family);
  const side: TopicSide = middleX(node) < middleX(parent) ? "left" : "right";
  const siblings = kidsOf(family, parentId);
  const next = afterLast(
    hung(node, parent, family, side, now),
    siblings,
    mindMapDirection(root) === "down"
  );
  let nodes = swap(family, next);
  if (parent.collapsed) nodes = swap(nodes, bump(parent, { collapsed: false }, now));
  return tidied(family, nodes, now);
}

/**
 * One of the root's own topics let go on the root's other side, in a map
 * that grows both ways: it's on that side from now on, where it was let
 * go. Null when that changes nothing.
 */
export function switchSide(family: readonly Topic[], id: string, now: string): Topic[] | null {
  const node = family.find((n) => n.id === id);
  const root = mindMapRoot(family);
  if (!node || !root || node.parentNodeId !== root.id) return null;
  if (mindMapDirection(root) !== "both") return null;
  const side: TopicSide = middleX(node) < middleX(root) ? "left" : "right";
  return side === sideOf(node) ? null : [bump(node, { side }, now)];
}

/** Lays the map out another way; both ways splits its branches between the sides, about evenly. */
export function setMapDirection(
  family: readonly Topic[],
  direction: MindMapDirection,
  now: string
): Topic[] {
  const root = mindMapRoot(family);
  if (!root) return [];
  const were = mindMapDirection(root);
  if (were === direction) return [];
  let nodes = swap(family, bump(root, { layout: direction }, now));
  if (direction === "both") {
    const middle = were === "down" ? middleX : middleY;
    const kids = kidsOf(nodes, root.id).sort((a, b) => middle(a) - middle(b));
    const size = (n: Topic) => 1 + mindMapBranch(n.id, nodes).length;
    const half = kids.reduce((sum, k) => sum + size(k), 0) / 2;
    const left = new Set<string>();
    let taken = 0;
    for (const k of kids) {
      if (taken >= half) left.add(k.id);
      taken += size(k);
    }
    nodes = nodes.map((n) => {
      if (n.parentNodeId !== root.id) return n;
      const side: TopicSide = left.has(n.id) ? "left" : "right";
      return sideOf(n) === side ? n : bump(n, { side }, now);
    });
  }
  return tidied(family, nodes, now, were);
}

/** Folds `id`'s branch away, or opens it out, and closes the map up round it. */
export function foldTopic(
  family: readonly Topic[],
  id: string,
  collapsed: boolean,
  now: string
): Topic[] {
  const node = family.find((n) => n.id === id);
  if (!node || !!node.collapsed === collapsed) return [];
  return tidied(family, swap(family, bump(node, { collapsed }, now)), now);
}

/** Writes `text` in `id`; the map makes room when its topic's height changes. */
export function writeTopic(
  family: readonly Topic[],
  id: string,
  text: string,
  now: string
): Topic[] {
  const node = family.find((n) => n.id === id);
  if (!node || node.text === text) return [];
  const next = withTopicText(node, text, now);
  return next.h === node.h ? [next] : tidied(family, swap(family, next), now);
}

/** The map without `ids`, closed up. */
export function closedUp(family: readonly Topic[], ids: ReadonlySet<string>, now: string): Topic[] {
  const left = family.filter((n) => !ids.has(n.id));
  return tidied(left, left, now);
}

// ── The + buttons ───────────────────────────────────────────────────────

export interface TopicAdd {
  kind: "child" | "sibling";
  side?: TopicSide;
  label: string;
}

const CHILD = "Add a topic under this one";
const SIBLING = "Add a topic after this one";

/**
 * What the + on each side of a selected topic adds: a topic under it on
 * the side its branch grows (a root's, on either side), and one after it
 * across. A finger has one button, below, for a topic under it: its edit
 * bar has the rest.
 */
export function topicAdds(
  node: Topic,
  byId: ReadonlyMap<string, Topic>,
  coarse: boolean
): Partial<Record<NextStickyDir, TopicAdd>> {
  const child: TopicAdd = { kind: "child", label: CHILD };
  if (coarse) return { below: child };
  const isRoot = !node.parentNodeId;
  const grows = branchDirection(node, byId);
  if (grows === "down") {
    return isRoot ? { below: child } : { below: child, right: { kind: "sibling", label: SIBLING } };
  }
  if (isRoot) {
    return {
      left: { ...child, side: "left", label: "Add a topic on the left" },
      right: { ...child, side: "right", label: "Add a topic on the right" },
    };
  }
  return { [grows]: child, below: { kind: "sibling", label: SIBLING } };
}
