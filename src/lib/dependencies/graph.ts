/**
 * How dependencies hold work up, shared by the Dependency Map page and the
 * tool.dependency_map.* agent actions so both count the same edges and
 * find the same cycles and the same dates that clash.
 *
 * Direction: an edge is stored as written ("Checkout needs Payments API",
 * "Auth blocks Checkout"). The work flows the other way for "needs": the
 * provider (Payments API) has to deliver before the consumer (Checkout) can
 * finish. `flow()` turns both blocking kinds into provider → consumer.
 */

import type { DependencyEdge, DependencyMap, DependencyNode } from "@/lib/stores/workspace-types";
import { edgeStatus, validEdges } from "./edges";

export type EdgeKind = DependencyEdge["kind"];
export const EDGE_KINDS: readonly EdgeKind[] = ["blocks", "needs", "informs"];

/** What each kind means, for the type picker's tooltips. */
export const KIND_MEANING: Record<EdgeKind, string> = {
  blocks: "The first side must finish before the second can.",
  needs: "The first side waits on something from the second.",
  informs: "No waiting: the second side should hear about changes.",
};

const KNOWN_KINDS = new Set<string>(EDGE_KINDS);

/**
 * Edges the analyses can trust: both ends still on the map (old data and
 * hand-edited payloads keep edges to removed nodes), not a self-edge, and a
 * known kind. An unknown kind would be drawn but skipped by the cycle check,
 * which reads as a contradiction.
 */
export function cleanEdges(map: Pick<DependencyMap, "nodes" | "edges">): DependencyEdge[] {
  return validEdges(map).filter((e) => e.from !== e.to && KNOWN_KINDS.has(e.kind));
}

export const isBlocking = (e: Pick<DependencyEdge, "kind">) =>
  e.kind === "blocks" || e.kind === "needs";

/** The edge in delivery order: who delivers, and who waits. */
export function flow(e: Pick<DependencyEdge, "from" | "to" | "kind">): {
  provider: string;
  consumer: string;
} {
  return e.kind === "needs"
    ? { provider: e.to, consumer: e.from }
    : { provider: e.from, consumer: e.to };
}

/**
 * Unresolved blocking edges: what still holds work up. A resolved
 * dependency no longer blocks, so it can't close a cycle or lengthen a
 * chain.
 */
export function blockingEdges(edges: readonly DependencyEdge[]): DependencyEdge[] {
  return edges.filter((e) => isBlocking(e) && edgeStatus(e) !== "resolved");
}

/** provider → consumers, over the given edges. */
export function adjacency(edges: readonly DependencyEdge[]): Map<string, DependencyEdge[]> {
  const adj = new Map<string, DependencyEdge[]>();
  for (const e of edges) {
    const { provider } = flow(e);
    const list = adj.get(provider) ?? [];
    list.push(e);
    adj.set(provider, list);
  }
  return adj;
}

/**
 * Circular waits among unresolved blocking edges, each as a node-id ring
 * that starts and ends on the same node. Each cycle is reported once,
 * rotated to start at its smallest id (DFS from every node would otherwise
 * report a 3-cycle three times).
 */
export function detectCycles(nodes: readonly DependencyNode[], edges: readonly DependencyEdge[]) {
  const adj = adjacency(blockingEdges(edges));
  const cycles: string[][] = [];
  const visiting = new Set<string>();
  const done = new Set<string>();
  const dfs = (u: string, stack: string[]) => {
    if (visiting.has(u)) {
      const idx = stack.indexOf(u);
      if (idx >= 0) cycles.push(stack.slice(idx));
      return;
    }
    if (done.has(u)) return;
    visiting.add(u);
    for (const e of adj.get(u) ?? []) dfs(flow(e).consumer, stack.concat(u));
    visiting.delete(u);
    done.add(u);
  };
  for (const n of nodes) dfs(n.id, []);

  const seen = new Set<string>();
  const unique: string[][] = [];
  for (const ring of cycles) {
    if (ring.length < 2) continue;
    let pivot = 0;
    for (let i = 1; i < ring.length; i++) if (ring[i] < ring[pivot]) pivot = i;
    const rotated = [...ring.slice(pivot), ...ring.slice(0, pivot)];
    const key = rotated.join(">");
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push([...rotated, rotated[0]]);
  }
  return unique;
}

