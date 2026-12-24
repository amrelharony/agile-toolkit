/**
 * Which edge of the Dependency Map a tool's item shows: the one it drew, or
 * one another tool drew for the same wait. Pure, so the pages
 * (app/(tools)/dependency-map/link.ts, which re-exports these) and the agent
 * actions on the server find the same one.
 */

import { isExampleId } from "@/lib/utils/example-id";
import type {
  DependencyEdge,
  DependencyMap,
  DependencyNode,
  HandoffRef,
} from "@/lib/stores/workspace-types";
import { edgeStatus, findNodeByLabel } from "./edges";
import { flow } from "./graph";

export type MapGraph = Pick<DependencyMap, "nodes" | "edges">;

export const sameRef = (a: HandoffRef | undefined, b: HandoffRef | undefined) =>
  Boolean(a && b && a.tool === b.tool && a.id === b.id && (a.doc ?? "") === (b.doc ?? ""));

/**
 * Which nodes a link may find by name. A real dependency never lands on an
 * example node: "Clear example" takes an example node's edges with it, so
 * a PI item linked to the example's "Checkout" would lose its edge. An
 * example's links stay among that example's own nodes (`examplePrefix`),
 * so loading one never reads or writes the user's dependencies.
 */
export function nodeInScope(examplePrefix?: string): (node: DependencyNode) => boolean {
  return examplePrefix ? (n) => n.id.startsWith(examplePrefix) : (n) => !isExampleId(n.id);
}

/** The wait an item describes: `from` waits on `to`. */
export interface WaitSides {
  from: string;
  to: string;
  /**
   * When the item was raised (an ISO timestamp or day). An edge resolved
   * before then can't be what it waits on.
   */
  since?: string;
}

/**
 * The edge for a tool's item: the one it drew (matching `sourceRef`), else
 * one someone else drew for the same wait: "Checkout needs Payments" from
 * PI Planning shows on the Scrum of Scrums entry that says Checkout waits
 * on Payments, and so does "Payments blocks Checkout" (matched in delivery
 * order, so "Checkout blocks Payments", where Payments waits, never is).
 *
 * A borrowed edge counts only while it can be this wait. One resolved at or
 * after `since` is the dependency the item was waiting on, now delivered,
 * so it wins over an open one, which is a newer dependency between the same
 * teams. One resolved before `since` was an earlier dependency, and one
 * resolved without a date can't be placed, so neither counts; with no
 * `since`, only unresolved edges do.
 */
export function findLinkedEdge(
  map: MapGraph,
  ref: HandoffRef,
  sides?: WaitSides,
  examplePrefix?: string
): DependencyEdge | undefined {
  const own = map.edges.find((e) => sameRef(e.sourceRef, ref));
  if (own || !sides?.from.trim() || !sides.to.trim()) return own;
  const nodes = map.nodes.filter(nodeInScope(examplePrefix));
  const waiting = findNodeByLabel(nodes, sides.from);
  const on = findNodeByLabel(nodes, sides.to);
  if (!waiting || !on || waiting.id === on.id) return undefined;
  const matches = map.edges.filter((e) => {
    if (e.kind !== "needs" && e.kind !== "blocks") return false;
    const { provider, consumer } = flow(e);
    return consumer === waiting.id && provider === on.id;
  });
  const since = sides.since;
  const delivered = since
    ? matches.find((e) => edgeStatus(e) === "resolved" && (e.resolvedAt ?? "") >= since)
    : undefined;
  return delivered ?? matches.find((e) => edgeStatus(e) !== "resolved");
}