/* ── Dates ──────────────────────────────────────────────────────────── */

/** A link due before one it waits on. */
export interface DateClash {
  edge: DependencyEdge;
  /** The link due last among everything `edge` waits on, however far up. */
  waitsOn: DependencyEdge;
}

/** Nodes on a circular wait: the ones that wait on themselves in the end. */
function onRing(adj: ReadonlyMap<string, readonly DependencyEdge[]>): Set<string> {
  const ring = new Set<string>();
  Array.from(adj.keys()).forEach((start) => {
    const seen = new Set<string>();
    const queue = [start];
    while (queue.length > 0) {
      for (const e of adj.get(queue.pop() as string) ?? []) {
        const next = flow(e).consumer;
        if (next === start) ring.add(start);
        if (seen.has(next)) continue;
        seen.add(next);
        queue.push(next);
      }
    }
  });
  return ring;
}

/**
 * Whether two links are separate pieces of work. PI Planning and Scrum of
 * Scrums put teams on the map and send a link for each of their items, so a
 * team that needs one thing and owes another isn't owing it later for that.
 */
const separateItems = (a: DependencyEdge, b: DependencyEdge) => Boolean(a.sourceRef && b.sourceRef);

/**
 * Every open blocking link due before one it waits on, soonest first. A link
 * without a date passes the date before it on; the same day is no clash, and
 * neither are two links that were each sent here from an item of their own.
 * A circular wait has no order, so nothing is read through one, and the rest
 * of the map is still checked.
 *
 * It says "check these dates", never "can't be met": a node drawn here may
 * stand for a whole team too, whose two links can be unrelated work.
 */
export function dateClashes(edges: readonly DependencyEdge[]): DateClash[] {
  const open = blockingEdges(edges);
  const ring = onRing(adjacency(open));
  const into = new Map<string, DependencyEdge[]>();
  for (const e of open) {
    const { consumer } = flow(e);
    into.set(consumer, [...(into.get(consumer) ?? []), e]);
  }
  const known = new Map<DependencyEdge, DependencyEdge | null>();
  /** The link due last among those `edge` waits on. */
  const latestBefore = (edge: DependencyEdge): DependencyEdge | null => {
    const { provider } = flow(edge);
    if (ring.has(provider)) return null;
    const hit = known.get(edge);
    if (hit !== undefined) return hit;
    let latest: DependencyEdge | null = null;
    for (const e of into.get(provider) ?? []) {
      if (separateItems(edge, e)) continue;
      for (const link of [e, latestBefore(e)]) {
        if (link?.due && (!latest?.due || link.due > latest.due)) latest = link;
      }
    }
    known.set(edge, latest);
    return latest;
  };
  return open
    .flatMap((edge) => {
      const waitsOn = edge.due ? latestBefore(edge) : null;
      return edge.due && waitsOn?.due && edge.due < waitsOn.due ? [{ edge, waitsOn }] : [];
    })
    .sort((a, b) => (a.edge.due as string).localeCompare(b.edge.due as string));
}

/**
 * The open link due last (null without dates), and how many open ones have no
 * date: any of those can end after it, so it is the last date there is, not
 * the day the map is clear. "Informs" links count too: they are on the map,
 * and among its open dependencies.
 */
export function lastDue(edges: readonly DependencyEdge[]): {
  last: DependencyEdge | null;
  undated: number;
} {
  let last: DependencyEdge | null = null;
  let undated = 0;
  for (const e of edges) {
    if (edgeStatus(e) === "resolved") continue;
    if (!e.due) undated++;
    else if (!last?.due || e.due > last.due) last = e;
  }
  return { last, undated };
}
